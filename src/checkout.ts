import { updateOrder, type Order } from "./orders.js";

// Placing the order on the real store. The Agent Vault driver plugs in here;
// until the card is added, "manual" mode parks paid orders for the operator
// to complete or refuse through the admin endpoints, so the rest of the flow
// (pricing, x402, Textile, refunds) runs end to end.

export type CheckoutDriver = {
  name: string;
  start(order: Order): Promise<void>;
};

const manual: CheckoutDriver = {
  name: "manual",
  async start(order) {
    updateOrder(order.id, { status: "checking_out", note: "waiting for the operator" });
    console.log(`[checkout] ${order.id} paid, waiting for the operator: ${order.product.url}`);
  },
};

export function driver(): CheckoutDriver {
  const mode = process.env.CHECKOUT_MODE ?? "manual";
  if (mode === "manual") return manual;
  throw new Error(`unknown CHECKOUT_MODE ${mode}`);
}
