import {
  addToCartShopify,
  catalogFromTokens,
  chromium,
  classifyCheckoutSignals,
  classifyOutcome,
  detectPlatform,
  dismissConsent,
  dismissPopup,
  fillCheckout,
  type Catalog,
  type Platform,
} from "@agentvault/playwright/playbooks";
import { listTokens, recipesForUrl } from "@agentvault/playwright";
import type { CheckoutDriver } from "./checkout.js";
import { getOrder, updateOrder, type Order } from "./orders.js";
import { settleFulfilled, settleRefused } from "./settle.js";

// Places the order on the real store through Agent Vault. Plug's code only
// ever holds mock tokens; the proxy types the real card inside its own browser.
// No language model anywhere in this path: platform playbooks from the SDK,
// selected by detecting the store's platform.

const SUPPORTED: Platform[] = ["shopify", "stripe-payment-link", "stripe-checkout", "gumroad", "woocommerce", "lemonsqueezy"];
const DEMO_HOST = "app.agentvault.io";

// Agent Vault refusals that happen before a card number reaches the store.
// Nothing was charged, so the buyer gets everything back.
const REFUSED_BEFORE_CHARGE = new Set([
  "limit_reached",
  "merchant_blocked",
  "card_paused",
  "account_paused",
  "card_blocked",
  "approval_denied",
  "approval_timeout",
  "destination_unauthorized",
  "checkout_total_unknown",
]);

const log = (id: string) => (m: string) => console.log(`[vault ${id}] ${m}`);

async function fillDemo(page: any, cat: Catalog, L: (m: string) => void) {
  // Agent Vault's practice checkout: a plain form, charges nothing.
  const fill = async (sel: string, v: string | undefined, opts?: object) => {
    if (!v) throw new Error(`nothing to fill in ${sel}: add it to your Agent Vault profile`);
    const r = await page.fill(sel, v, opts);
    L(`filled ${sel}${r && Object.keys(r).length ? " " + JSON.stringify(r) : ""}`);
    return r;
  };
  await fill("#firstName", cat.firstName);
  await fill("#lastName", cat.lastName);
  await fill("#street", cat.street1);
  await fill("#city", cat.city);
  await fill("#state", cat.state);
  await fill("#zip", cat.zip);
  await fill("#expiryMonth", cat.exp?.slice(0, 2));
  await fill("#expiryYear", cat.exp ? `20${cat.exp.slice(2)}` : undefined);
  // Number, then CVV, with nothing in between.
  // The practice page shows a $20.00 order whatever Plug charged for the test.
  const card = await fill("#cardNumber", cat.cardNumber, { amount: 20, currency: "USD" });
  await fill("#cvv", cat.cardCvv);
  const click = await page.click("#submit");
  L(`clicked submit${click && Object.keys(click).length ? " " + JSON.stringify(click) : ""}`);
  // Under a "fill a test card" key Agent Vault reports the card it typed was the
  // public test card, not the owner's.
  return Boolean(card?.card_fields_verified || card?.verification);
}

