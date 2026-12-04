import "dotenv/config";
import { plugClient } from "../src/client.js";

// A buyer, the way any agent would use Plug: create an order for a link,
// then pay its x402 route. Uses BUYER_PRIVATE_KEY, which should be a
// different wallet from the agent's. Set BUYER_AGENT_ID to buy as a
// registered ERC-8004 agent.
//
//   npm run buy -- <product url> [currency] [email]

const [url, currency = "USDT", email = process.env.BUYER_EMAIL ?? ""] = process.argv.slice(2);
if (!url || !email) throw new Error("usage: npm run buy -- <product url> [currency] <email>  (or set BUYER_EMAIL)");
const key = process.env.BUYER_PRIVATE_KEY as `0x${string}` | undefined;
if (!key) throw new Error("Set BUYER_PRIVATE_KEY in .env (a wallet other than the agent's).");

const plug = plugClient({
  plugUrl: process.env.PLUG_URL ?? `http://localhost:${process.env.PORT ?? 3000}`,
  buyerKey: key,
  agentId: process.env.BUYER_AGENT_ID || undefined,
});

const q = await plug.quote(url, currency, email);
console.log(`${q.order.id}  ${q.order.product.title}  $${q.order.product.priceUsd}`);
console.log(`pay ${q.order.pay.display}  (item $${q.breakdown.itemUsd}, fee $${q.breakdown.feeUsd}, buffer $${q.breakdown.bufferUsd})`);

try {
  const r = await plug.pay(q.order.id);
  console.log(`paid from ${r.payer}`);
  console.log(`tx ${r.tx ?? "?"}`);
  console.log(`order status: ${r.order.status}`);
} catch (e: any) {
  console.log(e.message);
  process.exit(1);
}
