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
