// Roteador único do Pontus (servidor local e função da Vercel).
// Na Vercel, vercel.json reescreve /api/*, /oauth/* e /.well-known/* para
// esta função, passando o caminho original em ?__p=.
const { ErroHttp, withHelpers, lerCorpo, baseUrl, cors } = require("../lib/http");
const db = require("../lib/db");
const auth = require("../lib/auth");
const empresas = require("../lib/empresas");
const produtos = require("../lib/produtos");
const integracao = require("../lib/integracao");
const pedidos = require("../lib/pedidos");
const oauth = require("../lib/oauth");
const mcp = require("../lib/mcp");
const seed = require("../lib/seed");

function caminho(req) {
  const u = new URL(req.url, "http://x");
  const p = u.searchParams.get("__p");
  if (p) {
    u.searchParams.delete("__p");
    return { path: p.startsWith("/") ? p : "/" + p, query: u.searchParams };
  }
  return { path: u.pathname, query: u.searchParams };
}

// Rotas do painel exigem JSON nos POST/DELETE: um formulário de outro site
// não consegue enviar application/json sem preflight (e não liberamos CORS).
function exigirJson(req) {
  if (req.method === "GET") return;
  if (!String(req.headers["content-type"] || "").includes("application/json")) {
    throw new ErroHttp(415, "Envie o corpo como application/json.");
  }
}

async function sessaoEmpresa(req) {
  const s = await auth.exigirSessao(req);
  return s.empresa_id;
}

function urlMcp(req, slug) { return `${baseUrl(req)}/api/mcp/${slug}`; }

async function contaInfo(req, s) {
  const e = await empresas.porId(s.empresa_id);
  return { email: s.email, empresa: empresas.publica(e), mcpUrl: urlMcp(req, e.slug) };
}

async function rotear(req, res) {
  const { path, query } = caminho(req);
  const m = req.method;
  let r;

  // ---------- Saúde ----------
  if (path === "/api/health") {
    const [{ n_emp }] = await db.query("SELECT count(*)::int AS n_emp FROM empresas");
    return res.status(200).json({ ok: true, produto: "pontus", versao: "2.0.0", banco: db.modo(), empresas: n_emp });
  }

  // ---------- OAuth + MCP (públicos, CORS liberado) ----------
  if (path.startsWith("/.well-known/") || path.startsWith("/oauth/") || path === "/api/mcp" || path.startsWith("/api/mcp/")) {
    cors(res, "GET, POST, DELETE, OPTIONS");
    if (m === "OPTIONS") return res.status(204).end();
    if ((r = path.match(/^\/api\/mcp(?:\/([a-z0-9-]+))?\/?$/))) {
      return mcp.handler(req, res, r[1] || process.env.PONTUS_MCP_PADRAO || seed.DEMO_SLUG);
    }
    return oauth.rotear(req, res, path, query);
  }

  // ---------- Conta ----------
  if (path === "/api/conta/cadastrar" && m === "POST") {
    exigirJson(req);
    const e = await empresas.cadastrar(req, res, await lerCorpo(req));
    return res.status(201).json({ empresa: e, mcpUrl: urlMcp(req, e.slug) });
  }
  if (path === "/api/conta/entrar" && m === "POST") {
    exigirJson(req);
    await auth.login(req, res, await lerCorpo(req));
    return res.status(200).json({ ok: true });
  }
  if (path === "/api/conta/sair" && m === "POST") {
    await auth.encerrarSessao(req, res);
    return res.status(200).json({ ok: true });
  }
  if (path === "/api/conta" && m === "GET") {
    const s = await auth.sessaoAtual(req);
    if (!s) return res.status(401).json({ error: "Não autenticado." });
    return res.status(200).json(await contaInfo(req, s));
  }

  // ---------- Empresa ----------
  if (path === "/api/empresa" && (m === "POST" || m === "PUT")) {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    return res.status(200).json({ empresa: await empresas.atualizar(id, await lerCorpo(req)) });
  }

  // ---------- Catálogo ----------
  if (path === "/api/produtos") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    if (m === "GET") return res.status(200).json({ produtos: await produtos.listar(id, { incluirInativos: query.get("inativos") === "1" }) });
    if (m === "POST") return res.status(201).json({ produto: await produtos.criar(id, await lerCorpo(req)) });
  }
  if ((r = path.match(/^\/api\/produtos\/([^/]+)$/))) {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    const sku = decodeURIComponent(r[1]);
    if (m === "POST" || m === "PUT") return res.status(200).json({ produto: await produtos.atualizar(id, sku, await lerCorpo(req)) });
    if (m === "DELETE") return res.status(200).json(await produtos.remover(id, sku));
  }

  // ---------- Integração ----------
  if (path === "/api/integracao") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    if (m === "GET") return res.status(200).json({ integracao: await integracao.obter(id) });
    if (m === "POST") return res.status(200).json({ integracao: await integracao.salvar(id, await lerCorpo(req)) });
    if (m === "DELETE") return res.status(200).json(await integracao.remover(id));
  }
  if (path === "/api/integracao/testar" && m === "POST") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    return res.status(200).json(await integracao.testar(id, await lerCorpo(req)));
  }
  if (path === "/api/integracao/sincronizar" && m === "POST") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    const out = await integracao.sincronizar(id);
    return res.status(out.ok ? 200 : 422).json(out);
  }
  if (path === "/api/cron/sincronizar") {
    const segredo = process.env.CRON_SECRET;
    if (!segredo || req.headers.authorization !== `Bearer ${segredo}`) throw new ErroHttp(401, "Não autorizado.");
    return res.status(200).json(await integracao.sincronizarTodas());
  }

  // ---------- Pedidos ----------
  if (path === "/api/pedidos" && m === "GET") {
    const id = await sessaoEmpresa(req);
    return res.status(200).json({ pedidos: await pedidos.listar(id) });
  }
  if ((r = path.match(/^\/api\/pedidos\/(\d+)\/cancelar$/)) && m === "POST") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    return res.status(200).json({ pedido: await pedidos.cancelar(id, Number(r[1])) });
  }

  // ---------- Compatibilidade com a demonstração antiga (index.html) ----------
  if (path === "/api/store") {
    if (m !== "GET") throw new ErroHttp(401, "Edição do catálogo agora é pelo painel (/painel), com login.");
    const e = await empresas.porSlug(query.get("loja") || seed.DEMO_SLUG);
    if (!e) throw new ErroHttp(404, "Loja não encontrada.");
    const lista = await produtos.listar(e.id);
    const loja = empresas.publica(e);
    return res.status(200).json({
      loja,
      catalogo: lista.map((p) => ({ id: p.sku, nome: p.nome, categoria: p.categoria, preco: p.preco, estoque: p.estoque, desc: p.descricao })),
      pedidos: [],
      fonte: db.modo(),
    });
  }
  if (path === "/api/orders") {
    throw new ErroHttp(410, "Pedidos agora são criados pelo agente via MCP (ferramenta iniciar_pedido).");
  }

  throw new ErroHttp(404, "Rota não encontrada.");
}

module.exports = async (req, res) => {
  withHelpers(res);
  res.setHeader("Cache-Control", "no-store");
  try {
    await seed.garantirDemo();
    await rotear(req, res);
  } catch (e) {
    if (res.headersSent) return;
    if (e instanceof ErroHttp) return res.status(e.status).json({ error: e.message, ...(e.extra || {}) });
    console.error("[pontus]", e);
    return res.status(500).json({ error: "Erro interno. Tente de novo em instantes." });
  }
};
