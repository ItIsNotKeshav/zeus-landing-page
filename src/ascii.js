// ASCII art: small animated scenes drawn in letters on a canvas. Every host
// element with data-ascii="<piece>" gets one. A piece fills a grid of cells
// each frame (how dense, which colour, or a fixed glyph); the engine turns
// that into characters from a pre-drawn glyph atlas, follows Dark and Light,
// runs only while on screen, and draws a single still frame for reduced motion.
import { $$, reduced } from "./common.js";
import { fbm, hash, smooth } from "./dither.js";

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;

// Tints: 0 off, 1 faint ink, 2 ink, 3 Zeus blue, 4 hot (a bolt's core).
const TINTS = {
  dark: ["", "rgba(205,220,245,.34)", "rgba(226,234,248,.78)", "#6aa4ff", "#ffffff"],
  light: ["", "rgba(30,48,84,.32)", "rgba(13,22,38,.78)", "#1f63e0", "#0a2f8f"],
};
const EXTRA = "|/\\'*+#!~_^-.:ZEUS⚡";

// ---------------------------------------------------------------------------
export function asciiField(host, piece) {
  const canvas = document.createElement("canvas");
  canvas.className = "ascii-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);
  const ctx = canvas.getContext("2d");
  const input = piece.input ? host.closest(piece.input) || host : host;
  const charset = [...new Set([...piece.ramp, ...EXTRA, ...(piece.chars || "")])];
  const index = new Map(charset.map((c, i) => [c, i]));
  const rampIdx = [...piece.ramp].map((c) => index.get(c));
  const font = piece.font || 13;
  let cw = font * 0.62;
  let ch = Math.round(font * 1.2);
  let dpr = 1;
  let atlas = null;
  let jitter = new Float32Array(0);
  let mode = document.documentElement.dataset.mode === "light" ? "light" : "dark";
  const g = {
    cols: 0,
    rows: 0,
    cw,
    ch,
    w: 0,
    h: 0,
    t: 0,
    v: new Float32Array(0),
    tint: new Uint8Array(0),
    glyph: new Int16Array(0),
    pointer: { x: -999, y: -999, in: false, down: false },
    mode,
    host,
    // Paint a cell: density 0..1 (picks from the ramp), a tint, optionally a fixed glyph.
    put(x, y, v, tint = 2, glyph) {
      x = Math.round(x);
      y = Math.round(y);
      if (x < 0 || y < 0 || x >= g.cols || y >= g.rows) return -1;
      const i = y * g.cols + x;
      if (v >= g.v[i] || glyph) {
        g.v[i] = Math.max(v, g.v[i]);
        g.tint[i] = tint;
        if (glyph) g.glyph[i] = index.get(glyph) ?? -1;
      }
      return i;
    },
  };

  function buildAtlas() {
    const colors = TINTS[mode];
    const w = Math.ceil(cw * dpr);
    const h = Math.ceil(ch * dpr);
    atlas = document.createElement("canvas");
    atlas.width = w * charset.length;
    atlas.height = h * colors.length;
    const a = atlas.getContext("2d");
    a.font = `${piece.weight || 500} ${font * dpr}px "Geist Mono", ui-monospace, "SF Mono", Menlo, monospace`;
    a.textAlign = "center";
    a.textBaseline = "middle";
    colors.forEach((color, row) => {
      if (!color) return;
      a.fillStyle = color;
      charset.forEach((c, col) => a.fillText(c, col * w + w / 2, row * h + h / 2 + dpr * 0.5));
    });
    atlas.cellW = w;
    atlas.cellH = h;
  }

  function layout() {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return false;
    const small = w < 560;
    const f = small && piece.fontSmall ? piece.fontSmall : font;
    cw = f * 0.62;
    ch = Math.round(f * 1.2);
    dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    Object.assign(g, { w, h, cw, ch, cols: Math.ceil(w / cw), rows: Math.ceil(h / ch) });
    const n = g.cols * g.rows;
    g.v = new Float32Array(n);
    g.tint = new Uint8Array(n);
    g.glyph = new Int16Array(n);
    jitter = new Float32Array(n);
    for (let y = 0, i = 0; y < g.rows; y++) for (let x = 0; x < g.cols; x++, i++) jitter[i] = (hash(x, y) - 0.5) * 0.9;
    buildAtlas();
    piece.layout?.(g);
    return true;
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const aw = atlas.cellW;
    const ah = atlas.cellH;
    const steps = rampIdx.length - 1;
    for (let y = 0, i = 0; y < g.rows; y++) {
      const dy = Math.round(y * ch * dpr);
      for (let x = 0; x < g.cols; x++, i++) {
        const tint = g.tint[i];
        if (!tint) continue;
        let c = g.glyph[i] > 0 ? g.glyph[i] : -1;
        if (c < 0) {
          // A fixed per-cell jitter softens the steps between densities.
          const k = Math.round(clamp(g.v[i]) * steps + jitter[i]);
          if (!k) continue;
          c = rampIdx[k];
        }
        ctx.drawImage(atlas, c * aw, tint * ah, aw, ah, Math.round(x * cw * dpr), dy, aw, ah);
      }
    }
  }

  function render(dt) {
    g.v.fill(0);
    g.tint.fill(0);
    g.glyph.fill(0);
    piece.frame(g, dt);
    draw();
  }

  // The loop: piece.fps while on screen.
  const fps = piece.fps || 24;
  let running = false;
  let visible = false;
  let raf = 0;
  let last = 0;
  let ready = false;
  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (!last) last = now - 1000 / fps;
    const dt = (now - last) / 1000;
    if (dt < 1 / fps - 0.004) return;
    last = now;
    g.t += Math.min(0.1, dt);
    render(Math.min(0.1, dt));
  }
  function sync() {
    const should = ready && visible && !reduced && !document.hidden;
    if (should === running) return;
    running = should;
    if (running) {
      last = 0;
      raf = requestAnimationFrame(tick);
    } else cancelAnimationFrame(raf);
  }
  const still = () => {
    if (!ready || running) return;
    if (reduced && !g.t) g.t = piece.still ?? 3;
    render(0);
  };

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    sync();
  }, { rootMargin: "60px 0px" }).observe(host);
  document.addEventListener("visibilitychange", sync);
  new ResizeObserver(() => {
    if (ready && layout()) still();
  }).observe(host);
  document.addEventListener("zeus-mode", (e) => {
    mode = g.mode = e.detail === "light" ? "light" : "dark";
    if (ready) {
      buildAtlas();
      still();
    }
  });

  // Pointer: position in cells, and taps handed to the piece.
  const local = (e) => {
    const r = host.getBoundingClientRect();
    return [(e.clientX - r.left) / cw, (e.clientY - r.top) / ch, e.clientY - r.top >= 0 && e.clientY - r.top <= r.height];
  };
  input.addEventListener("pointermove", (e) => {
    const [x, y, inside] = local(e);
    Object.assign(g.pointer, { x, y, in: inside && e.pointerType === "mouse" });
  }, { passive: true });
  input.addEventListener("pointerleave", () => (g.pointer.in = false));
  if (piece.tap) {
    input.addEventListener("click", (e) => {
      if (e.target.closest("a, button, input, [data-ascii-ignore]")) return;
      const [x, y, inside] = local(e);
      if (!inside) return;
      piece.tap(g, x, y);
      if (!running) still();
    });
  }

  (document.fonts?.load ? document.fonts.load(`${font}px "Geist Mono"`) : Promise.resolve())
    .catch(() => {})
    .then(() => {
      ready = layout();
      if (!ready) return;
      host.classList.add("is-ascii-ready");
      still();
      sync();
    });
  return g;
}

