import crypto from "node:crypto";
import { erc20Abi, toHex, type Address, type Hex } from "viem";
import { agentWallet, publicClient } from "./chain.js";
import { TOKENS, type TokenSymbol } from "./config.js";

// Textile FX v2 RFQ. Preview is free and keyless; a firm quote is bound to our
// agent wallet and needs a TakerControl signature about once every 12 hours.

const API = "https://api.textilecredit.com/v2";
const CHAIN_ID = 42220;

type Side = { sellAmount: bigint } | { buyAmount: bigint };

export type Preview = {
  sellAmount: bigint;
  buyAmount: bigint;
  feeAmount: bigint;
  takerPays: bigint;
};

function body(sell: TokenSymbol, buy: TokenSymbol, side: Side) {
  return {
    chainId: CHAIN_ID,
    sellToken: TOKENS[sell].address,
    buyToken: TOKENS[buy].address,
    ...("sellAmount" in side
      ? { sellAmount: side.sellAmount.toString() }
      : { buyAmount: side.buyAmount.toString() }),
  };
}

export async function preview(sell: TokenSymbol, buy: TokenSymbol, side: Side): Promise<Preview> {
  const res = await fetch(`${API}/rfq/preview`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body(sell, buy, side)),
    signal: AbortSignal.timeout(20_000),
  });
  const json: any = await res.json();
  const d = json?.data;
  if (!res.ok || d?.status !== "preview") {
    throw new Error(`no Textile price for ${sell}->${buy}: ${d?.status ?? res.status} ${d?.noQuoteReason ?? json?.error?.code ?? ""}`);
  }
  return {
    sellAmount: BigInt(d.sellAmount),
    buyAmount: BigInt(d.buyAmount),
    feeAmount: BigInt(d.feeAmount),
    takerPays: BigInt(d.takerPays ?? d.sellAmount),
  };
}

async function takerProof() {
  const wallet = agentWallet();
  const nonce = toHex(crypto.randomBytes(32));
  const issuedAt = Date.now();
  const signature = await wallet.account.signTypedData({
    domain: { name: "Textile Taker Control", version: "1", chainId: CHAIN_ID },
    types: {
      TakerControl: [
        { name: "taker", type: "address" },
        { name: "chainId", type: "uint256" },
        { name: "nonce", type: "bytes32" },
        { name: "issuedAt", type: "uint256" },
      ],
    },
    primaryType: "TakerControl",
    message: { taker: wallet.account.address, chainId: BigInt(CHAIN_ID), nonce, issuedAt: BigInt(issuedAt) },
  });
  return { nonce, issuedAt, signature };
}

export type Swap = {
  rfqId: string;
  txHash: Hex;
  sold: bigint;
  bought: bigint;
};

// Swaps from the agent wallet, either selling an exact amount ({ sellAmount })
// or buying an exact amount ({ buyAmount }). Both the approval and the swap go
// out through the tagged client.
export async function swap(sell: TokenSymbol, buy: TokenSymbol, side: Side): Promise<Swap> {
  const wallet = agentWallet();
  const taker = wallet.account.address;
  const req = { ...body(sell, buy, side), taker };

  const send = (extra: object = {}) =>
    fetch(`${API}/rfq/request`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...req, ...extra }),
      signal: AbortSignal.timeout(75_000),
    });

  let res = await send();
  if (res.status === 401) {
    const err: any = await res.clone().json();
    if (err?.error?.details?.reason === "proof_of_control_required") {
      res = await send({ takerProof: await takerProof() });
    }
  }
  const json: any = await res.json();
  const d = json?.data;
  if (!res.ok || d?.status !== "quoted") {
    throw new Error(`Textile firm quote failed: ${d?.status ?? res.status} ${d?.noQuoteReason ?? json?.error?.code ?? ""}`);
  }

  const q = d.quote;
  const reactor = q.reactor as Address;
  const takerPays = BigInt(q.takerPays);
  const expiresAt = Date.parse(q.expiresAt);

  const allowance = await publicClient.readContract({
    address: TOKENS[sell].address,
    abi: erc20Abi,
    functionName: "allowance",
    args: [taker, reactor],
  });
  if (allowance < takerPays) {
    const approveHash = await wallet.writeContract({
      address: TOKENS[sell].address,
      abi: erc20Abi,
      functionName: "approve",
      args: [reactor, takerPays],
    });
    await publicClient.waitForTransactionReceipt({ hash: approveHash });
  }

  if (Date.now() > expiresAt - 2_000) {
    throw new Error("Textile quote expired before the swap could be sent; request a new one.");
  }

  const txHash = await wallet.sendTransaction({
    to: d.transactions.swap.to as Address,
    data: d.transactions.swap.data as Hex,
    value: 0n,
  });

  // Reporting is a courtesy; settlement is reconciled on chain either way.
  fetch(`${API}/rfq/${d.rfqId}/submit`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Rfq-Claim": d.claimToken },
    body: JSON.stringify({ txHash }),
  }).catch(() => {});

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") throw new Error(`Textile swap reverted: ${txHash}`);

  return { rfqId: d.rfqId, txHash, sold: takerPays, bought: BigInt(q.buyAmount) };
}
