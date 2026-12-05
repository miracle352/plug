import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { TOKENS } from "./config.js";

// The buyer side of Plug, shared by scripts/buy.ts and the MCP server:
// create an order for a link, then pay its x402 route from the buyer's wallet.

export type PlugClientOptions = {
  plugUrl: string;
  buyerKey: `0x${string}`;
  agentId?: string;
  maxSpendUsd?: number; // the buyer's own ceiling per order
};

export function plugClient(opts: PlugClientOptions) {
  const base = opts.plugUrl.replace(/\/$/, "");
  const account = privateKeyToAccount(opts.buyerKey);

  async function quote(url: string, currency: string, email: string) {
    const res = await fetch(`${base}/api/orders`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, currency, email, agentId: opts.agentId }),
    });
    const body: any = await res.json();
    if (!res.ok) throw new Error(body.error ?? `order failed: ${res.status}`);
    return body as { order: any; breakdown: { itemUsd: number; feeUsd: number; bufferUsd: number }; pay: string };
  }

  async function order(id: string) {
    const res = await fetch(`${base}/api/orders/${id}`);
    const body: any = await res.json();
    if (!res.ok) throw new Error(body.error ?? `lookup failed: ${res.status}`);
    return body;
  }

  async function pay(id: string) {
    const o = await order(id);
    if (o.status !== "quoted") throw new Error(`order ${id} is ${o.status}`);
    if (opts.maxSpendUsd !== undefined && o.pay.usdEquivalent > opts.maxSpendUsd) {
      throw new Error(`order costs $${o.pay.usdEquivalent}, above this buyer's $${opts.maxSpendUsd} limit`);
    }
    const asset = TOKENS[o.pay.currency as keyof typeof TOKENS].address;
    const client = new x402Client();
    client.setSpendControls({
      allowedAssets: [{ network: "eip155:42220", asset, maxAmountPerPayment: o.pay.amount }],
      maxAmountPerPayment: "$10",
    });
    client.register("eip155:*", new ExactEvmScheme(account, { rpcUrl: "https://forno.celo.org" }));
    const payFetch = wrapFetchWithPayment(fetch, client);

    const path = o.pay.currency === "cNGN" ? `/api/orders/${id}/pay-ngn` : `/api/orders/${id}/pay`;
    const res = await payFetch(`${base}${path}`);
    if (res.status !== 200 || !(res.headers.get("content-type") ?? "").includes("json")) {
      const body: any = await res.json().catch(() => ({}));
      throw new Error(`payment refused (${res.status}): ${body.error ?? "no reason given"}`);
    }
    const header = res.headers.get("PAYMENT-RESPONSE") ?? res.headers.get("X-PAYMENT-RESPONSE");
    const settled = header ? decodePaymentResponseHeader(header) : undefined;
    return { tx: settled?.transaction, payer: account.address, order: await order(id) };
  }

  return { quote, pay, order, address: account.address };
}
