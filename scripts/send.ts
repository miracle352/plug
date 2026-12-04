import { erc20Abi, getAddress, parseEther, parseUnits } from "viem";
import { agentWallet, publicClient } from "../src/chain.js";
import { TOKENS, type TokenSymbol } from "../src/config.js";

// Moves CELO or a token out of the agent wallet (tagged like every other tx).
//   npm run send -- <to> <amount> [USDT|CELO|cNGN|...]
const [to, amount, symbol = "USDT"] = process.argv.slice(2);
if (!to || !amount) throw new Error("usage: npm run send -- <to address> <amount> [token]");

const wallet = agentWallet();
let hash: `0x${string}`;

if (symbol.toUpperCase() === "CELO") {
  hash = await wallet.sendTransaction({ to: getAddress(to), value: parseEther(amount) });
} else {
  const token = TOKENS[symbol as TokenSymbol];
  if (!token) throw new Error(`unknown token ${symbol}`);
  hash = await wallet.writeContract({
    address: token.address,
    abi: erc20Abi,
    functionName: "transfer",
    args: [getAddress(to), parseUnits(amount, token.decimals)],
  });
}
await publicClient.waitForTransactionReceipt({ hash });
console.log(`sent ${amount} ${symbol} to ${to}\ntx ${hash}`);
