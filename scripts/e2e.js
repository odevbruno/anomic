// Roteiro de teste ponta a ponta da Vitrine com a empresa de exemplo
// "Casa Aurora Utilidades" (FICTÍCIA) e a API fictícia "Gestor Fácil".
//
//   cadastrar → catálogo manual → conectar a API → catálogo no ar →
//   assistente (cliente MCP oficial, como o Muse) conecta via OAuth →
//   busca produto → consulta preço/estoque → inicia pedido →
//   pedido aparece no painel com status → mensagem montada para o WhatsApp
//
// Uso: npm run e2e   (sobe tudo em memória, numa porta livre, e derruba no fim)
process.env.VITRINE_DB = process.env.VITRINE_DB || "memoria";
process.env.VITRINE_PERMITIR_REDE_LOCAL = "1";
const { criarErp, CHAVE } = require("./erp-exemplo");
const { subir, cliente, clienteSdk } = require("../test/ajuda");

const passos = [];
async function passo(nome, fn) {
  const t0 = Date.now();
  try {
    const detalhe = await fn();
    passos.push({ nome, ok: true });
    console.log(`  ✔ ${nome} (${Date.now() - t0} ms)${detalhe ? "\n      " + String(detalhe).split("\n").join("\n      ") : ""}`);
  } catch (e) {
    passos.push({ nome, ok: false });
    console.log(`  ✘ ${nome}\n      ${e.message}`);
  }
}
function confere(cond, msg) { if (!cond) throw new Error(msg); }

