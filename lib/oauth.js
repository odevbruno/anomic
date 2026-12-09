// Servidor de autorização OAuth 2.1 da Vitrine, para o MCP de cada empresa.
//
// Como funciona (o que o Muse/ChatGPT/Claude fazem sozinhos):
//  1. Chamam POST /api/mcp/<slug> sem token → 401 com WWW-Authenticate
//     apontando para /.well-known/oauth-protected-resource/api/mcp/<slug>.
//  2. Lêem esse documento → servidor de autorização = <base>/oauth/<slug>.
//  3. Lêem /.well-known/oauth-authorization-server/oauth/<slug>.
//  4. Registram-se em /oauth/register (registro dinâmico, cliente público).
//  5. Abrem /oauth/<slug>/authorize (com PKCE S256) para a pessoa autorizar.
//  6. Trocam o código em /oauth/token e chamam o MCP com Bearer.
//
// Quem autoriza é o CLIENTE da loja: o catálogo é público, então a tela só
// confirma o acesso e (opcionalmente) guarda nome e WhatsApp para os pedidos.
// O token vale só para a empresa autorizada.
const crypto = require("crypto");
const db = require("./db");
const { ErroHttp, lerCorpo, baseUrl, esc, html } = require("./http");
const { sha256, tokenAleatorio } = require("./auth");
const empresas = require("./empresas");
const v = require("./validar");
const atividade = require("./atividade");

const ACCESS_SEG = 3600;
const REFRESH_DIAS = 30;
const CODIGO_SEG = 600;
const ESCOPO = "catalogo pedidos";

function slugPadrao() { return (process.env.VITRINE_MCP_PADRAO || process.env.PONTUS_MCP_PADRAO) || "tecnoponto"; }

// ---------- Metadados ----------
function recursoMcp(base, slug) { return `${base}/api/mcp/${slug}`; }
function issuer(base, slug) { return slug ? `${base}/oauth/${slug}` : base; }

function metadadosRecurso(base, slug) {
  return {
    resource: recursoMcp(base, slug),
    authorization_servers: [issuer(base, slug)],
    scopes_supported: ESCOPO.split(" "),
    bearer_methods_supported: ["header"],
    resource_name: "Vitrine — catálogo da empresa",
  };
}

