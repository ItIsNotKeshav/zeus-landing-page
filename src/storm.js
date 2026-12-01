// The storm: a small scene drawn as a grid of dots (or letters), with the Rust
// that "draws" it running beside it. The highlighted line follows what the
// scene is doing: a strike jumps the cursor into strike(), a hit on the tower
// walks through deliver_mail() and pops a message over the sky.
//
// Click or tap to call a bolt where you point, hold to charge a bigger one,
// move the pointer to light the dots and keep the rain off. Runs at 30 fps
// only while on screen; with reduced motion it draws one still frame.
import { $, $$, reduced } from "./common.js";
import { fbm, hash, smooth } from "./dither.js";

const FPS = 30;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;

// The program on the right. {{name}} marks a value the scene keeps live.
const SOURCE = `// storm.rs: the sky over Zeus, one dot at a time
use zeus::{chats, deliver, Bolt, Cell, Dots, Rng};

const HORIZON: f32 = 0.74;
const TOWER: Cell = Cell::at(0.68, 0.52);

struct Storm {
    wind: f32,          // {{wind}}, from your pointer
    bolts: Vec<Bolt>,   // {{bolts}} so far
    drops: Vec<Drop>,   // {{rain}} falling
    flash: Flash,
    rng: Rng,
}

impl Storm {
    fn sky(&self, img: &mut Dots, t: f32) {
        for (x, y, px) in img.cells_mut() {
            *px = NIGHT.mix(DUSK, smooth(y / HORIZON));
            if hash(x, y) > 0.988 {
                *px += STAR * twinkle(t, x);
            }
            *px += ZEUS_BLUE * self.flash.level();
        }
    }

    fn clouds(&self, img: &mut Dots, t: f32) -> f32 {
        let mut cover = 0.0;
        for (x, y, px) in img.sky_mut() {
            let n = fbm(x * 0.06 + self.wind * t, y * 0.12);
            let body = smooth(0.46, 0.68, n) * band(y);
            *px = px.mix(CLOUD, body);
            cover += body;
        }
        cover / img.sky_len()   // {{cover}}
    }

    fn rain(&mut self, umbrella: Pointer) {
        for d in self.drops.iter_mut() {
            d.y += d.speed;
            d.x += self.wind * 0.4;
            if d.dist(umbrella) < 9.0 {
                d.x += d.away(umbrella); // stay dry
            }
            if d.landed() {
                splash(d);
                d.respawn();
            }
        }
    }

    fn strike(&mut self, at: Option<Cell>, charge: f32) -> Cell {
        let x = self.rng.range(0.15..0.85);
        let to = at.unwrap_or_else(|| self.pick_target());
        let path = zigzag(Cell::at(x, 0.2), to, 3.0 + 6.0 * charge);
        for arm in path.forks(2 + (4.0 * charge) as usize) {
            self.bolts.push(Bolt::new(arm, 0.9));
        }
        self.flash.kick(0.7 + 0.3 * charge);
        to
    }

    fn deliver_mail(&mut self, hit: Cell) {
        if hit.near(TOWER) {
            let msg = chats::next_unread();
            bubble(&msg, hit);      // pops over the sky
            deliver(msg);           // {{sent}} delivered
        }
    }

    fn glow(&self, img: &mut Dots, t: f32) {
        for b in &self.bolts {
            let k = b.flicker(t);   // on, off, on, fade
            img.paint(&b.core, WHITE, k);
            img.add(&b.halo, ZEUS_BLUE * 0.4 * k);
        }
    }

    fn sea(&self, img: &mut Dots, t: f32) {
        for y in img.rows_below(HORIZON) {
            let src = 2.0 * HORIZON - y;
            let wob = 1.4 * (y * 0.8 + t * 2.0).sin();
            img.copy_row(src, y, wob, 0.55);
        }
    }

    fn frame(&mut self, t: f32, input: &Input) -> Dots {
        let mut img = Dots::new(W, H);
        self.sky(&mut img, t);
        self.clouds(&mut img, t);
        mountains(&mut img);
        tower(&mut img, t);       // blinks every 1.2 s
        self.rain(input.pointer);
        if input.clicked() || self.rng.chance(DT / 6.0) {
            let hit = self.strike(input.tap(), input.charge());
            self.deliver_mail(hit);
        }
        self.glow(&mut img, t);
        self.sea(&mut img, t);
        img                       // {{fps}}
    }
}

fn main() {
    zeus::run(Storm::default(), 30);
}`;

const LINES = SOURCE.split("\n");

// People from the Zeus demo, glad of the weather.
const CAST = [
  ["Luna Starling", "did that just hit the tower?"],
  ["Launch Squad", "Olive: we felt that one in the garage"],
  ["Rafi Okafor", "the cat is under the bed again"],
  ["Bianca Rossi", "delivered in 152 ms, show-off"],
  ["Karaoke Night", "ENCORE"],
  ["Kenji Watanabe", "never doubted it"],
  ["Crab Facts Weekly", "crabs also dislike thunder"],
  ["Luna Starling", "rocket launch postponed, obviously"],
  ["Launch Squad", "Pablo: who keeps clicking the sky"],
];

// ---------------------------------------------------------------------------
// Rust highlighting, just enough for the snippet above.
const KEYWORDS = new Set("as const else fn for if impl in let mut return self struct use where".split(" "));
function highlight(line) {
  const out = [];
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const live = (s) => s.replace(/\{\{(\w+)\}\}/g, '<b class="syn-live" data-live="$1"></b>');
  let rest = line;
  const comment = rest.indexOf("//");
  let tail = "";
  if (comment >= 0) {
    tail = `<span class="syn-com">${live(esc(rest.slice(comment)))}</span>`;
    rest = rest.slice(0, comment);
  }
  const re = /([A-Za-z_][A-Za-z0-9_]*)|(\d+(?:\.\d+)?)|(\s+)|(.)/g;
  let m;
  while ((m = re.exec(rest))) {
    const [tok, word, num] = m;
    if (word) {
      const next = rest[re.lastIndex];
      let cls = "";
      if (KEYWORDS.has(word)) cls = "kw";
      else if (/^[A-Z][A-Z0-9_]+$/.test(word)) cls = "const";
      else if (/^[A-Z]/.test(word) || word === "f32" || word === "usize") cls = "type";
      else if (next === "(" || next === "!") cls = "fn";
      out.push(cls ? `<span class="syn-${cls}">${word}</span>` : word);
    } else if (num) out.push(`<span class="syn-num">${num}</span>`);
    else out.push(esc(tok));
  }
  return out.join("") + tail;
}

