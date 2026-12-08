// Item 3 — MCP por empresa com OAuth. Item 4 — pedido montado para o WhatsApp.
const test = require("node:test");
const assert = require("node:assert/strict");
const { subir, cliente, consentir, conectarOAuth, mcpRpc, clienteSdk } = require("./ajuda");

let s, painel, mcpUrl, rpc, tok;
test.before(async () => {
  s = await subir();
  painel = cliente(s.base);
  const r = await painel.post("/api/conta/cadastrar", { nome: "Casa Aurora", whatsapp: "(71) 98888-2222", email: "aurora@exemplo.com", senha: "aurora-2026" });
  mcpUrl = r.json.mcpUrl;
  await painel.post("/api/produtos", { nome: "Garrafa térmica inox 1L", preco: "89,90", estoque: 15, categoria: "Cozinha", sku: "AUR-002" });
  await painel.post("/api/produtos", { nome: "Jogo de panelas 5 peças", preco: "349,90", estoque: 2, categoria: "Cozinha", sku: "AUR-001" });
  await painel.post("/api/produtos", { nome: "Luminária LED", preco: "119,90", estoque: 0, categoria: "Iluminação", sku: "AUR-005" });
  tok = await conectarOAuth(mcpUrl, { nome: "Maria Souza", telefone: "71 97777-3333" });
  rpc = mcpRpc(mcpUrl, tok.access_token);
});
test.after(async () => { await s.fechar(); await require("../lib/db").fechar(); });

// ---------- OAuth ----------
test("sem token: 401 com WWW-Authenticate apontando para os metadados", async () => {
  const r = await fetch(mcpUrl, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(r.status, 401);
  assert.match(r.headers.get("www-authenticate"), /resource_metadata=".*\/\.well-known\/oauth-protected-resource\/api\/mcp\/casa-aurora"/);
});

test("metadados de recurso e do servidor de autorização são consistentes", async () => {
  assert.equal(tok.recurso.resource, mcpUrl);
  assert.equal(tok.as.issuer, tok.recurso.authorization_servers[0]);
  assert.deepEqual(tok.as.code_challenge_methods_supported, ["S256"]);
});

test("tela de autorização mostra a empresa certa; negar devolve access_denied", async () => {
  const reg = await (await fetch(tok.as.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: ["https://x.exemplo/cb"] }) })).json();
  const au = new URL(tok.as.authorization_endpoint);
  Object.entries({ response_type: "code", client_id: reg.client_id, redirect_uri: "https://x.exemplo/cb", code_challenge: "a".repeat(43), code_challenge_method: "S256", state: "s1" }).forEach(([k, v]) => au.searchParams.set(k, v));
  const { tela, redirect } = await consentir(au.toString(), { decisao: "negar" });
  assert.match(tela, /Casa Aurora/);
  assert.equal(redirect.searchParams.get("error"), "access_denied");
});

test("redirect_uri não registrado não redireciona (mostra erro); sem PKCE é recusado", async () => {
  const reg = await (await fetch(tok.as.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: ["https://x.exemplo/cb"] }) })).json();
  const au = new URL(tok.as.authorization_endpoint);
  Object.entries({ response_type: "code", client_id: reg.client_id, redirect_uri: "https://atacante.exemplo/cb", code_challenge: "a".repeat(43), code_challenge_method: "S256" }).forEach(([k, v]) => au.searchParams.set(k, v));
  let r = await fetch(au, { redirect: "manual" });
  assert.equal(r.status, 400);
  au.searchParams.set("redirect_uri", "https://x.exemplo/cb");
  au.searchParams.delete("code_challenge");
  r = await fetch(au, { redirect: "manual" });
  assert.equal(r.status, 302);
  assert.equal(new URL(r.headers.get("location")).searchParams.get("error"), "invalid_request");
  const ruim = await fetch(tok.as.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: ["javascript:alert(1)"] }) });
  assert.equal(ruim.status, 400);
});

test("refresh_token gira; o antigo deixa de valer", async () => {
  const body = (rt) => new URLSearchParams({ grant_type: "refresh_token", refresh_token: rt, client_id: tok.client_id }).toString();
  const h = { "content-type": "application/x-www-form-urlencoded" };
  const novo = await (await fetch(tok.as.token_endpoint, { method: "POST", headers: h, body: body(tok.refresh_token) })).json();
  assert.ok(novo.access_token);
  const reuso = await fetch(tok.as.token_endpoint, { method: "POST", headers: h, body: body(tok.refresh_token) });
  assert.equal(reuso.status, 400);
  assert.equal((await mcpRpc(mcpUrl, novo.access_token)("ping")).status, 200);
});

