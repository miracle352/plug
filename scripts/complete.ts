import "dotenv/config";
import { getOrder } from "../src/orders.js";
import { settleFulfilled } from "../src/settle.js";

// For an order the store confirmed outside Plug's own check (say, the store's
// email arrived): mark it fulfilled and settle it like any other.
//   npm run complete -- <order id> "<what confirmed it>"
const [id, ...why] = process.argv.slice(2);
if (!id || why.length === 0) throw new Error('usage: npm run complete -- <order id> "<what confirmed it>"');
const o = await getOrder(id);
if (!o) throw new Error(`no order ${id}`);
if (o.status !== "failed" && o.status !== "checking_out") throw new Error(`${id} is ${o.status}; only failed or in-progress orders can be completed`);
const done = await settleFulfilled(id, o.product.priceUsd, why.join(" "));
console.log(`${id} ${done?.status}: ${why.join(" ")}`);
