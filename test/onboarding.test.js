// Item 1 — onboarding: cadastro, login, dados da empresa, catálogo manual.
const test = require("node:test");
const assert = require("node:assert/strict");
const { subir, cliente } = require("./ajuda");

let s;
test.before(async () => { s = await subir(); });
test.after(async () => { await s.fechar(); await require("../lib/db").fechar(); });

test("cadastro cria empresa, abre sessão e começa com catálogo vazio", async () => {
  const c = cliente(s.base);
  const r = await c.post("/api/conta/cadastrar", { nome: "Padaria Pão Quente", whatsapp: "(71) 98888-1111", email: "dono@paoquente.exemplo", senha: "segredo123" });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.empresa.slug, "padaria-pao-quente");
  assert.equal(r.json.empresa.whatsappNumero, "5571988881111");
  assert.match(r.json.mcpUrl, /\/api\/mcp\/padaria-pao-quente$/);
  const conta = await c.get("/api/conta");
  assert.equal(conta.status, 200);
  assert.equal(conta.json.email, "dono@paoquente.exemplo");
  const lista = await c.get("/api/produtos");
  assert.deepEqual(lista.json.produtos, []);
});

test("cadastro recusa dados inválidos com mensagem legível", async () => {
  const c = cliente(s.base);
  let r = await c.post("/api/conta/cadastrar", { nome: "", whatsapp: "71988881111", email: "a@b.co", senha: "segredo123" });
  assert.equal(r.status, 400); assert.match(r.json.error, /nome da empresa/i);
  r = await c.post("/api/conta/cadastrar", { nome: "X", whatsapp: "123", email: "a@b.co", senha: "segredo123" });
  assert.equal(r.status, 400); assert.match(r.json.error, /WhatsApp/);
  r = await c.post("/api/conta/cadastrar", { nome: "X", whatsapp: "71988881111", email: "a@b.co", senha: "curta" });
  assert.equal(r.status, 400); assert.match(r.json.error, /8 caracteres/);
  r = await c.post("/api/conta/cadastrar", { nome: "Outra", whatsapp: "71988881111", email: "dono@paoquente.exemplo", senha: "segredo123" });
  assert.equal(r.status, 409);
});

test("cadastro manual de produto: criar, editar, remover; validação sem 'consertar' dado", async () => {
  const c = cliente(s.base);
  assert.equal((await c.post("/api/conta/entrar", { email: "dono@paoquente.exemplo", senha: "segredo123" })).status, 200);
  let r = await c.post("/api/produtos", { nome: "Pão francês (kg)", preco: "16,90", estoque: 40, categoria: "Pães" });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.produto.sku, "P0001");
  assert.equal(r.json.produto.precoCentavos, 1690);
  r = await c.post("/api/produtos", { nome: "Bolo de milho", preco: 32.5, estoque: 3, sku: "bolo-milho" });
  assert.equal(r.json.produto.sku, "BOLO-MILHO");
  for (const [corpo, msg] of [
    [{ nome: "X", preco: "abc", estoque: 1 }, /preço/i],
    [{ nome: "X", preco: -1, estoque: 1 }, /preço/i],
    [{ nome: "X", preco: 10, estoque: 1.5 }, /estoque/i],
    [{ nome: "X", preco: 10, estoque: -2 }, /estoque/i],
    [{ nome: "X", preco: "1.299", estoque: 1 }, /formato/i],
    [{ preco: 10, estoque: 1 }, /nome/i],
  ]) {
    r = await c.post("/api/produtos", corpo);
    assert.equal(r.status, 400, JSON.stringify(corpo));
    assert.match(r.json.error, msg);
  }
  r = await c.post("/api/produtos/P0001", { preco: "17,50", estoque: 35 });
  assert.equal(r.json.produto.precoCentavos, 1750);
  assert.equal(r.json.produto.estoque, 35);
  r = await c.del("/api/produtos/BOLO-MILHO");
  assert.equal(r.status, 200);
  const lista = await c.get("/api/produtos");
  assert.deepEqual(lista.json.produtos.map((p) => p.sku), ["P0001"]);
});

