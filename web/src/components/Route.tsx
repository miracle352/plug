import { useEffect, useRef, useState } from "react";
import { explorerTx, type Order } from "../api";

// The path an order takes. Idle, it explains the system; during an order each
// stop fills in with its real transaction as it happens.

type Stop = { key: string; title: string; idle: string; state: "todo" | "active" | "done" | "skipped" | "stopped"; tx?: string; detail?: string };

const LOCAL = ["cNGN", "wARS", "wBRL", "wMXN", "wCOP"];

function stops(o: Order | null): Stop[] {
  const tx = (label: string) => o?.txs.find((t) => t.label.startsWith(label))?.hash;
  const s = o?.status;
  const paid = !!o && s !== "quoted";
  const finished = s === "fulfilled" || s === "refunded" || s === "failed";
  const local = !!o && LOCAL.includes(o.pay.currency);
  return [
    {
      key: "wallet",
      title: "Your wallet",
      idle: "You sign one authorization. No gas, no card.",
      state: !o ? "todo" : paid ? "done" : "active",
      detail: o ? o.pay.display : undefined,
    },
    {
      key: "x402",
      title: "x402 payment",
      idle: "Celo's facilitator settles the exact price to Plug.",
      state: !o ? "todo" : paid ? "done" : "todo",
      tx: tx("x402 payment"),
    },
    {
      key: "vault",
      title: "Agent Vault",
      idle: "A browser on Agent Vault's side types the card. Plug only holds tokens.",
      state: !paid ? "todo" : s === "paid" || s === "checking_out" ? "active" : s === "failed" ? "stopped" : "done",
      detail: s === "checking_out" ? o?.note : undefined,
    },
    {
      key: "store",
      title: "The store",
      idle: "Shopify, Stripe, Gumroad, WooCommerce. The receipt goes to your email.",
      state: s === "fulfilled" || s === "converting" ? "done" : s === "refunded" ? "stopped" : "todo",
      detail: s === "refunded" ? o?.note : undefined,
    },
    {
      key: "fx",
      title: "Textile FX",
      idle: "Only what the order cost is converted to dollars.",
      state: !o ? "todo" : !local ? "skipped" : tx("Textile FX") ? "done" : s === "converting" ? "active" : "todo",
      tx: tx("Textile FX"),
    },
    {
      key: "change",
      title: "Your change",
      idle: "Anything unused comes back in the currency you paid with.",
      state: o?.refund ? "done" : finished ? "skipped" : "todo",
      tx: o?.refund?.hash,
    },
  ];
}

export function Route({ order }: { order: Order | null }) {
  const list = stops(order);
  // Run the route once when it first scrolls into view.
  const ref = useRef<HTMLOListElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  const progress = list.filter((s) => s.state === "done" || s.state === "skipped").length / (list.length - 1);
  return (
    <ol ref={ref} className={`route${order ? " live" : ""}${seen ? " seen" : ""}`} style={{ ["--progress" as any]: Math.min(1, progress) }}>
      {list.map((s, i) => (
        <li key={s.key} className={`stop ${s.state}`} style={{ ["--i" as any]: i }}>
          <span className="stop-n mono">{i + 1}</span>
          <span className="stop-dot" aria-hidden />
          <h3 className="stop-title">{s.title}</h3>
          {!order || s.state === "todo" ? <p className="stop-idle">{s.idle}</p> : null}
          {s.state === "skipped" && <p className="stop-idle">Not needed for this order.</p>}
          {s.detail && <p className="stop-detail">{s.detail}</p>}
          {s.tx && (
            <a className="stop-tx mono" href={explorerTx(s.tx)} target="_blank" rel="noreferrer">
              {s.tx.slice(0, 10)}…{s.tx.slice(-6)}
            </a>
          )}
        </li>
      ))}
    </ol>
  );
}
