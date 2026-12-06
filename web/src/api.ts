import { ExactEvmScheme, type ClientEvmSigner } from "@x402/evm";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { toDataSuffix } from "@celo/attribution-tags";
import { createPublicClient, encodeFunctionData, erc20Abi, http, type WalletClient } from "viem";
import { celo } from "viem/chains";

// Talking to the Plug API, and paying an order over x402 from the visitor's
// own wallet. The wallet signs one typed-data authorization; Celo's
// facilitator settles it; no gas is needed from the buyer.

export const CURRENCIES = [
  { code: "USDT", label: "USD₮", decimals: 6 },
  { code: "cNGN", label: "cNGN", decimals: 6 },
  { code: "wARS", label: "wARS", decimals: 18 },
  { code: "wBRL", label: "wBRL", decimals: 18 },
  { code: "wMXN", label: "wMXN", decimals: 18 },
  { code: "wCOP", label: "wCOP", decimals: 18 },
  { code: "USDC", label: "USDC", decimals: 6 },
] as const;
export type CurrencyCode = (typeof CURRENCIES)[number]["code"];

const TOKEN: Record<CurrencyCode, `0x${string}`> = {
  USDT: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e",
  USDC: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C",
  cNGN: "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f",
  wARS: "0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D",
  wBRL: "0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0",
  wMXN: "0x337E7456B420bD3481e7FA61fA9850343d610d34",
  wCOP: "0x8a1D45e102e886510e891d2Ec656a708991e2D76",
};

export type Order = {
  id: string;
  status: "quoted" | "paid" | "converting" | "checking_out" | "fulfilled" | "refunded" | "failed";
  createdAt: string;
  updatedAt: string;
  product: { url: string; title: string; priceUsd: number };
  pay: { currency: CurrencyCode; amount: string; display: string; usdEquivalent: number };
  expiresAt: string;
  txs: { label: string; hash: string }[];
  chargedUsd?: number;
  refund?: { amount: string; hash: string };
  note?: string;
  confirmation?: string;
  times?: Partial<Record<Order["status"], string>>;
};

export const PRACTICE_URL = "https://app.agentvault.io/demo-checkout";
// A finished order anyone can open to see the whole path.
export const SAMPLE_ORDER = "ord_4bd7131dac4f";

export type Quote = { order: Order; breakdown: { itemUsd: number; feeUsd: number; bufferUsd: number }; pay: string };

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as any).error ?? `Plug answered ${res.status}.`);
  return body as T;
}

export const getRates = () =>
  fetch("/api/rates").then((r) => json<{ asOf: string; rates: Partial<Record<CurrencyCode, number>> }>(r));

export const getLedger = () =>
  fetch("/api/ledger").then((r) =>
    json<
      {
        id: string;
        at: string;
        status: Order["status"];
        item: string;
        store: string;
        paid: string;
        byAgent: boolean;
        buyer: string | null;
        practice: boolean;
        seconds: number | null;
        txs: { label: string; hash: string }[];
      }[]
    >(r),
  );

export const getOrder = (id: string) => fetch(`/api/orders/${id}`).then((r) => json<Order>(r));

export const createQuote = (url: string, currency: CurrencyCode, email?: string) =>
  fetch("/api/orders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url, currency, email }),
  }).then((r) => json<Quote>(r));

const reader = createPublicClient({ chain: celo, transport: http() });

// How much USD₮ and USDC a wallet holds, in dollars.
export async function dollarBalances(address: `0x${string}`) {
  const [usdt, usdc] = await Promise.all(
    (["USDT", "USDC"] as const).map((c) =>
      reader.readContract({ address: TOKEN[c], abi: erc20Abi, functionName: "balanceOf", args: [address] }).catch(() => 0n),
    ),
  );
  return { USDT: Number(usdt) / 1e6, USDC: Number(usdc) / 1e6 };
}

export async function payOrder(q: Quote, wallet: WalletClient) {
  const account = wallet.account!;
  const signer: ClientEvmSigner = {
    address: account.address,
    signTypedData: (m) => wallet.signTypedData({ account, ...(m as any) }),
    readContract: (args: any) => reader.readContract(args),
  } as ClientEvmSigner;

  const client = new x402Client();
  client.setSpendControls({
    allowedAssets: [{ network: "eip155:42220", asset: TOKEN[q.order.pay.currency], maxAmountPerPayment: q.order.pay.amount }],
    maxAmountPerPayment: "$10",
  });
  client.register("eip155:*", new ExactEvmScheme(signer));
  const payFetch = wrapFetchWithPayment(fetch, client);
  const res = await payFetch(q.pay);
  return json<{ ok: boolean; order: Order }>(res);
}

// Fallback for wallets that can't sign an x402 authorization (eth_signTypedData):
// one plain token transfer to Plug, tagged with this project's attribution
// code, then Plug checks it onchain.
let health: Promise<{ payTo: `0x${string}`; attribution: string }> | null = null;
const getHealth = () => (health ??= fetch("/api/health").then((r) => r.json()));

export async function payByTransfer(q: Quote, wallet: WalletClient) {
  const { payTo, attribution } = await getHealth();
  const call = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [payTo, BigInt(q.order.pay.amount)] });
  const suffix = attribution ? toDataSuffix(attribution).slice(2) : "";
  const hash = await wallet.sendTransaction({
    account: wallet.account!,
    chain: celo,
    to: TOKEN[q.order.pay.currency],
    data: `${call}${suffix}` as `0x${string}`,
  });
  const res = await fetch(`/api/orders/${q.order.id}/pay-tx`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ hash }),
  });
  return json<{ ok: boolean; order: Order }>(res);
}

const cantSign = (e: any) =>
  /not supported|unsupported|method not found|does not exist|-32601|4200|signTypedData/i.test(String(e?.shortMessage ?? e?.message ?? e) + String(e?.code ?? ""));

// x402 first; a plain transfer only when the wallet can't sign the authorization.
export async function pay(q: Quote, wallet: WalletClient) {
  try {
    return await payOrder(q, wallet);
  } catch (e) {
    if (cantSign(e)) return payByTransfer(q, wallet);
    throw e;
  }
}

export const explorerTx = (hash: string) => `https://celoscan.io/tx/${hash}`;
