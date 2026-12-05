import { waitUntil } from "@vercel/functions";
import { handle } from "hono/vercel";
import { createApp } from "../src/app.js";

// Vercel entry (Node runtime, Web-standard handlers). Checkout keeps running
// after the payment response is sent, within this function's time limit
// (vercel.json sets 300s).
const handler = handle(createApp(waitUntil));

export const GET = handler;
export const POST = handler;
export const OPTIONS = handler;
