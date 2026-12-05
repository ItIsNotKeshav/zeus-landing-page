// What both pages share: the nav, entrances, word-by-word headlines, the
// dither fields, and the download composer.
import { field, fbm, hash, smooth } from "./dither.js";
import { latestReady } from "./live-release.js";

export const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const $ = (selector, el = document) => el.querySelector(selector);
export const $$ = (selector, el = document) => [...el.querySelectorAll(selector)];
document.documentElement.classList.add("js");

// Headlines arrive a word at a time, each rising out of a blur. Words inside
// <em> keep their italic.
let wordIndex = 0;
for (const node of $$("[data-words]")) {
  const lines = node.querySelectorAll(".line").length ? $$(".line", node) : [node];
  for (const line of lines) {
    const tokens = [];
    for (const child of [...line.childNodes]) {
      const em = child.nodeName === "EM";
      for (const word of child.textContent.split(/(\s+)/)) if (word) tokens.push({ word, em });
    }
    line.textContent = "";
    for (const { word, em } of tokens) {
      if (/^\s+$/.test(word)) {
        line.append(" ");
        continue;
      }
      const span = document.createElement("span");
      span.className = em ? "word is-em" : "word";
      span.style.setProperty("--w", String(wordIndex++));
      span.textContent = word;
      line.append(span);
    }
  }
}

// Dark or Light: follows the system until the switch is used, then remembers.
const root = document.documentElement;
const lightScheme = matchMedia("(prefers-color-scheme: light)");
const storedMode = () => {
  try {
    return localStorage.getItem("zeus-site-mode");
  } catch {
    return null;
  }
};
function setMode(mode, { animate = false } = {}) {
  if (animate && !reduced) {
    root.classList.add("is-switching");
    setTimeout(() => root.classList.remove("is-switching"), 500);
  }
  root.dataset.mode = mode;
  for (const b of $$("[data-mode-switch]")) b.setAttribute("aria-label", mode === "dark" ? "Switch to Light" : "Switch to Dark");
  for (const img of $$("img[data-light]")) {
    const src = img.dataset[mode];
    if (img.getAttribute("src") === src) continue;
    if (animate && !reduced) {
      img.animate([{ opacity: 1 }, { opacity: 0.2 }, { opacity: 1 }], { duration: 500, easing: "cubic-bezier(.2,0,0,1)" });
      setTimeout(() => (img.src = src), 220);
    } else img.src = src;
  }
  document.dispatchEvent(new CustomEvent("zeus-mode", { detail: mode }));
}
setMode(root.dataset.mode === "light" ? "light" : "dark");
for (const b of $$("[data-mode-switch]")) {
  b.addEventListener("click", () => {
    const next = root.dataset.mode === "light" ? "dark" : "light";
    try {
      localStorage.setItem("zeus-site-mode", next);
    } catch {}
    setMode(next, { animate: true });
  });
}
lightScheme.addEventListener("change", (e) => {
  if (!storedMode()) setMode(e.matches ? "light" : "dark", { animate: true });
});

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

