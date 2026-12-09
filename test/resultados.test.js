// Resultados (o que procuraram e não acharam), clientes com aceite de
// novidades, loja online pública com pedido no WhatsApp e "repetir pedido" no MCP.
const test = require("node:test");
const assert = require("node:assert/strict");
const { subir, cliente, conectarOAuth, mcpRpc } = require("./ajuda");

let s, painel, mcpUrl, rpc;
const SLUG = "papelaria-boa-vista";
test.before(async () => {
  s = await subir();
  painel = cliente(s.base);
  const r = await painel.post("/api/conta/cadastrar", { nome: "Papelaria Boa Vista", whatsapp: "(77) 98888-4444", email: "boavista@exemplo.com", senha: "papel-2026" });
  mcpUrl = r.json.mcpUrl;
  await painel.post("/api/produtos", { nome: "Caderno 10 matérias", preco: "32,90", estoque: 40, categoria: "Cadernos", sku: "CAD-10" });
  await painel.post("/api/produtos", { nome: "Lápis de cor 24 cores", preco: "18,50", estoque: 25, categoria: "Pintura", sku: "LAP-24" });
  await painel.post("/api/produtos", { nome: "Mochila escolar", preco: "149,90", estoque: 0, categoria: "Mochilas", sku: "MOC-01" });
  const tok = await conectarOAuth(mcpUrl, { nome: "Joana Lima", telefone: "77 97777-1212" });
  rpc = mcpRpc(mcpUrl, tok.access_token);
});
test.after(async () => { await s.fechar(); await require("../lib/db").fechar(); });

const postar = (caminho, corpo) => fetch(s.base + caminho, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) })
  .then(async (r) => ({ status: r.status, json: await r.json() }));

test("buscas do assistente e da loja online entram em Resultados; o que não achou vira sugestão", async () => {
  await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "caderno" } });
  await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "calculadora científica" } });
  await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "calculadora científica" } }); // repetida em 2 min: conta uma vez
  await postar(`/api/vitrine/${SLUG}/procura`, { termo: "Calculadora Científica" }); // outro canal: conta
  await postar(`/api/vitrine/${SLUG}/procura`, { termo: "mochila" }); // existe, mas sem estoque
  const r = (await painel.get("/api/resultados?dias=7")).json;
  assert.equal(r.procuras.total, 4);
  const calc = r.naoAcharam.find((x) => x.termo.toLowerCase() === "calculadora científica");
  assert.equal(calc.semResultado, 2);
  assert.deepEqual(calc.canais.sort(), ["assistente", "vitrine"]);
  assert.ok(r.naoAcharam.some((x) => x.termo === "mochila"), "sem estoque também conta como não achou");
  assert.ok(!r.naoAcharam.some((x) => x.termo === "caderno"));
});

test("cadastrar o produto tira o termo da lista; ocultar também", async () => {
  await painel.post("/api/produtos", { nome: "Calculadora científica Casio", preco: "89,90", estoque: 3, categoria: "Calculadoras" });
  let r = (await painel.get("/api/resultados")).json;
  assert.ok(!r.naoAcharam.some((x) => /calculadora/i.test(x.termo)));
  assert.ok(r.resolvidas.some((x) => /calculadora/i.test(x.termo)));
  await painel.post("/api/resultados/ocultar", { termo: "mochila" });
  r = (await painel.get("/api/resultados")).json;
  assert.ok(!r.naoAcharam.some((x) => x.termo === "mochila"));
});

test("vitrine: página pública lista só o que tem estoque e o pedido chega montado no WhatsApp", async () => {
  const pag = await fetch(`${s.base}/v/${SLUG}`);
  assert.equal(pag.status, 200);
  const htmlTxt = await pag.text();
  const dados = JSON.parse(htmlTxt.match(/id="vt-dados">(.*?)<\/script>/s)[1]);
  assert.deepEqual(dados.produtos.map((p) => p.codigo).sort(), ["CAD-10", "LAP-24", "P0001"]);
  assert.ok(!("estoque" in dados.produtos[0]), "a loja online não expõe a quantidade em estoque");
  const r = await postar(`/api/vitrine/${SLUG}/pedido`, { itens: [{ codigo: "CAD-10", quantidade: 2 }, { codigo: "LAP-24", quantidade: 1 }], cliente: { nome: "Pedro Alves", telefone: "(77) 99111-2222", aceitaNovidades: true }, observacao: "Retiro amanhã" });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.equal(r.json.totalFormatado, "R$ 84,30");
  const msg = decodeURIComponent(new URL(r.json.whatsapp).searchParams.get("text"));
  assert.match(msg, /Feito na loja online/);
  assert.match(msg, /2x Caderno 10 matérias/);
  assert.match(r.json.whatsapp, /^https:\/\/wa\.me\/5577988884444/);
  const ped = (await painel.get("/api/pedidos")).json.pedidos[0];
  assert.equal(ped.canal, "vitrine");
  const nao = await fetch(`${s.base}/v/nao-existe`);
  assert.equal(nao.status, 404);
});

