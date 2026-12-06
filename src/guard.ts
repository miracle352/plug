import { decodePaymentSignatureHeader } from "@x402/core/http";
import { getAddress, isAddress, type Address } from "viem";
import { publicClient } from "./chain.js";
import { CONTRACTS } from "./config.js";
import { listOrders, type Order } from "./orders.js";

// Checks that run on the signed payment BEFORE it is settled, so a refused
// buyer never has money taken:
//  - an order placed by an agent must be paid from that agent's ERC-8004
//    wallet (or its owner), so "agent 1234" can't be claimed by anyone;
//  - every paying wallet has a rolling 30-day limit, and a wallet's first
//    order is capped lower.

const LIMIT_30D_USD = Number(process.env.PLUG_WALLET_LIMIT_USD ?? 15);
const FIRST_ORDER_MAX_USD = Number(process.env.PLUG_FIRST_ORDER_MAX_USD ?? 5);
const SPENT_STATUSES = new Set(["paid", "converting", "checking_out", "fulfilled", "failed"]);

const registryAbi = [
  { type: "function", name: "ownerOf", stateMutability: "view", inputs: [{ name: "tokenId", type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "getAgentWallet", stateMutability: "view", inputs: [{ name: "agentId", type: "uint256" }], outputs: [{ type: "address" }] },
] as const;

export type Refusal = { status: 403 | 429; error: string };

// The x402 payload differs by transfer method (EIP-3009 authorization or a
// Permit2 witness), but both name the paying address as `from`.
export function payerOf(header: string): Address | null {
  let payload: unknown;
  try {
    payload = decodePaymentSignatureHeader(header);
  } catch {
    return null;
  }
  const stack = [payload];
  while (stack.length) {
    const v = stack.pop();
    if (!v || typeof v !== "object") continue;
    for (const [k, val] of Object.entries(v)) {
      if (k === "from" && typeof val === "string" && isAddress(val)) return getAddress(val);
      if (val && typeof val === "object") stack.push(val);
    }
  }
  return null;
}

export async function agentAddresses(agentId: string): Promise<Address[]> {
  if (!/^\d+$/.test(agentId)) return [];
  const id = BigInt(agentId);
  const read = (functionName: "ownerOf" | "getAgentWallet") =>
    publicClient
      .readContract({ address: CONTRACTS.identityRegistry, abi: registryAbi, functionName, args: [id] })
      .catch(() => null);
  const [owner, wallet] = await Promise.all([read("ownerOf"), read("getAgentWallet")]);
  return [owner, wallet].filter((a): a is Address => !!a && a !== "0x0000000000000000000000000000000000000000");
}

export async function agentExists(agentId: string) {
  return (await agentAddresses(agentId)).length > 0;
}

async function spentBy(payer: Address, since: number) {
  let usd = 0;
  let orders = 0;
  for (const o of await listOrders()) {
    if (o.buyer.payer?.toLowerCase() !== payer.toLowerCase()) continue;
    orders++;
    if (SPENT_STATUSES.has(o.status) && Date.parse(o.createdAt) >= since) usd += o.pay.usdEquivalent;
  }
  return { usd, orders };
}

export async function checkPayment(order: Order, header: string): Promise<{ payer: Address } | Refusal> {
  const payer = payerOf(header);
  if (!payer) return { status: 403, error: "couldn't read the paying wallet from the payment" };
  return checkPayer(order, payer);
}

// The same rules for any way of paying: agent orders come from the agent,
// and per-wallet limits.
export async function checkPayer(order: Order, payer: Address): Promise<{ payer: Address } | Refusal> {
  if (order.buyer.agentId) {
    const allowed = await agentAddresses(order.buyer.agentId);
    if (!allowed.length) return { status: 403, error: `agent ${order.buyer.agentId} is not registered on ERC-8004` };
    if (!allowed.some((a) => a.toLowerCase() === payer.toLowerCase())) {
      return { status: 403, error: `this payment isn't from agent ${order.buyer.agentId}'s wallet or owner` };
    }
  }

  const { usd, orders } = await spentBy(payer, Date.now() - 30 * 24 * 3600 * 1000);
  if (orders === 0 && order.pay.usdEquivalent > FIRST_ORDER_MAX_USD) {
    return { status: 403, error: `a wallet's first order is capped at $${FIRST_ORDER_MAX_USD}` };
  }
  if (usd + order.pay.usdEquivalent > LIMIT_30D_USD) {
    return { status: 429, error: `this wallet has used $${usd.toFixed(2)} of its $${LIMIT_30D_USD} 30-day limit` };
  }
  return { payer };
}
