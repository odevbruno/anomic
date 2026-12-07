// Servidor local do Pontus v1 — estático + rotas /api/* (mesmas do deploy).
// Uso: npm run dev  (abre em http://localhost:5173)
// Sem BLOB_READ_WRITE_TOKEN, o backend usa data/state.json local.
// Com o token no .env, usa o mesmo Vercel Blob da produção.
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 5173;
const ROOT = __dirname;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".md": "text/markdown; charset=utf-8",
};

// Carrega .env local (se existir) sem depender de pacote externo.
try {
  const envPath = path.join(ROOT, ".env");
  if (fs.existsSync(envPath)) {
    for (const linha of fs.readFileSync(envPath, "utf-8").split("\n")) {
      const m = linha.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  }
} catch (e) { /* sem .env: segue sem token */ }

const api = {
  "/api/mcp": require("./api/mcp.js"),
  "/api/store": require("./api/store.js"),
  "/api/orders": require("./api/orders.js"),
  "/api/health": require("./api/health.js"),
};

http
  .createServer(async (req, res) => {
    const urlPath = decodeURIComponent(req.url.split("?")[0]);
    // Rotas /api/*: handler serverless (mesma assinatura req/res do Vercel).
    if (api[urlPath]) {
      res.status = (code) => { res.statusCode = code; return res; };
      res.json = (obj) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify(obj));
      };
      try { await api[urlPath](req, res); }
      catch (e) { console.error(e); res.statusCode = 500; res.end(JSON.stringify({ error: e.message })); }
      return;
    }
    const file = path.join(ROOT, urlPath === "/" ? "index.html" : urlPath);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Não encontrado");
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, () => {
    console.log(`Pontus v1 rodando em http://localhost:${PORT}`);
    console.log(`Backend: ${process.env.BLOB_READ_WRITE_TOKEN ? "Vercel Blob" : "arquivo local data/state.json"}`);
  });
