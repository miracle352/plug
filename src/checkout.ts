import { updateOrder, type Order } from "./orders.js";

// Placing the order on the real store. "agentvault" drives the store through
// Agent Vault's proxy; "manual" parks paid orders for the operator to complete
// or refuse through the admin endpoints.

export type CheckoutDriver = {
  name: string;
  start(order: Order): Promise<void>;
};

const manual: CheckoutDriver = {
  name: "manual",
  async start(order) {
    await updateOrder(order.id, { status: "checking_out", note: "waiting for the operator" });
    console.log(`[checkout] ${order.id} paid, waiting for the operator: ${order.product.url}`);
    await wakeGithubWorker(order.id);
  },
};

export async function driver(): Promise<CheckoutDriver> {
  // Vercel can't run a browser, so the hosted site always queues orders for
  // the checkout worker (npm run worker), whatever CHECKOUT_MODE says.
  const mode = process.env.VERCEL ? "manual" : (process.env.CHECKOUT_MODE ?? "manual");
  if (mode === "manual") return manual;
  if (mode === "agentvault") return (await import("./agentvault.js")).agentVault;
  throw new Error(`unknown CHECKOUT_MODE ${mode}`);
}

// Starts the checkout workflow on GitHub Actions right away instead of waiting
// for its schedule. Needs GITHUB_DISPATCH_TOKEN (a fine-grained token with
// Contents: read and write on the repo) and GITHUB_REPO ("owner/name").
async function wakeGithubWorker(id: string) {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const repo = process.env.GITHUB_REPO;
  if (!token || !repo) return;
  const res = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "plug" },
    body: JSON.stringify({ event_type: "order-paid", client_payload: { id } }),
  }).catch((e) => ({ ok: false, status: String(e) }) as any);
  if (!res.ok) console.log(`[checkout] couldn't wake the GitHub worker: ${res.status}`);
}
