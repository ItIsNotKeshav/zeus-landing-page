// The not-found page: the shared nav, mode switch and storm, a 404 drawn in
// dither whose zero is the bolt-Z mark, and the address that went nowhere.
import { $ } from "./common.js";
import { shape } from "./dither.js";

const BOLT = new Path2D("M36.6 31Q35 31 35 32.6v9.3q0 1.6 1.6 1.6h29.8q1.6 0 .51 1.17L48.24 64.83Q47.15 66 48.75 66h6.8q1.6 0 .51 1.17L41.09 83.33Q40 84.5 38.4 84.5h-1.8Q35 84.5 35 86.1v9.3q0 1.6 1.6 1.6h54.8q1.6 0 1.6-1.6v-9.3q0-1.6-1.6-1.6H61.6q-1.6 0-.51-1.17L79.76 63.17Q80.85 62 79.25 62h-6.8q-1.6 0-.51-1.17L86.91 44.67Q88 43.5 89.6 43.5h1.8q1.6 0 1.6-1.6v-9.3q0-1.6-1.6-1.6z");

// The path the visitor asked for, as text, trimmed so it fits the bubble.
const path = decodeURI(location.pathname + location.search).slice(0, 80) || "/";
$("[data-lost-path]").textContent = path;

const code = {
  cell: innerWidth < 768 ? 3 : 4,
  fps: 8,
  paint(ctx, c, r) {
    // Two fours in Fraunces with the bolt-Z disc between them, as wide as fits.
    let size = Math.round(r * 1.25);
    const set = () => (ctx.font = `500 ${size}px Fraunces, Georgia, serif`);
    set();
    const four = ctx.measureText("4").width;
    const disc = size * 0.36;
    const gap = size * 0.06;
    let total = four * 2 + disc * 2 + gap * 2;
    if (total > c * 0.96) {
      size = Math.floor((size * c * 0.96) / total);
      set();
    }
    const f = ctx.measureText("4").width;
    const R = size * 0.36;
    const g = size * 0.06;
    total = f * 2 + R * 2 + g * 2;
    const x0 = (c - total) / 2;
    const base = r * 0.5 + size * 0.35;
    ctx.textBaseline = "alphabetic";
    ctx.fillText("4", x0, base);
    ctx.fillText("4", x0 + f + R * 2 + g * 2, base);
    const cx = x0 + f + g + R;
    const cy = base - size * 0.34;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    const s = (R * 1.05) / 62;
    ctx.translate(cx - 64 * s, cy - 64 * s);
    ctx.scale(s, s);
    ctx.fill(BOLT);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
  },
  light: (u, v) => 1 - v * 0.55,
  grain: 0.1,
};
Promise.all([document.fonts.load("500 200px Fraunces"), document.fonts.ready])
  .catch(() => {})
  .then(() => shape($('[data-shape="code"]'), code));