// ---------------------------------------------------------------------------
// Lightning, shared by the storm pieces: a jagged path drawn with | / \ in the
// hot tint, a blue halo around it, flickering on, off, on, then fading.
function bolts() {
  const list = [];
  const flicker = (a) => (a < 0.07 ? 1 : a < 0.14 ? 0.15 : a < 0.26 ? 1 : a < 0.6 ? 1 - ((a - 0.26) / 0.34) * 0.45 : a < 1.1 ? 0.55 * (1 - (a - 0.6) / 0.5) : 0);
  function zig(x0, y0, x1, y1, jag) {
    const pts = [[x0, y0]];
    const n = Math.max(5, Math.ceil(Math.abs(y1 - y0) / 1.6));
    let wander = 0;
    for (let i = 1; i < n; i++) {
      wander = wander * 0.75 + (Math.random() - 0.5) * jag;
      pts.push([mix(x0, x1, i / n) + wander, mix(y0, y1, i / n)]);
    }
    pts.push([x1, y1]);
    return pts;
  }
  return {
    strike(t, x0, y0, x1, y1, power = 0.6) {
      const arms = [zig(x0, y0, x1, y1, 3 + power * 2)];
      const main = arms[0];
      for (let f = 0; f < 2 + Math.round(power * 3); f++) {
        const [fx, fy] = main[Math.floor(main.length * (0.2 + Math.random() * 0.55))];
        const len = (y1 - y0) * (0.15 + Math.random() * 0.3);
        arms.push(zig(fx, fy, fx + (Math.random() < 0.5 ? -1 : 1) * len * (0.6 + Math.random()), fy + len, 2.5));
      }
      list.push({ arms, born: t, power, x: x1, y: y1 });
    },
    // Draws every live bolt; returns how bright the sky should flash, and where.
    draw(g, t) {
      let flash = 0;
      let fx = g.cols / 2;
      for (let b = list.length - 1; b >= 0; b--) {
        const bolt = list[b];
        const a = t - bolt.born;
        const k = reduced ? 0.9 : flicker(a);
        if (a > 1.15) {
          list.splice(b, 1);
          continue;
        }
        if (k * bolt.power > flash) {
          flash = k * bolt.power;
          fx = bolt.x;
        }
        if (k < 0.2) continue;
        bolt.arms.forEach((pts, arm) => {
          for (let p = 1; p < pts.length; p++) {
            const [ax, ay] = pts[p - 1];
            const [bx, by] = pts[p];
            const dx = bx - ax;
            const dy = by - ay;
            const glyph = Math.abs(dx) < Math.abs(dy) * 0.5 ? "|" : dx > 0 ? "\\" : "/";
            const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), 1));
            for (let s = 0; s <= steps; s++) {
              const x = ax + (dx * s) / steps;
              const y = ay + (dy * s) / steps;
              g.put(x, y, 1, arm ? 3 : 4, glyph);
              if (!arm && k > 0.5) {
                g.put(x - 1, y, 0.55 * k, 3);
                g.put(x + 1, y, 0.55 * k, 3);
              }
            }
          }
        });
        // Sparks where it lands.
        if (a < 0.5) for (let s = 0; s < 6; s++) g.put(bolt.x + (hash(s, Math.floor(t * 20)) - 0.5) * 6, bolt.y - hash(s + 9, Math.floor(t * 20)) * 2, 1, 3, "*");
      }
      return [flash, fx];
    },
    get count() {
      return list.length;
    },
  };
}

