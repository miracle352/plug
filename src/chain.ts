import { codeFromRepo, withAttribution } from "@celo/attribution-tags";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { ATTRIBUTION_CODE, REPO_SLUG, RPC_URL, agentKey } from "./config.js";

export const publicClient = createPublicClient({ chain: celo, transport: http(RPC_URL) });

// Loops House derives the attribution code from the GitHub repo slug.
// A code that doesn't match the repo tags transactions that credit nobody,
// so refuse to build a sending client until the two agree.
export function attributionCode(): string {
  if (!ATTRIBUTION_CODE) {
    throw new Error(
      `ATTRIBUTION_CODE is empty. Enroll on Loops House first. For ${REPO_SLUG} it should be ${codeFromRepo(REPO_SLUG)}.`,
    );
  }
  const expected = codeFromRepo(REPO_SLUG);
  if (ATTRIBUTION_CODE !== expected) {
    throw new Error(`ATTRIBUTION_CODE ${ATTRIBUTION_CODE} does not match ${REPO_SLUG} (expected ${expected}).`);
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
