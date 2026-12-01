import { $, $$, reduced } from "./common.js";
import { shape } from "./dither.js";
import { ACCENTS, THEMES } from "./themes.js";
import { REPO, fromApi, pillText, renderPane, renderRow, version } from "./releases.js";
import HIGHLIGHTS from "./highlights.json";
import "./ascii.js";

// A bolt from the hero's letters lands on the window: it flashes blue.
document.addEventListener("ascii-strike", () => {
  const frame = document.querySelector(".stage-frame");
  if (!frame) return;
  frame.classList.remove("is-struck");
  void frame.offsetWidth;
  frame.classList.add("is-struck");
});

const EASE_OUT = "cubic-bezier(.2, 0, 0, 1)";

// ---------------------------------------------------------------------------
// Theme picker: the app's Appearance card. The window wears the pick.
const darkScheme = matchMedia("(prefers-color-scheme: dark)");
const pickState = { theme: THEMES[0], mode: "dark", accent: ACCENTS[0] };
let picked = "zeus-dark";
const themeGroup = $('[data-picker="theme"]');
const accentGroup = $('[data-picker="accent"]');
const modeGroup = $('[data-picker="mode"]');
const status = $(".picker-status");
const resolvedMode = () => (pickState.mode === "auto" ? (darkScheme.matches ? "dark" : "light") : pickState.mode);
for (const theme of THEMES) {
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("role", "radio");
  button.dataset.theme = theme.id;
  button.innerHTML = '<span class="disc" aria-hidden="true"></span><span></span>';
  button.lastChild.textContent = theme.name;
  themeGroup.append(button);
}
for (const accent of ACCENTS) {
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("role", "radio");
  button.dataset.accent = accent.id;
  button.title = accent.name;
  button.setAttribute("aria-label", accent.name);
  if (accent.rgb) button.style.setProperty("--dot", accent.rgb);
  else button.classList.add("is-own");
  accentGroup.append(button);
}
function pick() {
  const mode = resolvedMode();
  const { theme, accent } = pickState;
  picked = accent.rgb ? `accents/${theme.id}-${mode}-${accent.id}` : `${theme.id}-${mode}`;
  for (const button of $$("button", themeGroup)) {
    const t = THEMES.find((x) => x.id === button.dataset.theme);
    button.style.setProperty("--chat", t[mode].chat);
    button.style.setProperty("--dot", accent.rgb || t[mode].accent);
    button.setAttribute("aria-checked", String(t === theme));
    button.tabIndex = t === theme ? 0 : -1;
  }
  for (const button of $$("button", accentGroup)) {
    const on = button.dataset.accent === accent.id;
    button.setAttribute("aria-checked", String(on));
    button.tabIndex = on ? 0 : -1;
    if (button.classList.contains("is-own")) button.style.setProperty("--dot", theme[mode].accent);
  }
  const modes = $$("button", modeGroup);
  for (const button of modes) {
    const on = button.dataset.mode === pickState.mode;
    button.setAttribute("aria-checked", String(on));
    button.tabIndex = on ? 0 : -1;
  }
  modeGroup.style.setProperty("--at", String(modes.findIndex((b) => b.dataset.mode === pickState.mode)));
  const accentText = accent.rgb ? ` · ${accent.name.toLowerCase()}` : "";
  const modeName = pickState.mode === "auto" ? `Auto (${mode === "dark" ? "Dark" : "Light"})` : mode === "dark" ? "Dark" : "Light";
  status.textContent = `${theme.name} · ${modeName}${accentText}`;
  const still = $("[data-theme-still]");
  const next = `/img/themes/${picked}.webp`;
  if (still.getAttribute("src") !== next) {
    const want = picked;
    const pre = new Image();
    pre.src = next;
    pre
      .decode()
      .catch(() => {})
      .then(() => {
        if (want !== picked) return;
        still.src = next;
        if (!reduced) still.animate([{ opacity: 0.3, filter: "blur(3px)" }, { opacity: 1, filter: "none" }], { duration: 320, easing: EASE_OUT });
      });
  }
}
const onPick = (group, apply) =>
  group.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    apply(button);
    pick();
  });
onPick(themeGroup, (b) => (pickState.theme = THEMES.find((t) => t.id === b.dataset.theme)));
onPick(accentGroup, (b) => (pickState.accent = ACCENTS.find((a) => a.id === b.dataset.accent)));
onPick(modeGroup, (b) => (pickState.mode = b.dataset.mode));
darkScheme.addEventListener("change", () => pickState.mode === "auto" && pick());
for (const group of [themeGroup, accentGroup, modeGroup]) {
  group.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    const buttons = $$("button", group);
    const at = buttons.indexOf(document.activeElement);
    if (at < 0) return;
    event.preventDefault();
    const next = buttons[(at + step + buttons.length) % buttons.length];
    next.focus();
    next.click();
  });
}
pick();

