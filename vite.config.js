import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { renderBrowser, version, formatDate, shortDate, pillText } from "./src/releases.js";

const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Writes the release notes into the page at build time, so they read without script
// and search engines see them. main.js later adds anything published since.
function releaseNotes() {
  return {
    name: "zeus-release-notes",
    transformIndexHtml(html) {
      const releases = JSON.parse(readFileSync(new URL("./src/releases.json", import.meta.url), "utf8"));
      const latest = releases[0];
      const highlights = JSON.parse(readFileSync(new URL("./src/highlights.json", import.meta.url), "utf8"));
      return html
        .replace("<!--releases-->", renderBrowser(releases))
        .replaceAll("%LATEST_PILL%", escapeHtml(pillText(latest, highlights)))
        .replaceAll("%LATEST_VERSION%", version(latest.tag))
        .replaceAll("%LATEST_DATE%", formatDate(latest.date))
        .replaceAll("%LATEST_DATE_ISO%", latest.date)
        .replaceAll("%RELEASE_COUNT%", String(releases.length))
        // A named release's short date, e.g. %RELEASE_SHORT_DATE:v0.45.0% -> "2 Dec".
        .replace(/%RELEASE_SHORT_DATE:(v[\w.-]+)%/g, (_, tag) => {
          const release = releases.find((r) => r.tag === tag);
          return release ? shortDate(release.date) : "soon";
        });
    },
  };
}

export default defineConfig({
  plugins: [releaseNotes()],
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        download: fileURLToPath(new URL("./download.html", import.meta.url)),
      },
    },
  },
});
