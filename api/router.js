// Roteador único da Vitrine (servidor local e função da Vercel).
// Na Vercel, vercel.json reescreve /api/*, /oauth/* e /.well-known/* para
// esta função, passando o caminho original em ?__p=.
const { ErroHttp, withHelpers, lerCorpo, lerTexto, baseUrl, cors } = require("../lib/http");
const db = require("../lib/db");
const auth = require("../lib/auth");
const empresas = require("../lib/empresas");
const produtos = require("../lib/produtos");
const integracao = require("../lib/integracao");
const pedidos = require("../lib/pedidos");
const oauth = require("../lib/oauth");
const mcp = require("../lib/mcp");
const seed = require("../lib/seed");
const atividade = require("../lib/atividade");
const conexoes = require("../lib/conexoes");
const convite = require("../lib/convite");
const vitrine = require("../lib/vitrine");
const resultados = require("../lib/resultados");
const clientes = require("../lib/clientes");
const assinatura = require("../lib/assinatura");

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

// O dono logado pode ver a prévia do link e da loja online antes de a loja entrar no ar.
async function donoDaLoja(req, e) {
  const s = await auth.sessaoAtual(req);
  return !!s && s.empresa_id === e.id;
}

async function contaInfo(req, s) {
  const e = await empresas.porId(s.empresa_id);
  return { email: s.email, empresa: empresas.publica(e), mcpUrl: urlMcp(req, e.slug), permissoes: conexoes.permissoesDe(e), assinatura: assinatura.publica(e, s.email) };
}

