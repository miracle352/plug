import { erc20Abi, formatUnits, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { publicClient, agentAddress } from "../src/chain.js";
import { TOKENS } from "../src/config.js";

// npm run wallet:balance            -> agent wallet
// npm run wallet:balance buyer      -> the test buyer (BUYER_PRIVATE_KEY)
// npm run wallet:balance 0xabc...   -> any address
const arg = process.argv[2];
const who: Address =
  arg === "buyer"
    ? privateKeyToAccount(process.env.BUYER_PRIVATE_KEY as Hex).address
    : ((arg as Address | undefined) ?? agentAddress());

const celo = await publicClient.getBalance({ address: who });
console.log(`${who}`);
console.log(`  CELO  ${formatUnits(celo, 18)}`);

for (const [symbol, t] of Object.entries(TOKENS)) {
  const bal = await publicClient.readContract({
    address: t.address,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [who],
  });
  if (bal > 0n) console.log(`  ${symbol.padEnd(5)} ${formatUnits(bal, t.decimals)}`);
}
