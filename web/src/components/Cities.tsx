import { useEffect, useRef } from "react";
import type { CurrencyCode } from "../api";
import { fmt } from "./RateStrip";

// Places where a good local card often stops at a foreign checkout. Each
// photo develops from engraving-ink duotone to full colour as it reaches the
// middle of the screen.

const CITIES: { name: string; img: string; code: CurrencyCode | null; coin: string; credit: string }[] = [
  { name: "Lagos", img: "/media/lagos.webp", code: "cNGN", coin: "naira", credit: "Unsplash" },
  { name: "Buenos Aires", img: "/media/buenos-aires.webp", code: "wARS", coin: "pesos", credit: "Unsplash" },
  { name: "São Paulo", img: "/media/sao-paulo.webp", code: "wBRL", coin: "reais", credit: "Unsplash" },
  { name: "Mexico City", img: "/media/mexico-city.webp", code: "wMXN", coin: "pesos", credit: "Unsplash" },
  { name: "Bogotá", img: "/media/bogota.webp", code: "wCOP", coin: "pesos", credit: "Unsplash" },
  { name: "Jakarta", img: "/media/jakarta.webp", code: null, coin: "dollars", credit: "Unsplash" },
];

export function Cities({ rates }: { rates: Partial<Record<CurrencyCode, number>> }) {
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>(".city") ?? [])];
    if (!items.length) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      items.forEach((el) => el.style.setProperty("--develop", "1"));
      return;
    }
    let raf = 0;
    const update = () => {
      const mid = window.innerHeight / 2;
      const midX = window.innerWidth / 2;
      for (const el of items) {
        const r = el.getBoundingClientRect();
        const dy = Math.abs(r.top + r.height / 2 - mid) / window.innerHeight;
        const dx = Math.abs(r.left + r.width / 2 - midX) / window.innerWidth;
        const d = Math.max(0, 1 - (dy * 1.6 + dx * 0.9));
        el.style.setProperty("--develop", d.toFixed(3));
      }
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    list.current?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section className="section cities" id="cities">
      <div className="wrap">
        <div className="section-head">
          <h2 className="h2">
            Good money,
            <span className="second">declined at the border.</span>
          </h2>
          <p>
            Millions of people hold cards that work at home and fail at a foreign checkout, or face limits and extra charges when
            they don't. With Plug they pay from a wallet in a currency they already hold.
          </p>
        </div>
      </div>
      <ul className="city-row" ref={list}>
        {CITIES.map((c) => (
          <li className="city" key={c.name}>
            <figure>
              <img src={c.img} alt={`Street scene in ${c.name}`} loading="lazy" />
              <figcaption>
                <span className="city-name serif">{c.name}</span>
                <span className="city-rate">
                  {c.code && rates[c.code] ? (
                    <>
                      Pay in {c.code} <span className="mono">· {fmt(rates[c.code]!)} per USD₮</span>
                    </>
                  ) : c.code ? (
                    <>Pay in {c.code}</>
                  ) : (
                    <>Pay in USD₮ or USDC</>
                  )}
                </span>
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <p className="wrap photo-credit">Photographs from Unsplash.</p>
    </section>
  );
}
