import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { PayCurrency } from "./quote.js";

// A small JSON file store. Plenty for a hackathon's worth of orders, and the
// file doubles as an audit log judges can read.

export type OrderStatus =
  | "quoted" // price fixed, waiting for the x402 payment
  | "paid" // payment settled to the agent wallet
  | "converting" // local stablecoin -> USD₮ on Textile
  | "checking_out" // Agent Vault is placing the order
  | "fulfilled" // store confirmed the order
  | "refunded" // order could not be placed; money sent back
  | "failed"; // needs a human look

export type Order = {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: OrderStatus;
  product: { url: string; title: string; priceUsd: number; source: string; variantId?: string };
  deliverTo: { email: string };
  buyer: { agentId?: string; payer?: string };
  pay: { currency: PayCurrency; amount: string; display: string; usdEquivalent: number };
  expiresAt: string;
  txs: { label: string; hash: string }[];
  chargedUsd?: number;
  refund?: { amount: string; hash: string };
  confirmation?: string;
  note?: string;
};

const FILE = path.resolve(process.env.ORDERS_FILE ?? "data/orders.json");

function load(): Record<string, Order> {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return {};
  }
}

function save(all: Record<string, Order>) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(all, null, 2));
  fs.renameSync(tmp, FILE);
}

export function newOrderId() {
  return `ord_${crypto.randomBytes(6).toString("hex")}`;
}

export function createOrder(o: Omit<Order, "createdAt" | "updatedAt" | "txs">): Order {
  const all = load();
  const now = new Date().toISOString();
  const order: Order = { ...o, createdAt: now, updatedAt: now, txs: [] };
  all[order.id] = order;
  save(all);
  return order;
}

export function getOrder(id: string): Order | undefined {
  return load()[id];
}

export function updateOrder(id: string, patch: Partial<Order> & { addTx?: { label: string; hash: string } }): Order {
  const all = load();
  const cur = all[id];
  if (!cur) throw new Error(`unknown order ${id}`);
  const { addTx, ...rest } = patch;
  const next: Order = { ...cur, ...rest, updatedAt: new Date().toISOString() };
  if (addTx) next.txs = [...cur.txs, addTx];
  all[id] = next;
  save(all);
  return next;
}

export function listOrders(): Order[] {
  return Object.values(load()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
