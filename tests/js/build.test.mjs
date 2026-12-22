// Checks the static build in dist/ (run `npm run build` first; `npm test` does).
// Pages per language, translations, links
// under the GitHub Pages prefix, versioned assets, CSP, fonts.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { CLIENT_KEYS } from "../../eleventy.config.js";

const DIST = "dist";
const PREFIX = "/buttonMaker/";
const LANGUAGES = ["en", "de"];

const read = (path) => readFileSync(join(DIST, path), "utf8");
const translations = Object.fromEntries(
  LANGUAGES.map((l) => [l, JSON.parse(readFileSync(`site/_data/i18n/${l}.json`, "utf8"))]),
);
const sizes = JSON.parse(readFileSync("site/_data/sizes.json", "utf8"));

function htmlFiles(dir = DIST) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return path.endsWith(".html") ? [path] : [];
  });
}

const urlsIn = (html) => [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
// Maps a prefixed URL to its file in dist/ (directories to their index.html).
function distPath(url) {
  assert.ok(url.startsWith(PREFIX), `${url} lacks the path prefix`);
  const rel = url.slice(PREFIX.length).split("#")[0];
  return join(DIST, rel.endsWith("/") || rel === "" ? `${rel}index.html` : rel);
}

test("both languages have identical translation keys", () => {
  assert.deepEqual(Object.keys(translations.en).sort(), Object.keys(translations.de).sort());
  for (const key of CLIENT_KEYS) assert.ok(key in translations.en, key);
});

test("one editor and one guide page per language, plus entry pages", () => {
  for (const path of [
    "index.html",
    "anleitung/index.html",
    ...LANGUAGES.flatMap((l) => [`${l}/index.html`, `${l}/guide/index.html`]),
  ]) {
    assert.ok(existsSync(join(DIST, path)), path);
  }
  for (const lang of LANGUAGES) {
    assert.match(read(`${lang}/index.html`), new RegExp(`<html lang="${lang}">`));
    assert.match(read(`${lang}/guide/index.html`), new RegExp(`<html lang="${lang}">`));
  }
});

test("every page has the CSP meta tag without unsafe sources", () => {
  for (const file of htmlFiles()) {
    const html = readFileSync(file, "utf8");
    const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
    assert.ok(csp, `${file} has no CSP`);
    const policy = csp[1].replaceAll("&#39;", "'");
    assert.match(policy, /script-src 'self'/);
    assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
    assert.doesNotMatch(html, /<script>(?!<\/script>)/, `${file} has an inline script`);
  }
});

test("all local links carry the path prefix and point to existing files", () => {
  for (const file of htmlFiles()) {
    for (const url of urlsIn(readFileSync(file, "utf8"))) {
      if (/^(data:|#|https?:|\.\.?\/)/.test(url)) continue;
      assert.ok(existsSync(distPath(url)), `${file}: ${url} does not exist`);
    }
  }
});

test("assets are served under a single content version", () => {
  const versions = new Set();
  for (const file of htmlFiles()) {
    for (const url of urlsIn(readFileSync(file, "utf8"))) {
      const m = url.match(/^\/buttonMaker\/assets\/([0-9a-f]{12})\//);
      if (m) versions.add(m[1]);
    }
  }
  assert.equal(versions.size, 1);
  assert.deepEqual(readdirSync(join(DIST, "assets")), [...versions]);
});

test("editor embeds sizes and client strings in its language", () => {
  for (const lang of LANGUAGES) {
    const html = read(`${lang}/index.html`);
    const embedded = (id) =>
      JSON.parse(html.match(new RegExp(`<script type="application/json" id="${id}">(.*?)</script>`))[1]);
    assert.deepEqual(embedded("sizes"), sizes);
    const strings = embedded("i18n");
    assert.deepEqual(Object.keys(strings).sort(), [...CLIENT_KEYS].sort());
    assert.equal(strings.sheet_info, translations[lang].sheet_info);
    assert.match(html, new RegExp(`<option value="${sizes.default}" selected`));
  }
});

test("size rings are nested and the default size exists", () => {
  for (const s of sizes.sizes) {
    assert.ok(s.paper_mm > s.outer_mm && s.outer_mm > s.motif_mm && s.motif_mm > s.safe_mm, s.key);
  }
  assert.ok(sizes.sizes.some((s) => s.key === sizes.default));
});

test("guides show their own screenshots", () => {
  for (const lang of LANGUAGES) {
    const shots = urlsIn(read(`${lang}/guide/index.html`)).filter((u) => u.includes("/tutorial/"));
    assert.equal(shots.length, 9);
    for (const url of shots) assert.ok(url.includes(`/tutorial/${lang}/`), url);
  }
});

test("pages explain that images stay local", () => {
  const texts = {
    en: ["only in this browser", "never sent to the server"],
    de: ["nur in diesem Browser", "nicht an den Server"],
  };
  for (const lang of LANGUAGES) {
    assert.ok(read(`${lang}/index.html`).includes(texts[lang][0]));
    assert.ok(read(`${lang}/guide/index.html`).includes(texts[lang][1]));
  }
});

test("old German guide URL forwards to the German guide", () => {
  assert.match(read("anleitung/index.html"), /http-equiv="refresh" content="0; url=\.\.\/de\/guide\/"/);
});

test("every bundled font has a file and an OFL license without reserved names", () => {
  const assets = join(DIST, "assets", readdirSync(join(DIST, "assets"))[0]);
  const css = readFileSync(join(assets, "css/fonts.css"), "utf8");
  const files = [...css.matchAll(/url\("\.\.\/fonts\/([^"]+)"\)/g)].map((m) => m[1]);
  assert.equal(files.length, 4);
  for (const name of files) assert.ok(statSync(join(assets, "fonts", name)).size > 1000, name);
  const licenses = readdirSync(join(assets, "fonts")).filter((n) => /^OFL-.*\.txt$/.test(n));
  assert.equal(licenses.length, files.length);
  for (const name of licenses) {
    const text = readFileSync(join(assets, "fonts", name), "utf8");
    assert.ok(text.includes("SIL Open Font License, Version 1.1"), name);
    assert.ok(!text.includes("with Reserved Font Name"), name);
  }
});
