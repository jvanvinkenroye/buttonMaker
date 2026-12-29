# Button Designer

[![CI](https://github.com/jvanvinkenroye/buttonMaker/actions/workflows/ci.yml/badge.svg)](https://github.com/jvanvinkenroye/buttonMaker/actions/workflows/ci.yml)
![Status](https://img.shields.io/badge/status-testing_only-yellow)
![Static site](https://img.shields.io/badge/site-static-2ea44f)
![Eleventy](https://img.shields.io/badge/eleventy-3-222222?logo=eleventy&logoColor=white)
![Fabric.js](https://img.shields.io/badge/fabric.js-6.9.1-e34f26)
![Playwright](https://img.shields.io/badge/tests-playwright-2ead33?logo=playwright&logoColor=white)
![GitHub Pages](https://img.shields.io/badge/hosting-GitHub_Pages-181717?logo=github)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

> **Note:** For testing only, not for production use!

![Editor with a photo, curved text at the top and bottom and a round preview](site/static/tutorial/en/04-curved-text.png)

## Purpose

A lean alternative to online designers such as Badgematic's: anyone pressing pin-back
buttons with a button machine needs a round design in exactly the right size, with
bleed for the folded edge. The Button Designer does exactly that and nothing more:

- upload an image, move, zoom and rotate it inside the circle
- straight text or text on an arc at the top/bottom, plus a background colour
- guides for paper insert, outer edge, maximum motif and safe zone
- download as a print-ready PNG (300 dpi) or as a space-optimised A4 sheet (PDF);
  a sheet list collects several designs and sizes into one multi-page PDF
- works with a mouse and on phones (two fingers zoom and rotate)
- English and German UI (`/en/`, `/de/`; the entry page picks the browser language)

Deliberately left out: user accounts, saving drafts on a server, ordering or payment.
An illustrated guide lives at `/en/guide/` and `/de/guide/`.

## Architecture

A static site: no server-side code at all. Eleventy renders one editor page and one
guide page per language at build time; everything else happens in the browser.
Uploaded images never leave the device; the last design and the sheet list are kept
only in the browser's IndexedDB.

```
Build (Eleventy)                            Browser
┌──────────────────────────────────┐        ┌────────────────────────────────────────┐
│ site/_includes/*.njk  templates  │        │ tools.js        UI wiring, upload      │
│ site/_data/i18n/*.json  EN / DE  │  dist/ │ editor.js       Fabric canvas, clip,   │
│ site/_data/sizes.json   sizes    │───────►│                 guides, gestures       │
│ site/static/  JS, CSS, fonts     │ GitHub │ curved-text.js  text on an arc         │
│   -> /assets/<hash>/...          │ Pages  │ export.js       PNG at 300 dpi         │
└──────────────────────────────────┘        │ sheet.js        A4 layout + PDF writer │
                                            │ storage.js      IndexedDB autosave     │
                                            └────────────────────────────────────────┘
                                                   │ image via blob URL, local only
                                                   ▼
                                              download: PNG / PDF
```

### Build (`site/`, `eleventy.config.js`)

| Path | Role |
| --- | --- |
| `editor.njk`, `guide.njk` | paginated over the languages: `/en/`, `/de/`, `/en/guide/`, `/de/guide/` |
| `index.njk` | entry page; `lang-redirect.js` goes to the stored choice, else the browser language, else English |
| `anleitung.njk` | old German guide URL, forwards to `/de/guide/` |
| `_includes/` | Nunjucks templates (`editor.njk`, `guide_base.njk` with `guide_en.njk` / `guide_de.njk`) |
| `_data/i18n/en.json`, `de.json` | translations; `_('key', name=value)` in templates, client strings embedded as JSON |
| `_data/sizes.json` | the single source of all dimensions, embedded into the editor page |
| `_data/site.js` | languages and the Content-Security-Policy |
| `static/` | JS, CSS, fonts, screenshots; copied to `/assets/<hash>/`, the hash covers every file |

### Client (`site/static/js/`)

| Module | Role |
| --- | --- |
| `editor.js` | `ButtonEditor`: 520 px canvas = paper insert, circular `clipPath`, guides as non-exported objects, size changes, wheel and pinch zoom, snapping, filters |
| `curved-text.js` | curved text: each character is its own text object in a group, placed on the circle around the button centre |
| `tools.js` | controls, upload and drag and drop, live preview, responsive scaling, undo/redo |
| `document.js`, `history.js`, `images.js`, `storage.js` | document model, undo stack, image store, IndexedDB autosave |
| `export.js` | PNG export at 300 dpi; the `pHYs` chunk is written by hand so print programs know the size in mm |
| `sheet.js` | A4 sheet: tries a grid and a staggered honeycomb layout in both orientations and keeps the one with the most circles (5 mm margin, 2 mm gap). Plans sheet lists (each size on its own pages, in list order). Writes the PDF itself: each design once as a lossless 300 dpi image, placed per slot through a circular clip, plus a cut line |
| `sheet-panel.js` | the A4 sheet list: entries with size, quantity and 300 dpi PNG, kept in IndexedDB |
| `warnings.js` | low resolution and text outside the safe zone |
| `i18n.js` | `t(key, params)` and number formatting for the strings embedded in the page |

Key decisions:

- **Static instead of a server:** nothing needs one. No uploads, no state, no costs,
  nothing to keep patched; any static host can serve `dist/`.
- **Canvas = paper insert:** what is on the canvas is exactly the printed image. The
  export only scales it to 300 dpi with a multiplier.
- **PDF without a library:** sheets need images, circular clips and lines. About 150
  lines do that instead of another dependency in the browser.
- **Content-Security-Policy as a meta tag:** GitHub Pages cannot send headers. The
  policy allows only the site's own origin (plus `data:`/`blob:` images for uploads and
  the preview) and no inline scripts. Not possible in a meta tag, and therefore missing
  on Pages: `frame-ancestors` (framing protection), `nosniff`, `Permissions-Policy`.
  On a host with header support (Cloudflare Pages, Netlify, nginx) they can be added.
- **Versioned assets without a bundler:** pages reference
  `/assets/<hash>/js/tools.js`. Relative module imports resolve inside the same
  versioned path, so a deploy never mixes old and new modules. GitHub Pages caches
  everything for 10 minutes regardless.
- **Fixed language URLs:** each language is its own page, so it can be linked and
  cached; the language switch remembers the choice for the entry page.
- **Document model instead of Fabric JSON:** `document.js` stores the design as small
  plain data (images by id, curved text by its spec). Undo/redo keeps 50 such
  snapshots; autosave writes the latest one plus each image blob once to IndexedDB.
- **Self-hosted fonts:** Inter, Source Serif 4, Bebas Neue and Pacifico (SIL OFL 1.1,
  latin subsets, ~90 KB together) are loaded before any text is created, because
  Fabric measures glyphs once; licenses and sources are in `site/static/fonts/`.

### Dimensions

From the Badgematic data sheets `Druckvorlagen-<n>-mm-Buttons.pdf`, kept in
`site/_data/sizes.json`:

| Button | Paper insert | Outer edge | Max. motif | Safe zone | A4 sheet |
| --- | --- | --- | --- | --- | --- |
| 32 mm | 41.4 mm | 32 mm | 30 mm | 28 mm | 30 |
| 38 mm | 51.0 mm | 37 mm | 35 mm | 33 mm | 18 |
| 50 mm | 61.1 mm | 49.5 mm | 46 mm | 44 mm | 13 |
| 59 mm | 69.8 mm | 57.7 mm | 55 mm | 53 mm | 11 |

Another size only needs an entry in `sizes.json`.

## Stack

| Area | Tool |
| --- | --- |
| Frontend | vanilla JavaScript (ES modules), Fabric.js 6.9.1 vendored in `site/static/vendor/` |
| Build | Eleventy 3 with Nunjucks templates, output in `dist/` |
| Quality | `node --test` (layout, PDF writer, build checks), Playwright Test (browser tests against `dist/`) |
| Guide | `docs/tutorial/shots.mjs` (Playwright) generates the screenshots |
| Hosting | GitHub Pages at the custom domain https://button.tueftelei.de/ |
| CI/CD | GitHub Actions pinned to commit SHAs, Dependabot for actions and npm |

## Running and development

Node 24 or newer:

```bash
npm ci
npm run serve          # build, then http://127.0.0.1:5180/
npm test               # build, unit tests and checks of the build
npx playwright install chromium   # once
npm run test:e2e       # build, browser tests (Chromium)
npm run shots          # regenerate the guide screenshots in both languages
```

`scripts/serve.mjs` serves `dist/` like GitHub Pages: at the root of the host,
with redirects for directories without a trailing slash. For a host that serves it below the
root, build with `npx eleventy --pathprefix=/subpath/`.

Every push to `main` runs through GitHub Actions (`.github/workflows/ci.yml`): build,
unit tests and browser tests, and only if everything passes, the deploy to GitHub
Pages (repository settings: Pages, source "GitHub Actions").

## License

[MIT](LICENSE). Fabric.js (`site/static/vendor/fabric.min.js`) is MIT licensed as
well; the fonts are under the SIL Open Font License 1.1 (`site/static/fonts/`).
