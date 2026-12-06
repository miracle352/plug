import { useEffect } from "react";

// Things arrive as you reach them: headlines rise out of a mask, the rest
// fades up in a short stagger. Runs again when the page changes.

const TARGETS = [
  ".section-head > *",
  ".try-copy > *",
  ".try-visual",
  ".doc",
  ".route-wrap",
  ".city-row > *",
  ".agents-copy > *",
  ".agents-grid > :not(.agents-copy)",
  ".testers",
  ".ledger-list > li",
  ".footer-grid > *",
  ".receipt-head > *",
  ".receipt-side > *",
  ".rstep",
].join(",");

export function useReveal(key: string) {
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>(TARGETS)].filter((el) => !el.closest(".hero"));
    // Siblings that enter together get a small stagger.
    const groups = new Map<Element | null, number>();
    for (const el of els) {
      const n = groups.get(el.parentElement) ?? 0;
      groups.set(el.parentElement, n + 1);
      el.style.setProperty("--d", `${Math.min(n, 6) * 70}ms`);
      el.classList.add("rv");
    }
    // A headline hidden by its own clip never counts as visible, so headlines
    // are watched through their parent.
    const watch = new Map<Element, HTMLElement[]>();
    for (const el of els) {
      const key = el.classList.contains("h2") && el.parentElement ? el.parentElement : el;
      watch.set(key, [...(watch.get(key) ?? []), el]);
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          for (const el of watch.get(e.target) ?? []) el.classList.add("in");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.01 },
    );
    watch.forEach((_, key) => io.observe(key));
    return () => io.disconnect();
  }, [key]);
}
