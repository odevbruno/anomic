// Exportar e importar o catálogo em CSV.
const test = require("node:test");
const assert = require("node:assert/strict");
const { subir, cliente } = require("./ajuda");

let s, c;
test.before(async () => {
  s = await subir(); c = cliente(s.base);
  await c.post("/api/conta/cadastrar", { nome: "Loja CSV", whatsapp: "(71) 98888-3333", email: "csv@loja.exemplo", senha: "segredo123" });
  await c.post("/api/produtos", { nome: "Caneca", preco: "19,90", estoque: 5, categoria: "Cozinha" });
});
test.after(async () => { await s.fechar(); await require("../lib/db").fechar(); });

const importar = (csv, aplicar = false) => c.post("/api/produtos/importar", { csv, aplicar });

test("exporta CSV que abre no Excel (BOM, ;, preço com vírgula) e protege fórmulas", async () => {
  await c.post("/api/produtos", { nome: "=SOMA(A1)", preco: "1,00", estoque: 1 });
  const r = await c.get("/api/produtos/exportar");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/csv/);
  assert.match(r.headers.get("content-disposition"), /catalogo-loja-csv\.csv/);
  assert.ok(r.texto.startsWith("codigo;nome;categoria;descricao;preco;estoque;origem"));
  assert.match(r.texto, /P0001;Caneca;Cozinha;;19,90;5;manual/);
  assert.match(r.texto, /;'=SOMA\(A1\);/);
  await c.del("/api/produtos/P0002");
  c.sair(); assert.equal((await c.get("/api/produtos/exportar")).status, 401);
  await c.post("/api/conta/entrar", { email: "csv@loja.exemplo", senha: "segredo123" });
});

test("prévia não grava; aplicar cria novos e atualiza por código", async () => {
  const csv = "Código;Produto;Grupo;Valor;Qtd\nP0001;Caneca;Cozinha;24,90;3\n;Prato fundo;Cozinha;12,00;40\n";
  let r = await importar(csv);
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual(r.json.resumo, { novos: 1, atualizados: 1, iguais: 0 });
  assert.equal(r.json.aplicado, false);
  assert.equal((await c.get("/api/produtos")).json.produtos.length, 1);
  r = await importar(csv, true);
  assert.equal(r.json.aplicado, true);
  const lista = (await c.get("/api/produtos")).json.produtos;
  assert.equal(lista.length, 2);
  assert.equal(lista.find((p) => p.sku === "P0001").preco, 24.9);
  assert.equal(lista.find((p) => p.nome === "Prato fundo").estoque, 40);
  r = await importar(csv);
  assert.deepEqual(r.json.resumo, { novos: 1, atualizados: 0, iguais: 1 });
  const at = await c.get("/api/atividade?categoria=catalogo");
  assert.ok(at.json.feito.some((a) => /importou produtos/.test(a.acao)));
});

test("tudo ou nada: linha com problema barra a importação inteira e diz a linha", async () => {
  const antes = (await c.get("/api/produtos")).json.produtos.length;
  const csv = "codigo,nome,preco,estoque\nX1,Bom,10,1\nX2,Sem preço,abc,2\nX3,Estoque ruim,5,-1\nX1,Repetido,5,1\n";
  const r = await importar(csv, true);
  assert.equal(r.status, 422);
  assert.equal(r.json.aplicado, false);
  assert.equal(r.json.totalErros, 3);
  assert.deepEqual(r.json.erros.map((e) => e.linha), [3, 4, 5]);
  assert.match(r.json.erros[0].erro, /preço/i);
  assert.equal((await c.get("/api/produtos")).json.produtos.length, antes);
});

test("recusa arquivo sem colunas obrigatórias e produto vindo do sistema", async () => {
  let r = await importar("nome;qtd\nA;1\n");
  assert.equal(r.status, 422); assert.match(r.json.error, /preço/);
  r = await importar("");
  assert.equal(r.status, 400);
  const db = require("../lib/db");
  const emp = await db.one("SELECT id FROM empresas WHERE slug = 'loja-csv'");
  await db.query("INSERT INTO produtos (empresa_id, sku, nome, preco_centavos, estoque, origem) VALUES ($1,'API-1','Do sistema',1000,1,'api')", [emp.id]);
  r = await importar("codigo;nome;preco;estoque\nAPI-1;Do sistema;5;1\n");
  assert.equal(r.status, 422);
  assert.match(r.json.erros[0].erro, /vem do seu sistema/);
});

test("aceita aspas, vírgula no texto e separador por vírgula", async () => {
  const r = await importar('nome,preco,estoque,descricao\n"Copo, 300 ml","R$ 1.299,00",2,"Diz ""novo"""\n', true);
  assert.equal(r.json.aplicado, true, r.texto);
  const p = (await c.get("/api/produtos")).json.produtos.find((x) => x.nome === "Copo, 300 ml");
  assert.equal(p.preco, 1299);
  assert.equal(p.descricao, 'Diz "novo"');
});