// Lightning, from the old site's storm: every few seconds a jagged bolt is
// drawn into a field, flickers, and lights the whole field for a moment.
// Sizes are in cells. `lane(c, r)` picks where it starts, `ground(x, c, r)`
// where it stops.
function makeStorm({ every = [5, 10], lane, ground }) {
  let mask = null;
  let born = -10;
  let next = 1.8 + Math.random() * 2.5;
  let level = 0;
  let cols = 0;
  function build(c, r) {
    mask = new Float32Array(c * r);
    const put = (x, y, v) => {
      x = Math.round(x);
      y = Math.round(y);
      if (x < 0 || y < 0 || x >= c || y >= r) return;
      const i = y * c + x;
      if (mask[i] < v) mask[i] = v;
    };
    const line = (x0, y0, x1, y1, w) => {
      const steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1));
      for (let k = 0; k <= steps; k++) {
        const x = x0 + ((x1 - x0) * k) / steps;
        const y = y0 + ((y1 - y0) * k) / steps;
        put(x, y, 1);
        for (let d = 1; d <= w + 2; d++) {
          const v = d <= w ? 0.9 : 0.42 / (d - w);
          put(x - d, y, v);
          put(x + d, y, v);
        }
      }
    };
    const walk = (x, y, drift, stop, w, depth) => {
      while (y < stop) {
        const nx = x + drift + (Math.random() - 0.5) * 5;
        const ny = y + 1.5 + Math.random() * 2.5;
        line(x, y, nx, ny, w);
        if (depth < 2 && Math.random() < 0.07) {
          const side = Math.random() < 0.5 ? -1 : 1;
          walk(nx, ny, side * (0.8 + Math.random()), Math.min(stop, ny + (stop - ny) * (0.2 + Math.random() * 0.35)), Math.max(0, w - 1), depth + 1);
        }
        x = nx;
        y = ny;
      }
    };
    const x0 = lane(c, r);
    walk(x0, 0, (Math.random() - 0.5) * 0.6, ground(x0, c, r), 1, 0);
  }
  return {
    // Called once per frame, before the cells are shaded.
    update(c, r, t) {
      if (reduced) return;
      if (!mask || cols !== c * r) {
        cols = c * r;
        mask = null;
      }
      if (t >= next) {
        born = t;
        next = t + every[0] + Math.random() * (every[1] - every[0]);
        build(c, r);
      }
      const a = t - born;
      // On, a quick dark beat, back on, then fading out.
      level = a < 0.12 ? 1 : a < 0.2 ? 0.12 : a < 0.6 ? 1 - ((a - 0.2) / 0.4) * 0.45 : a < 1.1 ? 0.55 * (1 - (a - 0.6) / 0.5) : 0;
      if (!level) mask = mask && a > 1.2 ? null : mask;
    },
    bolt: (x, y, c) => (level && mask ? mask[y * c + x] * level : 0),
    get flash() {
      return level * 0.2;
    },
  };
}
const heroStorm = makeStorm({
  every: [6, 11],
  // Down a side of the window, where it can be seen.
  lane: (c) => (Math.random() < 0.5 ? c * (0.015 + Math.random() * 0.03) : c * (0.955 + Math.random() * 0.03)),
  ground: (x, c, r) => r * (0.45 + Math.random() * 0.4),
});
const planetStorm = makeStorm({
  every: [4.5, 9],
  // Beside the card, down onto the planet.
  lane: (c) => c * (Math.random() < 0.5 ? 0.14 + Math.random() * 0.16 : 0.7 + Math.random() * 0.16),
  ground: (x, c, r) => {
    const { R, cx, cy } = planetGeometry(c, r);
    const dx = x - cx;
    return Math.abs(dx) < R ? cy - Math.sqrt(R * R - dx * dx) : r;
  },
});

// The dither fields, by kind. Each draws from the page's one noise.
const SHADES = {
  hero: {
    cell: 3,
    fps: 12,
    shade: (x, y, c, r, t) => {
      if (x === 0 && y === 0) heroStorm.update(c, r, t);
      // Soft clouds, broken into a mosaic of blocks of different density.
      const bx = Math.floor(x / 8) * 8;
      const by = Math.floor(y / 8) * 8;
      const n = 0.5 * fbm(x * 0.028 + t * 0.05, y * 0.04 - t * 0.025) + 0.5 * fbm(bx * 0.03 + 40 + t * 0.04, by * 0.045);
      const lift = 0.1 * (1 - y / r);
      return Math.max(smooth(0.34, 0.78, n + lift) * 0.98 + heroStorm.flash, heroStorm.bolt(x, y, c));
    },
    alpha: (v) => 0.22 + 0.7 * Math.min(1, v),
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
    shade: (x, y, c, r, t) => {
      if (x === 0 && y === 0) planetStorm.update(c, r, t);
      return Math.max(planet(x, y, c, r, t) + planetStorm.flash * 0.6, planetStorm.bolt(x, y, c));
    },
    alpha: (v) => 0.3 + 0.7 * Math.min(1, v),
  },
};

// A planet rising at the foot of the download section, lit from above, and two
// small eclipses beside the card. Sizes are in cells.
function planetGeometry(c, r) {
  const cell = 4;
  const R = Math.max(c * 0.5, 260 / cell);
  // The visible arc takes the bottom part of the section, whatever its height.
  const arc = Math.min(R * 0.62, r * 0.3);
  return { R, cx: c / 2, cy: r - arc + R };
}
function planet(x, y, c, r, t) {
  const { R, cx, cy } = planetGeometry(c, r);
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
    composer.dataset.os = os;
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

// Once GitHub says which files the newest release has, Windows and macOS links
// point at the installer itself instead of the release page.
latestReady.then((latest) => {
  if (!latest?.downloads) return;
  for (const [os, url] of Object.entries(latest.downloads)) if (PLATFORMS[os]) PLATFORMS[os].href = url;
  for (const composer of $$("[data-composer]")) {
    const link = $("[data-composer-link]", composer);
    if (link && PLATFORMS[composer.dataset.os]) link.href = PLATFORMS[composer.dataset.os].href;
  }
});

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