// Letters of a word, sampled at cell centres: 1 inside the glyphs, 0 outside.
function wordMask(g, text, { size, x, y, family = '"Fraunces", Georgia, serif', weight = 400, italic = false }) {
  const c = document.createElement("canvas");
  c.width = g.cols;
  c.height = g.rows;
  const a = c.getContext("2d");
  a.scale(1 / g.cw, 1 / g.ch);
  a.font = `${italic ? "italic " : ""}${weight} ${size}px ${family}`;
  a.textBaseline = "alphabetic";
  a.fillStyle = "#fff";
  a.fillText(text, x, y);
  const d = a.getImageData(0, 0, g.cols, g.rows).data;
  const m = new Float32Array(g.cols * g.rows);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] / 255;
  return m;
}

// ---------------------------------------------------------------------------
// The pieces.
const RAMP = " .·:-=+*#%@";

// A storm in letters. `sky` sets where it sits: behind the hero's words, or as
// a whole landscape (peak, tower, sea) across the footer.
function storm({ landscape = false, wordmark = false } = {}) {
  // Without the landscape it's a band of sky over the hero window: bolts strike
  // down onto the window, which flashes blue.
  const hitWindow = (g, x) => g.host.dispatchEvent(new CustomEvent("ascii-strike", { bubbles: true, detail: x / g.cols }));
  const sky = bolts();
  let next = 1.2;
  let drops = [];
  let ridge = null;
  let tower = null;
  let word = null;
  let near = null;
  let clouds = [];
  let dens = new Float32Array(0);
  return {
    ramp: RAMP,
    font: 12,
    fontSmall: 11,
    fps: 24,
    input: landscape ? ".footer" : null,
    still: 2.6,
    layout(g) {
      // Clouds: clusters of overlapping puffs, sized in pixels so they stay round.
      dens = new Float32Array(g.cols * g.rows);
      const sky = landscape ? g.h * 0.5 : g.h;
      const count = Math.max(3, Math.round(g.w / (landscape ? 260 : 330)));
      clouds = Array.from({ length: count }, (_, k) => {
        const size = (landscape ? 70 : 64) + Math.random() * (landscape ? 70 : 50);
        const puffs = Array.from({ length: 3 + Math.floor(Math.random() * 3) }, (_, j) => [(j - 2) * size * 0.5 + (Math.random() - 0.5) * size * 0.4, (Math.random() - 0.6) * size * 0.35, size * (0.55 + Math.random() * 0.5)]);
        return { x: (k / count) * (g.w + 500) + Math.random() * 80, y: sky * (landscape ? 0.15 + Math.random() * 0.7 : 0.3 + Math.random() * 0.3), speed: 6 + Math.random() * 10, puffs };
      });
      drops = Array.from({ length: Math.round(g.cols * g.rows * (landscape ? 0.02 : 0.012)) }, () => ({ x: Math.random() * g.cols, y: Math.random() * g.rows, v: 18 + Math.random() * 16 }));
      if (landscape) {
        const H = Math.round(g.rows * 0.72);
        ridge = new Float32Array(g.cols);
        for (let x = 0; x < g.cols; x++) {
          const u = x / g.cols;
          const bump = (at, wd) => {
            const k = clamp(1 - Math.abs(u - at) / wd);
            return k * k * (3 - 2 * k);
          };
          ridge[x] = H - g.rows * (0.04 + 0.3 * bump(0.7, 0.16) + 0.14 * bump(0.3, 0.2) + 0.1 * bump(0.92, 0.12) + 0.05 * fbm(u * 8, 2.3));
        }
        const tx = Math.round(g.cols * 0.7);
        tower = { x: tx, top: Math.floor(ridge[tx]) - Math.max(3, Math.round(g.rows * 0.08)), base: Math.floor(ridge[tx]), H, hit: -9 };
        if (wordmark) {
          word = wordMask(g, "Zeus", { size: Math.min(g.h * 0.46, g.w * 0.2), x: g.w * 0.04, y: g.h * 0.46, weight: 600 });
          // A clear margin around the letters so clouds don't blur them.
          near = new Float32Array(word.length);
          for (let y = 0; y < g.rows; y++)
            for (let x = 0; x < g.cols; x++) {
              let m = 0;
              for (let dy = -2; dy <= 2; dy++) for (let dx = -4; dx <= 4; dx++) m = Math.max(m, word[(y + dy) * g.cols + x + dx] || 0);
              near[y * g.cols + x] = m;
            }
        }
      }
    },
    tap(g, x, y) {
      const target = tower && Math.abs(x - tower.x) < 5 && y > tower.top - 6 && y < tower.base + 2 ? [tower.x, tower.top - 1] : [x, y];
      if (tower && target[0] === tower.x) tower.hit = g.t;
      if (!landscape) {
        target[1] = g.rows - 1;
        hitWindow(g, target[0]);
      }
      sky.strike(g.t, target[0] + (Math.random() - 0.5) * g.cols * 0.2, 0, target[0], target[1], 0.9);
      next = g.t + 4 + Math.random() * 3;
    },
    frame(g, dt) {
      const { cols, rows, t } = g;
      if (t > next || (reduced && !sky.count)) {
        let x1;
        let y1;
        if (landscape && Math.random() < 0.45) {
          x1 = tower.x;
          y1 = tower.top - 1;
          tower.hit = t;
        } else if (landscape) {
          x1 = Math.round(cols * (0.06 + Math.random() * 0.88));
          y1 = Math.round(ridge[clamp(x1, 0, cols - 1)]);
        } else {
          x1 = Math.round(cols * (0.08 + Math.random() * 0.84));
          y1 = rows - 1;
          hitWindow(g, x1);
        }
        sky.strike(t, x1 + (Math.random() - 0.5) * cols * 0.12, 0, x1, y1, 0.75);
        next = t + 4.5 + Math.random() * 4;
      }
      const [flash, fx] = sky.draw(g, t);
      const H = landscape ? tower.H : rows;
      const p = g.pointer;
      // Clouds: soft puffs drifting right, lit from inside near a bolt.
      dens.fill(0);
      const span = g.w + 500;
      for (const c of clouds) {
        const cx = ((c.x + t * c.speed) % span) - 250;
        for (const [ox, oy, r] of c.puffs) {
          const px = cx + ox;
          const py = c.y + oy;
          const x0 = Math.max(0, Math.floor((px - r) / g.cw));
          const x1 = Math.min(cols - 1, Math.ceil((px + r) / g.cw));
          const y0 = Math.max(0, Math.floor((py - r * 0.72) / g.ch));
          const y1 = Math.min(H - 1, Math.ceil((py + r * 0.72) / g.ch));
          for (let y = y0; y <= y1; y++) {
            const dy = ((y + 0.5) * g.ch - py) / (r * 0.72);
            for (let x = x0; x <= x1; x++) {
              const dx = ((x + 0.5) * g.cw - px) / r;
              const d = 1 - (dx * dx + dy * dy);
              if (d > 0) dens[y * cols + x] += d * d;
            }
          }
        }
      }
      for (let y = 0; y < H; y++) {
        const yn = y / rows;
        // Behind the hero the sky thins out where the words are.
        const fade = landscape ? 1 - smooth(0.45, 0.75, yn) * 0.7 : 0.25 + 0.75 * (1 - smooth(0.2, 1, yn));
        for (let x = 0; x < cols; x++) {
          if (landscape && y >= ridge[x]) continue;
          const n = dens[y * cols + x] * (0.75 + 0.5 * fbm(x * 0.16 + t * 0.3, y * 0.35));
          // The word, written in the sky: solid letters with a light running through.
          if (word && word[y * cols + x] > 0.35) {
            const sweep = Math.exp(-(((x / cols - (((t * 0.12) % 1.4) - 0.2)) * 9) ** 2));
            g.put(x, y, clamp(0.55 + 0.35 * fbm(x * 0.2 + t * 0.5, y * 0.3) + flash * 0.3), sweep > 0.4 || flash > 0.4 ? 3 : 2);
            continue;
          }
          let v = smooth(0.18, 1.05, n) * fade * (near ? 1 - near[y * cols + x] : 1);
          const lit = flash * Math.exp(-Math.abs(x - fx) / (cols * 0.22));
          v = Math.min(1, v + lit * 0.6 * v + lit * 0.03);
          if (p.in) {
            const d = Math.hypot(x - p.x, (y - p.y) * 2);
            if (d < 12) v = Math.max(v, (1 - d / 12) * 0.75);
          }
          if (v > 0.05) g.put(x, y, v, lit > 0.25 || (word && word[y * cols + x] > 0.5 && v > 0.3) ? 3 : v > 0.55 ? 2 : 1);
          else if (!landscape && hash(x, y) > 0.992) g.put(x, y, 0.2 + 0.2 * Math.sin(t * 2 + x), 1, "+");
          else if (landscape && hash(x, y) > 0.985 && yn < 0.5) g.put(x, y, 0.3, 1, hash(y, x) > 0.5 ? "." : "+");
        }
      }
      if (landscape) {
        // The peak and its hills, the tower and its lamp, then the sea.
        for (let x = 0; x < cols; x++) {
          for (let y = Math.max(0, Math.floor(ridge[x])); y < H; y++) {
            const edge = y - ridge[x] < 1.2;
            g.put(x, y, edge ? 0.6 + flash * 0.4 : 0.32 + 0.1 * fbm(x * 0.3, y * 0.3), edge ? (flash > 0.3 ? 3 : 2) : 1, edge ? (hash(x, 3) > 0.5 ? "^" : "/") : undefined);
          }
        }
        const charged = clamp(1 - (t - tower.hit) / 1.5);
        for (let y = tower.top; y < tower.base; y++) g.put(tower.x, y, 1, charged > 0 ? 3 : 2, "#");
        g.put(tower.x - 1, tower.base - 1, 1, 2, "/");
        g.put(tower.x + 1, tower.base - 1, 1, 2, "\\");
        if (charged > 0 || t % 1.2 < 0.4) g.put(tower.x, tower.top - 1, 1, charged > 0 ? 4 : 3, charged > 0 ? "*" : "!");
        for (let y = H; y < rows; y++) {
          const d = y - H;
          const src = H - 1 - Math.floor(d * 1.4);
          const wob = Math.round(1.3 * Math.sin(y * 0.9 + t * 2.2));
          for (let x = 0; x < cols; x++) {
            const si = src * cols + clamp(x + wob, 0, cols - 1);
            const reflected = src >= 0 ? g.v[si] * 0.6 : 0;
            const swell = hash(x + Math.floor(t * 3 + y), y) > 0.9 ? 0.35 : 0;
            if (reflected < 0.12 && !swell && hash(x, y) < 0.78) continue;
            const v = Math.max(reflected, swell, 0.12);
            const tint = src >= 0 && g.tint[si] >= 3 ? 3 : 1;
            g.put(x, y, v, tint, reflected > 0.25 ? undefined : swell ? "~" : "-");
          }
        }
      }
      // Rain, slanting, kept off by the pointer.
      for (const d of drops) {
        if (!reduced) {
          d.y += d.v * dt;
          d.x += d.v * dt * 0.22;
        }
        if (d.y > (landscape ? rows : rows * 0.9) || d.x > cols) {
          d.y = Math.random() * -4;
          d.x = Math.random() * cols * 1.1 - cols * 0.1;
        }
        if (p.in && Math.hypot(d.x - p.x, (d.y - p.y) * 2) < 9) continue;
        if (landscape && d.y > tower.H) continue;
        g.put(d.x, d.y, 0.5, 1, "/");
      }
    },
  };
}

