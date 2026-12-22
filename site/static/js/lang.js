// Remembers an explicit language choice for the entry page (lang-redirect.js).
for (const link of document.querySelectorAll(".lang-switch a[hreflang]")) {
  link.addEventListener("click", () => {
    try {
      localStorage.setItem("lang", link.hreflang);
    } catch {
      // Without storage the browser language decides next time.
    }
  });
}
