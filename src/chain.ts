import { withAttribution } from "@celo/attribution-tags";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { ATTRIBUTION_CODE, RPC_URL, agentKey } from "./config.js";

export const publicClient = createPublicClient({ chain: celo, transport: http(RPC_URL) });

// The code Loops House issued for this entry. Transactions without it are never
// credited, so no sending client exists until it is set.
export function attributionCode(): string {
  if (!/^celo_[0-9a-f]{12}$/.test(ATTRIBUTION_CODE)) {
    throw new Error("ATTRIBUTION_CODE is missing or malformed. Copy it from your Loops House entry.");
  }
  return ATTRIBUTION_CODE;
}

// The only way this codebase gets a client that can send. Every
// sendTransaction / writeContract through it carries the tag.
export function agentWallet() {
  const account = privateKeyToAccount(agentKey());
  return createWalletClient({ account, chain: celo, transport: http(RPC_URL) }).extend(
    withAttribution(attributionCode()),
  );
}

export function agentAddress() {
  return privateKeyToAccount(agentKey()).address;
}
