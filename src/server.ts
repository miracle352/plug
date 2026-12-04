import "dotenv/config";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { decodePaymentResponseHeader, HTTPFacilitatorClient } from "@x402/core/http";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { Hono, type Context } from "hono";
import { agentAddress } from "./chain.js";
import { TOKENS } from "./config.js";
import { driver } from "./checkout.js";
import { createOrder, getOrder, listOrders, newOrderId, updateOrder } from "./orders.js";
import { agentExists, checkPayment } from "./guard.js";
import { readProduct } from "./price.js";
import { PAY_CURRENCIES, quote, type PayCurrency } from "./quote.js";
import { settleFulfilled, settleRefused } from "./settle.js";

const NETWORK = "eip155:42220";
const QUOTE_TTL_MS = 10 * 60 * 1000;
const PAY_TO = agentAddress();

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

const facilitator = new HTTPFacilitatorClient({
  url: "https://api.x402.celo.org",
  createAuthHeaders: async () => {
    const h = { "X-API-Key": process.env.X402_API_KEY ?? "" };
    return { verify: h, settle: h, supported: h };
  },
});
const resourceServer = new x402ResourceServer(facilitator);
resourceServer.register("eip155:*", new ExactEvmScheme());

function orderIdFromPath(path: string) {
  return path.split("/")[2] ?? "";
}

// One price per order, in the currency the buyer chose when it was quoted.
function priceFor(ctx: { path: string }) {
  const order = getOrder(orderIdFromPath(ctx.path));
  if (!order) throw new Error("unknown order");
  const c = order.pay.currency;
  return { amount: order.pay.amount, asset: TOKENS[c].address, extra: ASSET_EXTRA[c] };
}

const accepts = { scheme: "exact", network: NETWORK, payTo: PAY_TO, price: priceFor, maxTimeoutSeconds: 300 } as const;

const routes = {
  // cNGN settles through Permit2 without gas sponsoring, so it can't share a
  // route that declares the eip2612GasSponsoring extension.
  "GET /orders/:id/pay": {
    accepts,
    description: "Pay for a Plug order",
    extensions: {
      eip2612GasSponsoring: {
        info: { description: "The facilitator sponsors the EIP-2612 permit to Permit2.", version: "1" },
      },
    },
  },
  "GET /orders/:id/pay-ngn": { accepts, description: "Pay for a Plug order in cNGN" },
};

const app = new Hono();

app.get("/health", (c) => c.json({ ok: true, payTo: PAY_TO }));

// Create an order: read the price off the product page and quote it.
app.post("/orders", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { url, currency = "USDT", email, agentId } = body as Record<string, string>;
  if (!url || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return c.json({ error: "send url and a delivery email" }, 400);
  }
  if (!PAY_CURRENCIES.includes(currency as PayCurrency)) {
    return c.json({ error: `currency must be one of ${PAY_CURRENCIES.join(", ")}` }, 400);
  }
  if (agentId !== undefined && !(await agentExists(String(agentId)))) {
    return c.json({ error: `agent ${agentId} is not registered on ERC-8004 (Celo mainnet)` }, 403);
  }
  try {
    const product = await readProduct(url);
    const q = await quote(product.priceUsd, currency as PayCurrency);
    const id = newOrderId();
    const order = createOrder({
      id,
      status: "quoted",
      product,
      deliverTo: { email },
      buyer: { agentId: agentId === undefined ? undefined : String(agentId) },
      pay: { currency: q.currency, amount: q.amount.toString(), display: q.display, usdEquivalent: q.usdEquivalent },
      expiresAt: new Date(Date.now() + QUOTE_TTL_MS).toISOString(),
    });
    const payPath = currency === "cNGN" ? `/orders/${id}/pay-ngn` : `/orders/${id}/pay`;
    return c.json({ order: publicView(order), breakdown: q.breakdown, pay: payPath }, 201);
  } catch (e: any) {
    return c.json({ error: e.message }, 422);
  }
});

app.get("/orders/:id", (c) => {
  const o = getOrder(c.req.param("id"));
  return o ? c.json(publicView(o)) : c.json({ error: "not found" }, 404);
});

// Guard in front of the paywall: only a live, unpaid quote can be paid, and a
// successful settlement starts the checkout.
async function payGate(c: Context, next: () => Promise<void>) {
  const id = c.req.param("id") ?? "";
  const order = getOrder(id);
  if (!order) return c.json({ error: "not found" }, 404);
  if (order.status !== "quoted") return c.json({ error: `order is ${order.status}` }, 409);
  if (Date.parse(order.expiresAt) < Date.now()) return c.json({ error: "quote expired, create a new order" }, 410);
  const wantsNgn = c.req.path.endsWith("/pay-ngn");
  if (wantsNgn !== (order.pay.currency === "cNGN")) return c.json({ error: "wrong pay route for this currency" }, 400);

  // A signed payment is checked before it is settled, so a refused buyer keeps their money.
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
  const paid = updateOrder(id, {
    status: "paid",
    buyer: { ...order.buyer, payer: settled.payer },
    addTx: { label: `x402 payment (${order.pay.display})`, hash: settled.transaction },
  });
  driver()
    .then((d) => d.start(paid))
    .catch((e) => updateOrder(id, { status: "failed", note: String(e?.message ?? e) }));
}

app.use("/orders/:id/pay", payGate);
app.use("/orders/:id/pay-ngn", payGate);
app.use(paymentMiddleware(routes as any, resourceServer));

const paidHandler = (c: Context) => c.json({ ok: true, order: publicView(getOrder(c.req.param("id") ?? "")!) });
app.get("/orders/:id/pay", paidHandler);
app.get("/orders/:id/pay-ngn", paidHandler);

// Operator endpoints for manual checkout mode.
function admin(c: Context) {
  const token = process.env.ADMIN_TOKEN;
  return token && c.req.header("authorization") === `Bearer ${token}`;
}

app.get("/admin/orders", (c) => (admin(c) ? c.json(listOrders()) : c.json({ error: "no" }, 401)));

app.post("/admin/orders/:id/complete", async (c) => {
  if (!admin(c)) return c.json({ error: "no" }, 401);
  const { chargedUsd, confirmation } = await c.req.json();
  const o = await settleFulfilled(c.req.param("id"), Number(chargedUsd), String(confirmation ?? ""));
  return c.json(publicView(o));
});

app.post("/admin/orders/:id/refuse", async (c) => {
  if (!admin(c)) return c.json({ error: "no" }, 401);
  const { reason } = await c.req.json().catch(() => ({ reason: "" }));
  const o = await settleRefused(c.req.param("id"), String(reason || "store refused the order"));
  return c.json(publicView(o));
});

app.use("/*", serveStatic({ root: "./web" }));

function publicView(o: NonNullable<ReturnType<typeof getOrder>>) {
  const { deliverTo, ...rest } = o;
  return { ...rest, deliverTo: { email: deliverTo.email.replace(/^(.).*(@.*)$/, "$1***$2") } };
}

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, () => console.log(`plug on http://localhost:${port}  payTo ${PAY_TO}`));

export { updateOrder };
