const fs = require("fs");
const http = require("http");
const path = require("path");

// Load .env if present
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
}

const classifyHandler = require("./api/classify.js");
const searchHandler = require("./api/search.js");
const syncHandler = require("./api/sync.js");
const ROOT_DIR = path.resolve(__dirname);
const PORT = Number(process.env.PORT || 8765);
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".png": "image/png"
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];

  if (urlPath === "/api/classify" || urlPath === "/api/search" || urlPath === "/api/sync") {
    const handler = urlPath === "/api/search" ? searchHandler : urlPath === "/api/sync" ? syncHandler : classifyHandler;
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
      req.body = body;
      const wrappedRes = {
        statusCode: 200,
        setHeader: (k, v) => res.setHeader(k, v),
        status(code) { this.statusCode = code; return this; },
        json(obj) {
          if (!res.headersSent) res.writeHead(this.statusCode, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify(obj));
        },
        end(txt) {
          if (!res.headersSent) res.writeHead(this.statusCode);
          res.end(txt);
        }
      };
      try {
        await handler(req, wrappedRes);
      } catch (err) {
        if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: err.message || "Internal server error", fallback: true }));
      }
    });
    return;
  }

  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  let decodedRel;
  try {
    decodedRel = decodeURIComponent(rel);
  } catch {
    res.writeHead(400);
    res.end("Bad request");
    return;
  }
  const filePath = path.resolve(ROOT_DIR, decodedRel);
  const baseName = path.basename(filePath);
  if (
    !filePath.startsWith(ROOT_DIR + path.sep) ||
    baseName.startsWith(".") ||
    decodedRel.startsWith("api/") ||
    decodedRel === "dev-server.js" ||
    decodedRel === "package.json" ||
    !fs.existsSync(filePath) ||
    fs.statSync(filePath).isDirectory()
  ) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Dev server running at http://127.0.0.1:${PORT}/`);
});
