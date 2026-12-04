import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const key = generatePrivateKey();
const { address } = privateKeyToAccount(key);

console.log(`address      ${address}`);
console.log(`private key  ${key}`);
console.log("");
console.log("Put the private key in .env as AGENT_PRIVATE_KEY. It never goes in git.");
console.log("Fund the address at app.faucetdrops.io (CELO: PM2M4C, USDT: QXO4ND).");
