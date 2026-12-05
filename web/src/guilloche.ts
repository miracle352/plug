// Guilloché: the engraved rosettes on banknotes and cards, drawn as families
// of epitrochoids. Each "band" is one curve family; drawing several copies of
// it at slightly shifted phases gives the woven, moiré look of security print.

export type Band = {
  R: number; // fixed circle
  r: number; // rolling circle (negative = hypotrochoid)
  d: number; // pen distance
  copies: number; // how many phase-shifted copies
  spread: number; // phase shift between copies (radians)
  scale: number; // fraction of the canvas' half-size
  color: string;
  width: number;
};

function gcd(a: number, b: number): number {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

function drawBand(ctx: CanvasRenderingContext2D, cx: number, cy: number, half: number, b: Band, phase: number) {
  const { R, r, d } = b;
  const k = (R + r) / r;
  // The curve closes after r / gcd(R, r) turns.
  const turns = Math.abs(r) / gcd(R, r);
  const steps = Math.min(4000, Math.max(900, Math.round(turns * 360)));
  const size = R + Math.abs(r) + Math.abs(d);
  const s = (half * b.scale) / size;
  ctx.strokeStyle = b.color;
  ctx.lineWidth = b.width;
  for (let c = 0; c < b.copies; c++) {
    const p = phase + c * b.spread;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2 * turns;
      const x = (R + r) * Math.cos(t) - d * Math.cos(k * t + p);
      const y = (R + r) * Math.sin(t) - d * Math.sin(k * t + p);
      if (i === 0) ctx.moveTo(cx + x * s, cy + y * s);
      else ctx.lineTo(cx + x * s, cy + y * s);
    }
    ctx.stroke();
  }
}

export function drawRosette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bands: Band[],
  phase: number,
  center: [number, number] = [0.5, 0.5],
) {
  const half = Math.min(w, h) / 2;
  for (const b of bands) drawBand(ctx, w * center[0], h * center[1], half, b, phase);
}

export const CARD_BANDS: Band[] = [
  { R: 60, r: 7, d: 24, copies: 6, spread: 0.06, scale: 1.55, color: "rgba(110,150,134,0.18)", width: 0.6 },
  { R: 45, r: 8, d: 30, copies: 5, spread: 0.08, scale: 1.05, color: "rgba(231,228,216,0.16)", width: 0.55 },
  { R: 33, r: -4, d: 14, copies: 4, spread: 0.1, scale: 0.6, color: "rgba(252,255,82,0.22)", width: 0.5 },
];

export const BORDER_BANDS: Band[] = [
  { R: 80, r: 3, d: 9, copies: 3, spread: 0.05, scale: 0.98, color: "rgba(62,90,80,0.55)", width: 0.5 },
];

// Runs `draw` on a canvas every frame, sized to its element and the device
// pixel ratio, pausing when off screen. Reduced motion draws one still frame.
export function animateCanvas(canvas: HTMLCanvasElement, draw: (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void) {
  const ctx = canvas.getContext("2d")!;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let raf = 0;
  let visible = true;
  let w = 0;
  let h = 0;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    w = rect.width;
    h = rect.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (still) frame(0);
  };
  const frame = (now: number) => {
    ctx.clearRect(0, 0, w, h);
    draw(ctx, w, h, now / 1000);
  };
  const loop = (now: number) => {
    if (visible) frame(now);
    raf = requestAnimationFrame(loop);
  };

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
  io.observe(canvas);
  resize();
  if (!still) raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
  };
}
