# Plug

Buy from any card-only store with stablecoins on Celo.

You pay Plug over x402. Agent Vault checks out on the real store, typing the card itself, so neither you nor any agent ever sees it. If the store or the card's limit says no, Plug refunds you onchain by itself.

- Live: https://plug-olive.vercel.app
- Try it for ten cents: https://plug-olive.vercel.app/#try (practice store, test card, nothing gets charged)
- A finished order: https://plug-olive.vercel.app/o/ord_4bd7131dac4f
- Agent: ERC-8004 #10240 on Celo, https://8004scan.io/agents/celo/10240
- Attribution tag: `celo_84d15668357b`, on every transaction Plug sends

Built for Celo's Agents Open for Business hackathon (Agent Vault track).

## Why

Most of the web only takes cards. Lots of people hold dollars in a wallet but have no card that works on foreign sites, and AI agents have no card at all. Every other way to let an agent pay a store means handing it someone's card.

Plug turns any store that takes cards into one that takes a wallet. The buyer never had a card in the first place.

## What happened on Celo mainnet

| What | Order | Transactions |
|---|---|---|
| Ibukun (Nigeria, new to crypto) bought a template on Gumroad. The store emailed the download | [ord_93eb5a9572b0](https://plug-olive.vercel.app/o/ord_93eb5a9572b0) | x402 payment [0xfab1a1…359c](https://celoscan.io/tx/0xfab1a1e41059a2fe5a770c3f40d5c3687721ecdc53c4ce88a69ac49ef91e359c) |
| Same Gumroad product, bought by me | [ord_bb09f28f3457](https://plug-olive.vercel.app/o/ord_bb09f28f3457), [ord_2fa6f22a4acd](https://plug-olive.vercel.app/o/ord_2fa6f22a4acd) | [0xacef73…0c6f](https://celoscan.io/tx/0xacef7352bfb145ea6c0271e38376f80a635f7b38455ffbd50c5fb0281edf0c6f), [0x30f80e…f2bf](https://celoscan.io/tx/0x30f80ef33c603f2df9696465853d2bc338978f618699bc2840bdf53e8c56f2bf) |
| A $20 checkout over my $1.50 Agent Vault cap: refused before any card was typed, buyer refunded in full by Plug | [ord_cd2a662dac94](https://plug-olive.vercel.app/o/ord_cd2a662dac94) | paid [0x726127…1bd5](https://celoscan.io/tx/0x7261270e158774d22ffeff562a2566a278861ab551991e9063b1b33345701bd5), refund [0xb14fc4…1c5b](https://celoscan.io/tx/0xb14fc45e16f9b0feda75a4a45772ff1e6286f979bef5c2500815a453951d1c5b) |
| Agent Vault's practice checkout, filled with the test card | [ord_4bd7131dac4f](https://plug-olive.vercel.app/o/ord_4bd7131dac4f) | [0xa6cef4…954b](https://celoscan.io/tx/0xa6cef4a9cde8b8440c7be1e62141d71b0ce09c0c8bf5bcee81fa79a7ede8954b) |
| A checkout Plug couldn't finish (my bug, see below): refunded automatically | [ord_f8f00b56b85c](https://plug-olive.vercel.app/o/ord_f8f00b56b85c) | paid [0xbe9491…7450](https://celoscan.io/tx/0xbe9491bca8e5361638d3d36e8fa49e746d357ab043544ef84f1096c7067f7450), refund [0x9b1266…ec60](https://celoscan.io/tx/0x9b1266f1f4edd2d9441c6fa17cdfed203fe8718cf6a08750f32912d6aa5bec60) |

Every order, newest first, with its transactions: https://plug-olive.vercel.app/#ledger

## Agent Vault track requirements

| Requirement | Where |
|---|---|
| Checks out on a regular website through Agent Vault | gumroad.com, orders above. Code: `gumroadFree` and the platform playbooks in [src/agentvault.ts](src/agentvault.ts) |
| x402 payment through Celo's facilitator | every order above; Plug is an x402 seller ([src/app.ts](src/app.ts)) |
| A spending limit in Agent Vault, and what happens at it | $1.50 per-transaction cap on the agent card. Agent Vault answered `limit_reached` before the card was typed; Plug refunded the buyer ([ord_cd2a662dac94](https://plug-olive.vercel.app/o/ord_cd2a662dac94)) |
| The agent never sees the card or password | Plug only fills Agent Vault tokens (`av_card_1_number_…`). On submit Agent Vault reports `cardNumberInForm: false`; on the practice store the card fields come back `card_fields_verified: true` with the test card |
| ERC-8004 identity | #10240, registration in [public/agent.json](public/agent.json) |

## How an order moves

1. **Quote.** `POST /api/orders` reads the price off the product page (Shopify product JSON, schema.org data, then price meta tags) and adds Plug's fee: 3%, at least $0.05. Free items on pay-what-you-want stores are allowed; the buyer pays only the fee.
2. **Pay.** `GET /api/orders/:id/pay` answers 402 with that exact price. Before it settles, Plug checks the paying wallet: if the order names an ERC-8004 agent, only that agent's wallet or owner can pay, and every wallet has a first-order cap and a 30-day limit.
3. **Check out.** Once Celo's facilitator settles, the order goes to the checkout worker, which opens the store in Agent Vault's browser and fills it with tokens. Agent Vault swaps in the real card, name and address at the last moment.
4. **Settle.** If the store confirms, the order is fulfilled. If Agent Vault or the store refuses before any charge (a limit, a blocked store, a declined card), the buyer gets everything back onchain.

Paying in a local stablecoin (cNGN, wARS, wBRL, wMXN, wCOP) goes through Textile FX: Plug converts only what the order cost and refunds the rest in the buyer's own currency. That path is built ([src/fx.ts](src/fx.ts), [src/settle.ts](src/settle.ts)) but hasn't run on mainnet yet: Textile's makers want at least $1, and every order so far was smaller.

## What I found in Agent Vault

Feedback for Self, noted here for anyone building on it.

1. **Free Gumroad items stop the Gumroad playbook.** It waits for a Stripe card frame, and a $0 checkout has none, so it reports `filled: false` with gateway `unknown`. Plug handles free Gumroad items itself (`gumroadFree`).
2. **`page.networkLog()` can return `undefined`** instead of a list, so code that calls `.find()` on it crashes.
3. **A key set to "fill a test card" doesn't check the agent card's spending limits.** To show the limit, I needed a second key with the test card off.
4. **A live CVV prompt times out quietly** if the owner isn't watching the dashboard. The order just fails.
5. **The SDK can't read page text** (`evaluate` is off by design), so confirming an order means watching for elements or reading `snapshot()`. Worth a line in the docs, since `classifyOutcome` returned `AMBIGUOUS` on both the practice store and Gumroad.

## Honest notes

- **Users.** Two wallets so far: mine, and Ibukun's. Ibukun claimed 0.05 USD₮ from the hackathon faucet; nothing in that wallet came from mine.
- **Confirming Gumroad orders.** On the Gumroad orders above, Plug couldn't read the thank-you page (see finding 5), so I confirmed them from the store's email with `npm run complete`. Plug now reads Gumroad's thank-you page through `snapshot()`.
- **Where checkouts run.** Vercel can't run a browser, so the site queues paid orders and a worker places them. GitHub Actions, woken by each paid order ([.github/workflows/checkout.yml](.github/workflows/checkout.yml)), places practice-store orders around the clock. Real stores show a CAPTCHA to data-centre machines (Gumroad did, and Agent Vault couldn't hand it to me because the page wasn't an authorized destination), so their orders wait for `npm run worker` on my home connection. Plug never tries to get past a CAPTCHA. Several workers can run at once; each claims an order before placing it.
- **Stores' terms.** Some stores forbid automated buying (Booking.com does). Plug should keep a list of stores that allow it and refuse the rest; it doesn't yet.
- **The card.** In this hackathon the card belongs to me, the operator, kept in Agent Vault with low limits. A real version needs a card issuer behind it.

## Use Plug from an agent (MCP)

Three tools: `plug_quote` (price a product link in a stablecoin), `plug_pay` (pay the quote over x402 from the agent's wallet) and `plug_order` (status and every transaction).

```bash
claude mcp add plug \
  -e PLUG_URL=https://plug-olive.vercel.app \
  -e PLUG_BUYER_KEY=0x<agent wallet key> \
  -e PLUG_EMAIL=you@example.com \
  -e PLUG_AGENT_ID=<your ERC-8004 id, optional> \
  -- npx tsx /path/to/plug/src/mcp.ts
```

If `PLUG_AGENT_ID` is set, Plug only accepts the payment from that agent's ERC-8004 wallet or owner.

## Run it yourself

Needs Node 22.

```bash
npm install
cp .env.example .env
npm run wallet:new          # an address and a key; the key goes in .env
npm run agent:register      # ERC-8004, after setting AGENT_URI and ATTRIBUTION_CODE
npm start                   # API and site on :3000
npm run worker              # places paid orders through Agent Vault
npm run buy -- <product url> USDT you@example.com
```

Every transaction goes through one wallet client that appends the ERC-8021 tag ([src/chain.ts](src/chain.ts)).
