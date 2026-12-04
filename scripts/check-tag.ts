import { verifyTx } from "@celo/attribution-tags";
import type { Hex } from "viem";
import { attributionCode, publicClient } from "../src/chain.js";

// Confirms a mainnet transaction carries this entry's attribution code.
const hash = process.argv[2] as Hex | undefined;
if (!hash) throw new Error("usage: npm run tag:check <txHash>");

const expected = attributionCode();
const result = await verifyTx({ client: publicClient, hash });

if (!result) {
  console.log("NO TAG on this transaction.");
  process.exit(1);
}
console.log(`codes on tx: ${result.codes.join(", ")}`);
console.log(result.codes.includes(expected) ? `ok, includes ${expected}` : `MISSING ${expected}`);
