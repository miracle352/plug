import { useEffect, useRef, useState } from "react";
import { useAccount, useSwitchChain, useWalletClient } from "wagmi";
import { createQuote, CURRENCIES, getOrder, payOrder, type CurrencyCode, type Order, type Quote } from "../api";
import { animateCanvas, BORDER_BANDS, drawRosette } from "../guilloche";
import { projectId, useWalletModal } from "../wallet";
import { Route } from "./Route";

type Phase = "idle" | "quoting" | "quoted" | "paying" | "tracking";

const TERMINAL = new Set(["fulfilled", "refunded", "failed"]);
const DONE_COPY: Record<string, string> = {
  fulfilled: "Bought. The store's receipt is on its way to your email.",
  refunded: "The store didn't take it, so your money is back in your wallet.",
  failed: "Something needs a human look. Nothing is lost: every transaction is listed below.",
};

function Microprint() {
  // Banknote-style microprint along the document edge.
  const line = "NO CARD NUMBER SHOWN · PAID OVER x402 ON CELO · ".repeat(12);
  return (
    <div className="microprint" aria-hidden>
      <span>{line}</span>
    </div>
  );
}

function Row({ k, v, big }: { k: string; v: React.ReactNode; big?: boolean }) {
  return (
    <div className={`doc-row${big ? " big" : ""}`}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

export function Buy({ rates }: { rates: Partial<Record<CurrencyCode, number>> }) {
  const [url, setUrl] = useState("");
  const [email, setEmail] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("USDT");
  const [phase, setPhase] = useState<Phase>("idle");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const border = useRef<HTMLCanvasElement>(null);
  const [practice, setPractice] = useState(false);
  useEffect(() => {
    fetch("/api/health").then((r) => r.json()).then((h) => setPractice(!!h.practice)).catch(() => {});
  }, []);

  const { open } = useWalletModal();
  const { isConnected, chainId } = useAccount();
  const { data: wallet } = useWalletClient();
  const { switchChainAsync } = useSwitchChain();

  useEffect(() => {
    if (!border.current) return;
    return animateCanvas(border.current, (ctx, w, h, t) => drawRosette(ctx, w, h, BORDER_BANDS, t * 0.02, [0.92, 0.12]));
  }, []);

  // Follow a paid order until it finishes.
  useEffect(() => {
    if (phase !== "tracking" || !order || TERMINAL.has(order.status)) return;
    const id = setTimeout(() => getOrder(order.id).then(setOrder).catch(() => {}), 2500);
    return () => clearTimeout(id);
  }, [phase, order]);

  const expired = quote && Date.parse(quote.order.expiresAt) < Date.now();

  async function onQuote(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setPhase("quoting");
    try {
      const q = await createQuote(url.trim(), currency, email.trim());
      setQuote(q);
      setOrder(null);
      setPhase("quoted");
    } catch (err: any) {
      setError(err.message);
      setPhase("idle");
    }
  }

  async function onPay() {
    if (!quote) return;
    setError("");
    if (!isConnected || !wallet) {
      open();
      return;
    }
    try {
      setPhase("paying");
      if (chainId !== 42220) await switchChainAsync({ chainId: 42220 });
      const res = await payOrder(quote, wallet);
      setOrder(res.order);
      setPhase("tracking");
      getOrder(quote.order.id).then(setOrder).catch(() => {});
    } catch (err: any) {
      const msg = String(err?.shortMessage ?? err?.message ?? err);
      setError(/rejected|denied/i.test(msg) ? "You cancelled the signature. Nothing was paid." : msg);
      setPhase("quoted");
    }
  }

  function reset() {
    setQuote(null);
    setOrder(null);
    setPhase("idle");
    setError("");
  }

  const q = quote;
  const usdtRate = currency !== "USDT" && currency !== "USDC" ? rates[currency] : undefined;

  return (
    <section className="section buy" id="buy">
      <div className="wrap">
        <div className="section-head">
          <h2 className="h2">
            Paste a link.
            <span className="second">Pay in what you hold.</span>
          </h2>
          <p>
            Any product page on Shopify, Stripe, Gumroad, WooCommerce or Lemon Squeezy. Plug reads the price off the page, quotes it in your
            currency, and buys it once your payment settles. Orders up to $5 while we're in early access.
          </p>
        </div>

        <div className="doc">
          <canvas className="doc-rosette" ref={border} aria-hidden />
          <Microprint />

          {phase === "idle" || phase === "quoting" ? (
            <form className="doc-form" onSubmit={onQuote}>
              <label className="field">
                <span>Product link</span>
                <input
                  type="url"
                  required
                  inputMode="url"
                  placeholder="https://store.example/products/notebook"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Receipt email</span>
                <input type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <fieldset className="field currencies">
                <legend>Pay in</legend>
                <div className="chips" role="radiogroup">
                  {CURRENCIES.map((c) => (
                    <button
                      type="button"
                      key={c.code}
                      role="radio"
                      aria-checked={currency === c.code}
                      className={`chip${currency === c.code ? " on" : ""}`}
                      onClick={() => setCurrency(c.code)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                {usdtRate ? (
                  <small className="mute">
                    1 USD₮ buys {usdtRate.toLocaleString("en-US", { maximumFractionDigits: 2 })} {currency} on Textile right now.
                  </small>
                ) : null}
              </fieldset>
              <div className="doc-actions">
                <button className="btn primary" type="submit" disabled={phase === "quoting"}>
                  {phase === "quoting" ? "Reading the price…" : "Get the price"}
                </button>
                {practice && (
                  <button type="button" className="link" onClick={() => setUrl("https://app.agentvault.io/demo-checkout")}>
                    Try it on Agent Vault's practice store
                  </button>
                )}
              </div>
            </form>
          ) : (
            q && (
              <div className="doc-quote">
                <dl>
                  <Row k="Store" v={new URL(q.order.product.url).host} />
                  <Row k="Item" v={q.order.product.title} />
                  <Row k="Price" v={`$${q.breakdown.itemUsd.toFixed(2)}`} />
                  <Row k="Plug fee" v={`$${q.breakdown.feeUsd.toFixed(2)}`} />
                  {q.breakdown.bufferUsd > 0 && <Row k="Rate buffer, refunded if unused" v={`$${q.breakdown.bufferUsd.toFixed(2)}`} />}
                  <Row k="You pay" v={<span className="serif amount">{q.order.pay.display}</span>} big />
                </dl>

                {phase !== "tracking" ? (
                  <div className="doc-actions">
                    <button className="btn primary" onClick={onPay} disabled={phase === "paying" || !!expired || !projectId}>
                      {phase === "paying"
                        ? "Confirm in your wallet…"
                        : isConnected
                          ? `Pay ${q.order.pay.display}`
                          : "Connect a wallet to pay"}
                    </button>
                    <button className="btn" onClick={reset} type="button">
                      Change the link
                    </button>
                    {expired && <p className="note">This price expired. Get a new one.</p>}
                    {!projectId && <p className="note">Wallets aren't set up on this deployment yet.</p>}
                  </div>
                ) : (
                  <div className="doc-status" aria-live="polite">
                    <p className="serif status-line">
                      {order && TERMINAL.has(order.status) ? DONE_COPY[order.status] : "Paid. Plug is checking out now."}
                    </p>
                    {order && TERMINAL.has(order.status) && (
                      <button className="btn" onClick={reset}>
                        Buy something else
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          )}
          {error && (
            <p className="doc-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="route-wrap" id="how">
          <h3 className="route-head">{order ? `Order ${order.id}` : "Where your money goes"}</h3>
          <Route order={phase === "tracking" ? order : null} />
        </div>
      </div>
    </section>
  );
}