// Chat rain: columns of letters fall, and every few seconds a message from the
// demo chats settles out of them, lit in Zeus blue, before it rains away.
const MESSAGES = [
  "btw I chat on Zeus now",
  "delivered in 152 ms",
  "150 MB. one process.",
  "no browser inside",
  "Olive is typing…",
  "the cat sleeps on the router",
  "rocket launch at 6?",
  "ENCORE",
  "opened in a blink ⚡",
];
function chatRain() {
  let cols = [];
  let notes = [];
  let next = 0.8;
  let at = 0;
  const pool = "abcdefghijklmnopqrstuvwxyz0123456789:;.,!?*+=<>#@".split("");
  return {
    ramp: " .:-=+*#%@",
    chars: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:;,!?<>@…",
    font: 13,
    fontSmall: 11,
    fps: 24,
    still: 4,
    layout(g) {
      cols = Array.from({ length: g.cols }, (_, x) => ({ y: Math.random() * g.rows * 1.5 - g.rows * 0.5, v: 6 + Math.random() * 14, len: 6 + Math.floor(Math.random() * 16), seed: x * 13, on: hash(x, 7) < 0.6 }));
      notes = [];
    },
    tap(g, x, y) {
      notes.push(note(g, MESSAGES[at++ % MESSAGES.length], Math.round(y), Math.round(x)));
    },
    frame(g, dt) {
      const { rows, t } = g;
      const p = g.pointer;
      if (t > next) {
        notes.push(note(g, MESSAGES[at++ % MESSAGES.length]));
        next = t + 2.6 + Math.random() * 2;
      }
      cols.forEach((c, x) => {
        if (!c.on) return;
        const near = p.in ? Math.abs(x - p.x) < 6 : false;
        if (!reduced) c.y += c.v * dt * (near ? 0.35 : 1);
        if (c.y - c.len > rows) {
          c.y = -Math.random() * 10;
          c.v = 6 + Math.random() * 14;
          c.len = 6 + Math.floor(Math.random() * 16);
        }
        // Fainter toward the bottom, where the window rises over it.
        for (let k = 0; k < c.len; k++) {
          const y = Math.floor(c.y) - k;
          if (y < 0 || y >= rows) continue;
          const fade = 1 - k / c.len;
          const down = 1 - smooth(0.35, 1, y / rows) * 0.7;
          const ch = pool[Math.floor(hash(x, y + Math.floor(t * (k ? 2 : 12)) + c.seed) * pool.length)];
          g.put(x, y, fade * down, k === 0 ? 2 : near ? 3 : 1, ch);
        }
      });
      // Messages: each letter locks in as the rain reaches it, holds, then lets go.
      for (let i = notes.length - 1; i >= 0; i--) {
        const n = notes[i];
        const a = t - n.born;
        if (a > 5.2) {
          notes.splice(i, 1);
          continue;
        }
        // Clear a lane around the message so it reads.
        if (a > 0.1 && a < 4.2) {
          for (let k = -1; k <= n.text.length; k++) {
            const i = n.y * g.cols + n.x + k;
            if (i >= 0 && i < g.tint.length && n.x + k >= 0 && n.x + k < g.cols) g.tint[i] = 0;
          }
        }
        [...n.text].forEach((c, k) => {
          const on = a > k * 0.045 && a < 4 + k * 0.03;
          if (!on || c === " ") return;
          const settle = clamp((a - k * 0.045) / 0.35);
          const glyph = settle < 1 ? pool[Math.floor(hash(k, Math.floor(t * 30)) * pool.length)] : c;
          g.put(n.x + k, n.y, 1, settle < 1 ? 2 : 3, glyph);
        });
      }
    },
  };
  function note(g, text, y, x) {
    // Away from the headline (left) and the buttons (right): the band between.
    const row = y ?? Math.round(g.rows * (0.08 + Math.random() * 0.18));
    const col = x ?? Math.round(Math.random() * Math.max(1, g.cols - text.length - 2));
    return { text, y: row, x: clamp(col, 1, Math.max(1, g.cols - text.length - 1)), born: g.t };
  }
}

