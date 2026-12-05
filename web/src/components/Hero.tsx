import { useEffect, useRef } from "react";
import { VaultCard } from "./VaultCard";

export function Hero() {
  const video = useRef<HTMLVideoElement>(null);
  const root = useRef<HTMLElement>(null);

  // Slow parallax on the city and a slight sink of the headline as you scroll
  // away: the one ambient motion on the page.
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = Math.min(window.scrollY, window.innerHeight);
        el.style.setProperty("--scroll", String(y / window.innerHeight));
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) v.pause();
  }, []);

  return (
    <header className="hero" ref={root}>
      <div className="hero-media" aria-hidden>
        <video ref={video} autoPlay muted loop playsInline preload="auto" poster="/media/hero-poster.jpg">
          <source src="/media/hero-sm.mp4" media="(max-width: 760px)" type="video/mp4" />
          <source src="/media/hero.mp4" type="video/mp4" />
        </video>
        <div className="hero-tint" />
        <div className="hero-grain" />
      </div>

      <div className="wrap hero-grid">
        <div className="hero-copy">
          <h1 className="h1">
            Every store takes cards.
            <span className="second">Now they take you.</span>
          </h1>
          <p className="lead hero-lead">
            Paste a link to anything sold online. Pay from your wallet in dollars, pesos, reais or naira. Plug checks out
            with a card that nobody ever sees: not you, not your agent, not us.
          </p>
          <div className="hero-actions">
            <a className="btn primary" href="#buy">
              Paste a link
            </a>
            <a className="btn" href="#agents">
              Give your agent a card
            </a>
          </div>
        </div>
        <VaultCard />
      </div>
    </header>
  );
}
