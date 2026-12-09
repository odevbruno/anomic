// Servidor local da Vitrine — arquivos estáticos + as mesmas rotas do deploy.
// Uso: npm run dev  (abre em http://localhost:5173)
// Sem DATABASE_URL, usa Postgres embutido (PGlite) em data/pglite/.
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
// Só estes arquivos são servidos como estáticos (nada de lib/, data/, .env…).
const ESTATICOS = new Set(["/favicon.svg", "/index.html", "/painel.html", "/painel.js", "/ui.css", "/tema.js", "/vitrine.js",
  "/fonts/figtree-400.woff2", "/fonts/figtree-500.woff2", "/fonts/figtree-600.woff2"]);

// Carrega .env local (se existir) sem depender de pacote externo.
function carregarEnv() {
  try {
    const envPath = path.join(ROOT, ".env");
    if (!fs.existsSync(envPath)) return;
    for (const linha of fs.readFileSync(envPath, "utf-8").split("\n")) {
      const m = linha.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  } catch (e) { /* sem .env */ }
}

function criarServidor() {
  const router = require("./api/router.js");
  return http.createServer(async (req, res) => {
    const urlPath = decodeURIComponent(req.url.split("?")[0]);
    if (urlPath.startsWith("/api/") || urlPath === "/api" || urlPath.startsWith("/oauth/") || urlPath.startsWith("/c/") || urlPath.startsWith("/v/") || urlPath.startsWith("/.well-known/")) {
      return router(req, res);
    }
    // A página /demo antiga saiu: o link agora abre a demonstração da home.
    if (urlPath === "/demo" || urlPath === "/demo.html") {
      res.writeHead(302, { Location: "/#demo" });
      return res.end();
    }
    let arq = urlPath === "/" ? "/index.html" : urlPath;
    if (!path.extname(arq)) arq += ".html"; // cleanUrls, como na Vercel
    if (!ESTATICOS.has(arq)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Não encontrado");
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(arq)] || "application/octet-stream" });
    fs.createReadStream(path.join(ROOT, arq)).pipe(res);
  });
}

if (require.main === module) {
  carregarEnv();
  const PORT = process.env.PORT || 5173;
  const db = require("./lib/db");
  criarServidor().listen(PORT, async () => {
    console.log(`Vitrine rodando em http://localhost:${PORT}`);
    console.log(`Painel da empresa: http://localhost:${PORT}/painel`);
    console.log(`Banco: ${db.modo()}`);
  });
}

module.exports = { criarServidor };
