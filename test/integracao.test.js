// Item 2 — integração via API: testar, importar, sincronizar, erros legíveis
// e a garantia de que dado inválido não entra no catálogo.
const test = require("node:test");
const assert = require("node:assert/strict");
const { subir, cliente } = require("./ajuda");
const { criarErp, CHAVE } = require("../scripts/erp-exemplo");
const integracao = require("../lib/integracao");

let s, erp, erpUrl, c;
const MAPA = { sku: "codigo", nome: "descricao", preco: "preco_venda", estoque: "saldo.disponivel", categoria: "grupo", descricao: "detalhes" };
const cfg = (extra = {}) => ({ baseUrl: erpUrl, caminho: "/v2/produtos", authTipo: "header", authNome: "X-API-Key", chave: CHAVE, listaEm: "retorno.produtos", paginaParam: "pagina", mapeamento: MAPA, ...extra });
const alterarErp = (b) => fetch(erpUrl + "/admin/alterar", { method: "POST", body: JSON.stringify(b) });

test.before(async () => {
  s = await subir();
  erp = criarErp();
  await new Promise((r) => erp.listen(0, "127.0.0.1", r));
  erpUrl = `http://127.0.0.1:${erp.address().port}`;
  c = cliente(s.base);
  await c.post("/api/conta/cadastrar", { nome: "Casa Aurora", whatsapp: "71988882222", email: "aurora@exemplo.com", senha: "aurora-2026" });
  await c.post("/api/produtos", { nome: "Vela aromática", preco: "29,90", estoque: 8 }); // manual, não pode ser tocado
});
test.after(async () => { await s.fechar(); erp.close(); await require("../lib/db").fechar(); });

test("chave errada: erro legível, nada gravado", async () => {
  const r = await c.post("/api/integracao/testar", cfg({ chave: "errada" }));
  assert.equal(r.json.ok, false);
  assert.match(r.json.mensagem, /recusou a chave \(HTTP 401\)/);
  assert.doesNotMatch(JSON.stringify(r.json), /errada/); // a chave não volta na resposta
});

test("caminho errado e lista no lugar errado: erros legíveis", async () => {
  let r = await c.post("/api/integracao/testar", cfg({ caminho: "/v2/produtoss" }));
  assert.match(r.json.mensagem, /HTTP 404/);
  r = await c.post("/api/integracao/testar", cfg({ listaEm: "produtos" }));
  assert.match(r.json.mensagem, /Não encontrei uma lista em "produtos"/);
  assert.match(r.json.detalhe, /retorno/);
  r = await c.post("/api/integracao/testar", cfg({ baseUrl: "http://127.0.0.1:1" }));
  assert.match(r.json.mensagem, /Não foi possível conectar/);
});

test("mapeamento faltando campo obrigatório é recusado antes de chamar a API", async () => {
  const r = await c.post("/api/integracao/testar", cfg({ mapeamento: { ...MAPA, preco: "" } }));
  assert.equal(r.status, 400);
  assert.match(r.json.error, /"preco"/);
});

test("testar mostra amostra e não grava nada", async () => {
  const r = await c.post("/api/integracao/testar", cfg());
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
  assert.equal(r.json.amostra[0].sku, "AUR-001");
  assert.equal(r.json.amostra[0].preco_centavos, 34990);
  const lista = await c.get("/api/produtos");
  assert.equal(lista.json.produtos.length, 1);
});

test("API com item inválido: sincronização inteira é recusada, catálogo intacto", async () => {
  assert.equal((await c.post("/api/integracao", cfg({ caminho: "/v2/produtos-com-erro" }))).status, 200);
  const r = await c.post("/api/integracao/sincronizar");
  assert.equal(r.status, 422);
  assert.match(r.json.mensagem, /2 item\(ns\) com problema\. Nada foi importado/);
  assert.match(r.json.mensagem, /AUR-002.*preço vazio/);
  assert.match(r.json.mensagem, /AUR-004.*estoque/);
  assert.equal((await c.get("/api/produtos")).json.produtos.length, 1);
  const st = await c.get("/api/integracao");
  assert.equal(st.json.integracao.ultimoStatus, "erro");
});

test("sincronizar mostra a prévia e só aplica depois de aprovar; chave não é exposta", async () => {
  await c.post("/api/integracao", cfg({ nomeSistema: "Gestor Fácil" }));
  const st = await c.get("/api/integracao");
  assert.equal(st.json.integracao.chaveFinal, "••••-123");
  assert.doesNotMatch(JSON.stringify(st.json), /chave-exemplo/);
  const r = await c.post("/api/integracao/sincronizar");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.pendente.mudancas.novos.length, 5);
  assert.equal((await c.get("/api/produtos")).json.produtos.length, 1, "nada aplicado antes da aprovação");
  const pend = (await c.get("/api/integracao")).json.integracao.pendente;
  assert.equal(pend.id, r.json.pendente.id);
  const ap = await c.post("/api/integracao/aprovar", { id: pend.id });
  assert.equal(ap.status, 200, JSON.stringify(ap.json));
  const lista = (await c.get("/api/produtos")).json.produtos;
  assert.equal(lista.length, 6);
  const panela = lista.find((p) => p.sku === "AUR-001");
  assert.equal(panela.origem, "api");
  assert.equal(panela.estoque, 6);
  assert.equal(panela.categoria, "Cozinha");
  assert.equal((await c.post("/api/integracao/aprovar", { id: pend.id })).status, 409, "a mesma prévia não aplica duas vezes");
  const ativ = (await c.get("/api/atividade")).json.feito.map((a) => a.acao);
  assert.ok(ativ.includes("aprovou a sincronização com o Gestor Fácil"), ativ.join(" | "));
  assert.ok(ativ.includes("pediu para atualizar o catálogo"));
});

