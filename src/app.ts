import { decodePaymentResponseHeader, HTTPFacilitatorClient } from "@x402/core/http";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { Hono, type Context } from "hono";
import { erc20Abi, formatUnits, parseEventLogs } from "viem";
import { agentAddress, attributionCode, publicClient } from "./chain.js";
import { AGENT_ID, TOKENS } from "./config.js";
import { driver } from "./checkout.js";
import { preview } from "./fx.js";
import { agentExists, checkPayer, checkPayment } from "./guard.js";
import { createOrder, getOrder, listOrders, newOrderId, updateOrder, type Order } from "./orders.js";
import { readProduct } from "./price.js";
import { LOCAL, PAY_CURRENCIES, quote, type PayCurrency } from "./quote.js";
import { settleFulfilled, settleRefused } from "./settle.js";

// The whole Plug API as one Hono app under /api. src/server.ts runs it on a
// laptop; api/index.ts runs it on Vercel. `background` lets the host keep work
// alive after the response is sent (Vercel's waitUntil; a no-op locally).

export type Background = (p: Promise<unknown>) => void;

const NETWORK = "eip155:42220";
const QUOTE_TTL_MS = 10 * 60 * 1000;

// EIP-712 domains the facilitator expects for each asset (from x402.celo.org).
const ASSET_EXTRA: Record<PayCurrency, Record<string, string>> = {
  USDT: { name: "Tether USD", version: "1", assetTransferMethod: "eip3009" },
  USDC: { name: "USDC", version: "2", assetTransferMethod: "eip3009" },
  cNGN: { name: "cNGN", version: "1", assetTransferMethod: "permit2" },
  wARS: { name: "Peso Argentino", version: "1", assetTransferMethod: "permit2" },
  wBRL: { name: "Real Brasileño", version: "1", assetTransferMethod: "permit2" },
  wMXN: { name: "Peso Mexicano", version: "1", assetTransferMethod: "permit2" },
  wCOP: { name: "Peso Colombiano", version: "1", assetTransferMethod: "permit2" },
};

function publicView(o: Order) {
  const { deliverTo, ...rest } = o;
  return { ...rest, deliverTo: { email: deliverTo.email.replace(/^(.).*(@.*)$/, "$1***$2") } };
}

// Live corridor rates for the site's ticker: how much of each local stablecoin
// one USD₮ buys on Textile right now. Cached for a minute.
let ratesCache: { at: number; rates: Record<string, number> } | null = null;
async function rates() {
  if (ratesCache && Date.now() - ratesCache.at < 60_000) return ratesCache;
  const out: Record<string, number> = {};
  // One at a time at a $2 size: Textile rate-limits bursts, and some corridors
  // have no makers at larger sizes.
  for (const c of LOCAL) {
    try {
      const p = await preview("USDT", c, { sellAmount: 2_000_000n });
      out[c] = Number(formatUnits(p.buyAmount, TOKENS[c].decimals)) / 2;
    } catch {
      // corridor not quoting right now; leave it out
    }
  }
  ratesCache = { at: Date.now(), rates: out };
  return ratesCache;
}

