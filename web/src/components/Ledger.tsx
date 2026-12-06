import { useEffect, useState } from "react";
import { explorerTx, getLedger } from "../api";
import { go, receiptPath } from "../nav";

type Entry = Awaited<ReturnType<typeof getLedger>>[number];

const STATUS: Record<string, string> = {
  paid: "Paid",
  checking_out: "Checking out",
  converting: "Converting",
  fulfilled: "Bought",
  refunded: "Refunded",
  failed: "Under review",
};

function ago(iso: string) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
}

export function Ledger() {
  const [rows, setRows] = useState<Entry[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => getLedger().then((r) => alive && setRows(r)).catch(() => alive && setRows([]));
    load();
    const id = setInterval(load, 20_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  return (
    <section className="section ledger" id="ledger">
      <div className="wrap">
        <div className="section-head">
          <h2 className="h2">
            Every order,
            <span className="second">on the record.</span>
          </h2>
          <p>Real purchases through Plug, newest first, with the transactions behind each one. Buyers' details stay private.</p>
        </div>

        {rows && rows.length > 0 && <Testers rows={rows} />}

        {rows === null ? (
          <p className="mute">Loading orders…</p>
        ) : rows.length === 0 ? (
          <p className="ledger-empty serif">No orders yet. The first one shows up here, transactions and all.</p>
        ) : (
          <ol className="ledger-list">
            {rows.map((r) => (
              <li key={r.id} className={`ledger-row s-${r.status}`}>
                <span className="ledger-when">{ago(r.at)}</span>
                <span className="ledger-what">
                  <a
                    href={receiptPath(r.id)}
                    onClick={(e) => {
                      e.preventDefault();
                      go(receiptPath(r.id));
                    }}
                  >
                    <strong>{r.item}</strong>
                  </a>
                  <span className="mute">
                    {r.store}
                    {r.byAgent ? ", bought by an agent" : ""}
                    {r.seconds ? `, placed ${r.seconds} s after payment` : ""}
                  </span>
                </span>
                <span className="ledger-paid mono">{r.paid}</span>
                <span className="ledger-status">{STATUS[r.status] ?? r.status}</span>
                <span className="ledger-txs">
                  {r.txs.map((t) => (
                    <a key={t.hash} href={explorerTx(t.hash)} target="_blank" rel="noreferrer" title={t.label} className="mono">
                      {t.hash.slice(0, 8)}
                    </a>
                  ))}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

// Everyone who has paid through Plug, first payment first. Wallet addresses
// are public onchain; they're shortened here.
function Testers({ rows }: { rows: Entry[] }) {
  const firsts = new Map<string, string>();
  for (const r of [...rows].reverse()) if (r.buyer && !firsts.has(r.buyer)) firsts.set(r.buyer, r.at);
  if (firsts.size === 0) return null;
  return (
    <div className="testers">
      <h3 className="testers-head">
        {firsts.size === 1 ? "1 wallet has paid through Plug so far" : `${firsts.size} wallets have paid through Plug so far`}
      </h3>
      <ol className="testers-list">
        {[...firsts].map(([who, at], i) => (
          <li key={who}>
            <span className="testers-n mono">{i + 1}</span>
            <span className="mono">{who}</span>
            <span className="mute">{ago(at)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
