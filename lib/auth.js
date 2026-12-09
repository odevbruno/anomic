// Login da empresa: e-mail + senha (scrypt), sessão em cookie HttpOnly.
const crypto = require("crypto");
const db = require("./db");
const { ErroHttp, cookies } = require("./http");

const COOKIE = "vitrine_sessao";
const DIAS_SESSAO = 14;

function sha256(s) { return crypto.createHash("sha256").update(s).digest("hex"); }
function tokenAleatorio(bytes = 32) { return crypto.randomBytes(bytes).toString("base64url"); }

function hashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const h = crypto.scryptSync(senha, sal, 64);
  return `scrypt$${sal.toString("base64")}$${h.toString("base64")}`;
}

function conferirSenha(senha, guardado) {
  const [alg, sal, h] = String(guardado).split("$");
  if (alg !== "scrypt" || !sal || !h) return false;
  const esperado = Buffer.from(h, "base64");
  const calc = crypto.scryptSync(senha, Buffer.from(sal, "base64"), esperado.length);
  return crypto.timingSafeEqual(esperado, calc);
}

function validarSenha(senha) {
  if (typeof senha !== "string" || senha.length < 8) throw new ErroHttp(400, "A senha precisa ter pelo menos 8 caracteres.");
  if (senha.length > 200) throw new ErroHttp(400, "Senha longa demais.");
}

function validarEmail(email) {
  const e = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 200) throw new ErroHttp(400, "E-mail inválido.");
  return e;
}

function cookieSessao(req, token, maxAgeSeg) {
  const seguro = process.env.NODE_ENV === "production" || String(req.headers["x-forwarded-proto"] || "").startsWith("https");
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeg}${seguro ? "; Secure" : ""}`;
}

async function criarSessao(req, res, usuarioId, q = db.query) {
  const token = tokenAleatorio();
  await q("INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES ($1, $2, now() + ($3 || ' days')::interval)", [sha256(token), usuarioId, String(DIAS_SESSAO)]);
  res.setHeader("Set-Cookie", cookieSessao(req, token, DIAS_SESSAO * 86400));
}

async function encerrarSessao(req, res) {
  const t = cookies(req)[COOKIE];
  if (t) await db.query("DELETE FROM sessoes WHERE token_hash = $1", [sha256(t)]);
  res.setHeader("Set-Cookie", cookieSessao(req, "", 0));
}

// Devolve {usuario_id, email, empresa_id} ou null.
async function sessaoAtual(req) {
  const t = cookies(req)[COOKIE];
  if (!t) return null;
  return db.one(
    `SELECT u.id AS usuario_id, u.email, u.empresa_id
       FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
      WHERE s.token_hash = $1 AND s.expira_em > now()`,
    [sha256(t)]
  );
}

async function exigirSessao(req) {
  const s = await sessaoAtual(req);
  if (!s) throw new ErroHttp(401, "Faça login para continuar.");
  return s;
}

async function login(req, res, { email, senha }) {
  const e = validarEmail(email);
  const u = await db.one("SELECT id, senha_hash FROM usuarios WHERE email = $1", [e]);
  // Mesmo custo de CPU com ou sem usuário, para não revelar quais e-mails existem.
  const ok = u ? conferirSenha(String(senha || ""), u.senha_hash) : (conferirSenha("x", hashSenha("y")), false);
  if (!ok) throw new ErroHttp(401, "E-mail ou senha incorretos.");
  await criarSessao(req, res, u.id);
}

module.exports = { sha256, tokenAleatorio, hashSenha, conferirSenha, validarSenha, validarEmail, criarSessao, encerrarSessao, sessaoAtual, exigirSessao, login };
