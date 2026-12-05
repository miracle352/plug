import { useEffect, useState } from "react";
import { getRates, type CurrencyCode } from "../api";

// Live corridor prices from Textile FX: what one USD₮ buys right now.

const ORDER: CurrencyCode[] = ["cNGN", "wARS", "wBRL", "wCOP", "wMXN"];
const PLACES: Record<string, string> = { cNGN: "Naira", wARS: "Argentine peso", wBRL: "Brazilian real", wCOP: "Colombian peso", wMXN: "Mexican peso" };

export function useRates() {
  const [rates, setRates] = useState<Partial<Record<CurrencyCode, number>>>({});
  const [asOf, setAsOf] = useState<string>("");
  useEffect(() => {
    let alive = true;
    const load = () =>
      getRates()
        .then((r) => {
          if (!alive) return;
          setRates(r.rates);
          setAsOf(r.asOf);
        })
        .catch(() => {});
    load();
    const id = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return { rates, asOf };
}

export const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n < 20 ? 3 : 2 });

export function RateStrip({ rates, asOf }: { rates: Partial<Record<CurrencyCode, number>>; asOf: string }) {
  const live = ORDER.filter((c) => rates[c]);
  const time = asOf ? new Date(asOf).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const items = live.map((c) => (
    <span className="rate" key={c}>
      <span className="rate-pair">1 USD₮</span>
      <span className="rate-eq">=</span>
      <span className="rate-val mono">{fmt(rates[c]!)}</span>
      <span className="rate-code">{c}</span>
      <span className="rate-place">{PLACES[c]}</span>
    </span>
  ));

  return (
    <div className="ratestrip" role="region" aria-label="Live exchange rates">
      <div className="ratestrip-label">
        <span className={`live-dot${live.length ? " on" : ""}`} aria-hidden />
        {live.length ? <>Live on Textile FX{time && <span className="mute"> at {time}</span>}</> : "Fetching live rates"}
      </div>
      <div className="ratestrip-track" aria-live="off">
        <div className="ratestrip-run">
          {items}
          {items}
        </div>
      </div>
    </div>
  );
}
