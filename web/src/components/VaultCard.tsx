import { useEffect, useRef, useState } from "react";
import { animateCanvas, CARD_BANDS, drawRosette } from "../guilloche";

// The card nobody sees. Its number never resolves to digits: it keeps cycling
// through the kind of mock tokens Agent Vault gives an agent in place of a
// real card. The foil follows the pointer; the rosette is drawn live.

const TOKENS = [
  "av_card_1_number_u7x2k",
  "av_card_1_number_q4m9d",
  "av_card_1_number_h2z8t",
  "av_card_1_number_n6c3w",
];
const GLYPHS = "abcdefghijklmnopqrstuvwxyz0123456789_";

function useScramble(targets: string[], every = 3200) {
  const [text, setText] = useState(targets[0]);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let i = 0;
    let raf = 0;
    const id = window.setInterval(() => {
      const from = targets[i % targets.length];
      const to = targets[++i % targets.length];
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / 900);
        let out = "";
        for (let c = 0; c < to.length; c++) {
          const settle = c / to.length < p;
          out += settle ? to[c] : from[c] === "_" ? "_" : GLYPHS[(Math.random() * GLYPHS.length) | 0];
        }
        setText(out);
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, every);
    return () => {
      clearInterval(id);
      cancelAnimationFrame(raf);
    };
  }, [targets, every]);
  return text;
}

export function VaultCard() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const number = useScramble(TOKENS);

  useEffect(() => {
    if (!canvas.current) return;
    return animateCanvas(canvas.current, (ctx, w, h, t) => {
      drawRosette(ctx, w, h, CARD_BANDS, t * 0.05, [0.72, 0.42]);
    });
  }, []);

  useEffect(() => {
    const el = card.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      el.style.setProperty("--mx", `${x * 100}%`);
      el.style.setProperty("--my", `${y * 100}%`);
      el.style.setProperty("--rx", `${(0.5 - y) * 10}deg`);
      el.style.setProperty("--ry", `${(x - 0.5) * 14}deg`);
    };
    const onLeave = () => {
      el.style.setProperty("--rx", "0deg");
      el.style.setProperty("--ry", "0deg");
    };
    window.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div className="vault-card-stage" aria-label="A payment card whose number is never shown">
      <div className="vault-card" ref={card}>
        <canvas ref={canvas} className="vault-card-rosette" aria-hidden />
        <div className="vault-card-foil" aria-hidden />
        <div className="vault-card-body">
          <div className="vault-card-top">
            <span className="vault-card-brand serif">plug</span>
            <svg className="vault-card-chip" viewBox="0 0 46 36" aria-hidden>
              <rect x="0.5" y="0.5" width="45" height="35" rx="6" fill="url(#chipfill)" stroke="rgba(0,0,0,.25)" />
              <path d="M0 12h14M0 24h14M32 12h14M32 24h14M14 0v36M32 0v36M14 18h18" stroke="rgba(40,30,0,.35)" fill="none" />
              <defs>
                <linearGradient id="chipfill" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#efe6b3" />
                  <stop offset=".5" stopColor="#c9b874" />
                  <stop offset="1" stopColor="#efe2a0" />
                </linearGradient>
              </defs>
            </svg>
          </div>
          <div className="vault-card-number mono">{number}</div>
          <div className="vault-card-bottom">
            <div>
              <span className="vault-card-k">Card holder</span>
              <span className="vault-card-v">Nobody sees this card</span>
            </div>
            <div>
              <span className="vault-card-k">Valid thru</span>
              <span className="vault-card-v mono">av_exp</span>
            </div>
          </div>
        </div>
      </div>
      <p className="vault-card-caption">
        What your agent gets instead of a card number. The real one is typed by Agent Vault, inside its own browser.
      </p>
    </div>
  );
}
