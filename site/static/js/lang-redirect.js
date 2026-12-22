// Entry page: go to the stored language choice, else the browser's, else English.
// Relative, so it works under any path prefix.
const LANGUAGES = ["en", "de"];
let stored = null;
try {
  stored = localStorage.getItem("lang");
} catch {
  // Storage may be blocked; fall back to the browser language.
}
const preferred = (navigator.languages ?? [navigator.language])
  .map((l) => l.slice(0, 2).toLowerCase())
  .find((l) => LANGUAGES.includes(l));
const lang = LANGUAGES.includes(stored) ? stored : (preferred ?? "en");
location.replace(new URL(`${lang}/`, location.href));
