// Static build of the Button Designer: one editor and one guide page per language,
// written to dist/ for GitHub Pages. Nothing runs on a server.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { HtmlBasePlugin } from "@11ty/eleventy";

const STATIC_DIR = "site/static";

// A hash over every static file goes into the asset URLs, so a deploy that changes
// any file yields new URLs and browsers never mix old and new modules.
function staticVersion(dir) {
  const files = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const path = join(d, name);
      if (statSync(path).isDirectory()) walk(path);
      else files.push(path);
    }
  };
  walk(dir);
  const hash = createHash("sha256");
  for (const path of files.sort()) {
    hash.update(relative(dir, path).split("\\").join("/"));
    hash.update("\0");
    hash.update(readFileSync(path));
  }
  return hash.digest("hex").slice(0, 12);
}

const translations = {
  en: JSON.parse(readFileSync("site/_data/i18n/en.json", "utf8")),
  de: JSON.parse(readFileSync("site/_data/i18n/de.json", "utf8")),
};

// Strings the browser needs; embedded in the page as JSON.
export const CLIENT_KEYS = [
  "size_label",
  "default_text",
  "export_info",
  "sheet_info",
  "restored",
  "image_error",
  "warn_low_dpi",
  "warn_text_outside",
  "sheet_qty",
  "sheet_remove",
  "sheet_summary",
];

export default function (eleventyConfig) {
  const version = staticVersion(STATIC_DIR);
  const assetBase = `/assets/${version}/`;

  eleventyConfig.addPlugin(HtmlBasePlugin);
  eleventyConfig.addPassthroughCopy({ [STATIC_DIR]: assetBase.slice(1, -1) });
  eleventyConfig.ignores.add(`${STATIC_DIR}/**`);

  eleventyConfig.addGlobalData("assetVersion", version);
  eleventyConfig.addNunjucksGlobal("asset_url", (path) => assetBase + path);

  // `_('key', name=value)` as in the former Jinja templates; Nunjucks hands keyword
  // arguments over as a trailing object marked with __keywords.
  eleventyConfig.addNunjucksGlobal("translator", (lang) => (key, params = {}) => {
    const text = translations[lang][key];
    if (text === undefined) throw new Error(`Missing translation "${key}" (${lang})`);
    return text.replace(/\{(\w+)\}/g, (m, name) => (name in params ? params[name] : m));
  });
  eleventyConfig.addNunjucksGlobal("clientStrings", (lang) =>
    Object.fromEntries(CLIENT_KEYS.map((k) => [k, translations[lang][k]])),
  );
}

export const config = {
  dir: { input: "site", includes: "_includes", data: "_data", output: "dist" },
  templateFormats: ["njk"],
  htmlTemplateEngine: "njk",
  // Served at the root of the custom domain button.tueftelei.de; override with
  // --pathprefix for a host that serves the site under a subpath.
  pathPrefix: "/",
};