test("token de uma empresa não abre o MCP de outra", async () => {
  const outra = cliente(s.base);
  const r = await outra.post("/api/conta/cadastrar", { nome: "Loja Dois", whatsapp: "11977776666", email: "dois@exemplo.com", senha: "segredo123" });
  const resp = await mcpRpc(r.json.mcpUrl, tok.access_token)("ping");
  assert.equal(resp.status, 401);
});

// ---------- Ferramentas (sem inventar nada) ----------
test("initialize e tools/list expõem as 5 ferramentas com nomes compatíveis", async () => {
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.match(init.result.instructions, /Casa Aurora/);
  const lista = await rpc("tools/list", {});
  const nomes = lista.result.tools.map((t) => t.name);
  assert.deepEqual(nomes, ["buscar_produtos", "consultar_produto", "iniciar_pedido", "meus_pedidos", "informacoes_da_loja"]);
  for (const n of nomes) assert.match(n, /^[a-zA-Z0-9_-]{1,64}$/);
});

test("buscar_produtos só devolve o catálogo da empresa; sem estoque fica de fora por padrão", async () => {
  let r = await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "garrafa termica" } });
  assert.equal(r.result.structuredContent.produtos.length, 1);
  assert.equal(r.result.structuredContent.produtos[0].codigo, "AUR-002");
  assert.equal(r.result.structuredContent.produtos[0].precoFormatado, "R$ 89,90");
  r = await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "iphone" } });
  assert.equal(r.result.structuredContent.encontrados, 0);
  assert.match(r.result.content[0].text, /Não ofereça produtos que não estejam aqui/);
  r = await rpc("tools/call", { name: "buscar_produtos", arguments: {} });
  assert.deepEqual(r.result.structuredContent.produtos.map((p) => p.codigo).sort(), ["AUR-001", "AUR-002"]);
  // por padrão a empresa não mostra produtos sem estoque, mesmo se o assistente pedir
  r = await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "luminaria", incluir_sem_estoque: true } });
  assert.equal(r.result.structuredContent.encontrados, 0);
});

test("consultar_produto reflete na hora a mudança feita no painel; código inexistente é erro", async () => {
  await painel.post("/api/produtos/AUR-002", { preco: "94,90", estoque: 11 });
  let r = await rpc("tools/call", { name: "consultar_produto", arguments: { codigo: "aur-002" } });
  assert.equal(r.result.structuredContent.produto.preco, 94.9);
  assert.equal(r.result.structuredContent.produto.estoque, 11);
  r = await rpc("tools/call", { name: "consultar_produto", arguments: { codigo: "XYZ-999" } });
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /não existe no catálogo/);
  r = await rpc("tools/call", { name: "consultar_produto", arguments: {} });
  assert.equal(r.result.isError, true);
});

test("informacoes_da_loja e ferramenta desconhecida", async () => {
  let r = await rpc("tools/call", { name: "informacoes_da_loja", arguments: {} });
  assert.equal(r.result.structuredContent.loja.whatsapp, "(71) 98888-2222");
  assert.deepEqual(r.result.structuredContent.categorias, ["Cozinha", "Iluminação"]);
  r = await rpc("tools/call", { name: "catalogo.consultar", arguments: {} });
  assert.equal(r.error.code, -32602);
});

// ---------- Item 4: pedido ----------
test("iniciar_pedido recusa tudo-ou-nada: produto inexistente, estoque insuficiente, sem estoque, quantidade inválida", async () => {
  const casos = [
    [{ itens: [{ codigo: "AUR-002", quantidade: 1 }, { codigo: "NAO-EXISTE", quantidade: 1 }] }, /NAO-EXISTE não existe/],
    [{ itens: [{ codigo: "AUR-001", quantidade: 3 }] }, /só há 2 un\. em estoque \(pedido: 3\)/],
    [{ itens: [{ codigo: "AUR-005", quantidade: 1 }] }, /sem estoque/],
    [{ itens: [{ codigo: "AUR-002", quantidade: 0 }] }, /quantidade/],
    [{ itens: [{ codigo: "AUR-002", quantidade: 1.5 }] }, /quantidade/],
    [{ itens: [] }, /pelo menos um item/],
  ];
  for (const [args, msg] of casos) {
    const r = await rpc("tools/call", { name: "iniciar_pedido", arguments: args });
    assert.equal(r.result.isError, true, JSON.stringify(args));
    assert.match(r.result.content[0].text, msg);
  }
  const pedidos = await painel.get("/api/pedidos");
  assert.equal(pedidos.json.pedidos.length, 0);
});