test("vitrine recusa produto sem estoque, robô (campo-isca) e excesso de pedidos", async () => {
  let r = await postar(`/api/vitrine/${SLUG}/pedido`, { itens: [{ codigo: "MOC-01", quantidade: 1 }], cliente: { nome: "Ana", telefone: "77 99999-0000" } });
  assert.equal(r.status, 422);
  assert.match(r.json.error, /sem estoque/);
  r = await postar(`/api/vitrine/${SLUG}/pedido`, { itens: [{ codigo: "CAD-10", quantidade: 1 }], cliente: { nome: "Robô", telefone: "77 99999-0000" }, site: "http://spam" });
  assert.equal(r.status, 422);
  for (let i = 0; i < 5; i++) {
    r = await postar(`/api/vitrine/${SLUG}/pedido`, { itens: [{ codigo: "CAD-10", quantidade: 1 }], cliente: { nome: "Bia", telefone: "77 98765-4321" } });
    assert.equal(r.status, 201);
  }
  r = await postar(`/api/vitrine/${SLUG}/pedido`, { itens: [{ codigo: "CAD-10", quantidade: 1 }], cliente: { nome: "Bia", telefone: "77 98765-4321" } });
  assert.equal(r.status, 429);
  assert.equal((await fetch(`${s.base}/api/vitrine/${SLUG}/pedido`, { method: "POST", body: "itens=1" })).status, 415);
});

test("clientes: só o próprio cliente aceita novidades; a loja só pode parar", async () => {
  // Pedido pelo assistente, cliente aceita novidades.
  const p = await rpc("tools/call", { name: "iniciar_pedido", arguments: { itens: [{ codigo: "LAP-24", quantidade: 3 }], cliente: { aceita_novidades: true } } });
  assert.ok(!p.result.isError, JSON.stringify(p.result));
  const r = (await painel.get("/api/clientes")).json;
  const joana = r.clientes.find((c) => c.nome === "Joana Lima");
  const pedro = r.clientes.find((c) => c.nome === "Pedro Alves");
  const bia = r.clientes.find((c) => c.nome === "Bia");
  assert.equal(joana.aceitaNovidades, true);
  assert.equal(joana.aceiteOrigem, "assistente");
  assert.equal(pedro.aceitaNovidades, true);
  assert.equal(pedro.aceiteOrigem, "vitrine");
  assert.equal(bia.aceitaNovidades, false);
  assert.equal(bia.pedidos, 5);
  assert.equal(r.resumo.aceitam, 2);
  assert.equal(r.resumo.voltaram, 1);
  // Pedido novo sem marcar não desfaz o aceite.
  await postar(`/api/vitrine/${SLUG}/pedido`, { itens: [{ codigo: "CAD-10", quantidade: 1 }], cliente: { nome: "Pedro Alves", telefone: "77 99111-2222" } });
  assert.equal((await painel.get("/api/clientes")).json.clientes.find((c) => c.nome === "Pedro Alves").aceitaNovidades, true);
  // A loja pode parar; não existe rota para marcar aceite pelo cliente.
  const parar = await painel.post(`/api/clientes/${pedro.id}/parar-novidades`, {});
  assert.equal(parar.status, 200);
  assert.equal((await painel.get("/api/clientes")).json.clientes.find((c) => c.nome === "Pedro Alves").aceitaNovidades, false);
  const csv = await painel.get("/api/clientes/exportar");
  assert.match(csv.headers.get("content-disposition"), /clientes-papelaria-boa-vista\.csv/);
  assert.match(csv.texto, /Joana Lima;\(77\) 97777-1212;1;55,50/);
  const ativ = (await painel.get("/api/atividade?categoria=clientes")).json.feito.map((a) => a.acao);
  assert.ok(ativ.includes("parou de enviar novidades para Pedro Alves"));
});

test("resultados: pedidos, clientes novos, mais pedidos e canais", async () => {
  const r = (await painel.get("/api/resultados?dias=30")).json;
  assert.equal(r.dias, 30);
  assert.equal(r.canais.assistente, 1);
  assert.equal(r.canais.vitrine, 7);
  assert.equal(r.clientes.novos, 3);
  assert.equal(r.clientes.voltaram, 2, "Pedro e Bia compraram mais de uma vez");
  assert.equal(r.maisPedidos[0].codigo, "CAD-10");
  assert.match(r.mensagemWhatsApp, /Papelaria Boa Vista: resumo dos últimos 30 dias/);
  assert.match(r.linkWhatsApp, /^https:\/\/wa\.me\/5577988884444\?text=/);
});

test("MCP: meus_pedidos mostra só os pedidos desta conexão, para repetir", async () => {
  const r = await rpc("tools/call", { name: "meus_pedidos", arguments: {} });
  const lista = r.result.structuredContent.pedidos;
  assert.equal(lista.length, 1);
  assert.deepEqual(lista[0].itens.map((i) => [i.codigo, i.quantidade]), [["LAP-24", 3]]);
  const outra = await conectarOAuth(mcpUrl, { nome: "Outra Pessoa", telefone: "77 97777-1212" });
  const r2 = await mcpRpc(mcpUrl, outra.access_token)("tools/call", { name: "meus_pedidos", arguments: {} });
  assert.equal(r2.result.structuredContent.pedidos.length, 0, "mesmo telefone em outra conexão não vê os pedidos");
});
