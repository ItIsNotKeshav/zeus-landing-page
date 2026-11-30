// What both pages share: the nav, entrances, word-by-word headlines, the
// dither fields, and the download composer.
import { field, fbm, hash, smooth } from "./dither.js";

export const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const $ = (selector, el = document) => el.querySelector(selector);
export const $$ = (selector, el = document) => [...el.querySelectorAll(selector)];
document.documentElement.classList.add("js");

// Headlines arrive a word at a time, each rising out of a blur.
let wordIndex = 0;
for (const node of $$("[data-words]")) {
  const lines = node.querySelectorAll(".line").length ? $$(".line", node) : [node];
  for (const line of lines) {
    const words = line.textContent.trim().split(/\s+/);
    line.textContent = "";
    words.forEach((word, i) => {
      const span = document.createElement("span");
      span.className = "word";
      span.style.setProperty("--w", String(wordIndex++));
      span.textContent = word;
      line.append(span);
      if (i < words.length - 1) line.append(" ");
    });
  }
}

// The nav: transparent at the top, frosted once the page moves, out of the
// way while you read down and back the moment you scroll up.
const nav = $("[data-nav]");
let lastY = scrollY;
function onScroll() {
  const y = scrollY;
  nav.classList.toggle("is-top", y < 8);
  if (Math.abs(y - lastY) > 6) {
    nav.classList.toggle("is-hidden", y > lastY && y > 240);
    lastY = y;
  }
}
addEventListener("scroll", onScroll, { passive: true });
onScroll();

// Entrances: each part rises in turn as it comes on screen.
const reveal = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-in");
      reveal.unobserve(entry.target);
    }
  },
  { rootMargin: "0px 0px -12% 0px" },
);
for (const node of $$(".reveal, .is-said, .get")) reveal.observe(node);

// The dither fields, by kind. Each draws from the page's one noise.
const SHADES = {
  hero: {
    cell: 3,
    fps: 12,
    shade: (x, y, c, r, t) => {
      // Soft clouds, broken into a mosaic of blocks of different density.
      const bx = Math.floor(x / 8) * 8;
      const by = Math.floor(y / 8) * 8;
      const n = 0.5 * fbm(x * 0.028 + t * 0.05, y * 0.04 - t * 0.025) + 0.5 * fbm(bx * 0.03 + 40 + t * 0.04, by * 0.045);
      const lift = 0.1 * (1 - y / r);
      return smooth(0.34, 0.78, n + lift) * 0.98;
    },
    alpha: (v) => 0.22 + 0.7 * v,
  },
  falloff: {
    cell: 3,
    fps: 12,
    shade: (x, y, c, r, t) => {
      const dx = (x / c - 0.5) * 2;
      const fall = Math.pow(1 - y / r, 1.6) * Math.max(0, 1 - dx * dx);
      return fall * (0.35 + 0.75 * fbm(x * 0.04 + t * 0.05, y * 0.05));
    },
    alpha: (v) => 0.2 + 0.6 * v,
  },
  card: (canvas) => {
    const s = Number(canvas.dataset.seed || 1);
    return {
      cell: 3,
      fps: 8,
      shade: (x, y, c, r, t) => {
        const bx = Math.floor(x / 7) * 7;
        const by = Math.floor(y / 7) * 7;
        const n = 0.55 * fbm(x * 0.045 + s * 13.1 + t * 0.03, y * 0.055 + s * 7.7 - t * 0.02) + 0.45 * fbm(bx * 0.04 + s * 5.3, by * 0.05 + s * 2.1);
        return smooth(0.36, 0.86, n) * 0.8 * (0.7 + 0.3 * (1 - y / r));
      },
      alpha: (v) => 0.12 + 0.55 * v,
    };
  },
  grid: {
    cell: 3,
    fps: 8,
    shade: (x, y, c, r, t) => {
      if (x % 4 || y % 4) return 0;
      return 0.999;
    },
    alpha: (v, x, y, c, r, t) => {
      const n = fbm(x * 0.03 + t * 0.06, y * 0.04);
      return 0.06 + 0.6 * smooth(0.35, 0.85, n) * (0.4 + 0.6 * (x / c));
    },
  },
  stars: {
    cell: 3,
    fps: 10,
    shade: (x, y) => {
      const h = hash(x, y);
      if (h > 0.9935) return 0.999;
      return x % 5 || y % 5 ? 0 : 0.999;
    },
    alpha: (v, x, y, c, r, t) => {
      const h = hash(x, y);
      if (h > 0.9935) return 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * (0.8 + h * 2) + h * 9000));
      return 0.05;
    },
  },
  strip: {
    cell: 3,
    shade: (x, y, c, r) => Math.pow(x / c, 1.8) * (0.3 + 0.7 * fbm(x * 0.08, y * 0.3)) * 0.85,
    alpha: (v) => 0.2 + 0.5 * v,
  },
  planet: {
    cell: 4,
    fps: 10,
    shade: (x, y, c, r, t) => planet(x, y, c, r, t),
    alpha: (v) => 0.3 + 0.7 * v,
  },
};