// ---------------------------------------------------------------------------
// Setup card: the three steps fill in turn, then start over, while on screen.
const setup = $("[data-setup]");
let setupTimer = 0;
function runSetup() {
  const rows = $$("li", setup);
  rows.forEach((row) => (row.className = "is-queued"));
  let i = 0;
  const step = () => {
    if (i > 0) rows[i - 1].className = "is-done";
    if (i < rows.length) {
      rows[i].className = "is-active";
      i++;
      setupTimer = setTimeout(step, 1900);
    } else setupTimer = setTimeout(runSetup, 2600);
  };
  step();
}
new IntersectionObserver(([entry]) => {
  clearTimeout(setupTimer);
  if (entry.isIntersecting && !reduced) runSetup();
  else if (reduced) $$("li", setup).forEach((row) => (row.className = "is-done"));
}).observe(setup);

// The experimental switches flip on their own, one after another, until touched.
const switches = $("[data-switches]");
let switchTimer = 0;
let switchTouched = false;
const switchInputs = $$("input", switches);
function flip(n = 0) {
  if (switchTouched) return;
  const input = switchInputs[n % switchInputs.length];
  input.checked = !input.checked;
  switchTimer = setTimeout(() => flip(n + 1), 1600);
}
switches.addEventListener("pointerdown", () => {
  switchTouched = true;
  clearTimeout(switchTimer);
});
new IntersectionObserver(([entry]) => {
  clearTimeout(switchTimer);
  if (entry.isIntersecting && !reduced && !switchTouched) switchTimer = setTimeout(() => flip(1), 1200);
}).observe(switches);

// Bars and the mini chat list play when their card arrives.
for (const node of $$("[data-bars], [data-mini-chats]")) {
  new IntersectionObserver(([entry], obs) => {
    if (!entry.isIntersecting) return;
    obs.disconnect();
    node.classList.add("is-in");
  }, { rootMargin: "0px 0px -15% 0px" }).observe(node);
}

// ---------------------------------------------------------------------------
// Dithered type: the price, and the footer's orb and name.
const BOLT = new Path2D("M36.6 31Q35 31 35 32.6v9.3q0 1.6 1.6 1.6h29.8q1.6 0 .51 1.17L48.24 64.83Q47.15 66 48.75 66h6.8q1.6 0 .51 1.17L41.09 83.33Q40 84.5 38.4 84.5h-1.8Q35 84.5 35 86.1v9.3q0 1.6 1.6 1.6h54.8q1.6 0 1.6-1.6v-9.3q0-1.6-1.6-1.6H61.6q-1.6 0-.51-1.17L79.76 63.17Q80.85 62 79.25 62h-6.8q-1.6 0-.51-1.17L86.91 44.67Q88 43.5 89.6 43.5h1.8q1.6 0 1.6-1.6v-9.3q0-1.6-1.6-1.6z");
const SHAPES = {
  price: {
    cell: 3,
    paint(ctx, c, r) {
      ctx.font = `500 ${Math.round(r * 1.02)}px Fraunces, Georgia, serif`;
      ctx.letterSpacing = `${-Math.round(r * 0.06)}px`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("$0", c / 2, r * 0.54);
    },
    light: (u, v) => 0.5 + 0.5 * (1 - v) - 0.15 * u,
  },
  orb: {
    cell: 6,
    paint(ctx, c, r) {
      const R = Math.min(c, r) / 2;
      ctx.beginPath();
      ctx.arc(c / 2, r / 2, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "destination-out";
      const s = (R * 1.05) / 62;
      ctx.translate(c / 2 - 64 * s, r / 2 - 64 * s);
      ctx.scale(s, s);
      ctx.fill(BOLT);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
    },
    light: (u, v) => Math.max(0.08, 1.05 - Math.hypot(u - 0.3, v - 0.28) * 1.35),
    grain: 0.08,
  },
  word: {
    cell: innerWidth < 768 ? 4 : 6,
    paint(ctx, c, r) {
      // As large as the band allows, cut off at the foot, never at the side.
      let size = Math.round(r * 1.6);
      const set = () => {
        ctx.font = `500 ${size}px Fraunces, Georgia, serif`;
        ctx.letterSpacing = `${-Math.round(size * 0.04)}px`;
      };
      set();
      const width = ctx.measureText("Zeus").width;
      if (width > c * 0.94) {
        size = Math.floor((size * c * 0.94) / width);
        set();
      }
      ctx.textBaseline = "alphabetic";
      ctx.fillText("Zeus", 0, Math.min(r * 1.18, size * 0.86));
    },
    light: (u, v) => 0.95 - v * 0.75,
    grain: 0.16,
  },
};
Promise.all([document.fonts.load("500 120px Fraunces"), document.fonts.ready]).catch(() => {}).then(() => {
  for (const canvas of $$("canvas[data-shape]")) shape(canvas, SHAPES[canvas.dataset.shape]);
});

// ---------------------------------------------------------------------------
// Calls: the side cards rise a little slower than the page, the middle one faster.
const callCards = $("[data-call-cards]");
if (!reduced) {
  let ticking = false;
  const update = () => {
    ticking = false;
    const box = callCards.getBoundingClientRect();
    const p = Math.max(-1, Math.min(1, (box.top + box.height / 2 - innerHeight / 2) / innerHeight));
    callCards.style.setProperty("--rise", p.toFixed(3));
  };
  addEventListener("scroll", () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });
  update();
}

