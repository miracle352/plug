import { useEffect, useRef, useState } from "react";

// Agent Vault's practice store, as the store sees an order from Plug: every
// field is filled with a token, the card one included, and Agent Vault swaps
// in the real values at the last moment. In "loop" it rehearses on repeat
// while it's on screen; driven by an order, it follows that order's status.

const FIELDS = [
  { label: "First name", token: "av_id_first_name_n6c3w", wide: false },
  { label: "Last name", token: "av_id_last_name_n6c3w", wide: false },
  { label: "Street address", token: "av_addr_bill_street1_n6c3w", wide: true, minor: true },
  { label: "City", token: "av_addr_bill_city_n6c3w", wide: false, minor: true },
  { label: "ZIP", token: "av_addr_bill_zip_n6c3w", wide: false, minor: true },
  { label: "Card number", token: "av_card_1_number_n6c3w", wide: true, card: true },
  { label: "CVV", token: "av_card_1_cvv_n6c3w", wide: false, card: true },
  { label: "Expiry", token: "12 / 30", wide: false },
] as const;

const START = 500; // ms before the first field
const EACH = 520; // between fields
const TYPE = 380; // typing one field
const FILLED = START + FIELDS.length * EACH;
const PRESS = FILLED + 260;
const PLACED = PRESS + 520;
const LOOP = PLACED + 3600;

export type CheckoutState = "loop" | "waiting" | "filling" | "placed" | "declined";

export function PracticeCheckout({ state = "loop", last4 = "1111" }: { state?: CheckoutState; last4?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(state === "placed" ? LOOP : 0);
  const [visible, setVisible] = useState(false);
  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // The clock: loops while visible; for a real order it runs up to where the
  // order is (filling stops before the press, placed runs to the end).
  useEffect(() => {
    if (reduced) return setT(state === "waiting" ? 0 : state === "filling" ? FILLED : PLACED + 1);
    if (state === "placed" || state === "declined") return setT((v) => Math.max(v, PLACED + 1));
    if (state === "waiting") return setT(0);
    if (!visible) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setT((v) => {
        if (state === "filling") return Math.min(v + dt, FILLED);
        const n = v + dt;
        return n > LOOP ? 0 : n;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state, visible, reduced]);

  const typed = (i: number) => {
    const s = START + i * EACH;
    const p = Math.max(0, Math.min(1, (t - s) / TYPE));
    return FIELDS[i].token.slice(0, Math.round(FIELDS[i].token.length * p));
  };
  const active = FIELDS.findIndex((_, i) => t >= START + i * EACH && t < START + i * EACH + TYPE);
  const pressed = t >= PRESS && t < PLACED;
  const placed = t >= PLACED && state !== "declined";

  return (
    <div className="pc" ref={box} aria-label="Agent Vault's practice store, filled by an agent">
      <div className="pc-bar">
        <span className="pc-lock" aria-hidden>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V8a4 4 0 1 1 8 0v3" />
          </svg>
        </span>
        <span className="mono">app.agentvault.io/demo-checkout</span>
      </div>

      <div className="pc-body">
        <div className="pc-order">
          <span>Demo item × 1</span>
          <span className="mono">$20.00</span>
        </div>

        <div className={`pc-form${placed ? " gone" : ""}`}>
          {FIELDS.map((f, i) => {
            const v = typed(i);
            return (
              <label key={f.label} className={`pc-field${f.wide ? " wide" : ""}${"minor" in f ? " minor" : ""}${active === i ? " typing" : ""}`}>
                <span>{f.label}</span>
                <span className={`pc-input mono${"card" in f && v ? " token" : ""}`} data-card-slot={f.label === "Card number" ? "" : undefined}>
                  {v || " "}
                  {active === i && <i className="pc-caret" aria-hidden />}
                </span>
              </label>
            );
          })}
          <span className={`pc-submit${pressed ? " pressed" : ""}`}>Place order</span>
        </div>

        <div className={`pc-done${placed ? " shown" : ""}`} aria-live="polite">
          <p className="pc-done-title serif">Order placed</p>
          <p>
            The store received a card ending <span className="mono">{last4}</span>. Plug only ever sent{" "}
            <span className="mono">av_card_1_number_n6c3w</span>.
          </p>
        </div>
      </div>
    </div>
  );
}
