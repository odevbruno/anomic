// Utilitários HTTP compartilhados (servidor local e funções da Vercel).

class ErroHttp extends Error {
  constructor(status, mensagem, extra) {
    super(mensagem);
    this.status = status;
    this.extra = extra;
  }
}

// Compat: o runtime da Vercel expõe res.status().json(); o Node puro não.
function withHelpers(res) {
  if (typeof res.status !== "function") {
    res.status = (code) => { res.statusCode = code; return res; };
  }
  if (typeof res.json !== "function") {
    res.json = (obj) => {
      if (!res.getHeader("Content-Type")) res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(obj));
      return res;
    };
  }
  return res;
}

function lerTexto(req, limite = 1_000_000) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.setEncoding && req.setEncoding("utf8");
    req.on("data", (c) => {
      data += c;
      if (data.length > limite) { reject(new ErroHttp(413, "Corpo da requisição grande demais.")); req.destroy(); }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

// Lê JSON ou formulário (application/x-www-form-urlencoded).
async function lerCorpo(req, limite) {
  const raw = await lerTexto(req, limite);
  if (!raw) return {};
  const tipo = String(req.headers["content-type"] || "");
  if (tipo.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(raw));
  }
  try {
    return JSON.parse(raw);
  } catch (e) {
    throw new ErroHttp(400, "JSON inválido no corpo da requisição.");
  }
}

function cookies(req) {
  const out = {};
  for (const parte of String(req.headers.cookie || "").split(";")) {
    const i = parte.indexOf("=");
    if (i > 0) out[parte.slice(0, i).trim()] = decodeURIComponent(parte.slice(i + 1).trim());
  }
  return out;
}

// URL pública da Vitrine (para OAuth e links). VITRINE_URL_PUBLICA (ou o antigo PONTUS_URL_PUBLICA) é o
// endereço principal. VITRINE_URLS_ACEITAS lista endereços antigos (separados por vírgula) que continuam
// valendo para quem já chega por eles: assistentes conectados antes da troca de domínio seguem funcionando.
function baseUrl(req) {
  const principal = process.env.VITRINE_URL_PUBLICA || process.env.PONTUS_URL_PUBLICA;
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0] || (req.socket && req.socket.encrypted ? "https" : "http");
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost").split(",")[0];
  const daRequisicao = `${proto}://${host}`;
  if (!principal) return daRequisicao;
  const aceitas = String(process.env.VITRINE_URLS_ACEITAS || "").split(",").map((u) => u.trim().replace(/\/$/, "")).filter(Boolean);
  if (aceitas.includes(daRequisicao)) return daRequisicao;
  return principal.replace(/\/$/, "");
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function html(res, status, corpo) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(corpo);
}

function cors(res, metodos = "GET, POST, OPTIONS") {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", metodos);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID");
  res.setHeader("Access-Control-Expose-Headers", "WWW-Authenticate, Mcp-Session-Id");
}

module.exports = { ErroHttp, withHelpers, lerCorpo, lerTexto, cookies, baseUrl, esc, html, cors };
