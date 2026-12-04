import { erc20Abi, getAddress, parseUnits } from "viem";
import { agentWallet, publicClient } from "../src/chain.js";
import { TOKENS, type TokenSymbol } from "../src/config.js";

// Moves a token out of the agent wallet (tagged like every other tx).
//   npm run send -- <to> <amount> [token]
const [to, amount, symbol = "USDT"] = process.argv.slice(2);
if (!to || !amount) throw new Error("usage: npm run send -- <to address> <amount> [token]");

const token = TOKENS[symbol as TokenSymbol];
if (!token) throw new Error(`unknown token ${symbol}`);

const hash = await agentWallet().writeContract({
  address: token.address,
  abi: erc20Abi,
  functionName: "transfer",
  args: [getAddress(to), parseUnits(amount, token.decimals)],
});
await publicClient.waitForTransactionReceipt({ hash });
console.log(`sent ${amount} ${symbol} to ${to}\ntx ${hash}`);