test("iniciar_pedido sem dados do cliente e sem autorização com dados → pede nome e WhatsApp", async () => {
  const anon = await conectarOAuth(mcpUrl, {});
  const r = await mcpRpc(mcpUrl, anon.access_token)("tools/call", { name: "iniciar_pedido", arguments: { itens: [{ codigo: "AUR-002", quantidade: 1 }] } });
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /nome do cliente/);
  assert.match(r.result.content[0].text, /WhatsApp do cliente/);
});

test("iniciar_pedido cria o pedido 'criado', com mensagem montada e link do WhatsApp da empresa", async () => {
  const r = await rpc("tools/call", { name: "iniciar_pedido", arguments: { itens: [{ codigo: "AUR-002", quantidade: 2 }, { codigo: "AUR-001", quantidade: 1 }], observacao: "Entregar à tarde" } });
  assert.equal(r.result.isError, undefined, r.result.content[0].text);
  const out = r.result.structuredContent;
  assert.equal(out.pedido.numero, 1001);
  assert.equal(out.pedido.status, "criado");
  assert.equal(out.pedido.total, 94.9 * 2 + 349.9);
  assert.equal(out.pedido.cliente.nome, "Maria Souza"); // veio da autorização
  const link = new URL(out.whatsapp.link);
  assert.equal(link.host, "wa.me");
  assert.equal(link.pathname, "/5571988882222");
  const texto = link.searchParams.get("text");
  for (const trecho of ["*Novo pedido #1001 — Casa Aurora*", "2x Garrafa térmica inox 1L (cód. AUR-002) — R$ 94,90 cada = R$ 189,80", "1x Jogo de panelas 5 peças (cód. AUR-001) — R$ 349,90 cada = R$ 349,90", "*Total: R$ 539,70*", "Nome: Maria Souza", "WhatsApp: (71) 97777-3333", "Observação: Entregar à tarde"]) {
    assert.ok(texto.includes(trecho), `falta na mensagem: ${trecho}\n---\n${texto}`);
  }
  // estoque não é baixado (venda se confirma no WhatsApp)
  const c = await rpc("tools/call", { name: "consultar_produto", arguments: { codigo: "AUR-001" } });
  assert.equal(c.result.structuredContent.produto.estoque, 2);
});

test("dados do cliente informados pelo agente têm prioridade; pedido aparece no painel e pode ser cancelado", async () => {
  const r = await rpc("tools/call", { name: "iniciar_pedido", arguments: { itens: [{ codigo: "AUR-002", quantidade: 1 }], cliente: { nome: "João Lima", telefone: "(11) 91234-5678" } } });
  assert.equal(r.result.structuredContent.pedido.numero, 1002);
  assert.equal(r.result.structuredContent.pedido.cliente.telefone, "5511912345678");
  const lista = (await painel.get("/api/pedidos")).json.pedidos;
  assert.deepEqual(lista.map((p) => [p.numero, p.status]), [[1002, "criado"], [1001, "criado"]]);
  assert.match(lista[0].whatsappCliente, /^https:\/\/wa\.me\/5511912345678\?text=/);
  const c = await painel.post("/api/pedidos/1002/cancelar");
  assert.equal(c.json.pedido.status, "cancelado");
  assert.ok(c.json.pedido.canceladoEm);
  assert.equal((await painel.post("/api/pedidos/9999/cancelar")).status, 404);
  const anon = cliente(s.base);
  assert.equal((await anon.post("/api/pedidos/1001/cancelar")).status, 401);
});

test("pedidos concorrentes recebem números distintos", async () => {
  const rs = await Promise.all([1, 2, 3, 4, 5].map(() => rpc("tools/call", { name: "iniciar_pedido", arguments: { itens: [{ codigo: "AUR-002", quantidade: 1 }] } })));
  const nums = rs.map((r) => r.result.structuredContent.pedido.numero);
  assert.equal(new Set(nums).size, 5);
});

// ---------- Interoperabilidade com o cliente MCP oficial ----------
test("cliente MCP oficial (SDK) descobre o OAuth sozinho, conecta e chama as ferramentas", async () => {
  const sdk = await clienteSdk(mcpUrl, { nome: "Ana", telefone: "71 96666-5555" });
  try {
    const { tools } = await sdk.client.listTools();
    assert.equal(tools.length, 5);
    const r = await sdk.client.callTool({ name: "buscar_produtos", arguments: { busca: "panela" } });
    assert.equal(r.structuredContent.produtos[0].codigo, "AUR-001");
    const p = await sdk.client.callTool({ name: "iniciar_pedido", arguments: { itens: [{ codigo: "AUR-001", quantidade: 1 }] } });
    assert.equal(p.structuredContent.pedido.cliente.nome, "Ana");
  } finally {
    await sdk.fechar();
  }
});