function metadadosServidor(base, slug) {
  return {
    issuer: issuer(base, slug),
    authorization_endpoint: slug ? `${base}/oauth/${slug}/authorize` : `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ESCOPO.split(" "),
  };
}

// ---------- Registro dinâmico de cliente (RFC 7591) ----------
function redirectValido(u) {
  let url;
  try { url = new URL(u); } catch (e) { return false; }
  if (url.hash) return false;
  const p = url.protocol;
  if (p === "https:") return true;
  if (p === "http:") return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (["javascript:", "data:", "vbscript:", "file:", "blob:"].includes(p)) return false;
  return /^[a-z][a-z0-9+.\-]*:$/.test(p); // esquema próprio de app nativo (ex.: cursor://)
}

function erroOAuth(res, status, error, descricao) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify({ error, error_description: descricao }));
}

async function registrar(req, res) {
  const body = await lerCorpo(req);
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every((u) => typeof u === "string" && redirectValido(u))) {
    return erroOAuth(res, 400, "invalid_redirect_uri", "redirect_uris deve ter de 1 a 10 URLs https (ou http://localhost).");
  }
  const clientId = "pc_" + tokenAleatorio(18);
  const nome = String(body.client_name || "Assistente de IA").slice(0, 100);
  await db.query("INSERT INTO oauth_clientes (client_id, client_name, redirect_uris) VALUES ($1, $2, $3)", [clientId, nome, JSON.stringify(uris)]);
  res.statusCode = 201;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify({
    client_id: clientId, client_name: nome, redirect_uris: uris,
    token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"],
    client_id_issued_at: Math.floor(Date.now() / 1000),
  }));
}

// ---------- Autorização ----------
function paginaErro(res, msg) {
  return html(res, 400, layout("Não foi possível conectar", `<h1 style="font-size:20px;font-weight:500">Não foi possível conectar</h1><div class="alerta alerta-erro">${esc(msg)}</div><p class="apoio" style="margin:12px 0 0">Volte ao assistente e peça para conectar de novo. Se continuar, fale com a empresa.</p>`));
}

function layout(titulo, corpo) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)} · Vitrine</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<script>(function(){try{var t=localStorage.getItem("vitrine.tema")||"sistema";var d=t==="escuro"||(t==="sistema"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()</script>
<link rel="stylesheet" href="/ui.css"><script src="/tema.js"></script>
<style>.oauth{min-height:100vh;display:grid;place-items:center;padding:24px 16px}.oauth .card{width:100%;max-width:460px}.oauth ul{margin:8px 0 0;padding-left:18px;display:grid;gap:4px}</style>
</head><body><main class="oauth"><div class="card entrar"><div class="card-body" style="padding:28px">
<div class="marca" style="margin-bottom:18px"><svg viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" d="M14 27a13 13 0 0 1 13-13h46a13 13 0 0 1 13 13v7a12 12 0 0 1-24 0a12 12 0 0 1-24 0a12 12 0 0 1-24 0z"/><path fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" d="M22 54v34l14-8h34a8 8 0 0 0 8-8V54"/></svg><span>Vitrine</span></div>
${corpo}</div></div></main></body></html>`;
}

async function validarPedidoAutorizacao(p, slugDaRota, base) {
  const client = await db.one("SELECT * FROM oauth_clientes WHERE client_id = $1", [String(p.client_id || "")]);
  if (!client) return { erro: "Assistente não registrado (client_id desconhecido)." };
  const redirect = String(p.redirect_uri || "");
  if (!client.redirect_uris.includes(redirect)) return { erro: "Endereço de retorno (redirect_uri) não registrado para este assistente." };
  // Daqui em diante, erros voltam para o assistente pelo redirect.
  if (p.response_type !== "code") return { client, redirect, erroRedirect: ["unsupported_response_type", "Use response_type=code."] };
  if (!p.code_challenge || p.code_challenge_method !== "S256") return { client, redirect, erroRedirect: ["invalid_request", "PKCE com S256 é obrigatório."] };
  let slug = slugDaRota;
  if (p.resource) {
    const m = String(p.resource).replace(/\/$/, "").match(/\/api\/mcp(?:\/([a-z0-9-]+))?$/);
    const slugRecurso = m ? (m[1] || slugPadrao()) : null;
    if (!slugRecurso || !String(p.resource).startsWith(base)) return { client, redirect, erroRedirect: ["invalid_target", "resource não pertence a este servidor."] };
    if (slug && slug !== slugRecurso) return { client, redirect, erroRedirect: ["invalid_target", "resource não corresponde à empresa."] };
    slug = slugRecurso;
  }
  if (!slug) return { client, redirect, erroRedirect: ["invalid_request", "Informe o parâmetro resource com a URL do MCP da empresa."] };
  const empresa = await empresas.porSlug(slug);
  if (!empresa) return { erro: "Empresa não encontrada na Vitrine." };
  return { client, redirect, empresa };
}

function redirecionar(res, redirect, params) {
  const u = new URL(redirect);
  for (const [k, val] of Object.entries(params)) if (val != null && val !== "") u.searchParams.set(k, val);
  res.statusCode = 302;
  res.setHeader("Location", u.toString());
  res.end();
}

const CAMPOS_REPASSE = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope", "resource"];

async function autorizar(req, res, slugDaRota, query) {
  const base = baseUrl(req);
  const p = req.method === "POST" ? await lerCorpo(req) : Object.fromEntries(query);
  const val = await validarPedidoAutorizacao(p, slugDaRota, base);
  if (val.erro) return paginaErro(res, val.erro);
  if (val.erroRedirect) return redirecionar(res, val.redirect, { error: val.erroRedirect[0], error_description: val.erroRedirect[1], state: p.state });
  const { client, redirect, empresa } = val;

  if (req.method === "GET") {
    const ocultos = CAMPOS_REPASSE.map((k) => p[k] != null ? `<input type="hidden" name="${k}" value="${esc(p[k])}">` : "").join("");
    return html(res, 200, layout(`Conectar à ${empresa.nome}`, `
      <h1 style="font-size:22px;font-weight:500;letter-spacing:-0.02em;line-height:1.2">Conectar ${esc(client.client_name)} à ${esc(empresa.nome)}</h1>
      <p class="apoio" style="margin:10px 0 0;font-size:14px">Com a sua autorização, o assistente vai poder:</p>
      <ul><li>consultar produtos, preços e estoque da ${esc(empresa.nome)};</li><li>montar pedidos que você confirma no WhatsApp da loja.</li></ul>
      <form method="post" style="margin-top:20px">${ocultos}
        <div class="form-grid">
          <label class="campo inteiro" for="nome">Seu nome <span class="ajuda">Opcional. Vai junto nos seus pedidos.</span><input id="nome" name="cliente_nome" maxlength="120" autocomplete="name"></label>
          <label class="campo inteiro" for="tel">Seu WhatsApp com DDD <span class="ajuda">Opcional. É por ele que a loja fala com você.</span><input id="tel" name="cliente_telefone" maxlength="20" inputmode="tel" autocomplete="tel" placeholder="(71) 98888-7777"></label>
        </div>
        <div class="rodape-form" style="justify-content:flex-end"><button class="btn btn-ghost" name="decisao" value="negar">Agora não</button><button class="btn btn-primary" name="decisao" value="autorizar">Autorizar conexão</button></div>
      </form>
      <p class="apoio" style="margin:16px 0 0">Você pode desfazer isso quando quiser removendo o conector no assistente.</p>`));
  }

  if (p.decisao !== "autorizar") return redirecionar(res, redirect, { error: "access_denied", error_description: "A pessoa não autorizou.", state: p.state });
  let nome = "", tel = "";
  if (p.cliente_nome && String(p.cliente_nome).trim()) nome = String(p.cliente_nome).trim().slice(0, 120);
  if (p.cliente_telefone && String(p.cliente_telefone).trim()) {
    try { tel = v.telefone(p.cliente_telefone); }
    catch (e) { return html(res, 400, layout("WhatsApp inválido", `<h1 style="font-size:20px;font-weight:500">Confira o WhatsApp</h1><div class="alerta alerta-erro">O número informado não parece um WhatsApp válido. Use DDD e número, por exemplo (71) 98888-7777, ou deixe o campo vazio.</div><div class="rodape-form"><button class="btn btn-primary" onclick="history.back()">Voltar e corrigir</button></div>`)); }
  }
  const codigo = tokenAleatorio(32);
  await db.query(
    `INSERT INTO oauth_codigos (codigo_hash, client_id, empresa_id, redirect_uri, code_challenge, cliente_nome, cliente_telefone, expira_em)
     VALUES ($1,$2,$3,$4,$5,$6,$7, now() + ($8 || ' seconds')::interval)`,
    [sha256(codigo), client.client_id, empresa.id, redirect, String(p.code_challenge), nome, tel, String(CODIGO_SEG)]
  );
  return redirecionar(res, redirect, { code: codigo, state: p.state, iss: issuer(base, slugDaRota || empresa.slug) });
}

// ---------- Token ----------
async function emitirTokens(q, client_id, empresa_id, nome, tel, conexaoId) {
  const access = tokenAleatorio(32);
  const refresh = tokenAleatorio(32);
  await q(`INSERT INTO oauth_tokens (token_hash, tipo, client_id, empresa_id, cliente_nome, cliente_telefone, expira_em, conexao_id)
           VALUES ($1,'access',$2,$3,$4,$5, now() + ($6 || ' seconds')::interval, $7)`, [sha256(access), client_id, empresa_id, nome, tel, String(ACCESS_SEG), conexaoId]);
  await q(`INSERT INTO oauth_tokens (token_hash, tipo, client_id, empresa_id, cliente_nome, cliente_telefone, expira_em, conexao_id)
           VALUES ($1,'refresh',$2,$3,$4,$5, now() + ($6 || ' days')::interval, $7)`, [sha256(refresh), client_id, empresa_id, nome, tel, String(REFRESH_DIAS), conexaoId]);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_SEG, refresh_token: refresh, scope: ESCOPO };
}

