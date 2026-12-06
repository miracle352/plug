import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { PayCurrency } from "./quote.js";

// Order storage. Locally a JSON file (doubles as an audit log); on Vercel,
// Upstash Redis through its REST API, picked up from the env vars the Vercel
// integration sets. Same interface either way.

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
  // When the order reached each status, for receipts ("bought 84 s after paying").
  times?: Partial<Record<OrderStatus, string>>;
};

type Store = {
  get(id: string): Promise<Order | undefined>;
  put(o: Order): Promise<void>;
  all(): Promise<Order[]>;
};

function fileStore(): Store {
  const FILE = path.resolve(process.env.ORDERS_FILE ?? "data/orders.json");
  const load = (): Record<string, Order> => {
    try {
      return JSON.parse(fs.readFileSync(FILE, "utf8"));
    } catch {
      return {};
    }
  };
  return {
    async get(id) {
      return load()[id];
    },
    async put(o) {
      const all = load();
      all[o.id] = o;
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(all, null, 2));
      fs.renameSync(`${FILE}.tmp`, FILE);
    },
    async all() {
      return Object.values(load());
    },
  };
}

function redisStore(url: string, token: string): Store {
  const KEY = "plug:orders";
  const cmd = async (...args: string[]) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(args),
    });
    const body: any = await res.json();
    if (!res.ok || body.error) throw new Error(`redis: ${body.error ?? res.status}`);
    return body.result;
  };
  return {
    async get(id) {
      const v = await cmd("HGET", KEY, id);
      return v ? (JSON.parse(v) as Order) : undefined;
    },
    async put(o) {
      await cmd("HSET", KEY, o.id, JSON.stringify(o));
    },
    async all() {
      const flat: string[] = (await cmd("HGETALL", KEY)) ?? [];
      const out: Order[] = [];
      for (let i = 1; i < flat.length; i += 2) out.push(JSON.parse(flat[i]));
      return out;
    },
  };
}

const redisUrl = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
function missingStore(): Store {
  const fail = async (): Promise<never> => {
    throw new Error("Orders can't be saved: this deployment has no database. Add Upstash for Redis in Vercel → Storage, then redeploy.");
  };
  return { get: fail, put: fail, all: async () => [] };
}

// Vercel's disk is read-only, so there the file store is never an option.
const store: Store =
  redisUrl && redisToken ? redisStore(redisUrl, redisToken) : process.env.VERCEL ? missingStore() : fileStore();

export function newOrderId() {
  return `ord_${crypto.randomBytes(6).toString("hex")}`;
}

export async function createOrder(o: Omit<Order, "createdAt" | "updatedAt" | "txs">): Promise<Order> {
  const now = new Date().toISOString();
  const order: Order = { ...o, createdAt: now, updatedAt: now, txs: [] };
  await store.put(order);
  return order;
}

export function getOrder(id: string) {
  return store.get(id);
}

export async function updateOrder(id: string, patch: Partial<Order> & { addTx?: { label: string; hash: string } }): Promise<Order> {
  const cur = await store.get(id);
  if (!cur) throw new Error(`unknown order ${id}`);
  const { addTx, ...rest } = patch;
  const now = new Date().toISOString();
  const next: Order = { ...cur, ...rest, updatedAt: now };
  if (rest.status && rest.status !== cur.status) next.times = { ...cur.times, [rest.status]: now };
  if (addTx) next.txs = [...cur.txs, addTx];
  await store.put(next);
  return next;
}

export async function listOrders(): Promise<Order[]> {
  return (await store.all()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