// Where the cursor walks. One pass through frame() steps into every method it
// calls; a strike interrupts and runs strike(), deliver_mail() and the rest.
function program() {
  const find = (text, from = 0) => LINES.findIndex((l, i) => i >= from && l.includes(text));
  const fnRange = (name) => {
    const start = find(`fn ${name}(`);
    const indent = LINES[start].match(/^\s*/)[0];
    let end = start + 1;
    while (LINES[end] !== `${indent}}`) end++;
    return [start, end];
  };
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const calls = {};
  for (const name of ["sky", "clouds", "rain", "strike", "deliver_mail", "glow", "sea"]) calls[name] = fnRange(name);
  const [frameStart, frameEnd] = fnRange("frame");
  const ifLine = find("if input.clicked()", frameStart);
  const hitLine = find("let hit", frameStart);
  const delLine = find("self.deliver_mail(hit)", frameStart);
  const ifEnd = delLine + 1;
  const towerIf = find("if hit.near(TOWER)");
  const expand = (i, tower) => {
    const name = Object.keys(calls).find((n) => LINES[i].includes(`self.${n}(`));
    if (!name) return [i];
    const [a, b] = calls[name];
    let body = range(a, b);
    // Not the tower: deliver_mail() checks and leaves.
    if (name === "deliver_mail" && !tower) body = [a, towerIf, b];
    return [i, ...body];
  };
  const walk = (from, to, tower) => {
    const out = [];
    for (let i = from; i <= to; i++) out.push(...expand(i, tower));
    return out;
  };
  return {
    cycle: () => [frameStart, ...walk(frameStart + 1, ifLine), ifEnd, ...walk(ifEnd + 1, frameEnd)],
    strike: (tower) => [ifLine, ...expand(hitLine, tower), ...expand(delLine, tower), ifEnd, ...walk(ifEnd + 1, frameEnd)],
    // Lines that run quickly: the strike and its glow keep up with the bolt.
    fast: new Set([...range(...calls.strike), ...range(...calls.deliver_mail), ...range(...calls.glow), hitLine, delLine]),
  };
}

// ---------------------------------------------------------------------------
// Colours for Dark and Light. The scene blends between them when you switch.
const PALETTES = {
  dark: {
    bg: [5, 8, 14],
    skyTop: [4, 7, 16],
    skyHor: [17, 33, 66],
    star: [210, 226, 255],
    cloud: [40, 50, 74],
    cloudHi: [96, 112, 146],
    cloudLow: [16, 22, 38],
    cloudLit: [150, 188, 255],
    flash: [36, 64, 132],
    mount: [11, 16, 28],
    rim: [70, 100, 160],
    sea: [2, 8, 20],
    seaK: 0.5,
    glint: [90, 130, 200],
    rain: [104, 136, 196],
    core: [240, 246, 255],
    halo: [47, 123, 255],
    tower: [110, 126, 158],
    lamp: [255, 112, 92],
    glow: [60, 120, 255],
    spark: [190, 220, 255],
    starK: 1,
  },
  light: {
    bg: [243, 246, 251],
    skyTop: [70, 138, 232],
    skyHor: [206, 228, 255],
    star: [255, 255, 255],
    cloud: [228, 236, 248],
    cloudHi: [255, 255, 255],
    cloudLow: [150, 168, 200],
    cloudLit: [236, 244, 255],
    flash: [30, 34, 30],
    mount: [74, 100, 148],
    rim: [168, 196, 236],
    sea: [24, 84, 170],
    seaK: 0.62,
    glint: [255, 255, 255],
    rain: [52, 104, 196],
    core: [255, 255, 255],
    halo: [0, 70, 255],
    tower: [36, 52, 86],
    lamp: [232, 64, 44],
    glow: [255, 255, 255],
    spark: [255, 255, 255],
    starK: 0,
  },
};
function blendPalette(a, b, t) {
  const out = {};
  for (const k in a) out[k] = Array.isArray(a[k]) ? a[k].map((v, i) => mix(v, b[k][i], t)) : mix(a[k], b[k], t);
  return out;
}

// Characters for the letters view, by how much ink a cell needs.
const RAMP = " .,:-=+*#%@";
const GLYPHS = ["", "|", "/", "\\", "'", "*", "+", "#", "!"];
const G = { pipe: 1, fwd: 2, back: 3, drop: 4, star: 5, plus: 6, hash: 7, bang: 8 };