function pkceOk(verifier, challenge) {
  if (typeof verifier !== "string" || !/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  const calc = crypto.createHash("sha256").update(verifier).digest("base64url");
  return calc.length === challenge.length && crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(challenge));
}

async function token(req, res) {
  const b = await lerCorpo(req);
  res.setHeader("Cache-Control", "no-store");
  if (b.grant_type === "authorization_code") {
    if (!b.code || !b.client_id || !b.redirect_uri) return erroOAuth(res, 400, "invalid_request", "code, client_id e redirect_uri são obrigatórios.");
    const out = await db.tx(async (q) => {
      const [c] = await q(`UPDATE oauth_codigos SET usado = true WHERE codigo_hash = $1 AND NOT usado AND expira_em > now() RETURNING *`, [sha256(String(b.code))]);
      if (!c) return { erro: ["invalid_grant", "Código inválido, expirado ou já usado."] };
      if (c.client_id !== b.client_id || c.redirect_uri !== b.redirect_uri) return { erro: ["invalid_grant", "Código não pertence a este cliente/redirect_uri."] };
      if (!pkceOk(b.code_verifier, c.code_challenge)) return { erro: ["invalid_grant", "code_verifier não confere (PKCE)."] };
      const [con] = await q("INSERT INTO conexoes (empresa_id, client_id, cliente_nome, cliente_telefone) VALUES ($1,$2,$3,$4) RETURNING id", [c.empresa_id, c.client_id, c.cliente_nome, c.cliente_telefone]);
      const [cl] = await q("SELECT client_name FROM oauth_clientes WHERE client_id = $1", [c.client_id]);
      await atividade.registrar(c.empresa_id, { ator_tipo: "assistente", ator_nome: cl.client_name, acao: `foi conectado${c.cliente_nome ? " por " + c.cliente_nome : " por um cliente"}`, detalhe: "Pode ver o catálogo e fazer o que as permissões em Assistentes de IA deixam.", categoria: "conexoes" }, q);
      return { tokens: await emitirTokens(q, c.client_id, c.empresa_id, c.cliente_nome, c.cliente_telefone, con.id) };
    });
    if (out.erro) return erroOAuth(res, 400, ...out.erro);
    return res.status(200).json(out.tokens);
  }
  if (b.grant_type === "refresh_token") {
    if (!b.refresh_token) return erroOAuth(res, 400, "invalid_request", "refresh_token é obrigatório.");
    const out = await db.tx(async (q) => {
      const [t] = await q(`UPDATE oauth_tokens SET revogado = true WHERE token_hash = $1 AND tipo = 'refresh' AND NOT revogado AND expira_em > now() RETURNING *`, [sha256(String(b.refresh_token))]);
      if (!t) return { erro: ["invalid_grant", "refresh_token inválido ou expirado."] };
      if (b.client_id && b.client_id !== t.client_id) return { erro: ["invalid_grant", "refresh_token não pertence a este cliente."] };
      if (t.conexao_id) {
        const [con] = await q("SELECT revogada FROM conexoes WHERE id = $1", [t.conexao_id]);
        if (!con || con.revogada) return { erro: ["invalid_grant", "Esta conexão foi desconectada pela empresa."] };
      }
      return { tokens: await emitirTokens(q, t.client_id, t.empresa_id, t.cliente_nome, t.cliente_telefone, t.conexao_id) };
    });
    if (out.erro) return erroOAuth(res, 400, ...out.erro);
    return res.status(200).json(out.tokens);
  }
  return erroOAuth(res, 400, "unsupported_grant_type", "Use authorization_code ou refresh_token.");
}

