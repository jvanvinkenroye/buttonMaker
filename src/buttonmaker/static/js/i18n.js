// UI strings for the current language, rendered into the page by the server.

const strings = JSON.parse(document.getElementById("i18n")?.textContent ?? "{}");

export const lang = document.documentElement.lang || "en";

// Same {name} placeholders as the Python side.
export function t(key, params = {}) {
  const text = strings[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (match, name) => String(params[name] ?? match));
}

const numberFormat = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });

export function formatNumber(value) {
  return numberFormat.format(value);
}