// The tour video plays, muted, while on screen; sound is the reader's choice.
const film = $("[data-film]");
const filmSound = $("[data-film-sound]");
new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting && !reduced) film.play().catch(() => {});
      else film.pause();
    }
  },
  { threshold: 0.35 },
).observe(film);
if (reduced) film.controls = true;
filmSound.addEventListener("click", () => {
  film.muted = !film.muted;
  filmSound.setAttribute("aria-pressed", String(!film.muted));
  filmSound.textContent = film.muted ? "Sound on" : "Sound off";
  if (film.paused) film.play().catch(() => {});
});

// Everything else: point at a name to read what it does.
const tip = $("[data-more-tip]");
for (const button of $$(".more-cols button")) {
  const show = () => {
    for (const other of $$(".more-cols button")) other.classList.toggle("is-on", other === button);
    tip.textContent = button.dataset.tip;
    if (!reduced) tip.animate([{ opacity: 0, transform: "translateY(4px)", filter: "blur(2px)" }, { opacity: 1, transform: "none", filter: "none" }], { duration: 240, easing: EASE_OUT });
  };
  button.addEventListener("mouseenter", show);
  button.addEventListener("focus", show);
  button.addEventListener("click", show);
}

// ---------------------------------------------------------------------------
// Questions: pick one and it is asked and answered in the chat beside the list.
const ANSWERS = {
  free: ["Yes. Zeus is free and open source under the MIT licence. There is no paid plan, no account of ours and no ads.", "The code is on GitHub, and anyone can build it."],
  platforms: [
    "Windows 10 and 11, macOS, and Linux.",
    { rows: [["Windows", "Installer for your user, no admin rights"], ["macOS", "One image for Apple silicon and Intel"], ["Linux", ".deb, .rpm, AppImage, .tar.gz; x86_64 and aarch64"]] },
    "Windows is tested by the maintainer. The macOS and Linux builds come from GitHub Actions, so please report what you find.",
  ],
  official: ["No. Zeus is an unofficial client, not affiliated with, endorsed by, or connected to WhatsApp or Meta.", "WhatsApp can limit accounts that use unofficial clients. Use it knowing that."],
  link: ["The way WhatsApp Web does it. A short first-run setup picks your look, then you scan one QR code from WhatsApp on your phone, under Linked devices.", "If the code expires, it waits for a click to make a fresh one."],
  fast: ["There is no browser inside. Zeus is written in Rust and draws every chat itself, as one process.", { rows: [["Memory", "150 MB, against 1.13 GB"], ["Launch", "152 ms, against 528 ms"], ["Chat list", "0.69 s, against 4.13 s"]] }],
  data: ["On your own computer. Zeus keeps your chats in an encrypted archive there, and talks to WhatsApp's servers like any linked device.", "Nothing goes through a server of ours; there isn't one."],
  updates: ["Zeus checks for new releases and installs them itself on Windows, macOS, AppImage and .tar.gz.", "On Linux with the Zeus repository added, apt, dnf or zypper bring each version with your other updates. Settings, About picks Stable or Beta."],
  who: ["Zeus is a fork of ZapFast, created by Carmine Paolino and its contributors. The app, its design and almost all of its code are their work.", "Zeus adds its own features and look on top, with help from Pratyaksh Mehrotra, Rathnam S and others."],
};
const thread = $("[data-faq-thread]");
const faqTitle = $("[data-faq-title]");
function answer(key, question, { animate = true } = {}) {
  faqTitle.textContent = question;
  const parts = ANSWERS[key];
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const body = parts
    .map((part, i) => {
      if (typeof part === "string") return `<p class="bubble is-them" style="--i:${i + 1}">${esc(part)}</p>`;
      return `<dl class="bubble is-them is-rows" style="--i:${i + 1}">${part.rows.map(([k, v]) => `<div><dt class="mono">${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
    })
    .join("");
  thread.innerHTML = `<p class="day mono">TODAY</p><p class="bubble is-me">${esc(question)}<span class="meta mono">now ✓✓</span></p>${body}`;
  thread.classList.toggle("is-still", !animate || reduced);
}
const faqList = $("[data-faq]");
faqList.addEventListener("click", (event) => {
  const button = event.target.closest(".faq-question");
  if (!button) return;
  for (const other of $$(".faq-question", faqList)) other.classList.toggle("is-on", other === button);
  answer(button.dataset.q, button.querySelector("span").textContent);
});
answer("free", "Is Zeus really free?", { animate: false });

// ---------------------------------------------------------------------------
// Releases: a list of versions beside the open one, like a chat list beside a chat.
const rb = $("[data-rb]");
const rbList = $(".rb-list", rb);
const rbPanes = $(".rb-panes", rb);
function selectRelease(tag, { focus = false } = {}) {
  const row = $$(".rb-row", rbList).find((node) => node.dataset.tag === tag);
  const pane = $$(".rb-pane", rbPanes).find((node) => node.dataset.tag === tag);
  if (!row || !pane || row.classList.contains("is-selected")) return;
  for (const other of $$(".rb-row", rbList)) {
    const on = other === row;
    other.classList.toggle("is-selected", on);
    other.setAttribute("aria-selected", String(on));
    other.tabIndex = on ? 0 : -1;
  }
  for (const other of $$(".rb-pane", rbPanes)) other.classList.toggle("is-active", other === pane);
  $(".rb-scroll", pane).scrollTop = 0;
  const top = row.offsetTop - rbList.offsetTop;
  if (top < rbList.scrollTop || top + row.offsetHeight > rbList.scrollTop + rbList.clientHeight) {
    rbList.scrollTo({ top: top - 8, left: row.offsetLeft - 16, behavior: reduced ? "auto" : "smooth" });
  }
  if (rbList.scrollWidth > rbList.clientWidth) rbList.scrollTo({ left: row.offsetLeft - 16, behavior: reduced ? "auto" : "smooth" });
  if (focus) row.focus();
}
rbList.addEventListener("click", (event) => {
  const row = event.target.closest(".rb-row");
  if (row) selectRelease(row.dataset.tag);
});
rbList.addEventListener("keydown", (event) => {
  const keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
  const rows = $$(".rb-row", rbList);
  const at = rows.findIndex((row) => row.classList.contains("is-selected"));
  let next = null;
  if (event.key in keys) next = rows[Math.min(rows.length - 1, Math.max(0, at + keys[event.key]))];
  if (event.key === "Home") next = rows[0];
  if (event.key === "End") next = rows[rows.length - 1];
  if (!next) return;
  event.preventDefault();
  selectRelease(next.dataset.tag, { focus: true });
});
function openFromHash() {
  const target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  if (target?.classList.contains("rb-pane")) selectRelease(target.dataset.tag);
}
addEventListener("hashchange", openFromHash);
openFromHash();

// Anything published since this page was built is fetched from GitHub and added on top.
async function freshReleases() {
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=10`, { headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) return;
    const known = new Set($$(".rb-row", rbList).map((node) => node.dataset.tag));
    const fresh = (await response.json())
      .filter((r) => !r.draft && r.published_at && !known.has(r.tag_name))
      .map(fromApi)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!fresh.length) return;
    for (const old of $$(".rb-latest:not(.is-beta), .rb-avatar.is-latest", rbList)) {
      if (old.classList.contains("rb-avatar")) old.classList.remove("is-latest");
      else old.remove();
    }
    fresh.forEach((release, i) => {
      rbList.insertAdjacentHTML("afterbegin", renderRow(release, { latest: i === fresh.length - 1 }));
      rbList.firstElementChild.classList.add("is-fresh");
      rbPanes.insertAdjacentHTML("afterbegin", renderPane(release));
    });
    const newest = fresh[fresh.length - 1];
    selectRelease(newest.tag);
    for (const node of $$("[data-latest-version]")) node.textContent = version(newest.tag);
    const pill = $("[data-latest-pill-text]");
    if (pill) pill.textContent = pillText(newest, HIGHLIGHTS);
    const count = $("[data-release-count]");
    if (count) count.textContent = String($$(".rb-row", rbList).length);
  } catch {
    // Offline or rate-limited: the notes built into the page stand.
  }
}
new IntersectionObserver(
  (entries, observer) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    freshReleases();
  },
  { rootMargin: "60% 0px" },
).observe(rb);