async function rotear(req, res) {
  const { path, query } = caminho(req);
  const m = req.method;
  let r;

  // ---------- Saúde ----------
  if (path === "/api/health") {
    const [{ n_emp }] = await db.query("SELECT count(*)::int AS n_emp FROM empresas");
    return res.status(200).json({ ok: true, produto: "vitrine", versao: "2.0.0", banco: db.modo(), empresas: n_emp });
  }

  // ---------- OAuth + MCP (públicos, CORS liberado) ----------
  if (path.startsWith("/.well-known/") || path.startsWith("/oauth/") || path === "/api/mcp" || path.startsWith("/api/mcp/")) {
    cors(res, "GET, POST, DELETE, OPTIONS");
    if (m === "OPTIONS") return res.status(204).end();
    if ((r = path.match(/^\/api\/mcp(?:\/([a-z0-9-]+))?\/?$/))) {
      return mcp.handler(req, res, r[1] || (process.env.VITRINE_MCP_PADRAO || process.env.PONTUS_MCP_PADRAO) || seed.DEMO_SLUG);
    }
    return oauth.rotear(req, res, path, query);
  }

  // ---------- Link de convite (público) ----------
  if ((r = path.match(/^\/c\/([a-z0-9-]+)\/?$/)) && m === "GET") {
    const e = await empresas.porSlug(r[1]);
    if (!e) return convite.paginaNaoEncontrada(res);
    const previa = !assinatura.noAr(e) && (await donoDaLoja(req, e));
    if (!assinatura.noAr(e) && !previa) return convite.paginaForaDoAr(res, e);
    return convite.pagina(res, baseUrl(req), e, { previa });
  }
  // ---------- Kiwify (aviso de pagamento) ----------
  if (path === "/api/kiwify/webhook" && m === "POST") {
    const r2 = await assinatura.receberWebhook(await lerTexto(req, 1_000_000), query.get("signature"));
    return res.status(r2.status).json(r2.corpo);
  }

  // ---------- Loja online (pública) ----------
  if ((r = path.match(/^\/v\/([a-z0-9-]+)\/?$/)) && m === "GET") {
    const e = await empresas.porSlug(r[1]);
    if (!e) return convite.paginaNaoEncontrada(res);
    const previa = !assinatura.noAr(e) && (await donoDaLoja(req, e));
    return vitrine.pagina(res, baseUrl(req), e, { previa });
  }
  if ((r = path.match(/^\/api\/vitrine\/([a-z0-9-]+)\/(pedido|procura)$/)) && m === "POST") {
    exigirJson(req);
    const e = await empresas.porSlug(r[1]);
    if (!e) throw new ErroHttp(404, "Loja não encontrada.");
    const corpo = await lerCorpo(req, 50_000);
    if (r[2] === "procura") return res.status(200).json(await vitrine.registrarProcura(e, corpo));
    return res.status(201).json(await vitrine.criarPedido(e, corpo));
  }
  if ((r = path.match(/^\/api\/convite\/([a-z0-9-]+)\/qr\.svg$/)) && m === "GET") {
    const e = await empresas.porSlug(r[1]);
    if (!e) throw new ErroHttp(404, "Loja não encontrada.");
    res.statusCode = 200;
    res.setHeader("Content-Type", "image/svg+xml");
    if (query.get("baixar") === "1") res.setHeader("Content-Disposition", `attachment; filename="qr-${e.slug}.svg"`);
    return res.end(await convite.qrSvg(`${baseUrl(req)}/c/${e.slug}`));
  }

  // ---------- Conta ----------
  if (path === "/api/conta/cadastrar" && m === "POST") {
    exigirJson(req);
    const e = await empresas.cadastrar(req, res, await lerCorpo(req));
    return res.status(201).json({ empresa: e, mcpUrl: urlMcp(req, e.slug) });
  }
  if (path === "/api/conta/verificar" && m === "POST") {
    exigirJson(req);
    const email = auth.validarEmail((await lerCorpo(req)).email);
    const u = await db.one("SELECT 1 FROM usuarios WHERE email = $1", [email]);
    return res.status(200).json({ existe: !!u });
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
  if (path === "/api/produtos/exportar" && m === "GET") {
    const id = await sessaoEmpresa(req);
    const e = await empresas.porId(id);
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="catalogo-${e.slug}.csv"`);
    return res.end(await produtos.exportarCsv(id));
  }
  if (path === "/api/produtos/importar" && m === "POST") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    const b = await lerCorpo(req, 2_500_000);
    const out = await produtos.importarCsv(id, b.csv, { aplicar: b.aplicar === true });
    return res.status(out.ok ? 200 : 422).json(out);
  }
  if (path === "/api/produtos") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    if (m === "GET") return res.status(200).json({ produtos: await produtos.listar(id, { incluirInativos: query.get("inativos") === "1" }) });
    if (m === "POST") return res.status(201).json({ produto: await produtos.criar(id, await lerCorpo(req)) });
  }
  if ((r = path.match(/^\/api\/produtos\/([^/]+)\/imagem$/))) {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    const sku = decodeURIComponent(r[1]);
    if (m === "POST") {
      const b = await lerCorpo(req, 2_500_000);
      return res.status(200).json({ produto: await produtos.definirImagem(id, sku, b.dados) });
    }
    if (m === "DELETE") return res.status(200).json({ produto: await produtos.removerImagem(id, sku) });
  }
  if ((r = path.match(/^\/api\/imagens\/([^/]+)$/)) && m === "GET" && !process.env.BLOB_READ_WRITE_TOKEN) {
    const f = require("../lib/imagens").lerLocal(r[1]);
    if (!f) return res.status(404).json({ error: "Foto não encontrada." });
    res.statusCode = 200;
    res.setHeader("Content-Type", f.tipo);
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.end(f.buf);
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
    const out = await integracao.preparar(id, "manual");
    return res.status(out.ok ? 200 : 422).json(out);
  }
  if ((r = path.match(/^\/api\/integracao\/(aprovar|recusar)$/)) && m === "POST") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    const out = await integracao.resolver(id, (await lerCorpo(req)).id, r[1] === "aprovar");
    return res.status(out.ok ? 200 : 422).json(out);
  }
  if (path === "/api/integracao/preferencias" && m === "POST") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    return res.status(200).json({ integracao: await integracao.preferencias(id, await lerCorpo(req)) });
  }
  if (path === "/api/cron/sincronizar") {
    const segredo = process.env.CRON_SECRET;
    if (!segredo || req.headers.authorization !== `Bearer ${segredo}`) throw new ErroHttp(401, "Não autorizado.");
    return res.status(200).json(await integracao.sincronizarTodas());
  }

  // ---------- Atividade ----------
  if (path === "/api/atividade" && m === "GET") {
    const id = await sessaoEmpresa(req);
    return res.status(200).json({ previsto: await atividade.previsto(id), feito: await atividade.listar(id, { categoria: query.get("categoria") }) });
  }

  // ---------- Assistentes de IA ----------
  if (path === "/api/assistentes" && m === "GET") {
    const id = await sessaoEmpresa(req);
    const e = await empresas.porId(id);
    return res.status(200).json({ mcpUrl: urlMcp(req, e.slug), permissoes: conexoes.permissoesDe(e), conexoes: await conexoes.listar(id) });
  }
  if (path === "/api/convite") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    if (m === "POST") await convite.salvarPergunta(id, await lerCorpo(req));
    return res.status(200).json(convite.dados(baseUrl(req), await empresas.porId(id)));
  }
  if (path === "/api/assistentes/permissoes" && m === "POST") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    return res.status(200).json({ permissoes: await conexoes.salvarPermissoes(id, await lerCorpo(req)) });
  }
  if ((r = path.match(/^\/api\/assistentes\/(\d+)\/desconectar$/)) && m === "POST") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    return res.status(200).json(await conexoes.desconectar(id, r[1]));
  }

  // ---------- Resultados e clientes ----------
  if (path === "/api/resultados" && m === "GET") {
    const id = await sessaoEmpresa(req);
    return res.status(200).json(await resultados.resumo(id, query.get("dias")));
  }
  if (path === "/api/resultados/ocultar" && m === "POST") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    return res.status(200).json(await resultados.ocultarProcura(id, (await lerCorpo(req)).termo));
  }
  if (path === "/api/clientes" && m === "GET") {
    const id = await sessaoEmpresa(req);
    return res.status(200).json(await clientes.listar(id));
  }
  if (path === "/api/clientes/exportar" && m === "GET") {
    const id = await sessaoEmpresa(req);
    const e = await empresas.porId(id);
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="clientes-${e.slug}.csv"`);
    return res.end(await clientes.exportarCsv(id));
  }
  if ((r = path.match(/^\/api\/clientes\/(\d+)\/parar-novidades$/)) && m === "POST") {
    exigirJson(req);
    const id = await sessaoEmpresa(req);
    return res.status(200).json(await clientes.pararNovidades(id, r[1]));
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
    console.error("[vitrine]", e);
    return res.status(500).json({ error: "Erro interno. Tente de novo em instantes." });
  }
};
