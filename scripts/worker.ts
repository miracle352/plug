import "dotenv/config";
import { getOrder, listOrders, updateOrder } from "../src/orders.js";

// Agent Vault's public endpoints, unless .env says otherwise.
process.env.SELF_AGENT_PAY_API_URL ||= "https://api.agentvault.io";
process.env.SELF_AGENT_PAY_PROXY_URL ||= "wss://proxy.agentvault.io/v1";
const { agentVault } = await import("../src/agentvault.js");

// Vercel's functions can't run a browser, so the hosted site parks paid orders
// ("waiting for the operator") and this worker places them through Agent Vault.
// It reads the same Redis as the site, so it needs UPSTASH_REDIS_REST_URL and
// UPSTASH_REDIS_REST_TOKEN in .env, plus the Agent Vault and agent keys.
//
//   npm run worker
//   npm run worker -- ord_123   (also retries that order if it failed)

const EVERY_MS = 10_000;
if (!process.env.UPSTASH_REDIS_REST_URL && !process.env.KV_REST_API_URL) {
  throw new Error("Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to .env (same values as on Vercel).");
}
if (!process.env.SELF_AGENT_PAY_API_KEY) throw new Error("Add SELF_AGENT_PAY_API_KEY to .env.");

for (const id of process.argv.slice(2)) {
  const o = await getOrder(id);
  if (!o) console.log(`worker: no order ${id}`);
  else if (o.status === "failed" || o.status === "checking_out" || (o.status === "fulfilled" && process.env.RECHECK === "1")) {
    await updateOrder(id, { status: "checking_out", note: "waiting for the operator" });
    console.log(`worker: ${id} queued again`);
  } else console.log(`worker: ${id} is ${o.status}, leaving it`);
}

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
      const after = await getOrder(o.id);
      console.log(`worker: ${o.id} ${after?.status}${after?.note ? ` (${after.note})` : ""}`);
    }
  } catch (e) {
    // A dropped connection to the database: try again on the next tick.
    console.error("worker:", (e as Error).message, "(will retry)");
  } finally {
    busy = false;
  }
}
await tick();
setInterval(tick, EVERY_MS);
