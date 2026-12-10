// a tiny static file server for development, no dependencies.
// usage: node scripts/serve.js [folder] [--port 5173]

import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)), process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : ".");
const portFlag = process.argv.indexOf("--port");
const rawPort = portFlag > -1 ? process.argv[portFlag + 1] : process.env.PORT;
// port 0 asks the system for any free port, which the smoke test uses
const port = rawPort !== undefined && rawPort !== "" && Number.isInteger(Number(rawPort)) ? Number(rawPort) : 5173;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8"
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    let file = path.normalize(path.join(root, decodeURIComponent(url.pathname)));
    // never serve anything outside the root folder
    if (!file.startsWith(root)) {
      res.writeHead(403).end("Forbidden");
      return;
    }
    const info = await stat(file).catch(() => null);
    if (info && info.isDirectory()) file = path.join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
  }
});

server.listen(port, () => {
  console.log("WaveMusic is running at http://localhost:" + server.address().port + " (serving " + path.relative(process.cwd(), root || ".") + ")");
});
