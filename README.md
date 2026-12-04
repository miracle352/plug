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
