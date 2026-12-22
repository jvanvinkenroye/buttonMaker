// Serves dist/ under the GitHub Pages path prefix, for local use and the browser tests.
// Usage: node scripts/serve.mjs [port]   (default 5180)
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const ROOT = resolve("dist");
const PREFIX = "/buttonMaker/";
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 5180);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

function fileFor(urlPath) {
  const rel = normalize(decodeURIComponent(urlPath.slice(PREFIX.length)));
  if (rel.startsWith("..")) return null;
  let path = join(ROOT, rel);
  try {
    if (statSync(path).isDirectory()) {
      // Like GitHub Pages: a directory without trailing slash redirects (below).
      if (!urlPath.endsWith("/")) return null;
      path = join(path, "index.html");
    }
    return statSync(path).isFile() ? path : null;
  } catch {
    return null;
  }
}

const server = createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/" || pathname === PREFIX.slice(0, -1)) {
    res.writeHead(301, { location: PREFIX }).end();
    return;
  }
  const path = pathname.startsWith(PREFIX) ? fileFor(pathname) : null;
  if (!path) {
    const dir = pathname.startsWith(PREFIX) && fileFor(`${pathname}/`);
    if (dir) {
      res.writeHead(301, { location: `${pathname}/` }).end();
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    return;
  }
  res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
  createReadStream(path).pipe(res);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Serving dist/ at http://127.0.0.1:${PORT}${PREFIX}`);
});
