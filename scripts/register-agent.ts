import { parseEventLogs } from "viem";
import { agentWallet, publicClient } from "../src/chain.js";
import { AGENT_URI, CONTRACTS } from "../src/config.js";

// Registers the agent wallet on the ERC-8004 Identity Registry (Celo mainnet).
// The sending address owns the identity and becomes the published agent wallet,
// so run this with the key you intend to keep.

const abi = [
  {
    type: "function",
    name: "register",
    stateMutability: "nonpayable",
    inputs: [{ name: "agentURI", type: "string" }],
    outputs: [{ name: "agentId", type: "uint256" }],
  },
  {
    type: "event",
    name: "Registered",
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "agentURI", type: "string", indexed: false },
      { name: "owner", type: "address", indexed: true },
    ],
  },
] as const;

if (!AGENT_URI.startsWith("https://")) {
  throw new Error("Set AGENT_URI to the public HTTPS URL of public/agent.json first.");
}

const wallet = agentWallet();
const { request } = await publicClient.simulateContract({
  account: wallet.account,
  address: CONTRACTS.identityRegistry,
  abi,
  functionName: "register",
  args: [AGENT_URI],
});

const hash = await wallet.writeContract(request);
console.log(`sent ${hash}`);

const receipt = await publicClient.waitForTransactionReceipt({ hash });
const [registered] = parseEventLogs({ abi, eventName: "Registered", logs: receipt.logs });
if (!registered) throw new Error("No Registered event in the receipt.");

console.log(`agentId ${registered.args.agentId}`);
console.log("");
console.log(`1. Put AGENT_ID=${registered.args.agentId} in .env`);
console.log(`2. Add it to public/agent.json under "registrations" and push`);
console.log(`3. Run: npm run tag:check ${hash}`);
