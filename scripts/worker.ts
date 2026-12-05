import "dotenv/config";
import { listOrders } from "../src/orders.js";
import { agentVault } from "../src/agentvault.js";

// Vercel's functions can't run a browser, so the hosted site parks paid orders
// ("waiting for the operator") and this worker places them through Agent Vault.
// It reads the same Redis as the site, so it needs UPSTASH_REDIS_REST_URL and
// UPSTASH_REDIS_REST_TOKEN in .env, plus the Agent Vault and agent keys.
//
//   npm run worker

const EVERY_MS = 10_000;
if (!process.env.UPSTASH_REDIS_REST_URL && !process.env.KV_REST_API_URL) {
  throw new Error("Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to .env (same values as on Vercel).");
}
if (!process.env.SELF_AGENT_PAY_API_KEY) throw new Error("Add SELF_AGENT_PAY_API_KEY to .env.");

console.log("worker: watching for paid orders");
let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    const waiting = (await listOrders()).filter((o) => o.status === "checking_out" && o.note === "waiting for the operator");
    for (const o of waiting) {
      console.log(`worker: ${o.id} ${o.product.url}`);
      await agentVault.start(o);
      console.log(`worker: ${o.id} done`);
    }
  } catch (e) {
    console.error("worker:", (e as Error).message);
  } finally {
    busy = false;
  }
}
await tick();
setInterval(tick, EVERY_MS);
