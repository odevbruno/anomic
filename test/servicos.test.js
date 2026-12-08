// Prestadores de serviço: sem estoque, preço "a partir de" e pedido de agendamento.
const test = require("node:test");
const assert = require("node:assert/strict");
const { subir, cliente, conectarOAuth, mcpRpc } = require("./ajuda");

let s, painel, rpc;
test.before(async () => {
  s = await subir();
  painel = cliente(s.base);
  const r = await painel.post("/api/conta/cadastrar", { nome: "Studio Bela Hora", whatsapp: "(77) 98888-5555", email: "bela@exemplo.com", senha: "studio-2026" });
  const tok = await conectarOAuth(r.json.mcpUrl, { nome: "Lia Santos", telefone: "77 97777-5656" });
  rpc = mcpRpc(r.json.mcpUrl, tok.access_token);
});
test.after(async () => { await s.fechar(); await require("../lib/db").fechar(); });

test("serviço é cadastrado sem estoque e com preço a partir de", async () => {
  let r = await painel.post("/api/produtos", { tipo: "servico", nome: "Corte feminino", preco: "60,00", aPartir: true, categoria: "Cabelo", sku: "CORTE-F" });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.produto.servico, true);
  assert.equal(r.json.produto.disponivel, true);
  assert.equal(r.json.produto.precoTexto, "a partir de R$ 60,00");
  r = await painel.post("/api/produtos", { tipo: "servico", nome: "Escova", preco: "45,00", sku: "ESCOVA" });
  assert.equal(r.json.produto.precoTexto, "R$ 45,00");
  r = await painel.post("/api/produtos", { nome: "Shampoo 300 ml", preco: "39,90" });
  assert.equal(r.status, 400);
  assert.match(r.json.error, /estoque é obrigatório para produto/i);
});

test("o assistente vê o serviço como disponível e o pedido vira agendamento", async () => {
  const b = await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "corte" } });
  const p = b.result.structuredContent.produtos[0];
  assert.equal(p.tipo, "servico");
  assert.equal(p.precoAPartirDe, true);
  assert.ok(!("estoque" in p));
  const c = await rpc("tools/call", { name: "consultar_produto", arguments: { codigo: "CORTE-F" } });
  assert.match(c.result.content[0].text, /a partir de R\$ 60,00, serviço/);
  const ped = await rpc("tools/call", { name: "iniciar_pedido", arguments: { itens: [{ codigo: "CORTE-F", quantidade: 1 }, { codigo: "ESCOVA", quantidade: 1 }], dia_e_horario: "sábado de manhã" } });
  assert.ok(!ped.result.isError, JSON.stringify(ped.result));
  const msg = ped.result.structuredContent.whatsapp.mensagem;
  assert.match(msg, /Pedido de agendamento #\d+ — Studio Bela Hora/);
  assert.match(msg, /a partir de R\$ 60,00 cada/);
  assert.match(msg, /Total estimado: a partir de R\$ 105,00/);
  assert.match(msg, /Dia e horário que prefere: sábado de manhã/);
  assert.match(msg, /Confirmação do horário e pagamento/);
  const lista = (await painel.get("/api/pedidos")).json.pedidos;
  assert.equal(lista[0].preferencia, "sábado de manhã");
});

test("vitrine oferece o serviço e envia o dia preferido", async () => {
  const h = await (await fetch(`${s.base}/v/studio-bela-hora`)).text();
  const dados = JSON.parse(h.match(/id="vt-dados">(.*?)<\/script>/s)[1]);
  const corte = dados.produtos.find((p) => p.codigo === "CORTE-F");
  assert.equal(corte.servico, true);
  assert.equal(corte.precoFormatado, "a partir de R$ 60,00");
  const r = await fetch(`${s.base}/api/vitrine/studio-bela-hora/pedido`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ itens: [{ codigo: "ESCOVA", quantidade: 1 }], cliente: { nome: "Rita", telefone: "77 99999-1111" }, quando: "terça à tarde" }) });
  assert.equal(r.status, 201);
  const msg = decodeURIComponent(new URL((await r.json()).whatsapp).searchParams.get("text"));
  assert.match(msg, /Dia e horário que prefere: terça à tarde/);
  assert.match(msg, /\*Total: R\$ 45,00\*/);
});

test("planilha aceita serviço sem estoque e exporta o tipo", async () => {
  const csv = "nome;preco;tipo;a_partir;estoque\nManicure;35,00;serviço;sim;\nEsmalte vermelho;12,00;produto;;8\n";
  let r = await painel.post("/api/produtos/importar", { csv, aplicar: true });
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual(r.json.resumo, { novos: 2, atualizados: 0, iguais: 0 });
  r = await painel.post("/api/produtos/importar", { csv: "nome;preco;tipo;estoque\nTinta;20,00;produto;\n" });
  assert.equal(r.status, 422);
  assert.match(r.json.erros[0].erro, /estoque é obrigatório/i);
  const exp = await painel.get("/api/produtos/exportar");
  assert.match(exp.texto, /Manicure;;;35,00;;manual;serviço;sim/);
  assert.match(exp.texto, /Esmalte vermelho;;;12,00;8;manual;produto;/);
});

test("editar: produto vira serviço e o painel mostra a mudança", async () => {
  await painel.post("/api/produtos", { nome: "Hidratação", preco: "80,00", estoque: 1, sku: "HID" });
  const r = await painel.post("/api/produtos/HID", { tipo: "servico", aPartir: true });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.produto.servico, true);
  assert.equal(r.json.produto.estoque, 0);
  assert.equal(r.json.produto.disponivel, true);
  const ativ = (await painel.get("/api/atividade?categoria=catalogo")).json.feito;
  assert.match(ativ[0].detalhe, /virou serviço/);
});