test("rotas do painel exigem login e JSON; uma empresa não vê a outra", async () => {
  const anon = cliente(s.base);
  assert.equal((await anon.get("/api/produtos")).status, 401);
  assert.equal((await anon.post("/api/produtos", { nome: "X", preco: 1, estoque: 1 })).status, 401);
  const outra = cliente(s.base);
  await outra.post("/api/conta/cadastrar", { nome: "Loja Dois", whatsapp: "11977776666", email: "dois@exemplo.com", senha: "segredo123" });
  assert.deepEqual((await outra.get("/api/produtos")).json.produtos, []);
  assert.equal((await outra.post("/api/produtos/P0001", { preco: 1 })).status, 404);
  // formulário de outro site (sem JSON) é recusado
  const r = await outra.post("/api/produtos", "nome=X&preco=1&estoque=1", { headers: { "content-type": "application/x-www-form-urlencoded" } });
  assert.equal(r.status, 415);
});

test("login errado não revela se o e-mail existe; sair encerra a sessão", async () => {
  const c = cliente(s.base);
  const a = await c.post("/api/conta/entrar", { email: "dono@paoquente.exemplo", senha: "errada123" });
  const b = await c.post("/api/conta/entrar", { email: "ninguem@exemplo.com", senha: "errada123" });
  assert.equal(a.status, 401); assert.equal(b.status, 401); assert.equal(a.json.error, b.json.error);
  await c.post("/api/conta/entrar", { email: "dono@paoquente.exemplo", senha: "segredo123" });
  assert.equal((await c.get("/api/conta")).status, 200);
  await c.post("/api/conta/sair");
  assert.equal((await c.get("/api/conta")).status, 401);
});

test("página /demo antiga saiu: o link leva para a demonstração da home", async () => {
  const r = await fetch(s.base + "/demo", { redirect: "manual" });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "/#demo");
  assert.equal((await fetch(s.base + "/api/store")).status, 404);
  assert.equal((await fetch(s.base + "/app.js")).status, 404);
});

test("roteamento da Vercel (?__p=) chega nas mesmas rotas", async () => {
  const r = await fetch(s.base + "/api/router?__p=/api/health");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).produto, "vitrine");
  const w = await fetch(s.base + "/api/router?__p=/.well-known/oauth-protected-resource/api/mcp/padaria-pao-quente");
  assert.equal(w.status, 200);
  assert.match((await w.json()).resource, /\/api\/mcp\/padaria-pao-quente$/);
});

test("arquivos internos não são servidos como estáticos", async () => {
  for (const p of ["/lib/db.js", "/data/default-state.json", "/.env", "/package.json"]) {
    assert.equal((await fetch(s.base + p)).status, 404, p);
  }
});

test("domínio novo e antigo: links usam o principal; quem chega pelo antigo aceito continua nele", async () => {
  const { baseUrl } = require("../lib/http");
  const req = (host) => ({ headers: { host, "x-forwarded-proto": "https" }, socket: {} });
  const antes = { p: process.env.VITRINE_URL_PUBLICA, a: process.env.VITRINE_URLS_ACEITAS };
  process.env.VITRINE_URL_PUBLICA = "https://vitrine.lat";
  process.env.VITRINE_URLS_ACEITAS = "https://pontus-mu.vercel.app";
  try {
    assert.equal(baseUrl(req("vitrine.lat")), "https://vitrine.lat");
    assert.equal(baseUrl(req("pontus-mu.vercel.app")), "https://pontus-mu.vercel.app");
    assert.equal(baseUrl(req("atacante.com")), "https://vitrine.lat", "host desconhecido não vira URL pública");
  } finally {
    if (antes.p === undefined) delete process.env.VITRINE_URL_PUBLICA; else process.env.VITRINE_URL_PUBLICA = antes.p;
    if (antes.a === undefined) delete process.env.VITRINE_URLS_ACEITAS; else process.env.VITRINE_URLS_ACEITAS = antes.a;
  }
});