// Gumroad, free ("pay what you want", $0): the product's checkout link, the
// buyer's email, "Get". The SDK can't read page text, so the order counts as
// placed when Gumroad's own order request comes back OK. A challenge
// (reCAPTCHA) goes to the vault owner; Plug never tries to get around it.
async function gumroadFree(page: any, order: Order, cat: Catalog, L: (m: string) => void) {
  const html = await fetch(order.product.url, { headers: { "user-agent": "Mozilla/5.0 Plug" } }).then((r) => r.text());
  // The product's id: in its checkout link when the page has one, otherwise
  // the "sku" of its structured data (the same id).
  const m = html.match(/checkout\?product=([A-Za-z0-9_-]+)/) ?? html.match(/"sku":"([A-Za-z0-9_-]+)"/) ?? html.match(/&quot;sku&quot;:&quot;([A-Za-z0-9_-]+)&quot;/);
  const id = m?.[1];
  if (!id) return settleRefused(order.id, "couldn't find this Gumroad product's checkout");
  await page.goto(`https://gumroad.com/checkout?product=${id}&quantity=1&price=0`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="email"]', { state: "visible", timeout: 20_000 });
  await page.fill('input[type="email"]', cat.email!);
  L("filled the buyer's email");
  await page.click('button:has-text("Get")');
  L("clicked Get");
  // Gumroad's thank-you page: read its accessibility tree (headings, link
  // names) for Gumroad's own wording. The SDK can't read page text otherwise.
  const DONE = /purchase was successful|thanks for your purchase|view content|signed up with .* for free|we emailed the details/i;
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    const tree: string = await page.snapshot({ depth: 14 }).catch(() => "");
    const said = tree.match(DONE)?.[0];
    if (said) {
      L(`Gumroad's page says "${said}"`);
      await page.recordOutcome({ orderTotal: "$0.00" }).catch(() => {});
      return settleFulfilled(order.id, 0, `Gumroad confirmed the order ("${said}"); the download goes to ${order.deliverTo.email.replace(/^(.).*@/, "$1…@")}`);
    }
    const seen = await page.observe().catch(() => null);
    // Gumroad's free-item confirmation arrives as a page message, the same
    // channel as errors, so read it before calling it a refusal.
    const msg = [].concat(seen?.errorText ?? []).join(" ");
    if (DONE.test(msg)) {
      const said = msg.match(DONE)![0];
      L(`Gumroad's page says "${said}"`);
      await page.recordOutcome({ orderTotal: "$0.00" }).catch(() => {});
      return settleFulfilled(order.id, 0, `Gumroad confirmed the order ("${said}"); the download goes to ${order.deliverTo.email.replace(/^(.).*@/, "$1…@")}`);
    }
    if (seen?.errorText?.length) {
      L(`Gumroad showed an error: ${[].concat(seen.errorText).join(" ")}`);
      return settleRefused(order.id, `Gumroad didn't accept the order: ${[].concat(seen.errorText).join(" ").slice(0, 120)}`);
    }
  }
  const deadline = Date.now() + 60_000;
  let handedOff = false;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2500));
    // networkLog() can answer undefined when the proxy doesn't keep one.
    const log = ((await page.networkLog().catch(() => undefined)) ?? []) as { method: string; host: string; path: string | null; status: number | "failed" }[];
    if (log.length === 0 && Date.now() > deadline - 45_000) {
      // No network log to read: ask Agent Vault's own outcome check instead.
      const outcome = await classifyOutcome(page, 15_000).catch(() => "AMBIGUOUS");
      L(`outcome ${outcome}`);
      if (outcome === "SUCCESS") {
        await page.recordOutcome({ orderTotal: "$0.00" }).catch(() => {});
        return settleFulfilled(order.id, 0, `Gumroad order placed for ${order.deliverTo.email.replace(/^(.).*@/, "$1…@")}; the download link goes to that inbox`);
      }
      if (outcome === "DECLINED") return settleRefused(order.id, "Gumroad didn't accept the order");
      const shot = `data/${order.id}-gumroad.png`;
      await page.screenshot({ path: shot, fullPage: true }).then(() => L(`screenshot saved to ${shot}`)).catch((e: Error) => L(`screenshot failed: ${e.message}`));
      return updateOrder(order.id, {
        status: "failed",
        note: "Gumroad didn't show a clear confirmation; check the buyer's inbox for the download email",
      });
    }
    const hit = log.find((n) => n.method === "POST" && /gumroad\.com$/.test(n.host) && /\/(orders|purchases)/.test(n.path ?? ""));
    if (hit && typeof hit.status === "number" && hit.status >= 200 && hit.status < 300) {
      L(`Gumroad accepted the order (${hit.method} ${hit.path} ${hit.status})`);
      await page.recordOutcome({ orderTotal: "$0.00" }).catch(() => {});
      return settleFulfilled(order.id, 0, `Gumroad order placed for ${order.deliverTo.email.replace(/^(.).*@/, "$1…@")}; the download link goes to that inbox`);
    }
    if (hit && (hit.status === "failed" || hit.status >= 400)) {
      L(`Gumroad refused the order (${hit.status})`);
      return settleRefused(order.id, "Gumroad didn't accept the order");
    }
    const ch = await page.detectChallenge().catch(() => null);
    // A background reCAPTCHA alone reads as "ambiguous"; only a real prompt
    // goes to the owner, once.
    if (ch?.detected && !(ch as any).ambiguousOnly && !handedOff) {
      handedOff = true;
      L(`Gumroad asked for a human check (${ch.type ?? "challenge"}); handing it to the vault owner`);
      await page.requestChallengeHandoff().catch((e: Error) => L(`handoff: ${e.message}`));
    }
  }
  return updateOrder(order.id, { status: "failed", note: "Gumroad didn't confirm the order within a minute" });
}

