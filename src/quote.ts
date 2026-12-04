import { formatUnits } from "viem";
import { TOKENS } from "./config.js";
import { preview } from "./fx.js";

// Currencies a buyer can pay in. These are the assets Celo's x402 facilitator
// settles; the local ones are converted to USD₮ on Textile FX before checkout.
export const PAY_CURRENCIES = ["USDT", "USDC", "cNGN", "wARS", "wBRL", "wMXN", "wCOP"] as const;
export type PayCurrency = (typeof PAY_CURRENCIES)[number];

export const LOCAL: PayCurrency[] = ["cNGN", "wARS", "wBRL", "wMXN", "wCOP"];

export const FEE_RATE = Number(process.env.PLUG_FEE_RATE ?? 0.03); // Plug's fee
export const MIN_FEE_USD = 0.05;
export const FX_BUFFER = Number(process.env.PLUG_FX_BUFFER ?? 0.03); // covers FX moves; unused part is refunded
export const MAX_ORDER_USD = Number(process.env.PLUG_MAX_ORDER_USD ?? 5);
export const MIN_LOCAL_ORDER_USD = 1; // Textile won't quote below about $1

export type Quote = {
  currency: PayCurrency;
  amount: bigint; // atomic units of the pay currency
  display: string;
  usdEquivalent: number; // what the buyer pays, in USD
  breakdown: { itemUsd: number; feeUsd: number; bufferUsd: number };
};

function roundUp(x: number, step = 0.01) {
  return Math.ceil(x / step - 1e-9) * step;
}

export async function quote(itemUsd: number, currency: PayCurrency): Promise<Quote> {
  if (itemUsd > MAX_ORDER_USD) {
    throw new Error(`Plug caps orders at $${MAX_ORDER_USD} for now. This item is $${itemUsd.toFixed(2)}.`);
  }
  const feeUsd = roundUp(Math.max(itemUsd * FEE_RATE, MIN_FEE_USD));
  const isLocal = LOCAL.includes(currency);
  const bufferUsd = isLocal ? roundUp(itemUsd * FX_BUFFER) : 0;
  const usd = roundUp(itemUsd + feeUsd + bufferUsd);

  if (!isLocal) {
    const amount = BigInt(Math.round(usd * 1e6)); // USDT and USDC are 6 decimals
    return { currency, amount, display: `${usd.toFixed(2)} ${currency}`, usdEquivalent: usd, breakdown: { itemUsd, feeUsd, bufferUsd } };
  }

  if (usd < MIN_LOCAL_ORDER_USD) {
    throw new Error(`Orders paid in ${currency} need to come to at least $${MIN_LOCAL_ORDER_USD}. Pay in USD₮ instead, or pick a pricier item.`);
  }
  // How much of the local stablecoin buys `usd` worth of USD₮ on Textile right now.
  const p = await preview(currency, "USDT", { buyAmount: BigInt(Math.round(usd * 1e6)) });
  const t = TOKENS[currency];
  const amount = p.takerPays;
  const shown = Number(formatUnits(amount, t.decimals));
  return {
    currency,
    amount,
    display: `${shown.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`,
    usdEquivalent: usd,
    breakdown: { itemUsd, feeUsd, bufferUsd },
  };
}
