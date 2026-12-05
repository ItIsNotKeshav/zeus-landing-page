# Zeus

**WhatsApp on your desktop. Without the browser.**

Zeus is a native WhatsApp app for Windows, macOS and Linux. It opens in a blink, needs a fraction of WhatsApp Web's memory, keeps your chats in an encrypted archive on your own computer, and updates itself.

This is the home of its website: **[zeus-app-landing-page.vercel.app](https://zeus-app-landing-page.vercel.app)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.webp">
  <img alt="The Zeus website: WhatsApp on your desktop, without the browser" src="docs/hero-light.webp">
</picture>

## Every release, as it ships

The page follows Zeus on its own. When a new version comes out, the version on the Download buttons, the "New in Zeus" line and the release notes all move to it, with no one touching the site.

| Dark | Light |
| --- | --- |
| ![Release notes, Dark](docs/releases-dark.webp) | ![Release notes, Light](docs/releases-light.webp) |

## Download

One page for every platform. It guesses yours and hands you the right installer.

| Dark | Light |
| --- | --- |
| ![Download page, Dark](docs/download-dark.webp) | ![Download page, Light](docs/download-light.webp) |

[Get Zeus](https://zeus-app-landing-page.vercel.app/download.html)

<details>
<summary>How the page stays current</summary>

- Every build pulls the releases from GitHub into `src/releases.json` and writes them into the page.
- A scheduled workflow (`.github/workflows/sync-releases.yml`) checks every three hours and commits a new release when there is one, which redeploys the site.
- In the browser, `src/live-release.js` asks GitHub once per visit (cached for 30 minutes) and moves the version, date, "New in Zeus" line and download links forward if a release came out since the last deploy. If GitHub can't be reached, the page shows what it was built with.
- A nicer "New in Zeus" line for a release can go in `src/highlights.json`; otherwise it is taken from the release notes.
</details>