async function run(order: Order) {
  const L = log(order.id);
  const url = order.product.url;
  const total = order.product.priceUsd;

  const recipe = await recipesForUrl(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (recipe?.merchant?.deadEnd) {
    return settleRefused(order.id, `store can't take a card for this (${recipe.merchant.deadEnd.type})`);
  }

  const tokens = await listTokens();
  const cat = catalogFromTokens(tokens);
  if (!cat.cardNumber) throw new Error("no card in the vault for this key");
  // Receipts and download links go to the buyer, not the vault owner.
  cat.email = order.deliverTo.email;

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await dismissConsent(page).catch(() => {});
    await dismissPopup(page).catch(() => {});

    const isDemo = new URL(url).host === DEMO_HOST;
    const platform: Platform = isDemo ? "unknown" : await detectPlatform(page);
    L(`platform ${isDemo ? "agent-vault-demo" : platform}`);

    // A free item on Gumroad has no card step, which the card playbook expects.
    if (platform === "gumroad" && total === 0) return await gumroadFree(page, order, cat, L);

    if (!isDemo && !SUPPORTED.includes(platform)) {
      return settleRefused(order.id, `Plug can't check out on this kind of store yet (${platform})`);
    }

    if (isDemo) {
      const testCard = await fillDemo(page, cat, L);
      // The SDK can't read page text (page.evaluate is off), so wait for the
      // practice page's own success panel.
      let placed = true;
      await page.waitForSelector("#order-success", { state: "visible", timeout: 30_000 }).catch((e: Error) => {
        placed = false;
        L(`no confirmation: ${e.message}`);
      });
      if (!placed) {
        const shot = `data/${order.id}-practice.png`;
        await page.screenshot({ path: shot, fullPage: true }).then(() => L(`screenshot saved to ${shot}`)).catch((e: Error) => L(`screenshot failed: ${e.message}`));
      }
      if (!placed) {
        return updateOrder(order.id, { status: "failed", note: "the practice checkout didn't confirm the order" });
      }
      L(`practice store confirmed the order${testCard ? " (test card typed, owner's card untouched)" : ""}`);
      await page.recordOutcome({ orderTotal: `$${total.toFixed(2)}` }).catch(() => {});
      return settleFulfilled(order.id, total, `Agent Vault practice checkout: order placed${testCard ? " with the test card" : ""}`);
    } else {
      if (platform === "shopify") L(await addToCartShopify(page, url, L));
      const signals = await classifyCheckoutSignals(page).catch(() => null);
      L(`signals ${JSON.stringify(signals)}`);
      const res = await fillCheckout(page, platform, cat, { log: L, place: true, amount: total, currency: "USD" });
      if (!res.filled) return settleRefused(order.id, `couldn't fill this checkout (${res.gateway ?? "unknown"})`);
    }

    let outcome = await classifyOutcome(page, isDemo ? 20_000 : 80_000);
    if (outcome.startsWith("CHALLENGE")) {
      // A 3-D Secure or OTP step: hand the live page to the card owner.
      L("challenge, handing over to the card owner");
      await updateOrder(order.id, { note: "waiting for the card owner to approve a bank check" });
      await page.requestChallengeHandoff();
      outcome = await classifyOutcome(page, 60_000);
    }
    L(`outcome ${outcome}`);

    if (outcome === "SUCCESS") {
      await page.recordOutcome({ orderTotal: `$${total.toFixed(2)}` }).catch(() => {});
      return settleFulfilled(order.id, total, `order placed on ${new URL(url).host}`);
    }
    if (outcome === "DECLINED") return settleRefused(order.id, "the store declined the card");
    // Unclear whether the store took the money: don't refund blind.
    return updateOrder(order.id, { status: "failed", note: `outcome unclear (${outcome}); check the card statement before refunding` });
  } finally {
    await browser.close().catch(() => {});
  }
}

export const agentVault: CheckoutDriver = {
  name: "agentvault",
  async start(order) {
    await updateOrder(order.id, { status: "checking_out", note: "Agent Vault is placing the order" });
    try {
      await run((await getOrder(order.id))!);
    } catch (e: any) {
      const code = e?.code as string | undefined;
      if (code && REFUSED_BEFORE_CHARGE.has(code)) {
        log(order.id)(`refused before charge: ${code}`);
        await settleRefused(order.id, `Agent Vault refused: ${code}`);
        return;
      }
      await updateOrder(order.id, { status: "failed", note: `${code ?? "error"}: ${String(e?.message ?? e).slice(0, 300)}` });
    }
  },
};
