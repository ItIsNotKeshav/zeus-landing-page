// Ordered dithering on small canvases: every field on the page is a grid of
// cells, each one lit or dark by comparing a shade (0..1) against a 4x4 Bayer
// matrix. The canvas holds one pixel per cell and is stretched with
// image-rendering: pixelated; a CSS mask (see .dither in style.css) cuts the
// gaps between the dots.

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];

// Value noise with a fixed permutation, so every visit draws the same clouds.
const PERM = new Uint8Array(512);
{
  let seed = 7;
  const order = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = order[i & 255];
}
const fade = (t) => t * t * (3 - 2 * t);
export function noise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = fade(x - xi);
  const yf = fade(y - yi);
  const a = PERM[(xi & 255) + PERM[yi & 255]];
  const b = PERM[((xi + 1) & 255) + PERM[yi & 255]];
  const c = PERM[(xi & 255) + PERM[(yi + 1) & 255]];
  const d = PERM[((xi + 1) & 255) + PERM[(yi + 1) & 255]];
  const top = a + (b - a) * xf;
  const bottom = c + (d - c) * xf;
  return (top + (bottom - top) * yf) / 255;
}
export const fbm = (x, y) => noise(x, y) * 0.62 + noise(x * 2.1 + 17.3, y * 2.1 + 9.1) * 0.27 + noise(x * 4.3 + 3.7, y * 4.3 + 31.9) * 0.11;
export const hash = (x, y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
// Dots take the canvas's CSS colour (see .dither in style.css), so they follow
// Dark and Light.
function cssColor(canvas) {
  const m = getComputedStyle(canvas).color.match(/[\d.]+/g);
  return m ? [Number(m[0]), Number(m[1]), Number(m[2])] : [233, 237, 244];
}
const DEVELOP_MS = 1400;

// A field fills its parent. `shade(x, y, cols, rows, t)` gives each cell's
// brightness; `alpha(v)` how strongly a lit cell shows. Fields that move only
// redraw while they are on screen, at a calm frame rate.
export function field(canvas, { cell = 3, shade, alpha = (v) => 0.28 + 0.72 * v, fps = 0, onDraw } = {}) {
  const ctx = canvas.getContext("2d");
  canvas.classList.add("dither");
  canvas.style.setProperty("--cell", `${cell}px`);
  let cols = 0;
  let rows = 0;
  let image = null;
  let visible = false;
  let last = 0;
  let raf = 0;
  // A field "develops" the first time it is seen: its dots come up from dark.
  let develop = reduced ? 1 : 0;
  let developStart = 0;
  const start = performance.now();
  let color = cssColor(canvas);
  document.addEventListener("zeus-mode", () => {
    // Wait for the new colours to apply, then redraw once.
    requestAnimationFrame(() => {
      color = cssColor(canvas);
      draw(performance.now());
    });
  });

  function size() {
    // Layout size, not the on-screen box, so entrance transforms don't shrink it.
    const parent = canvas.parentElement;
    cols = Math.max(1, Math.ceil(parent.clientWidth / cell));
    rows = Math.max(1, Math.ceil(parent.clientHeight / cell));
    canvas.width = cols;
    canvas.height = rows;
    canvas.style.width = `${cols * cell}px`;
    canvas.style.height = `${rows * cell}px`;
    image = ctx.createImageData(cols, rows);
    draw(performance.now());
  }

  function draw(now) {
    if (!image) return;
    const t = (now - start) / 1000;
    const data = image.data;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const v = shade(x, y, cols, rows, t) * develop;
        const i = (y * cols + x) * 4;
        if (v > bayer(x, y)) {
          data[i] = color[0];
          data[i + 1] = color[1];
          data[i + 2] = color[2];
          data[i + 3] = Math.round(255 * Math.min(1, alpha(v, x, y, cols, rows, t)));
        } else data[i + 3] = 0;
      }
    }
    ctx.putImageData(image, 0, 0);
    onDraw?.(t);
  }

  function tick(now) {
    raf = 0;
    if (!visible && develop >= 1) return;
    const developing = develop < 1;
    if (developing) {
      develop = Math.min(1, (now - developStart) / DEVELOP_MS);
      develop = 1 - Math.pow(1 - develop, 3);
      if ((now - developStart) >= DEVELOP_MS) develop = 1;
    }
    if (developing || (fps && now - last >= 1000 / fps)) {
      last = now;
      draw(now);
    }
    if (develop < 1 || (fps && !reduced && visible)) raf = requestAnimationFrame(tick);
  }

  new ResizeObserver(size).observe(canvas.parentElement);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !developStart && develop < 1) developStart = performance.now();
    if (visible && !raf && (develop < 1 || (fps && !reduced))) raf = requestAnimationFrame(tick);
  }).observe(canvas.parentElement);

  return { redraw: () => draw(performance.now()) };
}

// Text (or any shape drawn by `paint`) turned into dots: the shape's coverage
// times a soft light from above, with a little grain, so its edges and lower
// parts break up into the pattern.
export function shape(canvas, { cell = 4, paint, light = (u, v) => 0.4 + 0.6 * (1 - v), grain = 0.12, fps = 0 } = {}) {
  const mask = document.createElement("canvas");
  const mctx = mask.getContext("2d", { willReadFrequently: true });
  let cover = null;
  let w = 0;
  return field(canvas, {
    cell,
    fps,
    alpha: (v) => 0.55 + 0.45 * v,
    shade(x, y, cols, rows, t) {
      if (!cover || w !== cols * rows) {
        mask.width = cols;
        mask.height = rows;
        mctx.clearRect(0, 0, cols, rows);
        mctx.fillStyle = "#fff";
        paint(mctx, cols, rows);
        const px = mctx.getImageData(0, 0, cols, rows).data;
        cover = new Float32Array(cols * rows);
        for (let i = 0; i < cols * rows; i++) cover[i] = px[i * 4 + 3] / 255;
        w = cols * rows;
      }
      const c = cover[y * cols + x];
      if (!c) return 0;
      const n = fbm(x * 0.09 + t * 0.15, y * 0.09 - t * 0.1) - 0.5;
      return c * light(x / cols, y / rows) + n * grain * 2;
    },
  });
}
