import "dotenv/config";

// Tells you whether X402_API_KEY is accepted by the mainnet facilitator.
// It sends an empty settle request: a bad key is refused before the body is
// read, a good key gets a validation error about the empty body instead.

const key = (process.env.X402_API_KEY ?? "").trim();
if (!key) {
  console.log("X402_API_KEY is empty in .env");
  process.exit(1);
}

const res = await fetch("https://api.x402.celo.org/settle", {
  method: "POST",
  headers: { "content-type": "application/json", "X-API-Key": key },
  body: JSON.stringify({ x402Version: 2, paymentPayload: {}, paymentRequirements: {} }),
});
const text = await res.text();

if (res.status === 401) {
  console.log(`key refused: ${text}`);
  console.log("Copy the key again from x402.celo.org (it starts with x402_), or rotate it there.");
  process.exit(1);
}
console.log(`key accepted (facilitator answered ${res.status} to an empty request, as expected)`);
console.log("If payments still fail with 402, the key has no mainnet credits: it was created");
console.log("without 'Sign in with GitHub'. Check the balance on the x402.celo.org dashboard.");
