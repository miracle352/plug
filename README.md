# Plug

Pay any card-only website over x402 on Celo, in USD₮ or your own local stablecoin.

Most of the web takes cards and nothing else. A lot of people's cards don't work abroad, and AI agents don't have cards at all. Plug takes an x402 payment (USD₮, cNGN, wARS, wBRL, wMXN, wCOP or IDRX), converts it on Textile FX where needed, and checks out on the real store through Agent Vault. Nobody calling Plug ever sees the card.

Built for Celo's Agents Open for Business hackathon. Work in progress.

## Setup

Needs Node 22.

```bash
npm install
cp .env.example .env
npm run wallet:new        # prints an address and a key; key goes in .env
npm run wallet:balance
```

Fund the agent wallet with a little CELO for gas.

## Register the agent (ERC-8004)

1. Push `public/agent.json` and set `AGENT_URI` to its raw GitHub URL.
2. Set `ATTRIBUTION_CODE` to the code from Loops House.
3. `npm run agent:register`
4. `npm run tag:check <txHash>` to confirm the tag landed.

Every transaction goes through one wallet client that appends the ERC-8021 attribution tag, and it refuses to send if the code doesn't match this repo.

## Use Plug from an agent (MCP)

Plug ships an MCP server with three tools: `plug_quote` (price a product link in a stablecoin), `plug_pay` (pay the quote over x402 from the agent's wallet) and `plug_order` (status and every tx hash).

Claude Code:

```bash
claude mcp add plug \
  -e PLUG_URL=https://<plug host> \
  -e PLUG_BUYER_KEY=0x<agent wallet key> \
  -e PLUG_EMAIL=you@example.com \
  -e PLUG_AGENT_ID=<your ERC-8004 id, optional> \
  -- npx tsx /path/to/plug/src/mcp.ts
```

If `PLUG_AGENT_ID` is set, Plug only accepts the payment from that agent's ERC-8004 wallet or owner.

## How an order moves

1. `POST /orders` reads the price off the product page (Shopify product JSON, then schema.org data, then price meta tags) and quotes it in the buyer's currency. Local currencies are priced with a live Textile FX quote.
2. `GET /orders/:id/pay` answers 402 with that exact price. Before the payment settles, Plug checks the paying wallet: agent identity on ERC-8004 if the order names one, a first-order cap, and a rolling 30-day limit per wallet.
3. Once Celo's facilitator settles, Agent Vault checks out on the store with the operator's card. Plug never sees the card; it only fills mock tokens.
4. Plug converts on Textile only what the order actually cost and refunds the rest to the buyer in their own currency. If the store refuses, the buyer gets everything back.