// ---------- Alcance dos assistentes e conexões ----------
test("conexões aparecem no painel com quem conectou; desconectar corta o acesso na hora", async () => {
  const r = await painel.get("/api/assistentes");
  assert.equal(r.status, 200);
  assert.ok(r.json.conexoes.length >= 2);
  const maria = r.json.conexoes.find((c) => c.clienteNome === "Maria Souza");
  assert.equal(maria.assistente, "Muse (teste)");
  const novo = await conectarOAuth(mcpUrl, { nome: "Carla Dias", telefone: "71 95555-1111" });
  const rpcCarla = mcpRpc(mcpUrl, novo.access_token);
  assert.equal((await rpcCarla("ping")).status, 200);
  const carla = (await painel.get("/api/assistentes")).json.conexoes.find((c) => c.clienteNome === "Carla Dias");
  assert.equal((await painel.post(`/api/assistentes/${carla.id}/desconectar`)).status, 200);
  assert.equal((await rpcCarla("ping")).status, 401);
  const ref = await fetch(novo.as.token_endpoint, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: novo.refresh_token, client_id: novo.client_id }).toString() });
  assert.equal(ref.status, 400);
  const ativ = (await painel.get("/api/atividade?categoria=conexoes")).json.feito.map((a) => a.acao);
  assert.ok(ativ.some((a) => a.startsWith("desconectou o Muse (teste) de Carla Dias")), ativ.join(" | "));
  assert.ok(ativ.some((a) => a.includes("foi conectado por Carla Dias")));
});

test("permissões: sem pedidos pelo chat a ferramenta some; sem estoque e dados da loja respeitados", async () => {
  await painel.post("/api/assistentes/permissoes", { permitePedidos: false, mostrarDadosLoja: false });
  let lista = (await rpc("tools/list", {})).result.tools.map((t) => t.name);
  assert.deepEqual(lista, ["buscar_produtos", "consultar_produto"]);
  let r = await rpc("tools/call", { name: "iniciar_pedido", arguments: { itens: [{ codigo: "AUR-002", quantidade: 1 }] } });
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /não recebe pedidos pelo chat/);
  r = await rpc("tools/call", { name: "consultar_produto", arguments: { codigo: "AUR-005" } });
  assert.match(r.result.content[0].text, /não está disponível/);
  r = await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "luminaria", incluir_sem_estoque: true } });
  assert.equal(r.result.structuredContent.encontrados, 0);
  await painel.post("/api/assistentes/permissoes", { permitePedidos: true, mostrarDadosLoja: true, mostrarSemEstoque: true });
  lista = (await rpc("tools/list", {})).result.tools.map((t) => t.name);
  assert.equal(lista.length, 5);
  r = await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "luminaria", incluir_sem_estoque: true } });
  assert.equal(r.result.structuredContent.encontrados, 1);
  const ativ = (await painel.get("/api/atividade")).json.feito.map((a) => a.acao);
  assert.ok(ativ.includes("bloqueou os assistentes de iniciar pedidos pelo chat"));
  assert.ok(ativ.includes("permitiu os assistentes de mostrar produtos sem estoque"));
});

test("atividade registra pedidos do assistente e cancelamentos; filtro por categoria", async () => {
  const r = (await painel.get("/api/atividade?categoria=pedidos")).json.feito;
  assert.ok(r.length >= 3);
  assert.ok(r.every((a) => a.categoria === "pedidos"));
  assert.ok(r.some((a) => a.atorTipo === "assistente" && /criou o pedido 100\d para/.test(a.acao)));
  assert.ok(r.some((a) => a.atorTipo === "voce" && a.acao === "cancelou o pedido 1002"));
});

test("entrada em um passo: verificar diz se o e-mail tem conta", async () => {
  const anon = cliente(s.base);
  assert.deepEqual((await anon.post("/api/conta/verificar", { email: "aurora@exemplo.com" })).json, { existe: true });
  assert.deepEqual((await anon.post("/api/conta/verificar", { email: "nova@exemplo.com" })).json, { existe: false });
  assert.equal((await anon.post("/api/conta/verificar", { email: "invalido" })).status, 400);
});