(async () => {
  const s = await subir();
  const erp = criarErp();
  await new Promise((r) => erp.listen(0, "127.0.0.1", r));
  const erpUrl = `http://127.0.0.1:${erp.address().port}`;
  const painel = cliente(s.base);
  let mcpUrl, sdk, pedido;

  console.log(`\nVitrine em ${s.base} · API fictícia em ${erpUrl}\n`);

  await passo("1. Empresa se cadastra sozinha", async () => {
    const r = await painel.post("/api/conta/cadastrar", { nome: "Casa Aurora Utilidades", whatsapp: "(71) 98888-2222", email: "contato@casaaurora.exemplo", senha: "aurora-2026" });
    confere(r.status === 201, `cadastro falhou: ${r.texto}`);
    mcpUrl = r.json.mcpUrl;
    await painel.post("/api/empresa", { horario: "Seg a sáb, 9h às 19h", entrega: "Entrega em Salvador em até 2 dias; retirada na loja.", pagamento: "Pix, cartão ou dinheiro, combinado no WhatsApp." });
    return `MCP da empresa: ${mcpUrl}`;
  });

  await passo("2. Cadastro manual de produto (sem API)", async () => {
    const r = await painel.post("/api/produtos", { nome: "Vela aromática lavanda", preco: "29,90", estoque: 8, categoria: "Decoração" });
    confere(r.status === 201, r.texto);
    const ruim = await painel.post("/api/produtos", { nome: "Item sem preço", preco: "", estoque: 1 });
    confere(ruim.status === 400, "produto com preço vazio deveria ser recusado");
    return `${r.json.produto.sku} criado; preço vazio recusado: "${ruim.json.error}"`;
  });

  await passo("3. Conectar o sistema: chave errada mostra erro legível e não importa", async () => {
    const cfg = { baseUrl: erpUrl, caminho: "/v2/produtos", authTipo: "header", authNome: "X-API-Key", chave: "chave-errada", listaEm: "retorno.produtos", paginaParam: "pagina", mapeamento: { sku: "codigo", nome: "descricao", preco: "preco_venda", estoque: "saldo.disponivel", categoria: "grupo", descricao: "detalhes" } };
    const r = await painel.post("/api/integracao/testar", cfg);
    confere(r.json.ok === false && /401/.test(r.json.mensagem), "esperava erro 401 legível");
    const n = (await painel.get("/api/produtos")).json.produtos.length;
    confere(n === 1, "nada deveria ter sido importado");
    cfg.chave = CHAVE;
    confere((await painel.post("/api/integracao", cfg)).status === 200, "não salvou a configuração");
    return `Mensagem mostrada: "${r.json.mensagem}"`;
  });

  await passo("4. Sincronizar mostra a prévia; nada muda até a empresa aprovar", async () => {
    const r = await painel.post("/api/integracao/sincronizar");
    confere(r.json.ok && r.json.pendente, r.json.mensagem);
    confere((await painel.get("/api/produtos")).json.produtos.length === 1, "não deveria aplicar antes da aprovação");
    const ap = await painel.post("/api/integracao/aprovar", { id: r.json.pendente.id });
    confere(ap.json.ok, ap.json.mensagem);
    const lista = (await painel.get("/api/produtos")).json.produtos;
    confere(lista.length === 6, `esperava 6 produtos, veio ${lista.length}`);
    return `${r.json.mensagem}\n${ap.json.mensagem}`;
  });

  await passo("5. Assistente (cliente MCP oficial, como o Muse) conecta via OAuth", async () => {
    sdk = await clienteSdk(mcpUrl, { nome: "Maria Souza", telefone: "(71) 97777-3333" });
    const { tools } = await sdk.client.listTools();
    return `Ferramentas: ${tools.map((t) => t.name).join(", ")}`;
  });

  await passo("6. Cliente busca um produto no chat", async () => {
    const r = await sdk.client.callTool({ name: "buscar_produtos", arguments: { busca: "garrafa" } });
    const p = r.structuredContent.produtos[0];
    confere(p && p.codigo === "AUR-002", "não achou a garrafa");
    const nada = await sdk.client.callTool({ name: "buscar_produtos", arguments: { busca: "geladeira" } });
    confere(nada.structuredContent.encontrados === 0, "não deveria inventar geladeira");
    return `${p.nome} — ${p.precoFormatado}, ${p.estoque} em estoque; busca por "geladeira": 0 resultados`;
  });

  await passo("7. Assistente confirma preço e estoque", async () => {
    const r = await sdk.client.callTool({ name: "consultar_produto", arguments: { codigo: "AUR-001" } });
    const p = r.structuredContent.produto;
    confere(p.preco === 349.9 && p.estoque === 6, JSON.stringify(p));
    return `${p.nome}: ${p.precoFormatado}, ${p.estoque} em estoque`;
  });

  await passo("8. Pedido acima do estoque é recusado sem criar nada", async () => {
    const r = await sdk.client.callTool({ name: "iniciar_pedido", arguments: { itens: [{ codigo: "AUR-001", quantidade: 50 }] } });
    confere(r.isError === true, "deveria recusar");
    confere((await painel.get("/api/pedidos")).json.pedidos.length === 0, "não deveria registrar pedido");
    return r.content[0].text;
  });

  await passo("9. Cliente inicia o pedido no chat", async () => {
    const r = await sdk.client.callTool({ name: "iniciar_pedido", arguments: { itens: [{ codigo: "AUR-002", quantidade: 2 }, { codigo: "AUR-001", quantidade: 1 }, { codigo: "P0001", quantidade: 1 }], observacao: "Pode entregar depois das 14h" } });
    confere(!r.isError, r.content[0].text);
    pedido = r.structuredContent;
    return `Pedido #${pedido.pedido.numero} · ${pedido.pedido.totalFormatado} · status ${pedido.pedido.status}`;
  });

  await passo("10. Pedido chega montado para o WhatsApp da empresa", async () => {
    const link = new URL(pedido.whatsapp.link);
    confere(link.host === "wa.me" && link.pathname === "/5571988882222", `link inesperado: ${link}`);
    const texto = link.searchParams.get("text");
    for (const t of ["Novo pedido #1001", "2x Garrafa térmica inox 1L", "1x Jogo de panelas", "1x Vela aromática lavanda", "Total: R$ 559,60", "Nome: Maria Souza", "(71) 97777-3333", "depois das 14h"]) {
      confere(texto.includes(t), `faltou "${t}" na mensagem`);
    }
    return `Link: ${link.origin}${link.pathname}?text=…\n\n--- mensagem que chega no WhatsApp ---\n${texto}\n--------------------------------------`;
  });

  await passo("11. Atividade registra quem fez o quê", async () => {
    const f = (await painel.get("/api/atividade")).json.feito.map((a) => `${a.atorNome || "Você"} ${a.acao}`);
    confere(f.some((x) => /criou o pedido 1001/.test(x)), "faltou o pedido na atividade");
    confere(f.some((x) => /aprovou a sincronização/.test(x)), "faltou a aprovação na atividade");
    return f.slice(0, 4).join("\n");
  });

  await passo("12. Painel mostra o pedido com status; empresa pode cancelar", async () => {
    let lista = (await painel.get("/api/pedidos")).json.pedidos;
    confere(lista.length === 1 && lista[0].status === "criado", "pedido não apareceu como criado");
    const c = await painel.post(`/api/pedidos/${lista[0].numero}/cancelar`);
    confere(c.json.pedido.status === "cancelado", "não cancelou");
    lista = (await painel.get("/api/pedidos")).json.pedidos;
    return `#${lista[0].numero}: criado → ${lista[0].status}`;
  });

  if (sdk) await sdk.fechar();
  await s.fechar();
  erp.close();
  await require("../lib/db").fechar();

  const falhas = passos.filter((p) => !p.ok);
  console.log(`\n${passos.length - falhas.length}/${passos.length} passos OK${falhas.length ? " — FALHARAM: " + falhas.map((f) => f.nome).join("; ") : ""}\n`);
  process.exit(falhas.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
