# Button Designer

[![CI](https://github.com/jvanvinkenroye/buttonMaker/actions/workflows/ci.yml/badge.svg)](https://github.com/jvanvinkenroye/buttonMaker/actions/workflows/ci.yml)
![Status](https://img.shields.io/badge/status-testing_only-yellow)
![Python](https://img.shields.io/badge/python-3.12-3776ab?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/flask-3-000000?logo=flask&logoColor=white)
![Fabric.js](https://img.shields.io/badge/fabric.js-6.9.1-e34f26)
![uv](https://img.shields.io/badge/uv-managed-de5fe9?logo=uv&logoColor=white)
![Ruff](https://img.shields.io/badge/code_style-ruff-d7ff64?logo=ruff&logoColor=black)
![mypy](https://img.shields.io/badge/mypy-strict-2a6db2)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

> **Note:** For testing only, not for production use!

![Editor with a photo, curved text at the top and bottom and a round preview](src/buttonmaker/static/tutorial/en/04-curved-text.png)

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
- English and German UI (`?lang=en|de`, otherwise the browser language)

Deliberately left out: user accounts, saving drafts on a server, ordering or payment.
An illustrated guide lives at `/guide`.

## Architecture

All image editing happens in the browser. The server only delivers static files and
the size table; uploaded images never leave the device; the last design is kept only in the browser's IndexedDB.

```
Browser                                         Flask (gunicorn)
┌────────────────────────────────────────┐      ┌──────────────────────────────┐
│ tools.js        UI wiring, upload      │ GET  │ /            editor          │
│ editor.js       Fabric canvas, clip,   │◄─────│ /guide       guide (EN/DE)   │
│                 guides, gestures       │      │ /api/sizes   sizes (JSON)    │
│ curved-text.js  text on an arc         │      │ /healthz     health check    │
│ export.js       PNG at 300 dpi         │      │ /assets/<v>/ JS, CSS, images │
│ sheet.js        A4 layout + PDF writer │      └──────────────────────────────┘
│ i18n.js         UI strings from server │
└────────────────────────────────────────┘
        │ image via blob URL, local only
        ▼
   download: PNG / PDF
```

### Server (`src/buttonmaker/`)

| File | Role |
| --- | --- |
| `__init__.py` | `create_app()`, app factory |
| `app.py` | routes `/`, `/guide`, `/api/sizes`, `/healthz`; `/anleitung` redirects to the German guide; security headers |
| `assets.py` | versioned asset URLs `/assets/<hash>/...` with one-year immutable caching; the hash covers every static file |
| `i18n.py` | translation table (EN/DE) and locale selection: `?lang=` (kept in a cookie), then `Accept-Language`, default English |
| `sizes.py` | `ButtonSize` table, the single source of all dimensions |
| `templates/` | `index.html` (editor), `guide_base.html` with `guide_en.html` / `guide_de.html` |

### Client (`src/buttonmaker/static/js/`)

| Module | Role |
| --- | --- |
| `editor.js` | `ButtonEditor`: 520 px canvas = paper insert, circular `clipPath`, guides as non-exported objects, size changes, wheel and pinch zoom, proportional scaling around the image centre |
| `curved-text.js` | curved text: each character is its own text object in a group, placed on the circle around the button centre |
| `tools.js` | controls, upload and drag and drop, live preview, responsive scaling |
| `export.js` | PNG export at 300 dpi; the `pHYs` chunk is written by hand so print programs know the size in mm |
| `sheet.js` | A4 sheet: tries a grid and a staggered honeycomb layout in both orientations and keeps the one with the most circles (5 mm margin, 2 mm gap). Plans sheet lists (each size on its own pages, in list order). Writes the PDF itself: each design once as a lossless 300 dpi image, placed per slot through a circular clip, plus a cut line |
| `sheet-panel.js` | the A4 sheet list: entries with size, quantity and 300 dpi PNG, kept in IndexedDB |
| `i18n.js` | `t(key, params)` and number formatting for strings the server renders into the page |

Key decisions:

- **No server upload:** privacy and simplicity. The server stays stateless and the
  fly.io machine can sleep when idle.
- **Canvas = paper insert:** what is on the canvas is exactly the printed image. The
  export only scales it to 300 dpi with a multiplier.
- **PDF without a library:** a sheet needs one image, circular clips and lines. A little
  over 100 lines do that instead of another dependency in the browser.
- **Strict security headers:** everything is self-hosted, so the Content-Security-Policy
  allows only the app's own origin (plus `data:`/`blob:` images for uploads and the
  preview), no inline scripts, no framing. `ProxyFix` trusts fly.io's
  `X-Forwarded-Proto`, which enables HSTS and secure cookies behind the proxy.
- **Caching without a bundler:** pages reference `/assets/<hash>/js/tools.js`. Relative
  module imports resolve inside the same versioned path, so every file can be cached for
  a year and a deploy with changed files simply yields new URLs.
- **Document model instead of Fabric JSON:** `document.js` stores the design as small
  plain data (images by id, curved text by its spec). Undo/redo keeps 50 such
  snapshots; autosave writes the latest one plus each image blob once to IndexedDB.
- **Self-hosted fonts:** Inter, Source Serif 4, Bebas Neue and Pacifico (SIL OFL 1.1,
  latin subsets, ~90 KB together) are loaded before any text is created, because
  Fabric measures glyphs once; licenses and sources are in `static/fonts/`.
- **No build step:** plain ES modules and a vendored Fabric.js; translations come from
  the server as JSON instead of a client-side i18n framework.

### Dimensions

From the Badgematic data sheets `Druckvorlagen-<n>-mm-Buttons.pdf`, kept in
`sizes.py`:

| Button | Paper insert | Outer edge | Max. motif | Safe zone | A4 sheet |
| --- | --- | --- | --- | --- | --- |
| 32 mm | 41.4 mm | 32 mm | 30 mm | 28 mm | 30 |
| 38 mm | 51.0 mm | 37 mm | 35 mm | 33 mm | 18 |
| 50 mm | 61.1 mm | 49.5 mm | 46 mm | 44 mm | 13 |
| 59 mm | 69.8 mm | 57.7 mm | 55 mm | 53 mm | 11 |

Another size only needs an entry in `SIZES`.

## Stack

| Area | Tool |
| --- | --- |
| Backend | Python 3.12, Flask 3, gunicorn |
| Frontend | vanilla JavaScript (ES modules), Fabric.js 6.9.1 vendored in `static/vendor/`, no build step |
| Project and dependencies | uv (`pyproject.toml`, `uv.lock`) |
| Quality | pytest, pytest-playwright (end-to-end), `node --test`, ruff (line length 88), mypy strict |
| Guide | shot-scraper generates the screenshots from `docs/tutorial/shots.yml` |
| Container | multi-stage Dockerfile: uv in the builder, `python:3.12.16-slim-trixie` at runtime, user `app` instead of root |
| Hosting | fly.io, region `fra`, 256 MB, auto stop/start, health check `/healthz` |
| CI/CD | GitHub Actions pinned to commit SHAs, Dependabot |

## Running and development

```bash
uv sync
uv run flask --app buttonmaker run          # http://127.0.0.1:5000

uv run playwright install chromium          # once, for the browser tests
uv run pytest                               # unit tests and end-to-end tests
node --test "tests/js/*.test.mjs"           # JavaScript unit tests (sheet layout, PDF)
uv run ruff check && uv run ruff format --check
uv run mypy src tests
```

The end-to-end tests (`tests/e2e/`, marker `e2e`) start the app on a free port and
drive Chromium through pytest-playwright: PNG size and dpi, PDF page size and image
resolution, curved text, pinch gesture, language switch. Skip them with
`uv run pytest -m "not e2e"`.

Every push to `main` runs through GitHub Actions (`.github/workflows/ci.yml`): first
ruff, mypy and pytest, and only if everything passes, `flyctl deploy`. This needs the
repository secret `FLY_API_TOKEN`, a deploy token limited to this app
(`fly tokens create deploy`).

Local container and manual deployment:

```bash
docker build -t buttonmaker . && docker run --rm -p 8080:8080 buttonmaker
fly deploy                                   # the app name in fly.toml must be free
```

Regenerate the guide screenshots (both languages) after UI changes. `shots.yml` starts
`docs/tutorial/serve.py` on port 5099, which sets up a demo design before each shot:

```bash
uvx shot-scraper install                     # once
uvx shot-scraper multi docs/tutorial/shots.yml --retina
```

## License

[MIT](LICENSE). Fabric.js (`static/vendor/fabric.min.js`) is MIT licensed as well.
