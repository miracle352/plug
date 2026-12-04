import { erc20Abi, formatUnits, type Address } from "viem";
import { publicClient, agentAddress } from "../src/chain.js";
import { TOKENS } from "../src/config.js";

const who = (process.argv[2] as Address | undefined) ?? agentAddress();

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
