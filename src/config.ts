import "dotenv/config";
import { getAddress, type Address, type Hex } from "viem";

function env(name: string, fallback = ""): string {
  return (process.env[name] ?? fallback).trim();
}

export const REPO_SLUG = env("REPO_SLUG", "miracle352/plug");
export const ATTRIBUTION_CODE = env("ATTRIBUTION_CODE");
export const RPC_URL = env("CELO_RPC_URL", "https://forno.celo.org");
export const AGENT_URI = env("AGENT_URI");
export const AGENT_ID = env("AGENT_ID");

export function agentKey(): Hex {
  const k = env("AGENT_PRIVATE_KEY");
  if (!/^0x[0-9a-fA-F]{64}$/.test(k)) {
    throw new Error("AGENT_PRIVATE_KEY is missing or malformed. Run `npm run wallet:new`.");
  }
  return k as Hex;
}

// Celo mainnet token addresses, from the hackathon brief and the x402 facilitator table.
export const TOKENS = {
  USDT: { address: getAddress("0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e"), decimals: 6 },
  USDC: { address: getAddress("0xcebA9300f2b948710d2653dD7B07f33A8B32118C"), decimals: 6 },
  cNGN: { address: getAddress("0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f"), decimals: 6 },
  IDRX: { address: getAddress("0x18Bc5bcC660cf2B9cE3cd51a404aFe1a0cBD3C22"), decimals: 2 },
  wARS: { address: getAddress("0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D"), decimals: 18 },
  wBRL: { address: getAddress("0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0"), decimals: 18 },
  wMXN: { address: getAddress("0x337E7456B420bD3481e7FA61fA9850343d610d34"), decimals: 18 },
  wCOP: { address: getAddress("0x8a1D45e102e886510e891d2Ec656a708991e2D76"), decimals: 18 },
} as const satisfies Record<string, { address: Address; decimals: number }>;

export type TokenSymbol = keyof typeof TOKENS;

export const CONTRACTS = {
  identityRegistry: getAddress("0x8004A169FB4a3325136EB29fA0ceB6D2e539a432"),
  reputationRegistry: getAddress("0x8004BAa17C55a88189AE136b182e5fdA19dE9b63"),
  textileReactor: getAddress("0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3"),
  permit2: getAddress("0x000000000022D473030F116dDEE9F6B43aC78BA3"),
} as const;
