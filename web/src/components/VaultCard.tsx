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
  const fly = useRef<HTMLDivElement>(null);

  // As you scroll, the card leaves the hero and slides into the card field of
  // the practice store below: the whole idea of Plug in one motion.
  useEffect(() => {
    const el = fly.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    const frame = () => {
      raf = 0;
      const target = document.querySelector<HTMLElement>("[data-card-slot]");
      const stage = el.parentElement!;
      // On narrow screens the card would sit over the text being read.
      if (!target || window.innerWidth < 880) {
        el.style.transform = "";
        el.style.opacity = "";
        return;
      }
      const o = stage.getBoundingClientRect();
      const oh = o.width * (53.98 / 85.6);
      const t = target.getBoundingClientRect();
      const end = t.top + window.scrollY - window.innerHeight * 0.55;
      const p = Math.max(0, Math.min(1, window.scrollY / Math.max(1, end)));
      if (p <= 0) {
        el.style.transform = "";
        el.style.opacity = "";
        return;
      }
      const e = ease(p);
      const dx = (t.left + t.width / 2 - (o.left + o.width / 2)) * e;
      const dy = (t.top + t.height / 2 - (o.top + oh / 2)) * e;
      const s = 1 + ((t.width * 0.62) / o.width - 1) * e;
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${s}) rotateZ(${6 * e}deg) rotateX(${58 * Math.max(0, (e - 0.55) / 0.45)}deg)`;
      el.style.opacity = String(p > 0.9 ? Math.max(0, 1 - (p - 0.9) / 0.1) : 1);
    };
    const on = () => (raf ||= requestAnimationFrame(frame));
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    frame();
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      cancelAnimationFrame(raf);
    };
  }, []);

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
      <div className="vault-fly" ref={fly}>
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
      </div>
      <p className="vault-card-caption">
        What your agent gets instead of a card number. The real one is typed by Agent Vault, inside its own browser.
      </p>
    </div>
  );
}
