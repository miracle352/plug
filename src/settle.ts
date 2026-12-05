import { erc20Abi, formatUnits, type Address } from "viem";
import { agentWallet, publicClient } from "./chain.js";
import { TOKENS } from "./config.js";
import { swap } from "./fx.js";
import { getOrder, updateOrder, type Order } from "./orders.js";
import { FEE_RATE, LOCAL, MIN_FEE_USD } from "./quote.js";

// Money movements after the store has answered.
//
// The buyer's payment sits in the agent wallet in whatever they paid with.
// Only what the order actually cost (store charge + Plug fee) is converted to
// USD₮ on Textile; the rest goes straight back to the buyer in their own
// currency. If the store refused the order, all of it goes back.

const DUST_USD = 0.01;

async function transfer(order: Order, to: Address, amount: bigint, label: string) {
  const wallet = agentWallet();
  const token = TOKENS[order.pay.currency];
  const hash = await wallet.writeContract({
    address: token.address,
    abi: erc20Abi,
    functionName: "transfer",
    args: [to, amount],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  await updateOrder(order.id, { addTx: { label, hash } });
  return hash;
}

function costUsd(chargedUsd: number) {
  const fee = Math.max(chargedUsd * FEE_RATE, MIN_FEE_USD);
  return Math.ceil((chargedUsd + fee) * 100) / 100;
}

export async function settleFulfilled(id: string, chargedUsd: number, confirmation: string) {
  let order = (await getOrder(id))!;
  const payer = order.buyer.payer as Address;
  const paid = BigInt(order.pay.amount);
  const cost = costUsd(chargedUsd);
  let spent: bigint;

  if (LOCAL.includes(order.pay.currency)) {
    await updateOrder(id, { status: "converting", chargedUsd, confirmation });
    // Buy exactly the USD₮ this order cost, paying in the buyer's currency.
    const s = await swap(order.pay.currency, "USDT", { buyAmount: BigInt(Math.round(cost * 1e6)) });
    await updateOrder(id, { addTx: { label: `Textile FX: ${order.pay.currency} -> USDT`, hash: s.txHash } });
    spent = s.sold;
  } else {
    spent = BigInt(Math.round(cost * 1e6));
  }

  order = (await getOrder(id))!;
  const left = paid > spent ? paid - spent : 0n;
  const leftUsd = order.pay.usdEquivalent * Number(left) / Number(paid);
  if (left > 0n && leftUsd >= DUST_USD) {
    const hash = await transfer(order, payer, left, `refund of unused buffer to buyer`);
    await updateOrder(id, { refund: { amount: left.toString(), hash } });
  }
  return updateOrder(id, { status: "fulfilled", chargedUsd, confirmation, note: undefined });
}

export async function settleRefused(id: string, reason: string) {
  const order = (await getOrder(id))!;
  const hash = await transfer(order, order.buyer.payer as Address, BigInt(order.pay.amount), "full refund to buyer");
  return updateOrder(id, { status: "refunded", note: reason, refund: { amount: order.pay.amount, hash } });
}

export function describe(order: Order) {
  const t = TOKENS[order.pay.currency];
  return `${formatUnits(BigInt(order.pay.amount), t.decimals)} ${order.pay.currency}`;
}
