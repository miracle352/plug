import { codeFromRepo, verifyTx } from "@celo/attribution-tags";
import type { Hex } from "viem";
import { publicClient } from "../src/chain.js";
import { REPO_SLUG } from "../src/config.js";

// Confirms a mainnet transaction carries this repo's attribution code.
const hash = process.argv[2] as Hex | undefined;
if (!hash) throw new Error("usage: npm run tag:check <txHash>");

const result = await verifyTx({ client: publicClient, hash });
const expected = codeFromRepo(REPO_SLUG);

if (!result) {
  console.log("NO TAG on this transaction.");
  process.exit(1);
}
console.log(`codes on tx: ${result.codes.join(", ")}`);
console.log(result.codes.includes(expected) ? `ok, includes ${expected}` : `MISSING ${expected}`);
