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
//   npm run worker -- --once    (one pass, then exit: how GitHub Actions runs it)

const EVERY_MS = 10_000;
// On GitHub before the repo's secrets are set: nothing to do, not an error.
if (process.argv.includes("--once") && (!process.env.UPSTASH_REDIS_REST_URL || !process.env.SELF_AGENT_PAY_API_KEY || !process.env.AGENT_PRIVATE_KEY)) {
  console.log("worker: secrets not set yet, skipping");
  process.exit(0);
}
if (!process.env.UPSTASH_REDIS_REST_URL && !process.env.KV_REST_API_URL) {
  throw new Error("Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to .env (same values as on Vercel).");
}
if (!process.env.SELF_AGENT_PAY_API_KEY) throw new Error("Add SELF_AGENT_PAY_API_KEY to .env.");

const args = process.argv.slice(2);
const once = args.includes("--once");
const ids = args.filter((a) => a.startsWith("ord_"));
// Several workers can run at once (your laptop, GitHub Actions). Each claims an
// order before placing it and backs off if another got there first.
const me = `${process.env.GITHUB_ACTIONS ? "github" : "local"}-${process.pid}-${Math.random().toString(36).slice(2, 6)}`;
async function claim(id: string) {
  await updateOrder(id, { note: `claimed by ${me}` });
  await new Promise((r) => setTimeout(r, 1500));
  return (await getOrder(id))?.note === `claimed by ${me}`;
}

for (const id of ids) {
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
    // WORKER_ONLY=practice: a worker in a data centre (GitHub Actions) gets
    // CAPTCHAs on real stores, so it takes only Agent Vault's practice store
    // and leaves the rest queued for a worker on a home connection.
    const onlyPractice = process.env.WORKER_ONLY === "practice";
    const waiting = (await listOrders()).filter(
      (o) =>
        o.status === "checking_out" &&
        o.note === "waiting for the operator" &&
        (!onlyPractice || o.product.url.includes("agentvault.io/demo-checkout")),
    );
    for (const o of waiting) {
      if (!(await claim(o.id))) {
        console.log(`worker: ${o.id} taken by another worker`);
        continue;
      }
      console.log(`worker: ${o.id} ${o.product.url}`);
      await agentVault.start((await getOrder(o.id))!);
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
if (once) process.exit(0);
setInterval(tick, EVERY_MS);
