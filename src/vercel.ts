import { waitUntil } from "@vercel/functions";
import { Hono } from "hono";
import { createApp } from "./app.js";

// Vercel entry for the "api" service. Checkout keeps running after the
// payment response is sent (waitUntil). The app lives under /api; if the
// router hands requests over with that prefix stripped, put it back.
const api = createApp(waitUntil);
const app = new Hono();
app.all("*", (c) => {
  const url = new URL(c.req.url);
  if (!url.pathname.startsWith("/api")) {
    url.pathname = `/api${url.pathname === "/" ? "" : url.pathname}`;
    return api.fetch(new Request(url, c.req.raw));
  }
  return api.fetch(c.req.raw);
});

export default app;