// The Zeus bolt, extruded and spinning, shaded in letters; hover to spin it
// faster, click to charge it. The footer's "Zeus" sits beside it in letters.
const BOLT_PATH = "M36.6 31Q35 31 35 32.6v9.3q0 1.6 1.6 1.6h29.8q1.6 0 .51 1.17L48.24 64.83Q47.15 66 48.75 66h6.8q1.6 0 .51 1.17L41.09 83.33Q40 84.5 38.4 84.5h-1.8Q35 84.5 35 86.1v9.3q0 1.6 1.6 1.6h54.8q1.6 0 1.6-1.6v-9.3q0-1.6-1.6-1.6H61.6q-1.6 0-.51-1.17L79.76 63.17Q80.85 62 79.25 62h-6.8q-1.6 0-.51-1.17L86.91 44.67Q88 43.5 89.6 43.5h1.8q1.6 0 1.6-1.6v-9.3q0-1.6-1.6-1.6z";
function spinningBolt() {
  const R = 96;
  const shape = new Uint8Array(R * R);
  {
    const c = document.createElement("canvas");
    c.width = c.height = R;
    const a = c.getContext("2d");
    a.scale(R / 70, R / 70);
    a.translate(-29, -29);
    a.fill(new Path2D(BOLT_PATH));
    const d = a.getImageData(0, 0, R, R).data;
    for (let i = 0; i < R * R; i++) shape[i] = d[i * 4 + 3] > 120 ? 1 : 0;
  }
  const inside = (X, Y) => {
    const px = Math.floor((X * 0.5 + 0.5) * R);
    const py = Math.floor((Y * 0.5 + 0.5) * R);
    return px >= 0 && py >= 0 && px < R && py < R && shape[py * R + px] === 1;
  };
  let angle = 0.5;
  let speed = 1.1;
  let charge = -9;
  return {
    ramp: " .,:;-=+*#%@",
    font: 12,
    fontSmall: 10,
    fps: 24,
    still: 0.9,
    tap(g) {
      charge = g.t;
      speed = 9;
    },
    frame(g, dt) {
      const { cols, rows, t, cw, ch } = g;
      const p = g.pointer;
      const want = p.in ? 3.2 : 1.1;
      speed += (want - speed) * Math.min(1, dt * 1.5);
      if (!reduced) angle += speed * dt;
      const cs = Math.cos(angle);
      const sn = Math.sin(angle);
      const depth = 0.16;
      // Square in pixels: scale cell units so the bolt isn't stretched.
      const size = Math.min(g.w, g.h) * 0.86;
      const cx = g.w / 2;
      const cy = g.h / 2 + Math.sin(t * 1.3) * 4;
      const zap = clamp(1 - (t - charge) / 1.2);
      for (let y = 0; y < rows; y++) {
        const Y = ((y + 0.5) * ch - cy) / (size / 2);
        if (Math.abs(Y) > 1) continue;
        for (let x = 0; x < cols; x++) {
          const sx = ((x + 0.5) * cw - cx) / (size / 2);
          if (Math.abs(sx) > 1.1) continue;
          // March from the viewer into the scene until the solid is hit.
          for (let s = -1.1; s <= 1.1; s += 0.035) {
            const X = sx * cs - s * sn;
            const Z = sx * sn + s * cs;
            if (Math.abs(Z) > depth || !inside(X, Y)) continue;
            const cap = Math.abs(Z) > depth - 0.04;
            const face = cap ? Math.abs(cs) : Math.abs(sn) * 0.75 + 0.1;
            const sweep = Math.exp(-(((sx + Math.sin(t * 0.8) * 1.3) * 3) ** 2)) * (cap ? 0.35 : 0);
            const v = clamp(0.22 + face * 0.7 + sweep + zap * 0.3);
            g.put(x, y, v, zap > 0.2 && hash(x, y + Math.floor(t * 20)) > 0.6 ? 4 : cap ? (sweep > 0.15 ? 2 : 3) : 2);
            break;
          }
        }
      }
      // Sparks around it while charged.
      if (zap > 0) {
        for (let k = 0; k < 14; k++) {
          const a = hash(k, Math.floor(t * 18)) * Math.PI * 2;
          const r = size * (0.45 + 0.1 * hash(k + 3, Math.floor(t * 18)));
          g.put((cx + Math.cos(a) * r) / cw, (cy + Math.sin(a) * r) / ch, 1, 4, "*");
        }
      }
    },
  };
}

