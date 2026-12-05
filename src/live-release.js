// Keeps the version, date, hero pill and download links on the newest Zeus release
// without waiting for a redeploy. The build writes the release it knew about into
// the page; this asks GitHub once per visit (cached for half an hour, so a few
// pages don't eat the 60-an-hour anonymous limit) and swaps in anything newer.
// Offline, rate-limited or blocked, the last good answer from the cache stands,
// and failing that, the page as built.
import { REPO, formatDate, fromApi, pillText, version } from "./releases.js";
import HIGHLIGHTS from "./highlights.json";

const KEY = "zeus-site-releases";
const FRESH_FOR = 30 * 60 * 1000;
const EASE_OUT = "cubic-bezier(.2, 0, 0, 1)";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

const readCache = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
};

// The installer for each platform, straight from the release's files, so the
// Download link hands over the file rather than the GitHub page.
const ASSETS = {
  windows: (name) => /\.exe$/i.test(name) && /setup|install/i.test(name),
  mac: (name) => /\.dmg$/i.test(name),
};
function pickAssets(assets = []) {
  const out = {};
  for (const [os, test] of Object.entries(ASSETS)) {
    const hit = assets.find((a) => test(a.name));
    if (hit) out[os] = hit.browser_download_url;
  }
  return out;
}

async function fetchReleases() {
  const cached = readCache();
  if (cached && Date.now() - cached.at < FRESH_FOR) return cached.releases;
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=10`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) throw new Error(String(response.status));
    const releases = (await response.json())
      .filter((r) => !r.draft && r.published_at)
      .map((r) => ({ ...fromApi(r), downloads: pickAssets(r.assets) }))
      .sort((a, b) => b.date.localeCompare(a.date));
    if (!releases.length) throw new Error("empty");
    try {
      localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), releases }));
    } catch {
      // Private mode or full storage: just don't cache.
    }
    return releases;
  } catch {
    return cached?.releases || [];
  }
}

// Stable releases only for the version people are told to download.
export const releasesReady = fetchReleases();
export const latestReady = releasesReady.then((list) => list.find((r) => !r.prerelease) || null);

// Text that changes eases over the same way the download note does.
function swapText(node, text) {
  if (node.textContent === text) return;
  node.textContent = text;
  if (!reduced && node.checkVisibility?.()) {
    node.animate([{ opacity: 0, filter: "blur(2px)" }, { opacity: 1, filter: "none" }], { duration: 280, easing: EASE_OUT });
  }
}

latestReady.then((latest) => {
  if (!latest) return;
  const built = document.querySelector("[data-latest-version]")?.textContent.trim();
  // Only move forward: a stale cache never rolls the page back.
  if (built && compare(version(latest.tag), built) <= 0) return;
  for (const node of document.querySelectorAll("[data-latest-version]")) swapText(node, version(latest.tag));
  for (const node of document.querySelectorAll("[data-latest-date]")) swapText(node, formatDate(latest.date));
  for (const node of document.querySelectorAll("[data-latest-pill-text]")) swapText(node, pillText(latest, HIGHLIGHTS));
});

function compare(a, b) {
  const pa = a.split(/[.-]/).map(Number);
  const pb = b.split(/[.-]/).map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}
