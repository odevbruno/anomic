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

test("sincronização válida importa todas as páginas; chave não é exposta", async () => {
  await c.post("/api/integracao", cfg());
  const st = await c.get("/api/integracao");
  assert.equal(st.json.integracao.chaveFinal, "••••-123");
  assert.doesNotMatch(JSON.stringify(st.json), /chave-exemplo/);
  const r = await c.post("/api/integracao/sincronizar");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.novos, 5);
  const lista = (await c.get("/api/produtos")).json.produtos;
  assert.equal(lista.length, 6);
  const panela = lista.find((p) => p.sku === "AUR-001");
  assert.equal(panela.origem, "api");
  assert.equal(panela.estoque, 6);
  assert.equal(panela.categoria, "Cozinha");
});

test("ressincronizar aplica preço/estoque novos e desativa o que sumiu; manual intacto", async () => {
  await alterarErp({ codigo: "AUR-002", preco_venda: "99,90", disponivel: 3 });
  await alterarErp({ remover: "AUR-004" });
  const r = await c.post("/api/integracao/sincronizar");
  assert.equal(r.json.ok, true);
  assert.equal(r.json.atualizados, 4);
  assert.equal(r.json.desativados, 1);
  const todos = (await c.get("/api/produtos?inativos=1")).json.produtos;
  const garrafa = todos.find((p) => p.sku === "AUR-002");
  assert.equal(garrafa.precoCentavos, 9990);
  assert.equal(garrafa.estoque, 3);
  assert.equal(todos.find((p) => p.sku === "AUR-004").ativo, false);
  assert.equal(todos.find((p) => p.nome === "Vela aromática").origem, "manual");
  // produto da API não pode ser editado à mão
  assert.equal((await c.post("/api/produtos/AUR-001", { preco: 1 })).status, 409);
  await alterarErp({ reset: true });
});

test("API respondendo lista vazia não apaga o catálogo", async () => {
  await c.post("/api/integracao", cfg({ caminho: "/v2/produtos-com-erro", paginaParam: "", listaEm: "nada" }));
  const r = await c.post("/api/integracao/sincronizar");
  assert.equal(r.json.ok, false);
  assert.equal((await c.get("/api/produtos")).json.produtos.length, 5); // 4 ativos da API + manual
});

test("proteção de rede interna (fora do modo de teste)", async () => {
  assert.equal(integracao.ipPrivado("127.0.0.1"), true);
  assert.equal(integracao.ipPrivado("10.1.2.3"), true);
  assert.equal(integracao.ipPrivado("169.254.169.254"), true);
  assert.equal(integracao.ipPrivado("192.168.0.10"), true);
  assert.equal(integracao.ipPrivado("::1"), true);
  assert.equal(integracao.ipPrivado("8.8.8.8"), false);
  delete process.env.PONTUS_PERMITIR_REDE_LOCAL;
  try {
    const r = await c.post("/api/integracao/testar", cfg({ baseUrl: "https://127.0.0.1:9" }));
    assert.match(r.json.mensagem, /rede interna/);
    const r2 = await c.post("/api/integracao/testar", cfg({ baseUrl: "http://exemplo.com" }));
    assert.equal(r2.status, 400);
    assert.match(r2.json.error, /https/);
  } finally {
    process.env.PONTUS_PERMITIR_REDE_LOCAL = "1";
  }
});