// ---------------------------------------------------------------------------
export function storm(card) {
  const view = $("[data-storm-view]", card);
  const dots = $("[data-storm-dots]", card);
  const letters = $("[data-storm-ascii]", card);
  const dctx = dots.getContext("2d");
  const lctx = letters.getContext("2d");
  const linesEl = $("[data-storm-lines]", card);
  const scroller = $(".storm-code-scroll", card);
  const codeBody = $(".storm-code-body", card);
  const hl = $(".storm-hl", card);
  const timeEl = $("[data-storm-time]", card);
  const statusEl = $("[data-storm-status]", card);
  const stat = Object.fromEntries($$("[data-stat]", card).map((el) => [el.dataset.stat, el]));
  const chargeEl = $("[data-storm-charge]", card);
  const hint = $(".storm-hint", card);
  const pauseBtn = $("[data-storm-pause]", card);
  const renderBtns = $$("[data-render]", card);

  // The code panel.
  linesEl.innerHTML = LINES.map((l) => `<li>${highlight(l) || " "}</li>`).join("");
  const lineEls = [...linesEl.children];
  lineEls.forEach((li, n) => li.style.setProperty("--n", String(Math.min(n, 36))));
  const liveEls = {};
  for (const el of $$("[data-live]", linesEl)) (liveEls[el.dataset.live] ||= []).push(el);
  const prog = program();
  let queue = prog.cycle();
  let qi = 0;
  let lineAt = -1;
  let lineClock = 0;
  let lh = 20;
  function showLine(i) {
    if (i === lineAt) return;
    if (lineAt >= 0) lineEls[lineAt].classList.remove("is-on");
    lineAt = i;
    lineEls[i].classList.add("is-on");
    hl.style.transform = `translateY(${i * lh}px)`;
    const viewH = codeBody.clientHeight;
    const max = Math.max(0, LINES.length * lh + 24 - viewH);
    const y = clamp(i * lh - viewH * 0.36, 0, max);
    scroller.style.transform = `translateY(${-y}px)`;
  }
  function stepCode(dt) {
    lineClock -= dt;
    if (lineClock > 0) return;
    if (qi >= queue.length) {
      queue = prog.cycle();
      qi = 0;
    }
    const i = queue[qi++];
    showLine(i);
    lineClock += prog.fast.has(i) ? 0.075 : 0.16;
  }

  // Scene state.
  const mode = () => (document.documentElement.dataset.mode === "light" ? "light" : "dark");
  let palFrom = PALETTES[mode()];
  let palTo = palFrom;
  let palMix = 1;
  let P = palFrom;
  let render = "dots";
  let cell = 7;
  let cols = 0;
  let rows = 0;
  let H = 0;
  let ridge = new Float32Array(0);
  let buf = new Float32Array(0);
  let core = new Float32Array(0);
  let halo = new Float32Array(0);
  let dir = new Uint8Array(0);
  let glyph = new Uint8Array(0);
  let image = null;
  let tower = { x: 0, top: 0, base: 0, charged: -10 };
  const bolts = [];
  const sparks = [];
  const ripples = [];
  const rings = [];
  const splashes = [];
  let drops = [];
  let t = 0;
  let boot = 0;
  let wind = 1.2;
  let windTo = 1.2;
  let cloudX = 0;
  let nextAuto = 2.2;
  let shake = 0;
  let cover = 0;
  const count = { bolts: 0, sent: 0 };
  let castAt = Math.floor(Math.random() * CAST.length);
  let lastBubble = -10;
  const pointer = { x: -99, y: -99, in: false, vx: 0, lastX: 0, lastT: 0, down: 0, downAt: 0, id: null };
  let charge = 0;

  function layout() {
    const w = view.clientWidth;
    const h = view.clientHeight;
    if (!w || !h) return;
    const phone = w < 560;
    cell = render === "dots" ? (phone ? 6 : 7) : phone ? 9 : 11;
    const oldCols = cols;
    const oldRows = rows;
    cols = Math.ceil(w / cell);
    rows = Math.ceil(h / cell);
    H = Math.round(rows * (phone ? 0.7 : 0.74));
    const n = cols * rows;
    buf = new Float32Array(n * 3);
    core = new Float32Array(n);
    halo = new Float32Array(n);
    dir = new Uint8Array(n);
    glyph = new Uint8Array(n);
    // The far shore: a high peak with the tower, and lower hills either side.
    ridge = new Float32Array(cols);
    const bump = (u, at, width) => {
      const k = clamp(1 - Math.abs(u - at) / width);
      return k * k * (3 - 2 * k);
    };
    for (let x = 0; x < cols; x++) {
      const u = x / cols;
      const h = 0.03 + 0.17 * bump(u, 0.68, 0.17) + 0.1 * bump(u, 0.25, 0.22) + 0.08 * bump(u, 0.94, 0.13) + 0.045 * fbm(u * 9 + 3, 4.2);
      ridge[x] = H - h * rows * (phone ? 0.8 : 1);
    }
    const tx = Math.round(cols * 0.68);
    tower = { ...tower, x: tx, base: Math.floor(ridge[tx]), top: Math.floor(ridge[tx]) - Math.max(5, Math.round(rows * 0.09)) };
    dots.width = cols;
    dots.height = rows;
    dots.style.width = `${cols * cell}px`;
    dots.style.height = `${rows * cell}px`;
    card.style.setProperty("--cell", `${cell}px`);
    image = dctx.createImageData(cols, rows);
    const dpr = Math.min(2, devicePixelRatio || 1);
    letters.width = Math.round(w * dpr);
    letters.height = Math.round(h * dpr);
    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lctx.font = `500 ${Math.round(cell * 1.05)}px "Geist Mono", ui-monospace, monospace`;
    lctx.textAlign = "center";
    lctx.textBaseline = "middle";
    // Rain: scale what's falling to the new grid.
    const want = Math.min(260, Math.round(n * 0.014));
    if (oldCols && drops.length) {
      for (const d of drops) {
        d.x *= cols / oldCols;
        d.y *= rows / oldRows;
        d.land *= rows / oldRows;
      }
    }
    while (drops.length < want) drops.push(newDrop(true));
    drops.length = want;
    bolts.length = 0;
    lh = parseFloat(getComputedStyle(linesEl).lineHeight) || 20;
    if (lineAt >= 0) {
      const at = lineAt;
      lineAt = -1;
      showLine(at);
    }
  }
  function newDrop(anywhere) {
    return {
      x: Math.random() * (cols + 20) - 10,
      y: anywhere ? Math.random() * rows : rows * (0.12 + Math.random() * 0.25),
      v: rows * (0.55 + Math.random() * 0.45),
      land: H + Math.random() * (rows - H),
    };
  }

  // A jagged path from the cloud base to a target, in cells.
  function zigzag(x0, y0, x1, y1, jag) {
    const pts = [[x0, y0]];
    const steps = Math.max(6, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2.6));
    let wander = 0;
    for (let i = 1; i < steps; i++) {
      const k = i / steps;
      wander = wander * 0.8 + (Math.random() - 0.5) * jag;
      pts.push([mix(x0, x1, k) + wander, mix(y0, y1, k) + (Math.random() - 0.5) * 1.2]);
    }
    pts.push([x1, y1]);
    return pts;
  }
  function pickTarget() {
    const r = Math.random();
    if (r < 0.4) return { x: tower.x, y: tower.top, tower: true };
    if (r < 0.75) {
      const x = Math.round(cols * (0.08 + Math.random() * 0.84));
      return { x, y: Math.round(ridge[x]) };
    }
    return { x: Math.round(cols * (0.1 + Math.random() * 0.8)), y: Math.round(H + 1 + Math.random() * (rows - H) * 0.5) };
  }
  function strike(at, power = 0) {
    if (!cols) return;
    let target = at || pickTarget();
    // Close to the tower counts as the tower.
    if (at && Math.abs(at.x - tower.x) < Math.max(4, cols * 0.04) && at.y > tower.top - 8 && at.y < tower.base + 3) target = { x: tower.x, y: tower.top, tower: true };
    const mega = power >= 1;
    const x0 = clamp(target.x + (Math.random() - 0.5) * cols * 0.35, 2, cols - 3);
    const y0 = Math.round(rows * (0.1 + Math.random() * 0.08));
    let path;
    if (mega) {
      // A full charge strikes in the shape of the Zeus bolt: across, back, down.
      const span = Math.max(8, cols * 0.12);
      const midY = mix(y0, target.y, 0.38);
      const lowY = mix(y0, target.y, 0.62);
      path = [
        ...zigzag(target.x - span, y0, target.x + span, y0 + 2, 1.2),
        ...zigzag(target.x + span, y0 + 2, target.x - span * 0.8, midY, 2),
        ...zigzag(target.x - span * 0.8, midY, target.x + span * 0.7, lowY, 1.5),
        ...zigzag(target.x + span * 0.7, lowY, target.x, target.y, 3),
      ];
    } else path = zigzag(x0, y0, target.x, target.y, 2.4 + 5 * power);
    const arms = [{ pts: path, w: mega ? 2 : power > 0.4 ? 1.5 : 1, main: true }];
    const forks = 2 + Math.round(4 * power) + (mega ? 3 : 0);
    for (let f = 0; f < forks; f++) {
      const from = path[Math.floor(path.length * (0.15 + Math.random() * 0.6))];
      const side = Math.random() < 0.5 ? -1 : 1;
      const len = rows * (0.08 + Math.random() * 0.18);
      arms.push({ pts: zigzag(from[0], from[1], from[0] + side * len * (0.5 + Math.random()), from[1] + len, 3), w: 0.6, main: false });
    }
    bolts.push({ arms, born: t, power: mega ? 1.6 : 0.7 + 0.5 * power, x: target.x });
    count.bolts++;
    // Sparks where it lands, a ring if that's the sea.
    const n = mega ? 26 : 10;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * (0.1 + Math.random() * 0.8);
      const s = (6 + Math.random() * 16) * (mega ? 1.6 : 1);
      sparks.push({ x: target.x, y: target.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, born: t });
    }
    if (target.y >= H - 1) ripples.push({ x: target.x, y: Math.max(H, target.y), born: t, big: mega });
    else ripples.push({ x: target.x, y: H + 1, born: t + 0.05, big: mega, faint: true });
    if (mega) shake = 1;
    if (target.tower) {
      tower.charged = t;
      count.sent++;
    }
    if (target.tower || mega || t - lastBubble > 5) bubble(target, mega);
    // The code follows: into strike(), and deliver_mail() if it was the tower.
    queue = prog.strike(!!target.tower);
    qi = 0;
    lineClock = 0;
    nextAuto = t + 4 + Math.random() * 4;
  }

  function bubble(at, mega) {
    if (t - lastBubble < 0.9 && !mega) return;
    lastBubble = t;
    const [name, text] = mega ? ["Zeus", "that one was mine ⚡"] : CAST[castAt++ % CAST.length];
    const el = document.createElement("div");
    el.className = "storm-bubble";
    el.innerHTML = '<svg class="pill-bolt" aria-hidden="true"><use href="#bolt-z"/></svg><span><b></b><span></span></span>';
    el.querySelector("b").textContent = name;
    el.querySelector("span span").textContent = text;
    const left = clamp((at.x * cell) / view.clientWidth, 0.04, 0.62);
    const top = clamp((at.y * cell) / view.clientHeight - 0.16, 0.06, 0.62);
    el.style.left = `${left * 100}%`;
    el.style.top = `${top * 100}%`;
    view.append(el);
    // Keep it inside the scene on narrow screens.
    const over = el.offsetLeft + el.offsetWidth - (view.clientWidth - 12);
    if (over > 0) el.style.left = `${Math.max(12, el.offsetLeft - over)}px`;
    // One message at a time on a phone, two on wider screens.
    const shown = $$(".storm-bubble:not(.is-out)", view);
    const keep = view.clientWidth < 560 ? 1 : 2;
    shown.slice(0, Math.max(0, shown.length - keep)).forEach((b) => b.classList.add("is-out"));
    setTimeout(() => el.classList.add("is-out"), 2600);
    setTimeout(() => el.remove(), 3200);
  }

  // Bolt life: on, a dark beat, on again, then a long fade.
  const flicker = (a) => (a < 0.07 ? 1 : a < 0.14 ? 0.1 : a < 0.24 ? 1 : a < 0.55 ? 1 - ((a - 0.24) / 0.31) * 0.5 : a < 1.05 ? 0.5 * (1 - (a - 0.55) / 0.5) : 0);

  function put(arr, x, y, v) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= cols || y >= rows) return -1;
    const i = y * cols + x;
    if (arr[i] < v) arr[i] = v;
    return i;
  }
  function rasterBolts() {
    core.fill(0);
    halo.fill(0);
    dir.fill(0);
    let flash = 0;
    let flashX = cols / 2;
    for (let b = bolts.length - 1; b >= 0; b--) {
      const bolt = bolts[b];
      const k = reduced ? 0.9 : flicker(t - bolt.born);
      if (k <= 0 && t - bolt.born > 1.1) {
        bolts.splice(b, 1);
        continue;
      }
      if (k * bolt.power > flash) {
        flash = k * bolt.power;
        flashX = bolt.x;
      }
      for (const arm of bolt.arms) {
        const pts = arm.pts;
        for (let p = 1; p < pts.length; p++) {
          const [ax, ay] = pts[p - 1];
          const [bx, by] = pts[p];
          const dx = bx - ax;
          const dy = by - ay;
          const d = Math.abs(dx) < Math.abs(dy) * 0.4 ? G.pipe : dx * dy > 0 ? G.back : G.fwd;
          const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), 1));
          for (let s = 0; s <= steps; s++) {
            const x = ax + (dx * s) / steps;
            const y = ay + (dy * s) / steps;
            const i = put(core, x, y, k * (arm.main ? 1 : 0.75));
            if (i >= 0) dir[i] = d;
            const w = arm.w;
            for (let o = 1; o <= w + 2; o++) {
              const v = k * (o <= w ? 0.85 : 0.5 / (o - w));
              put(halo, x - o, y, v);
              put(halo, x + o, y, v);
              if (o <= w) {
                put(core, x - o * 0.5, y, k * 0.6);
                put(halo, x, y - o, v);
              }
            }
          }
        }
      }
    }
    return [Math.min(1.4, flash), flashX];
  }

  // One frame of colour into buf (0..255 per channel).
  function shade(dt) {
    const p = P;
    const [flash, flashX] = rasterBolts();
    glyph.fill(0);
    cloudX += wind * dt * 0.035;
    const cpx = cell / 7;
    let coverSum = 0;
    let coverN = 0;
    const blink = !reduced && t % 1.2 < 0.35;
    const charged = clamp(1 - (t - tower.charged) / 1.4);
    // Sky, clouds, stars, the shore and the tower.
    for (let y = 0; y < H; y++) {
      const yn = y / rows;
      const g = smooth(0, H / rows, yn);
      const sr = mix(p.skyTop[0], p.skyHor[0], g);
      const sg = mix(p.skyTop[1], p.skyHor[1], g);
      const sb = mix(p.skyTop[2], p.skyHor[2], g);
      const band = smooth(0, 0.12, yn) * (1 - smooth(0.36, 0.6, yn));
      const low = clamp(yn / 0.55);
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const o = i * 3;
        let r = sr;
        let gg = sg;
        let b = sb;
        if (y >= ridge[x]) {
          // The shore, with a rim of light along its top while a bolt is lit.
          const rim = clamp(1 - (y - ridge[x]) / 2.2) * (0.25 + flash * 0.9);
          r = mix(p.mount[0], p.rim[0], rim);
          gg = mix(p.mount[1], p.rim[1], rim);
          b = mix(p.mount[2], p.rim[2], rim);
          glyph[i] = 0;
        } else {
          let body = 0;
          if (band > 0.01) {
            const n = fbm(x * 0.06 * cpx + cloudX, y * 0.12 * cpx + t * 0.015);
            body = smooth(0.42, 0.66, n) * band;
            coverSum += body;
            coverN++;
            if (body > 0.01) {
              const inner = clamp((n - 0.5) * 4);
              let cr = mix(p.cloud[0], p.cloudHi[0], inner);
              let cg = mix(p.cloud[1], p.cloudHi[1], inner);
              let cb = mix(p.cloud[2], p.cloudHi[2], inner);
              const under = low * (1 - inner) * 0.8;
              cr = mix(cr, p.cloudLow[0], under);
              cg = mix(cg, p.cloudLow[1], under);
              cb = mix(cb, p.cloudLow[2], under);
              // Lit from inside, most near the bolt.
              const lit = flash * (0.35 + 0.65 * Math.exp(-Math.abs(x - flashX) / (cols * 0.22))) * 0.75;
              cr = mix(cr, p.cloudLit[0], clamp(lit));
              cg = mix(cg, p.cloudLit[1], clamp(lit));
              cb = mix(cb, p.cloudLit[2], clamp(lit));
              r = mix(r, cr, body);
              gg = mix(gg, cg, body);
              b = mix(b, cb, body);
            }
          }
          if (p.starK > 0.01 && body < 0.2 && yn < 0.62) {
            const h = hash(x, y);
            if (h > 0.986) {
              const tw = (0.45 + 0.55 * Math.sin(t * (1 + h * 3) + h * 9000)) * p.starK * (1 - body * 4);
              r = mix(r, p.star[0], tw);
              gg = mix(gg, p.star[1], tw);
              b = mix(b, p.star[2], tw);
              if (tw > 0.5) glyph[i] = h > 0.995 ? G.star : G.plus;
            }
          }
          r += p.flash[0] * flash * 0.5;
          gg += p.flash[1] * flash * 0.5;
          b += p.flash[2] * flash * 0.5;
        }
        buf[o] = r;
        buf[o + 1] = gg;
        buf[o + 2] = b;
      }
    }
    cover = coverN ? coverSum / coverN : 0;
    // The tower on the peak: a mast, a blinking lamp, blue for a moment after a hit.
    for (let y = tower.top; y < tower.base; y++) {
      for (const dx of y > tower.base - 3 ? [-1, 0, 1] : [0]) {
        const i = y * cols + tower.x + dx;
        if (i < 0 || i >= cols * rows) continue;
        const c = charged > 0 ? p.halo : p.tower;
        const k = charged > 0 ? 0.4 + 0.6 * charged : 1;
        buf[i * 3] = mix(p.tower[0], c[0], k);
        buf[i * 3 + 1] = mix(p.tower[1], c[1], k);
        buf[i * 3 + 2] = mix(p.tower[2], c[2], k);
        glyph[i] = G.hash;
      }
    }
    if (blink || charged > 0) {
      const i = (tower.top - 1) * cols + tower.x;
      if (i >= 0) {
        const c = charged > 0 ? p.core : p.lamp;
        buf.set(c, i * 3);
        glyph[i] = G.bang;
      }
    }
    applyBolts(0, H);
    // The sea: the sky above it, upside down, wobbling, darker further out.
    const seaK = p.seaK;
    for (let y = H; y < rows; y++) {
      const d = y - H;
      const src = Math.max(0, H - 1 - Math.floor(d * 1.25));
      const near = d / Math.max(1, rows - H);
      const wob = Math.round((1.2 + near * 1.6) * Math.sin(y * 0.9 + t * 2.1) + 0.8 * Math.sin(y * 0.37 - t * 1.3));
      const k = seaK * (1 - near * 0.25);
      for (let x = 0; x < cols; x++) {
        const sx = clamp(x + wob, 0, cols - 1);
        const so = (src * cols + sx) * 3;
        const o = (y * cols + x) * 3;
        let gl = hash(x + Math.floor(t * 4 + y * 0.3), y) > 0.975 ? 0.22 + flash * 0.4 : 0;
        buf[o] = buf[so] * k + p.sea[0] * (1 - k) + p.glint[0] * gl * 0.5;
        buf[o + 1] = buf[so + 1] * k + p.sea[1] * (1 - k) + p.glint[1] * gl * 0.5;
        buf[o + 2] = buf[so + 2] * k + p.sea[2] * (1 - k) + p.glint[2] * gl * 0.5;
        glyph[y * cols + x] = 0;
      }
    }
    // Rings on the water where bolts land.
    for (let r = ripples.length - 1; r >= 0; r--) {
      const rp = ripples[r];
      const a = t - rp.born;
      if (a > 1.6) {
        ripples.splice(r, 1);
        continue;
      }
      if (a < 0) continue;
      const rad = a * (rp.big ? 26 : 16);
      const fade = (1 - a / 1.6) * (rp.faint ? 0.35 : 0.8);
      const y0 = Math.max(H, Math.floor(rp.y - rad / 3) - 1);
      const y1 = Math.min(rows - 1, Math.ceil(rp.y + rad / 3) + 1);
      for (let y = y0; y <= y1; y++) {
        for (let x = Math.max(0, Math.floor(rp.x - rad - 2)); x <= Math.min(cols - 1, rp.x + rad + 2); x++) {
          const dd = Math.hypot(x - rp.x, (y - rp.y) * 3);
          const v = clamp(1 - Math.abs(dd - rad) / 1.3) * fade;
          if (v > 0) addColor(y * cols + x, p.halo, v * 0.9);
        }
      }
    }
    applyBolts(H, rows);
    // Rain, in front of everything, kept off by the pointer.
    const pr = Math.max(6, 60 / cell);
    const slant = wind * 0.35;
    for (const d of drops) {
      if (!reduced) {
        d.y += d.v * dt;
        d.x += slant * d.v * dt * 0.25;
        if (pointer.in) {
          const dx = d.x - pointer.x;
          const dy = d.y - pointer.y;
          const dd = Math.hypot(dx, dy * 0.7);
          if (dd < pr) d.x += Math.sign(dx || 1) * (pr - dd) * 0.35;
        }
        if (d.y > d.land) {
          if (splashes.length < 40) splashes.push({ x: d.x, y: d.land, born: t });
          Object.assign(d, newDrop(false));
        }
        if (d.x < -12) d.x += cols + 20;
        if (d.x > cols + 8) d.x -= cols + 20;
      }
      if (pointer.in && Math.hypot(d.x - pointer.x, (d.y - pointer.y) * 0.7) < pr * 0.7) continue;
      const i = put2(d.x, d.y);
      if (i >= 0) {
        addColor(i, p.rain, 0.45);
        glyph[i] = G.drop;
      }
      const j = put2(d.x - slant * 0.6, d.y - 1);
      if (j >= 0) addColor(j, p.rain, 0.18);
    }
    for (let s = splashes.length - 1; s >= 0; s--) {
      const sp = splashes[s];
      const a = t - sp.born;
      if (a > 0.18) {
        splashes.splice(s, 1);
        continue;
      }
      for (const dx of [-1, 1]) {
        const i = put2(sp.x + dx * (1 + a * 8), sp.y);
        if (i >= 0) addColor(i, p.rain, 0.5 * (1 - a / 0.18));
      }
    }
    // Sparks thrown from a strike.
    for (let s = sparks.length - 1; s >= 0; s--) {
      const sp = sparks[s];
      const a = t - sp.born;
      if (a > 0.8) {
        sparks.splice(s, 1);
        continue;
      }
      if (!reduced) {
        sp.vy += 40 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
      }
      const i = put2(sp.x, sp.y);
      if (i >= 0) {
        addColor(i, p.spark, 1 - a / 0.8);
        glyph[i] = G.star;
      }
    }
    // The pointer: a soft light, rings where it moves, and the charge gathering.
    if (pointer.in) {
      const R = Math.max(7, 80 / cell);
      for (let y = Math.max(0, Math.floor(pointer.y - R)); y <= Math.min(rows - 1, pointer.y + R); y++) {
        for (let x = Math.max(0, Math.floor(pointer.x - R)); x <= Math.min(cols - 1, pointer.x + R); x++) {
          const v = 1 - Math.hypot(x - pointer.x, y - pointer.y) / R;
          if (v > 0) addColor(y * cols + x, p.glow, v * v * 0.45);
        }
      }
    }
    for (let r = rings.length - 1; r >= 0; r--) {
      const ring = rings[r];
      const a = t - ring.born;
      if (a > 0.9) {
        rings.splice(r, 1);
        continue;
      }
      const rad = 2 + a * 22;
      const fade = (1 - a / 0.9) * 0.5;
      for (let y = Math.max(0, Math.floor(ring.y - rad - 2)); y <= Math.min(rows - 1, ring.y + rad + 2); y++) {
        for (let x = Math.max(0, Math.floor(ring.x - rad - 2)); x <= Math.min(cols - 1, ring.x + rad + 2); x++) {
          const v = clamp(1 - Math.abs(Math.hypot(x - ring.x, y - ring.y) - rad) / 1.2) * fade;
          if (v > 0) addColor(y * cols + x, p.glow, v);
        }
      }
    }
    if (charge > 0) {
      const R = (1 - charge) * Math.max(10, 110 / cell) + 2;
      const spin = t * 5;
      for (let a = 0; a < 18; a++) {
        const ang = (a / 18) * Math.PI * 2 + spin;
        const i = put2(pointer.x + Math.cos(ang) * R, pointer.y + Math.sin(ang) * R);
        if (i >= 0) {
          addColor(i, p.core, 0.5 + 0.5 * charge);
          glyph[i] = G.star;
        }
      }
      const i = put2(pointer.x, pointer.y);
      if (i >= 0) addColor(i, p.core, charge);
    }
  }
  function put2(x, y) {
    x = Math.round(x);
    y = Math.round(y);
    return x < 0 || y < 0 || x >= cols || y >= rows ? -1 : y * cols + x;
  }
  function addColor(i, c, k) {
    buf[i * 3] += c[0] * k;
    buf[i * 3 + 1] += c[1] * k;
    buf[i * 3 + 2] += c[2] * k;
  }
  function applyBolts(y0, y1) {
    const p = P;
    for (let i = y0 * cols; i < y1 * cols; i++) {
      const h = halo[i];
      const c = core[i];
      if (!h && !c) continue;
      const o = i * 3;
      if (h) {
        buf[o] += p.halo[0] * h * 0.55;
        buf[o + 1] += p.halo[1] * h * 0.55;
        buf[o + 2] += p.halo[2] * h * 0.55;
      }
      if (c) {
        buf[o] = mix(buf[o], p.core[0], c);
        buf[o + 1] = mix(buf[o + 1], p.core[1], c);
        buf[o + 2] = mix(buf[o + 2], p.core[2], c);
        if (c > 0.3) glyph[i] = dir[i] || G.pipe;
      }
    }
  }

  // Out to the screen, as dots or as letters.
  function paint() {
    const n = cols * rows;
    const bg = P.bg;
    const develop = (y) => (reduced ? 1 : clamp((boot - (y / rows) * 0.7) / 0.5));
    if (render === "dots") {
      const d = image.data;
      for (let i = 0; i < n; i++) {
        const k = develop(Math.floor(i / cols));
        d[i * 4] = mix(bg[0], buf[i * 3], k);
        d[i * 4 + 1] = mix(bg[1], buf[i * 3 + 1], k);
        d[i * 4 + 2] = mix(bg[2], buf[i * 3 + 2], k);
        d[i * 4 + 3] = 255;
      }
      dctx.putImageData(image, 0, 0);
      return;
    }
    const w = view.clientWidth;
    const h = view.clientHeight;
    lctx.fillStyle = `rgb(${bg[0]},${bg[1]},${bg[2]})`;
    lctx.fillRect(0, 0, w, h);
    const bgL = (0.3 * bg[0] + 0.59 * bg[1] + 0.11 * bg[2]) / 255;
    const light = bgL > 0.5;
    let last = "";
    for (let y = 0; y < rows; y++) {
      const k = develop(y);
      if (k <= 0) continue;
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        let r = Math.min(255, buf[i * 3]);
        let g = Math.min(255, buf[i * 3 + 1]);
        let b = Math.min(255, buf[i * 3 + 2]);
        let ch;
        if (glyph[i]) ch = GLYPHS[glyph[i]];
        else {
          const L = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
          const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
          const dl = Math.abs(L - bgL);
          const ink = clamp(light ? (dl * 1.1 + chroma * 0.35) * 0.85 : Math.pow(dl * 2.4, 0.7) + chroma * 0.25) * k;
          ch = RAMP[Math.round(ink * (RAMP.length - 1))];
          if (ch === " ") continue;
        }
        // Letters need more contrast than dots: push them away from the paper.
        if (light) {
          if (glyph[i] && core[i] > 0.3) [r, g, b] = P.halo;
          else {
            r *= 0.78;
            g *= 0.82;
            b *= 0.9;
          }
        } else {
          const m = Math.max(r, g, b, 1);
          const lift = m < 150 ? 150 / m : 1;
          r *= lift;
          g *= lift;
          b *= lift;
        }
        const style = `rgb(${r | 0},${g | 0},${b | 0})`;
        if (style !== last) {
          lctx.fillStyle = style;
          last = style;
        }
        lctx.fillText(ch, x * cell + cell / 2, y * cell + cell / 2 + 0.5);
      }
    }
  }

  // Live numbers: the strip over the scene and the comments in the code.
  let fps = FPS;
  let statClock = 0;
  const sign = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(2);
  function stats() {
    const label = mode() === "light" ? "afternoon storm" : "night storm";
    const values = {
      label,
      bolts: String(count.bolts),
      rain: String(drops.length),
      cover: `${Math.round(cover * 100)}%`,
      wind: sign(wind).replace(/0$/, ""),
      sent: String(count.sent),
    };
    for (const k in stat) if (stat[k].textContent !== values[k]) stat[k].textContent = values[k];
    const live = {
      wind: sign(wind),
      bolts: String(count.bolts),
      rain: String(drops.length),
      cover: `${Math.round(cover * 100)}% cover`,
      sent: String(count.sent),
      fps: `${running ? Math.round(fps) : 0} fps, as ${render === "dots" ? "dots" : "letters"}`,
    };
    for (const k in liveEls)
      for (const el of liveEls[k])
        if (el.textContent !== live[k]) {
          const changed = el.textContent !== "";
          el.textContent = live[k];
          if (changed && !reduced) el.animate([{ color: "var(--brand-hi)" }, { color: "" }], { duration: 600, easing: "cubic-bezier(.2,0,0,1)" });
        }
    const secs = t.toFixed(2).padStart(5, "0");
    timeEl.textContent = secs;
    statusEl.textContent = reduced && !userPlay ? "still · reduced motion" : running ? `running · ${Math.round(fps)} fps` : "paused";
    card.classList.toggle("is-paused", !running);
  }

  // The loop: 30 frames a second while on screen and not paused.
  let visible = false;
  let paused = false;
  let userPlay = false;
  let running = false;
  let raf = 0;
  let lastNow = 0;
  let acc = 0;
  let frames = 0;
  let fpsClock = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!lastNow) lastNow = now - 1000 / FPS;
    const elapsed = (now - lastNow) / 1000;
    if (elapsed < 1 / FPS - 0.004) return;
    lastNow = now;
    const dt = Math.min(0.1, elapsed);
    t += dt;
    boot += dt;
    frames++;
    fpsClock += dt;
    if (fpsClock >= 1) {
      fps = Math.min(FPS, frames / fpsClock);
      frames = 0;
      fpsClock = 0;
    }
    if (palMix < 1) {
      palMix = Math.min(1, palMix + dt / 0.45);
      const e = 1 - Math.pow(1 - palMix, 3);
      P = blendPalette(palFrom, palTo, e);
    }
    wind += (windTo - wind) * Math.min(1, dt * 2);
    windTo += (1.2 - windTo) * Math.min(1, dt * 0.4);
    if (pointer.down && t - pointer.downAt > 0.18) {
      charge = clamp((t - pointer.downAt - 0.18) / 1.1);
      chargeEl.style.setProperty("--c", charge.toFixed(3));
      chargeEl.classList.add("is-on");
      chargeEl.classList.toggle("is-full", charge >= 1);
      chargeEl.style.left = `${pointer.x * cell}px`;
      chargeEl.style.top = `${pointer.y * cell}px`;
    }
    if (t > nextAuto) strike(null, 0);
    if (shake > 0) {
      shake = Math.max(0, shake - dt * 2.2);
      const s = shake * shake * 6;
      view.style.translate = `${(Math.random() - 0.5) * s}px ${(Math.random() - 0.5) * s}px`;
      if (!shake) view.style.translate = "";
    }
    shade(dt);
    paint();
    stepCode(dt);
    statClock -= dt;
    if (statClock <= 0) {
      statClock = 0.25;
      stats();
    }
  }
  function sync() {
    const should = visible && !paused && (!reduced || userPlay) && !document.hidden;
    if (should === running) return;
    running = should;
    if (running) {
      lastNow = 0;
      raf = requestAnimationFrame(frame);
    } else cancelAnimationFrame(raf);
    stats();
  }
  // One frame on demand: for reduced motion, a pause, or a theme switch while still.
  function still() {
    if (running || !cols) return;
    shade(0);
    paint();
    stats();
  }

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    sync();
  }, { rootMargin: "80px 0px" }).observe(view);
  document.addEventListener("visibilitychange", sync);
  new ResizeObserver(() => {
    layout();
    still();
  }).observe(view);
  document.addEventListener("zeus-mode", (e) => {
    palFrom = P;
    palTo = PALETTES[e.detail === "light" ? "light" : "dark"];
    palMix = reduced || !running ? 1 : 0;
    if (palMix === 1) P = palTo;
    still();
  });

  // Input.
  const toCells = (e) => {
    const r = view.getBoundingClientRect();
    return [(e.clientX - r.left) / cell, (e.clientY - r.top) / cell];
  };
  let firstTouch = true;
  const used = () => {
    if (!firstTouch) return;
    firstTouch = false;
    hint.classList.add("is-gone");
  };
  view.addEventListener("pointermove", (e) => {
    const [x, y] = toCells(e);
    const now = performance.now();
    if (pointer.in && now - pointer.lastT > 0) {
      const vx = (x - pointer.lastX) / ((now - pointer.lastT) / 1000);
      windTo = clamp(1.2 + vx * 0.02, -3, 4);
      if (Math.hypot(x - pointer.x, y - pointer.y) > 2.5 && rings.length < 6 && t - (rings.at(-1)?.born ?? -1) > 0.14) rings.push({ x, y, born: t });
    }
    pointer.lastX = x;
    pointer.lastT = now;
    pointer.x = x;
    pointer.y = y;
    pointer.in = e.pointerType === "mouse" || pointer.down;
  });
  view.addEventListener("pointerleave", () => {
    if (!pointer.down) pointer.in = false;
  });
  view.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    const [x, y] = toCells(e);
    Object.assign(pointer, { x, y, in: true, down: 1, downAt: t, id: e.pointerId });
    used();
  });
  const release = (e, cancel) => {
    if (!pointer.down || e.pointerId !== pointer.id) return;
    const held = t - pointer.downAt;
    const power = held > 0.18 ? clamp((held - 0.18) / 1.1) : 0;
    pointer.down = 0;
    charge = 0;
    chargeEl.classList.remove("is-on", "is-full");
    if (e.pointerType !== "mouse") pointer.in = false;
    if (cancel) return;
    if (reduced && !userPlay) {
      bolts.length = 0;
      t += 0.5;
    }
    strike({ x: Math.round(pointer.x), y: Math.round(pointer.y) }, running ? power : 0);
    still();
  };
  view.addEventListener("pointerup", (e) => release(e, false));
  view.addEventListener("pointercancel", (e) => release(e, true));
  view.addEventListener("contextmenu", (e) => e.preventDefault());
  view.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    used();
    if (reduced && !userPlay) bolts.length = 0;
    strike(null, e.shiftKey ? 1 : 0);
    still();
  });

  pauseBtn.addEventListener("click", () => {
    if (reduced && !userPlay) {
      userPlay = true;
      paused = false;
    } else paused = !paused;
    pauseBtn.setAttribute("aria-pressed", String(paused || (reduced && !userPlay)));
    pauseBtn.setAttribute("aria-label", paused ? "Run the storm" : "Pause the storm");
    sync();
  });
  for (const b of renderBtns) {
    b.addEventListener("click", () => {
      if (render === b.dataset.render) return;
      render = b.dataset.render;
      for (const o of renderBtns) o.setAttribute("aria-checked", String(o === b));
      card.dataset.render = render;
      layout();
      still();
    });
  }

  // First paint: a still frame (with a bolt already lit when motion is reduced).
  layout();
  if (reduced) {
    pauseBtn.setAttribute("aria-pressed", "true");
    pauseBtn.setAttribute("aria-label", "Run the storm");
    t = 3.2;
    strike({ x: tower.x, y: tower.top, tower: true }, 0);
    $$(".storm-bubble", view).forEach((b) => b.remove());
    count.bolts = 1;
  }
  showLine(queue[0]);
  still();
}

for (const card of $$("[data-storm]")) storm(card);