// Verifica o Bearer do MCP. Devolve {empresa_id, cliente_nome, cliente_telefone} ou null.
async function verificarAcesso(req, empresaId) {
  const h = String(req.headers.authorization || "");
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const t = await db.one(
    `SELECT t.empresa_id, t.cliente_nome, t.cliente_telefone, t.client_id, t.conexao_id, c.revogada, c.ultimo_uso
       FROM oauth_tokens t LEFT JOIN conexoes c ON c.id = t.conexao_id
      WHERE t.token_hash = $1 AND t.tipo = 'access' AND NOT t.revogado AND t.expira_em > now()`,
    [sha256(m[1].trim())]
  );
  if (!t || t.empresa_id !== empresaId || t.revogada) return null;
  if (t.conexao_id && new Date(t.ultimo_uso) < new Date(Date.now() - 5 * 60 * 1000)) {
    await db.query("UPDATE conexoes SET ultimo_uso = now() WHERE id = $1", [t.conexao_id]);
  }
  return t;
}

function cabecalho401(req, slug) {
  return `Bearer resource_metadata="${baseUrl(req)}/.well-known/oauth-protected-resource/api/mcp/${slug}", scope="${ESCOPO}"`;
}

// ---------- Rotas ----------
async function rotear(req, res, path, query) {
  const base = baseUrl(req);
  let r;
  const json = (obj) => { res.setHeader("Cache-Control", "public, max-age=300"); return res.status(200).json(obj); };

  if ((r = path.match(/^\/\.well-known\/oauth-protected-resource(?:\/api\/mcp(?:\/([a-z0-9-]+))?)?\/?$/))) {
    const slug = r[1] || slugPadrao();
    if (!(await empresas.porSlug(slug))) throw new ErroHttp(404, "Empresa não encontrada.");
    return json(metadadosRecurso(base, slug));
  }
  if ((r = path.match(/^\/\.well-known\/(?:oauth-authorization-server|openid-configuration)\/oauth\/([a-z0-9-]+)\/?$/)) ||
      (r = path.match(/^\/oauth\/([a-z0-9-]+)\/\.well-known\/(?:oauth-authorization-server|openid-configuration)\/?$/))) {
    if (!(await empresas.porSlug(r[1]))) throw new ErroHttp(404, "Empresa não encontrada.");
    return json(metadadosServidor(base, r[1]));
  }
  if (/^\/\.well-known\/(?:oauth-authorization-server|openid-configuration)\/?$/.test(path)) {
    return json(metadadosServidor(base, null));
  }
  if (path === "/oauth/register" && req.method === "POST") return registrar(req, res);
  if (path === "/oauth/token" && req.method === "POST") return token(req, res);
  if (path === "/oauth/authorize" && (req.method === "GET" || req.method === "POST")) return autorizar(req, res, null, query);
  if ((r = path.match(/^\/oauth\/([a-z0-9-]+)\/authorize$/)) && (req.method === "GET" || req.method === "POST")) return autorizar(req, res, r[1], query);
  throw new ErroHttp(404, "Rota não encontrada.");
}

module.exports = { rotear, verificarAcesso, cabecalho401, metadadosRecurso, metadadosServidor, redirectValido, pkceOk };
