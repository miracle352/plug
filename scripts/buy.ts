import "dotenv/config";
import { x402Client, wrapFetchWithPayment, decodePaymentResponseHeader } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { TOKENS } from "../src/config.js";

// A buyer, the way any agent would use Plug: create an order for a link,
// then pay its x402 route. Uses BUYER_PRIVATE_KEY, which should be a
// different wallet from the agent's.
//
//   npm run buy -- <product url> [currency] [email]

const [url, currency = "USDT", email = process.env.BUYER_EMAIL ?? ""] = process.argv.slice(2);
const PLUG = (process.env.PLUG_URL ?? `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/$/, "");
if (!url || !email) throw new Error("usage: npm run buy -- <product url> [currency] <email>  (or set BUYER_EMAIL)");

const key = process.env.BUYER_PRIVATE_KEY as `0x${string}` | undefined;
if (!key) throw new Error("Set BUYER_PRIVATE_KEY in .env (a wallet other than the agent's).");
const account = privateKeyToAccount(key);

const created = await fetch(`${PLUG}/orders`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  // Set BUYER_AGENT_ID to buy as a registered ERC-8004 agent.
  body: JSON.stringify({ url, currency, email, agentId: process.env.BUYER_AGENT_ID || undefined }),
});
const body: any = await created.json();
if (!created.ok) throw new Error(body.error ?? `order failed: ${created.status}`);

const o = body.order;
console.log(`${o.id}  ${o.product.title}  $${o.product.priceUsd}`);
console.log(`pay ${o.pay.display}  (item $${body.breakdown.itemUsd}, fee $${body.breakdown.feeUsd}, buffer $${body.breakdown.bufferUsd})`);

const client = new x402Client();
client.setSpendControls({
  allowedAssets: [{ network: "eip155:42220", asset: TOKENS[o.pay.currency as keyof typeof TOKENS].address, maxAmountPerPayment: o.pay.amount }],
  maxAmountPerPayment: "$10",
});
client.register("eip155:*", new ExactEvmScheme(account, { rpcUrl: "https://forno.celo.org" }));
const payFetch = wrapFetchWithPayment(fetch, client);

const res = await payFetch(`${PLUG}${body.pay}`);
const paid: any = await res.json().catch(() => ({}));
const header = res.headers.get("PAYMENT-RESPONSE") ?? res.headers.get("X-PAYMENT-RESPONSE");

if (res.status !== 200) {
  console.log(`payment failed: ${res.status}`, JSON.stringify(paid).slice(0, 400));
  process.exit(1);
}
const settled = header ? decodePaymentResponseHeader(header) : undefined;
console.log(`paid from ${account.address}`);
console.log(`tx ${settled?.transaction ?? "?"}`);
// The paid response is built before settlement finishes, so read the order back.
const after: any = await fetch(`${PLUG}/orders/${o.id}`).then((r) => r.json());
console.log(`order status: ${after.status}`);
