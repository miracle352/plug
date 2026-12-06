import { useEffect, useState } from "react";
import { explorerTx, getOrder, PRACTICE_URL, type Order } from "../api";
import { go } from "../nav";
import { PracticeCheckout, type CheckoutState } from "./PracticeCheckout";

// One order, live: what was bought, what was paid, and each step as it
// happens, with its transaction. Shareable at /o/<id>.

const TERMINAL = new Set(["fulfilled", "refunded", "failed"]);

type Step = { title: string; detail?: string; at?: string; tx?: string; state: "done" | "now" | "todo" | "stopped" };

const clock = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "");

function steps(o: Order): Step[] {
  const s = o.status;
  const paid = s !== "quoted";
  const done = s === "fulfilled";
  const placing = s === "checking_out" && o.note !== "waiting for the operator";
  const pay = o.txs.find((t) => t.label.startsWith("x402"))?.hash;
  const fx = o.txs.find((t) => t.label.startsWith("Textile"))?.hash;
  const list: Step[] = [
    {
      title: `Paid ${o.pay.display} on Celo`,
      detail: "One signature from the buyer's wallet, settled over x402 by Celo's facilitator.",
      at: o.times?.paid,
      tx: pay,
      state: paid ? "done" : "now",
    },
    {
      title: "Agent Vault opened the store",
      detail: s === "checking_out" ? o.note : "A browser on Agent Vault's side, not Plug's.",
      at: o.times?.checking_out,
      state: done || s === "refunded" || s === "converting" ? "done" : paid && (s === "checking_out" || s === "paid") ? "now" : s === "failed" ? "stopped" : "todo",
    },
    {
      title: "The card was typed without anyone seeing it",
      detail: o.product.url.startsWith(PRACTICE_URL)
        ? "Plug only held a token. On this practice store Agent Vault typed a test card, so no real card was charged."
        : "Plug only held a token. Agent Vault swapped in the card at the last moment.",
      state: done || s === "converting" ? "done" : placing ? "now" : s === "failed" ? "stopped" : "todo",
    },
    {
      title: s === "refunded" ? "The store didn't take it, so the money went back" : "The store confirmed the order",
      detail: s === "refunded" ? o.note : o.confirmation,
      at: o.times?.fulfilled ?? o.times?.refunded,
      tx: o.refund?.hash,
      state: done ? "done" : s === "refunded" ? "stopped" : "todo",
    },
  ];
  if (fx) list.splice(3, 0, { title: "Converted on Textile FX", detail: "Only what the order cost.", tx: fx, state: "done" });
  return list;
}

function headline(o: Order) {
  if (o.status === "fulfilled") return "Bought";
  if (o.status === "refunded") return "Refunded";
  if (o.status === "failed") return "Under review";
  if (o.status === "quoted") return "Waiting for payment";
  return "Buying it now…";
}

function seconds(o: Order) {
  const a = o.times?.paid, b = o.times?.fulfilled;
  return a && b ? Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 1000)) : null;
}

export function Receipt({ id }: { id: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [missing, setMissing] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = () =>
      getOrder(id)
        .then((o) => {
          if (!alive) return;
          setOrder(o);
          setNow(Date.now());
          if (!TERMINAL.has(o.status)) timer = setTimeout(load, 2500);
        })
        .catch(() => alive && setMissing(true));
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id]);

  if (missing) {
    return (
      <section className="section receipt">
        <div className="wrap">
          <h1 className="h2">No order with that id</h1>
          <p>
            Check the link, or <a href="/">start a new one</a>.
          </p>
        </div>
      </section>
    );
  }
  if (!order) {
    return (
      <section className="section receipt">
        <div className="wrap">
          <p className="mute">Loading the order…</p>
        </div>
      </section>
    );
  }

  const practice = order.product.url.startsWith(PRACTICE_URL);
  const secs = seconds(order);
  const store = new URL(order.product.url).host;
  // Queued orders wait for the checkout worker; say so plainly if it's slow.
  const queuedFor = order.note === "waiting for the operator" && order.times?.paid ? (now - Date.parse(order.times.paid)) / 1000 : 0;
  const shareText =
    order.status === "fulfilled"
      ? `I paid ${order.pay.display} from my wallet on @Celo and Plug checked out on ${practice ? "Agent Vault's practice store" : store}${secs ? ` in ${secs}s` : ""}. The card was typed by @selfxyz Agent Vault; nobody saw it.`
      : `Buying from ${practice ? "Agent Vault's practice store" : store} with ${order.pay.display} on @Celo through Plug.`;
  const shareUrl = `https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(location.href)}`;

  return (
    <section className="section receipt">
      <div className="wrap receipt-grid">
        <div className="receipt-head">
          <p className="receipt-id mono">{order.id}</p>
          <h1 className="h1 receipt-title">{headline(order)}</h1>
          <dl className="receipt-facts">
            <div>
              <dt>Item</dt>
              <dd>{order.product.title}</dd>
            </div>
            <div>
              <dt>Store</dt>
              <dd>{store}</dd>
            </div>
            <div>
              <dt>Paid</dt>
              <dd className="serif">{order.pay.display}</dd>
            </div>
            {secs && (
              <div>
                <dt>Payment to order placed</dt>
                <dd className="serif">{secs} s</dd>
              </div>
            )}
          </dl>
          {practice && <p className="receipt-note">A practice order: real payment on Celo mainnet, test card at the store.</p>}
          <div className="receipt-actions">
            <a className="btn primary" href={shareUrl} target="_blank" rel="noreferrer">
              Share on X
            </a>
            <a
              className="btn"
              href="/#try"
              onClick={(e) => {
                e.preventDefault();
                go("/");
                setTimeout(() => document.getElementById("try")?.scrollIntoView(), 50);
              }}
            >
              Try it yourself
            </a>
          </div>
        </div>

        <div className="receipt-side">
        {practice && (
          <figure className="receipt-store">
            <PracticeCheckout state={storeState(order)} />
          </figure>
        )}
        <ol className="receipt-steps" aria-live="polite">
          {steps(order).map((s) => (
            <li key={s.title} className={`rstep ${s.state}`}>
              <span className="rstep-dot" aria-hidden />
              <div>
                <h2 className="rstep-title">
                  {s.title}
                  {s.at && <span className="rstep-at mono">{clock(s.at)}</span>}
                </h2>
                {s.detail && <p>{s.detail}</p>}
                {s.tx && (
                  <a className="mono rstep-tx" href={explorerTx(s.tx)} target="_blank" rel="noreferrer">
                    {s.tx.slice(0, 10)}…{s.tx.slice(-6)} on Celoscan
                  </a>
                )}
              </div>
            </li>
          ))}
          {queuedFor > 90 && (
            <li className="rstep note">
              <span className="rstep-dot" aria-hidden />
              <div>
                <p>
                  Checkouts are running slowly right now. Your order is queued and goes through as soon as the checkout browser is free.
                  If it can't be placed, the full amount comes back to your wallet.
                </p>
              </div>
            </li>
          )}
        </ol>
        </div>
      </div>
    </section>
  );
}

// The practice store window follows the order: empty until paid, filling
// while Agent Vault works, placed once the store confirmed.
function storeState(o: Order): CheckoutState {
  if (o.status === "fulfilled") return "placed";
  if (o.status === "refunded" || o.status === "failed") return "declined";
  if (o.status === "checking_out" && o.note !== "waiting for the operator") return "filling";
  return "waiting";
}