export function createApp(background: Background = (p) => void p.catch(() => {})) {
  const PAY_TO = agentAddress();

  const facilitator = new HTTPFacilitatorClient({
    url: "https://api.x402.celo.org",
    createAuthHeaders: async () => {
      const h = { "X-API-Key": process.env.X402_API_KEY ?? "" };
      return { verify: h, settle: h, supported: h };
    },
  });
  const resourceServer = new x402ResourceServer(facilitator);
  resourceServer.register("eip155:*", new ExactEvmScheme());

  // One price per order, in the currency the buyer chose when it was quoted.
  const priceFor = async (ctx: { path: string }) => {
    const order = await getOrder(ctx.path.split("/")[3] ?? "");
    if (!order) throw new Error("unknown order");
    const c = order.pay.currency;
    return { amount: order.pay.amount, asset: TOKENS[c].address, extra: ASSET_EXTRA[c] };
  };
  const accepts = { scheme: "exact", network: NETWORK, payTo: PAY_TO, price: priceFor, maxTimeoutSeconds: 300 } as const;
  const routes = {
    // cNGN settles through Permit2 without gas sponsoring, so it can't share a
    // route that declares the eip2612GasSponsoring extension.
    "GET /api/orders/:id/pay": {
      accepts,
      description: "Pay for a Plug order",
      extensions: {
        eip2612GasSponsoring: { info: { description: "The facilitator sponsors the EIP-2612 permit to Permit2.", version: "1" } },
      },
    },
    "GET /api/orders/:id/pay-ngn": { accepts, description: "Pay for a Plug order in cNGN" },
  };

  const app = new Hono().basePath("/api");

  app.get("/health", (c) =>
    c.json({ ok: true, payTo: PAY_TO, agentId: AGENT_ID || null, practice: process.env.ALLOW_PRACTICE === "1", attribution: attributionCode() }),
  );

  app.get("/rates", async (c) => {
    const r = await rates();
    c.header("cache-control", "public, max-age=30");
    return c.json({ base: "USDT", asOf: new Date(r.at).toISOString(), rates: r.rates });
  });

  // Public record of real orders: what was bought, how it was paid, every tx.
  app.get("/ledger", async (c) => {
    const done = (await listOrders()).filter((o) => o.status !== "quoted").slice(0, 50);
    return c.json(
      done.map((o) => ({
        id: o.id,
        at: o.updatedAt,
        status: o.status,
        item: o.product.title,
        store: new URL(o.product.url).host,
        paid: o.pay.display,
        currency: o.pay.currency,
        byAgent: !!o.buyer.agentId,
        // The paying wallet is public onchain anyway; shortened for the wall.
        buyer: o.buyer.payer ? `${o.buyer.payer.slice(0, 6)}…${o.buyer.payer.slice(-4)}` : null,
        practice: o.product.url.includes("agentvault.io/demo-checkout"),
        seconds: o.times?.paid && o.times?.fulfilled ? Math.round((Date.parse(o.times.fulfilled) - Date.parse(o.times.paid)) / 1000) : null,
        txs: o.txs,
      })),
    );
  });

  app.post("/orders", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const { url, currency = "USDT", email, agentId } = body as Record<string, string>;
    // The practice store sends no receipt, so it needs no email.
    const practiceUrl = typeof url === "string" && url.includes("agentvault.io/demo-checkout");
    const mail = email || (practiceUrl ? "practice@plug.invalid" : "");
    if (!url || !mail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) {
      return c.json({ error: "Send a product link and the email the store should send the receipt to." }, 400);
    }
    if (!PAY_CURRENCIES.includes(currency as PayCurrency)) {
      return c.json({ error: `Pick one of ${PAY_CURRENCIES.join(", ")}.` }, 400);
    }
    if (agentId !== undefined && !(await agentExists(String(agentId)))) {
      return c.json({ error: `Agent ${agentId} isn't registered on ERC-8004 (Celo mainnet).` }, 403);
    }
    try {
      const product = await readProduct(url);
      const q = await quote(product.priceUsd, currency as PayCurrency);
      const id = newOrderId();
      const order = await createOrder({
        id,
        status: "quoted",
        product,
        deliverTo: { email: mail },
        buyer: { agentId: agentId === undefined ? undefined : String(agentId) },
        pay: { currency: q.currency, amount: q.amount.toString(), display: q.display, usdEquivalent: q.usdEquivalent },
        expiresAt: new Date(Date.now() + QUOTE_TTL_MS).toISOString(),
      });
      const payPath = currency === "cNGN" ? `/api/orders/${id}/pay-ngn` : `/api/orders/${id}/pay`;
      return c.json({ order: publicView(order), breakdown: q.breakdown, pay: payPath }, 201);
    } catch (e: any) {
      return c.json({ error: e.message }, 422);
    }
  });

  app.get("/orders/:id", async (c) => {
    const o = await getOrder(c.req.param("id"));
    return o ? c.json(publicView(o)) : c.json({ error: "No order with that id." }, 404);
  });

  // In front of the paywall: only a live, unpaid quote can be paid; a signed
  // payment is checked before it settles; a settled payment starts checkout.
  const payGate = async (c: Context, next: () => Promise<void>) => {
    const id = c.req.param("id") ?? "";
    const order = await getOrder(id);
    if (!order) return c.json({ error: "No order with that id." }, 404);
    if (order.status !== "quoted") return c.json({ error: `This order is already ${order.status}.` }, 409);
    if (Date.parse(order.expiresAt) < Date.now()) return c.json({ error: "This price expired. Get a new one." }, 410);
    const wantsNgn = c.req.path.endsWith("/pay-ngn");
    if (wantsNgn !== (order.pay.currency === "cNGN")) return c.json({ error: "Wrong pay route for this currency." }, 400);

    const signature = c.req.header("PAYMENT-SIGNATURE") ?? c.req.header("X-PAYMENT");
    if (signature) {
      const verdict = await checkPayment(order, signature);
      if ("error" in verdict) {
        console.log(`[guard] ${id} refused: ${verdict.error}`);
        return c.json({ error: verdict.error }, verdict.status);
      }
    }

    await next();

    const header = c.res.headers.get("PAYMENT-RESPONSE") ?? c.res.headers.get("X-PAYMENT-RESPONSE");
    if (c.res.status !== 200 || !header) return;
    const settled = decodePaymentResponseHeader(header);
    if (!settled.success) return;
    const paid = await updateOrder(id, {
      status: "paid",
      buyer: { ...order.buyer, payer: settled.payer },
      addTx: { label: `x402 payment (${order.pay.display})`, hash: settled.transaction },
    });
    background(
      driver()
        .then((d) => d.start(paid))
        .catch((e) => updateOrder(id, { status: "failed", note: String(e?.message ?? e) })),
    );
  };

  // For wallets that can't sign an x402 authorization (some mobile wallets):
  // the buyer sends one plain, tagged token transfer to Plug and posts its
  // hash here. The transfer is checked onchain before the order moves.
  const usedHashes = new Set<string>();
  app.post("/orders/:id/pay-tx", async (c) => {
    const id = c.req.param("id");
    const order = await getOrder(id);
    if (!order) return c.json({ error: "No order with that id." }, 404);
    if (order.status !== "quoted") return c.json({ error: `This order is already ${order.status}.` }, 409);
    const { hash } = (await c.req.json().catch(() => ({}))) as { hash?: string };
    if (!hash || !/^0x[0-9a-fA-F]{64}$/.test(hash)) return c.json({ error: "Send the transaction hash." }, 400);
    const key = hash.toLowerCase();
    if (usedHashes.has(key) || (await listOrders()).some((o) => o.txs.some((t) => t.hash.toLowerCase() === key))) {
      return c.json({ error: "That transaction already paid for an order." }, 409);
    }
    usedHashes.add(key);
    try {
      const receipt = await publicClient.waitForTransactionReceipt({ hash: hash as `0x${string}`, timeout: 60_000 });
      if (receipt.status !== "success") return c.json({ error: "That transaction failed onchain." }, 400);
      const token = TOKENS[order.pay.currency].address.toLowerCase();
      const logs = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs });
      const hit = logs.find(
        (l) => l.address.toLowerCase() === token && l.args.to.toLowerCase() === PAY_TO.toLowerCase() && l.args.value >= BigInt(order.pay.amount),
      );
      if (!hit) return c.json({ error: `That transaction doesn't send ${order.pay.display} to Plug.` }, 400);
      const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
      if (Number(block.timestamp) * 1000 > Date.parse(order.expiresAt) + 5 * 60_000) {
        return c.json({ error: "That payment arrived after the price expired. Write to us for a refund." }, 410);
      }
      const verdict = await checkPayer(order, hit.args.from);
      if ("error" in verdict) return c.json({ error: verdict.error }, verdict.status);
      const paid = await updateOrder(id, {
        status: "paid",
        buyer: { ...order.buyer, payer: hit.args.from },
        addTx: { label: `transfer payment (${order.pay.display})`, hash },
      });
      background(
        driver()
          .then((d) => d.start(paid))
          .catch((e) => updateOrder(id, { status: "failed", note: String(e?.message ?? e) })),
      );
      return c.json({ ok: true, order: publicView(paid) });
    } catch (e) {
      usedHashes.delete(key);
      return c.json({ error: `Couldn't confirm that transaction yet: ${(e as Error).message}` }, 502);
    }
  });

  app.use("/orders/:id/pay", payGate);
  app.use("/orders/:id/pay-ngn", payGate);
  app.use(paymentMiddleware(routes as any, resourceServer));

  const paidHandler = async (c: Context) => c.json({ ok: true, order: publicView((await getOrder(c.req.param("id") ?? ""))!) });
  app.get("/orders/:id/pay", paidHandler);
  app.get("/orders/:id/pay-ngn", paidHandler);

  // Operator endpoints (manual checkout mode, inspection).
  const admin = (c: Context) => {
    const token = process.env.ADMIN_TOKEN;
    return !!token && c.req.header("authorization") === `Bearer ${token}`;
  };
  app.get("/admin/orders", async (c) => (admin(c) ? c.json(await listOrders()) : c.json({ error: "no" }, 401)));
  app.post("/admin/orders/:id/complete", async (c) => {
    if (!admin(c)) return c.json({ error: "no" }, 401);
    const { chargedUsd, confirmation } = await c.req.json();
    return c.json(publicView(await settleFulfilled(c.req.param("id"), Number(chargedUsd), String(confirmation ?? ""))));
  });
  app.post("/admin/orders/:id/refuse", async (c) => {
    if (!admin(c)) return c.json({ error: "no" }, 401);
    const { reason } = await c.req.json().catch(() => ({ reason: "" }));
    return c.json(publicView(await settleRefused(c.req.param("id"), String(reason || "store refused the order"))));
  });

  return app;
}