// A planet rising at the foot of the download section, lit from above, and two
// small eclipses beside the card. Sizes are in cells.
function planet(x, y, c, r, t) {
  const cell = 4;
  const R = Math.max(c * 0.5, 260 / cell);
  const cx = c / 2;
  // The visible arc takes the bottom part of the section, whatever its height.
  const arc = Math.min(R * 0.62, r * 0.3);
  const cy = r - arc + R;
  const dx = x - cx;
  const dy = y - cy;
  const d = Math.sqrt(dx * dx + dy * dy);
  let v = 0;
  if (d < R) {
    const inner = R - d;
    const up = Math.max(0, -dy / d);
    // A bright limb that fades inward through the pattern, and a faint lit surface.
    const limb = Math.exp(-inner / 7) * (0.7 + 0.45 * up) + Math.exp(-inner / 26) * 0.2 * up;
    const surface = (0.05 + 0.16 * fbm(x * 0.035 + t * 0.03, y * 0.05)) * up * Math.exp(-inner / 90);
    v = Math.max(limb, surface);
  } else {
    v = Math.exp(-(d - R) / 5) * 0.7;
  }
  // Faint sky: a field of dots that fades toward the middle, where the words sit.
  const sky = fbm(x * 0.05 - t * 0.02, y * 0.05) * 0.26 * smooth(0.12, 0.5, Math.abs(x / c - 0.5) + 0.12 * (y / r));
  v = Math.max(v, sky);
  for (const [ex, ey, er] of eclipses(c, r)) {
    const ed = Math.hypot(x - ex, y - ey);
    if (ed < er) return 0;
    v = Math.max(v, Math.exp(-(ed - er) / (er * 0.42)) * 0.95);
  }
  return v;
}
const eclipses = (c, r) => {
  if (c < 150) return [[c * 0.12, 210 / 4, 5]];
  return [
    [c * 0.25, 340 / 4, 9],
    [c * 0.76, 420 / 4, 5],
  ];
};

for (const canvas of $$("canvas[data-field]")) {
  const kind = SHADES[canvas.dataset.field];
  if (!kind) continue;
  field(canvas, typeof kind === "function" ? kind(canvas) : kind);
}

// Download composer: pick a platform (we guess yours), the card says what you
// get and the link goes to the right place; the value types itself in.
const PLATFORMS = {
  windows: {
    value: "Windows · setup.exe",
    note: "<b>Windows</b> Installer for your user, no admin rights. SmartScreen warns once: choose More info, then Run anyway.",
    href: "https://github.com/ItIsNotKeshav/Zeus/releases/latest",
  },
  mac: {
    value: "macOS · Zeus.dmg",
    note: "<b>macOS</b> One disk image for Apple silicon and Intel. It is not signed by Apple yet, so the first time, right-click Zeus in Applications and choose Open.",
    href: "https://github.com/ItIsNotKeshav/Zeus/releases/latest",
  },
  linux: {
    value: "Linux · apt, dnf or zypper",
    note: "<b>Linux</b> .deb, .rpm, AppImage or .tar.gz, for x86_64 and aarch64. Add the signed repository once and updates come with the rest.",
    href: "https://itisnotkeshav.github.io/zeus-packages/",
  },
  source: {
    value: "source · cargo build",
    note: "<b>Source</b> Rust and cmake, then <code>cargo build --release</code>. Works on every platform.",
    href: "https://github.com/ItIsNotKeshav/Zeus",
  },
};
const guess = /Mac/.test(navigator.platform || navigator.userAgent) ? "mac" : /Linux|X11/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) ? "linux" : "windows";

for (const composer of $$("[data-composer]")) {
  const value = $("[data-composer-value]", composer);
  const note = $("[data-composer-note]", composer);
  const link = $("[data-composer-link]", composer);
  const group = $("[data-platforms]", composer);
  let typing = 0;
  const choose = (os, { animate = true } = {}) => {
    const p = PLATFORMS[os];
    for (const b of $$("button", group)) {
      const on = b.dataset.os === os;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    link.href = p.href;
    note.innerHTML = p.note;
    if (animate && !reduced) note.animate([{ opacity: 0, transform: "translateY(4px)", filter: "blur(2px)" }, { opacity: 1, transform: "none", filter: "none" }], { duration: 280, easing: "cubic-bezier(.2,0,0,1)" });
    clearInterval(typing);
    if (!animate || reduced) {
      value.textContent = p.value;
      return;
    }
    let n = 0;
    value.textContent = "";
    typing = setInterval(() => {
      value.textContent = p.value.slice(0, ++n);
      if (n >= p.value.length) clearInterval(typing);
    }, 34);
  };
  group.addEventListener("click", (event) => {
    const b = event.target.closest("button");
    if (b) choose(b.dataset.os);
  });
  group.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const buttons = $$("button", group);
    const at = buttons.findIndex((b) => b.getAttribute("aria-checked") === "true");
    const next = buttons[(at + step + buttons.length) % buttons.length];
    event.preventDefault();
    next.focus();
    choose(next.dataset.os);
  });
  choose(guess, { animate: false });
  // Type the guess in when the card first comes into view.
  new IntersectionObserver((entries, obs) => {
    if (!entries[0].isIntersecting) return;
    obs.disconnect();
    setTimeout(() => choose(guess), 500);
  }).observe(composer);
}

// Figures count up when they arrive.
const counters = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      counters.unobserve(entry.target);
      const node = entry.target;
      const to = Number(node.dataset.count);
      const decimals = Number(node.dataset.decimals || 0);
      if (reduced) continue;
      const startAt = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - startAt) / 1400);
        const e = 1 - Math.pow(1 - p, 4);
        node.textContent = (to * e).toFixed(decimals);
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  },
  { rootMargin: "0px 0px -10% 0px" },
);
for (const node of $$("[data-count]")) counters.observe(node);