test("nova prévia mostra preço, estoque e o que sai; aprovar aplica e desativa; manual intacto", async () => {
  await alterarErp({ codigo: "AUR-002", preco_venda: "99,90", disponivel: 3 });
  await alterarErp({ remover: "AUR-004" });
  const r = await c.post("/api/integracao/sincronizar");
  const m = r.json.pendente.mudancas;
  assert.deepEqual(m.precos.map((x) => [x.sku, x.de, x.para]), [["AUR-002", 8990, 9990]]);
  assert.deepEqual(m.estoque.map((x) => [x.sku, x.de, x.para]), [["AUR-002", 15, 3]]);
  assert.deepEqual(m.saem.map((x) => x.sku), ["AUR-004"]);
  assert.equal(m.novos.length, 0);
  await c.post("/api/integracao/aprovar", { id: r.json.pendente.id });
  const todos = (await c.get("/api/produtos?inativos=1")).json.produtos;
  const garrafa = todos.find((p) => p.sku === "AUR-002");
  assert.equal(garrafa.precoCentavos, 9990);
  assert.equal(garrafa.estoque, 3);
  assert.equal(todos.find((p) => p.sku === "AUR-004").ativo, false);
  assert.equal(todos.find((p) => p.nome === "Vela aromática").origem, "manual");
  assert.equal((await c.post("/api/produtos/AUR-001", { preco: 1 })).status, 409);
  await alterarErp({ reset: true });
});

test("recusar mantém o catálogo; sem mudança não cria prévia", async () => {
  const r = await c.post("/api/integracao/sincronizar");
  assert.ok(r.json.pendente, JSON.stringify(r.json));
  const rec = await c.post("/api/integracao/recusar", { id: r.json.pendente.id });
  assert.equal(rec.json.ok, true);
  assert.equal((await c.get("/api/produtos")).json.produtos.find((p) => p.sku === "AUR-002").precoCentavos, 9990);
  assert.equal((await c.get("/api/integracao")).json.integracao.pendente, null);
  // aprova o reset para voltar ao estado da API e confere "nada mudou"
  const r2 = await c.post("/api/integracao/sincronizar");
  await c.post("/api/integracao/aprovar", { id: r2.json.pendente.id });
  const r3 = await c.post("/api/integracao/sincronizar");
  assert.equal(r3.json.nadaMudou, true, JSON.stringify(r3.json));
});

test("automática aplica sozinha só estoque; preço novo pede aprovação; dá para pular a próxima", async () => {
  process.env.CRON_SECRET = "segredo-cron";
  const cron = () => fetch(s.base + "/api/cron/sincronizar", { headers: { authorization: "Bearer segredo-cron" } }).then((x) => x.json());
  await alterarErp({ codigo: "AUR-003", disponivel: 2 });
  let out = await cron();
  assert.equal(out.resultados[0].aplicadoSozinho, true, JSON.stringify(out));
  assert.equal((await c.get("/api/produtos")).json.produtos.find((p) => p.sku === "AUR-003").estoque, 2);
  await alterarErp({ codigo: "AUR-003", preco_venda: "149,00" });
  out = await cron();
  assert.ok(out.resultados[0].pendente, JSON.stringify(out));
  assert.equal((await c.get("/api/produtos")).json.produtos.find((p) => p.sku === "AUR-003").precoCentavos, 15900);
  await c.post("/api/integracao/preferencias", { pularProxima: true });
  const prev = (await c.get("/api/atividade")).json.previsto;
  assert.equal(prev[0].pulada, true);
  out = await cron();
  assert.equal(out.resultados[0].pulada, true);
  assert.equal((await c.get("/api/integracao")).json.integracao.preferencias.pularProxima, false);
  await c.post("/api/integracao/preferencias", { syncAutomatico: false });
  out = await cron();
  assert.equal(out.resultados.length, 0);
  await alterarErp({ reset: true });
});

test("alcance: desligar categorias deixa de ler a categoria", async () => {
  await c.post("/api/integracao/preferencias", { importarCategoria: false });
  const t = await c.post("/api/integracao/testar", cfg());
  assert.equal(t.json.amostra[0].categoria, "");
  await c.post("/api/integracao/preferencias", { importarCategoria: true });
});

test("API respondendo lista vazia não apaga o catálogo", async () => {
  await c.post("/api/integracao", cfg({ caminho: "/v2/produtos-com-erro", paginaParam: "", listaEm: "nada" }));
  const r = await c.post("/api/integracao/sincronizar");
  assert.equal(r.json.ok, false);
  assert.equal((await c.get("/api/produtos")).json.produtos.length, 6); // 5 da API + manual
});

test("proteção de rede interna (fora do modo de teste)", async () => {
  assert.equal(integracao.ipPrivado("127.0.0.1"), true);
  assert.equal(integracao.ipPrivado("10.1.2.3"), true);
  assert.equal(integracao.ipPrivado("169.254.169.254"), true);
  assert.equal(integracao.ipPrivado("192.168.0.10"), true);
  assert.equal(integracao.ipPrivado("::1"), true);
  assert.equal(integracao.ipPrivado("8.8.8.8"), false);
  delete process.env.VITRINE_PERMITIR_REDE_LOCAL;
  try {
    const r = await c.post("/api/integracao/testar", cfg({ baseUrl: "https://127.0.0.1:9" }));
    assert.match(r.json.mensagem, /rede interna/);
    const r2 = await c.post("/api/integracao/testar", cfg({ baseUrl: "http://exemplo.com" }));
    assert.equal(r2.status, 400);
    assert.match(r2.json.error, /https/);
  } finally {
    process.env.VITRINE_PERMITIR_REDE_LOCAL = "1";
  }
});