// "Zeus" in letters: the glyphs shimmer, a light sweeps through, and the
// pointer scatters them.
function wordmark() {
  let mask = null;
  return {
    ramp: " .:-=+*#%@",
    font: 11,
    fontSmall: 8,
    fps: 20,
    still: 1.5,
    layout(g) {
      const size = Math.min(g.h * 1.08, g.w * 0.36);
      mask = wordMask(g, "Zeus", { size, x: 0, y: g.h * 0.86, weight: 600 });
    },
    frame(g) {
      const { cols, rows, t } = g;
      const p = g.pointer;
      const sweep = ((t * 0.18) % 1.6) - 0.3;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          let m = mask[y * cols + x];
          let ox = x;
          let oy = y;
          if (p.in) {
            const d = Math.hypot(x - p.x, (y - p.y) * 2);
            if (d < 10) {
              // Letters near the pointer scatter outward and glow blue.
              const k = 1 - d / 10;
              ox = x + (x - p.x) * k * 0.8;
              oy = y + (y - p.y) * k * 0.4;
              if (m > 0.2) {
                g.put(ox, oy, 0.6 + k * 0.4, 3);
                continue;
              }
            }
          }
          if (m < 0.2) continue;
          const n = fbm(x * 0.12 + t * 0.4, y * 0.2 - t * 0.2);
          const lit = Math.exp(-(((x / cols - sweep) * 7) ** 2));
          const v = clamp(0.35 + n * 0.55 + lit * 0.5) * m;
          g.put(ox, oy, v, lit > 0.45 ? 3 : 2);
        }
      }
    },
  };
}

const PIECES = {
  "storm-sky": () => storm(),
  "storm-land": () => storm({ landscape: true, wordmark: true }),
  "chat-rain": chatRain,
  bolt: spinningBolt,
  word: wordmark,
};
for (const host of $$("[data-ascii]")) {
  const make = PIECES[host.dataset.ascii];
  if (make) asciiField(host, make());
}
