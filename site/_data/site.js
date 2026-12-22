// Shared values for all pages.
export default {
  languages: ["en", "de"],
  defaultLanguage: "en",
  // GitHub Pages cannot send headers, so the policy is a meta tag. frame-ancestors
  // and report directives are not allowed there and are left out.
  csp: [
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "style-src 'self'",
    "script-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; "),
};
