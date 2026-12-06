// Reads a product's price from its page, with plain code: Shopify's product
// JSON first, then schema.org Product data, then Open Graph price tags.
// Plug only buys items priced in USD for now; anything else is refused
// with a clear reason rather than guessed.

export type Product = {
  url: string;
  title: string;
  priceUsd: number;
  source: "shopify" | "json-ld" | "meta";
  variantId?: string;
};

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

async function get(url: string) {
  const res = await fetch(url, {
    headers: { "user-agent": UA, accept: "text/html,application/json;q=0.9,*/*;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
  return { ok: res.ok, status: res.status, text: await res.text(), finalUrl: res.url };
}

function shopifyCurrency(html: string): string | undefined {
  return (
    html.match(/Shopify\.currency\s*=\s*\{[^}]*"active"\s*:\s*"([A-Z]{3})"/)?.[1] ??
    html.match(/"currencyCode"\s*:\s*"([A-Z]{3})"/)?.[1]
  );
}

async function fromShopify(url: URL, html: string): Promise<Product | null> {
  const m = url.pathname.match(/\/products\/([^/?#]+)/);
  if (!m || !/Shopify|cdn\.shopify\.com/.test(html)) return null;
  const res = await get(`${url.origin}/products/${m[1]}.js`);
  if (!res.ok) return null;
  const p = JSON.parse(res.text);
  const wanted = url.searchParams.get("variant");
  const variant = p.variants?.find((v: any) => String(v.id) === wanted) ?? p.variants?.find((v: any) => v.available) ?? p.variants?.[0];
  if (!variant) return null;
  const currency = shopifyCurrency(html) ?? "USD";
  if (currency !== "USD") throw new Error(`This store prices in ${currency}. Plug only buys USD-priced items for now.`);
  return {
    url: url.toString(),
    title: variant.title && variant.title !== "Default Title" ? `${p.title} (${variant.title})` : p.title,
    priceUsd: variant.price / 100,
    source: "shopify",
    variantId: String(variant.id),
  };
}

function* jsonLdBlocks(html: string): Generator<any> {
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    try {
      const data = JSON.parse(m[1].trim());
      const queue = Array.isArray(data) ? [...data] : [data];
      while (queue.length) {
        const node = queue.shift();
        if (!node || typeof node !== "object") continue;
        yield node;
        if (Array.isArray(node["@graph"])) queue.push(...node["@graph"]);
      }
    } catch {
      // malformed block, skip it
    }
  }
}

function fromJsonLd(url: URL, html: string): Product | null {
  for (const node of jsonLdBlocks(html)) {
    const types = [].concat(node["@type"] ?? []) as string[];
    if (!types.includes("Product") && !types.includes("ProductGroup")) continue;
    const variants = [].concat(node.hasVariant ?? []) as any[];
    const offers = [
      ...([].concat(node.offers ?? []) as any[]),
      ...variants.flatMap((v) => [].concat(v.offers ?? []) as any[]),
    ];
    for (const o of offers) {
      const price = o.price ?? o.lowPrice ?? o.priceSpecification?.price;
      const currency = o.priceCurrency ?? o.priceSpecification?.priceCurrency;
      if (price == null) continue;
      if (currency && currency !== "USD") throw new Error(`This page prices in ${currency}. Plug only buys USD-priced items for now.`);
      return { url: url.toString(), title: String(node.name ?? "Item"), priceUsd: Number(price), source: "json-ld" };
    }
  }
  return null;
}

function fromMeta(url: URL, html: string): Product | null {
  const meta = (prop: string) =>
    html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i"))?.[1];
  const amount = meta("product:price:amount") ?? meta("og:price:amount");
  if (!amount) return null;
  const currency = meta("product:price:currency") ?? meta("og:price:currency") ?? "USD";
  if (currency !== "USD") throw new Error(`This page prices in ${currency}. Plug only buys USD-priced items for now.`);
  return { url: url.toString(), title: meta("og:title") ?? "Item", priceUsd: Number(amount), source: "meta" };
}

// Agent Vault's practice checkout has no product data and charges nothing.
// It's only accepted when ALLOW_PRACTICE=1, at a token price, so the whole
// pipeline can be exercised without a real card.
function practice(url: URL): Product | null {
  if (url.host !== "app.agentvault.io" || !url.pathname.startsWith("/demo-checkout")) return null;
  if (process.env.ALLOW_PRACTICE !== "1") throw new Error("The practice checkout is turned off on this server.");
  return { url: url.toString(), title: "Agent Vault practice checkout", priceUsd: Number(process.env.PRACTICE_PRICE_USD ?? 0.05), source: "meta" };
}

export async function readProduct(link: string): Promise<Product> {
  const url = new URL(link);
  if (url.protocol !== "https:") throw new Error("Only https links are supported.");
  const p = practice(url);
  if (p) return p;
  const page = await get(url.toString());
  if (!page.ok) throw new Error(`The store answered ${page.status}.`);
  const final = new URL(page.finalUrl || url.toString());

  const product = (await fromShopify(final, page.text)) ?? fromJsonLd(final, page.text) ?? fromMeta(final, page.text);
  // "Pay what you want" stores list free items at $0; anywhere else a zero
  // price means we read the page wrong.
  const freeOk = /(^|\.)gumroad\.com$|(^|\.)lemonsqueezy\.com$/.test(final.hostname);
  if (!product || !Number.isFinite(product.priceUsd) || product.priceUsd < 0 || (product.priceUsd === 0 && !freeOk)) {
    throw new Error("Couldn't find a price on that page. Try the product page itself, not a search or category page.");
  }
  product.priceUsd = Math.round(product.priceUsd * 100) / 100;
  return product;
}
