#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { plugClient } from "./client.js";
import { PAY_CURRENCIES } from "./quote.js";

// Plug as tools for any MCP agent (Claude Code, Cursor, ...). The agent quotes
// a link, shows the price to its user, then pays from its own wallet over x402.
//
// Env: PLUG_URL, PLUG_BUYER_KEY (the agent's wallet), PLUG_EMAIL (where receipts
// go), optional PLUG_AGENT_ID (its ERC-8004 id) and PLUG_MAX_SPEND_USD.

const key = process.env.PLUG_BUYER_KEY as `0x${string}` | undefined;
if (!key) {
  console.error("Set PLUG_BUYER_KEY to the private key of the wallet this agent pays from.");
  process.exit(1);
}

const plug = plugClient({
  plugUrl: process.env.PLUG_URL ?? "http://localhost:3000",
  buyerKey: key,
  agentId: process.env.PLUG_AGENT_ID || undefined,
  maxSpendUsd: process.env.PLUG_MAX_SPEND_USD ? Number(process.env.PLUG_MAX_SPEND_USD) : 5,
});

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });

const server = new McpServer({ name: "plug", version: "0.1.0" });

server.registerTool(
  "plug_quote",
  {
    description:
      "Price a product page on a card-only store (Shopify, Stripe payment links, Gumroad, WooCommerce) in a stablecoin on Celo. Creates an order that holds the price for 10 minutes. Show the user the price before calling plug_pay.",
    inputSchema: {
      url: z.string().url().describe("The product page URL"),
      currency: z.enum(PAY_CURRENCIES).default("USDT").describe("What to pay in"),
      email: z.string().email().optional().describe("Where the store sends the receipt; defaults to PLUG_EMAIL"),
    },
  },
  async ({ url, currency, email }) => {
    const to = email ?? process.env.PLUG_EMAIL;
    if (!to) return text("No email given and PLUG_EMAIL is not set.");
    const q = await plug.quote(url, currency, to);
    return text({
      orderId: q.order.id,
      item: q.order.product.title,
      itemUsd: q.breakdown.itemUsd,
      pay: q.order.pay.display,
      feeUsd: q.breakdown.feeUsd,
      refundableBufferUsd: q.breakdown.bufferUsd,
      expiresAt: q.order.expiresAt,
    });
  },
);

server.registerTool(
  "plug_pay",
  {
    description: "Pay a quoted Plug order over x402 from this agent's wallet. Plug then checks out on the store and refunds anything unused.",
    inputSchema: { orderId: z.string().describe("The orderId from plug_quote") },
  },
  async ({ orderId }) => {
    try {
      const r = await plug.pay(orderId);
      return text({ paid: true, tx: r.tx, from: r.payer, status: r.order.status });
    } catch (e: any) {
      return text({ paid: false, reason: e.message });
    }
  },
);

server.registerTool(
  "plug_order",
  {
    description: "Check a Plug order: paid, checking out, fulfilled or refunded, with every transaction hash.",
    inputSchema: { orderId: z.string() },
  },
  async ({ orderId }) => {
    const o = await plug.order(orderId);
    return text({ status: o.status, note: o.note, item: o.product.title, paid: o.pay.display, chargedUsd: o.chargedUsd, refund: o.refund, txs: o.txs });
  },
);

await server.connect(new StdioServerTransport());
