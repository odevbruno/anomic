// Servidor MCP da Vitrine — Streamable HTTP (JSON-RPC 2.0), sem estado de sessão.
// Um endpoint por empresa: POST /api/mcp/<slug>, protegido por OAuth (Bearer).
//
// Ferramentas (todas leem o catálogo cadastrado ou importado da empresa;
// nenhuma inventa produto, preço ou estoque):
//   buscar_produtos      — busca no catálogo
//   consultar_produto    — preço e estoque atuais de um produto pelo código
//   iniciar_pedido       — registra o pedido e devolve o link do WhatsApp montado
//   informacoes_da_loja  — horário, entrega, pagamento, garantia, endereço
//   meus_pedidos         — pedidos anteriores deste cliente (para repetir)
const db = require("./db");
const { lerCorpo, baseUrl } = require("./http");
const empresas = require("./empresas");
const produtos = require("./produtos");
const pedidos = require("./pedidos");
const oauth = require("./oauth");
const v = require("./validar");
const resultados = require("./resultados");
const assinatura = require("./assinatura");

const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "vitrine-mcp", title: "Vitrine", version: "2.0.0" };

function ferramentas(empresa) {
  return todasFerramentas(empresa).filter((t) =>
    ((t.name !== "iniciar_pedido" && t.name !== "meus_pedidos") || empresa.permite_pedidos !== false) &&
    (t.name !== "informacoes_da_loja" || empresa.mostrar_dados_loja !== false));
}

function todasFerramentas(empresa) {
  const loja = empresa.nome;
  return [
    {
      name: "buscar_produtos",
      title: `Buscar produtos da ${loja}`,
      description: `Busca no catálogo da ${loja} (produtos e serviços) por nome, categoria ou descrição e devolve código, tipo, preço e estoque. Serviços não têm estoque; preço "a partir de" é o valor mínimo, e o final a loja combina com o cliente. Quando houver foto, o resultado traz o campo imagem (URL): mostre-a ao cliente se puder exibir imagens e ofereça o link da loja online, onde as fotos sempre aparecem. Use antes de recomendar qualquer produto. Responda só com o que voltar daqui: se não encontrar, diga que a loja não tem o produto.`,
      inputSchema: {
        type: "object",
        properties: {
          busca: { type: "string", description: "Texto livre (ex.: fone bluetooth, notebook 16GB). Vazio lista o catálogo." },
          categoria: { type: "string", description: "Filtrar por categoria exata." },
          limite: { type: "integer", minimum: 1, maximum: 50, description: "Máximo de produtos (padrão 10)." },
          ...(empresa.mostrar_sem_estoque ? { incluir_sem_estoque: { type: "boolean", description: "Incluir produtos com estoque zero (padrão: não)." } } : {}),
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
      name: "consultar_produto",
      title: "Consultar preço e estoque",
      description: `Devolve o preço e o estoque atuais de um produto da ${loja} pelo código (obtido em buscar_produtos). Use para confirmar valores antes de iniciar um pedido.`,
      inputSchema: {
        type: "object",
        properties: { codigo: { type: "string", description: "Código do produto (ex.: P01)." } },
        required: ["codigo"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
      name: "iniciar_pedido",
      title: `Iniciar pedido na ${loja}`,
      description: `Registra um pedido na ${loja} com os itens e os dados do cliente e devolve o resumo e um link do WhatsApp com o pedido montado. Só chame depois que o cliente confirmar itens e quantidades. Se faltar nome ou WhatsApp do cliente, pergunte antes. O pagamento e a entrega são combinados no WhatsApp; não prometa nada além disso. Se a ferramenta devolver erro, o pedido NÃO foi criado: explique o motivo ao cliente.`,
      inputSchema: {
        type: "object",
        properties: {
          itens: {
            type: "array",
            minItems: 1,
            maxItems: 50,
            items: {
              type: "object",
              properties: {
                codigo: { type: "string", description: "Código do produto (de buscar_produtos)." },
                quantidade: { type: "integer", minimum: 1, maximum: 999 },
              },
              required: ["codigo", "quantidade"],
              additionalProperties: false,
            },
          },
          cliente: {
            type: "object",
            description: "Dados do cliente. Se omitido, usa os dados informados na autorização da conexão (se houver).",
            properties: {
              nome: { type: "string" },
              telefone: { type: "string", description: "WhatsApp com DDD, ex.: 71 98888-7777" },
              aceita_novidades: { type: "boolean", description: `Pergunte uma vez, de forma simples, se o cliente quer receber novidades e promoções da ${loja} pelo WhatsApp. Envie true só se ele disser que sim; na dúvida, não envie.` },
            },
            additionalProperties: false,
          },
          observacao: { type: "string", description: "Observação do cliente (opcional, até 500 caracteres)." },
          dia_e_horario: { type: "string", description: "Para serviços: dia e horário que o cliente prefere (ex.: sábado de manhã). A loja confirma no WhatsApp; não prometa o horário." },
        },
        required: ["itens"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "meus_pedidos",
      title: `Meus pedidos na ${loja}`,
      description: `Lista os últimos pedidos que este cliente fez na ${loja} por esta conexão, com itens e quantidades. Use quando o cliente quiser repetir um pedido ("o mesmo da última vez"): confirme os itens, consulte os preços atuais com consultar_produto e então chame iniciar_pedido. Os preços mostrados aqui são os da época e podem ter mudado.`,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
      name: "informacoes_da_loja",
      title: `Informações da ${loja}`,
      description: `Dados da ${loja}: horário, entrega, formas de pagamento, garantia, endereço, WhatsApp e categorias do catálogo.`,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
  ];
}

function resultado(obj, textoHumano) {
  return { content: [{ type: "text", text: textoHumano ? `${textoHumano}\n\n${JSON.stringify(obj, null, 2)}` : JSON.stringify(obj, null, 2) }], structuredContent: obj };
}
function falha(mensagem, extra) {
  return { content: [{ type: "text", text: mensagem }], structuredContent: { erro: mensagem, ...(extra || {}) }, isError: true };
}

function resumoProduto(p, base) {
  const out = { codigo: p.sku, nome: p.nome, tipo: p.tipo, categoria: p.categoria, descricao: p.descricao, preco: p.preco, precoFormatado: p.precoTexto, disponivel: p.disponivel };
  if (p.servico) { out.precoAPartirDe = p.precoAPartir; } else { out.estoque = p.estoque; }
  if (p.imagem) out.imagem = /^https?:/.test(p.imagem) ? p.imagem : base + p.imagem;
  return out;
}

async function chamar(empresa, acesso, nome, args, base = "") {
  args = args && typeof args === "object" ? args : {};

  if (nome === "buscar_produtos") {
    const r = await produtos.buscar(empresa.id, { busca: args.busca, categoria: args.categoria, limite: args.limite, incluirSemEstoque: empresa.mostrar_sem_estoque === true && args.incluir_sem_estoque === true });
    if (String(args.busca || "").trim()) {
      try { await resultados.registrarProcura(empresa.id, args.busca, r.total, "assistente"); } catch (e) { console.error("[vitrine/procura]", e.message); }
    }
    const out = { loja: empresa.nome, encontrados: r.total, retornados: r.produtos.length, produtos: r.produtos.map((p) => resumoProduto(p, base)), lojaOnline: `${base}/v/${empresa.slug}` };
    return resultado(out, r.total ? `${r.total} produto(s) encontrado(s) no catálogo da ${empresa.nome}.${r.produtos.some((p) => p.imagem) ? " Quando o produto tiver o campo imagem, mostre a foto (![nome](url)) se o seu cliente exibir imagens; senão, ofereça o link da loja online para o cliente ver as fotos." : ""}` : `Nenhum produto encontrado no catálogo da ${empresa.nome} para essa busca. Não ofereça produtos que não estejam aqui.`);
  }

  if (nome === "consultar_produto") {
    const codigo = String(args.codigo || "").trim();
    if (!codigo) return falha("Informe o código do produto (use buscar_produtos para encontrá-lo).");
    const p = await produtos.porSku(empresa.id, codigo);
    if (!p || !p.ativo) return falha(`O produto ${codigo.toUpperCase()} não existe no catálogo da ${empresa.nome}.`);
    if (!p.disponivel && !empresa.mostrar_sem_estoque) return falha(`O produto ${codigo.toUpperCase()} não está disponível na ${empresa.nome} no momento.`);
    return resultado({ loja: empresa.nome, produto: resumoProduto(p, base), lojaOnline: `${base}/v/${empresa.slug}`, consultadoEm: new Date().toISOString() },
      `${p.nome}: ${p.precoTexto}, ${p.servico ? "serviço (sem estoque)" : p.estoque > 0 ? `${p.estoque} em estoque` : "sem estoque"}.`);
  }

  if (nome === "iniciar_pedido") {
    if (empresa.permite_pedidos === false) return falha(`A ${empresa.nome} não recebe pedidos pelo chat. Passe o WhatsApp da loja ao cliente: ${empresa.whatsapp}.`);
    const cliente = {
      nome: args.cliente?.nome || acesso.cliente_nome || "",
      telefone: args.cliente?.telefone || acesso.cliente_telefone || "",
      aceitaNovidades: args.cliente?.aceita_novidades === true,
    };
    const c = await db.one("SELECT client_name FROM oauth_clientes WHERE client_id = $1", [acesso.client_id]);
    try {
      const p = await pedidos.criar(empresa, { itens: args.itens, cliente, observacao: args.observacao, preferencia: args.dia_e_horario }, (c && c.client_name) || "assistente", { conexaoId: acesso.conexao_id || null });
      await require("./atividade").registrar(empresa.id, { ator_tipo: "assistente", ator_nome: (c && c.client_name) || "Assistente", acao: `criou o pedido ${p.numero}${p.cliente.nome ? " para " + p.cliente.nome : ""}`, detalhe: `${p.itens.length} item(ns) · ${p.totalFormatado} · link do WhatsApp da loja enviado ao cliente${p.clienteAceitaNovidades ? " · aceitou receber novidades" : ""}`, categoria: "pedidos" });
      const out = {
        pedido: { numero: p.numero, status: p.status, itens: p.itens.map((i) => ({ codigo: i.sku, nome: i.nome, quantidade: i.quantidade, preco: i.preco, subtotal: i.subtotal })), total: p.total, totalFormatado: p.totalFormatado, cliente: p.cliente },
        whatsapp: { link: p.whatsappEmpresa, numeroDaLoja: empresa.whatsapp, mensagem: p.mensagem },
        proximoPasso: `Mostre o link ao cliente: ao abrir, o pedido #${p.numero} já vai montado para o WhatsApp da ${empresa.nome}, onde pagamento e entrega são combinados. O pedido já está registrado no painel da loja.`,
      };
      return resultado(out, `Pedido #${p.numero} criado na ${empresa.nome} — total ${p.totalFormatado}. Envie pelo WhatsApp: ${p.whatsappEmpresa}`);
    } catch (e) {
      if (e instanceof pedidos.ErroPedido) return falha(e.message, { problemas: e.problemas });
      throw e;
    }
  }

  if (nome === "meus_pedidos") {
    if (empresa.permite_pedidos === false) return falha(`A ${empresa.nome} não recebe pedidos pelo chat.`);
    const lista = await pedidos.daConexao(empresa.id, acesso.conexao_id);
    if (!lista.length) return resultado({ loja: empresa.nome, pedidos: [] }, `Ainda não há pedidos deste cliente na ${empresa.nome} por esta conexão.`);
    return resultado({ loja: empresa.nome, pedidos: lista, aviso: "Preços da época. Confirme os atuais com consultar_produto antes de iniciar_pedido." },
      `${lista.length} pedido(s) anterior(es) na ${empresa.nome}. O mais recente é o #${lista[0].numero}.`);
  }

  if (nome === "informacoes_da_loja") {
    if (empresa.mostrar_dados_loja === false) return falha(`A ${empresa.nome} não compartilha os dados da loja pelo chat.`);
    const cats = await db.query("SELECT DISTINCT categoria FROM produtos WHERE empresa_id = $1 AND ativo AND categoria <> '' ORDER BY 1", [empresa.id]);
    const e = empresas.publica(empresa);
    return resultado({
      loja: { nome: e.nome, segmento: e.segmento, whatsapp: e.whatsapp, horario: e.horario, entrega: e.entrega, pagamento: e.pagamento, garantia: e.garantia, endereco: e.endereco, sobre: e.sobre },
      categorias: cats.map((c) => c.categoria),
    });
  }

  return null;
}

async function rpc(empresa, acesso, msg, base = "") {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32600, message: "Invalid Request" } };
  }
  const { id, method, params } = msg;
  if (id === undefined) return null; // notificação: sem resposta
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const erro = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
  try {
    switch (method) {
      case "initialize": {
        const pedida = params?.protocolVersion;
        return ok({
          protocolVersion: PROTOCOL_VERSIONS.includes(pedida) ? pedida : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: `Você está conectado ao catálogo da ${empresa.nome} pela Vitrine. Use buscar_produtos e consultar_produto para responder; nunca invente produto, preço ou estoque — só o que as ferramentas devolverem. Para comprar, confirme itens, quantidades, nome e WhatsApp do cliente e chame iniciar_pedido; depois entregue o link do WhatsApp. Se o cliente quiser repetir uma compra, use meus_pedidos. Pagamento e entrega são combinados no WhatsApp da loja.`,
        });
      }
      case "ping":
        return ok({});
      case "tools/list":
        return ok({ tools: ferramentas(empresa) });
      case "tools/call": {
        if (!params?.name) return erro(-32602, "tools/call exige params.name");
        if (!assinatura.noAr(empresa)) return ok(falha(`A ${empresa.nome} está temporariamente indisponível na Vitrine. Fale direto com a loja pelo WhatsApp: https://wa.me/${empresa.whatsapp_numero}`));
        const out = await chamar(empresa, acesso, params.name, params.arguments, base);
        if (!out) return erro(-32602, `Ferramenta desconhecida: ${params.name}`);
        return ok(out);
      }
      case "resources/list": return ok({ resources: [] });
      case "prompts/list": return ok({ prompts: [] });
      default:
        return erro(-32601, `Método não suportado: ${method}`);
    }
  } catch (e) {
    console.error("[vitrine/mcp]", e);
    return erro(-32603, "Erro interno ao consultar o catálogo. Tente de novo.");
  }
}

async function handler(req, res, slug) {
  const empresa = await empresas.porSlug(slug);
  if (!empresa) return res.status(404).json({ error: `Empresa "${slug}" não encontrada na Vitrine.` });

  if (req.method === "GET") {
    // Não oferecemos stream SSE (servidor sem estado). Para navegador, descrição legível.
    if (String(req.headers.accept || "").includes("text/event-stream")) return res.status(405).json({ error: "Este servidor não abre stream SSE; use POST." });
    return res.status(200).json({
      servidor: SERVER_INFO.name, versao: SERVER_INFO.version, empresa: empresa.nome,
      endpoint: `${baseUrl(req)}/api/mcp/${empresa.slug}`, protocolo: "MCP Streamable HTTP (POST, JSON-RPC 2.0)", autenticacao: "OAuth 2.1 (registro dinâmico + PKCE)",
      ferramentas: ferramentas(empresa).map((t) => t.name),
    });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST com JSON-RPC 2.0." });

  const acesso = await oauth.verificarAcesso(req, empresa.id);
  if (!acesso) {
    res.setHeader("WWW-Authenticate", oauth.cabecalho401(req, empresa.slug));
    return res.status(401).json({ error: "Autorização necessária. Conecte o assistente à Vitrine (OAuth)." });
  }

  let body;
  try { body = await lerCorpo(req); }
  catch (e) { return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }

  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => rpc(empresa, acesso, m, baseUrl(req))))).filter(Boolean);
    return out.length ? res.status(200).json(out) : res.status(202).end();
  }
  const out = await rpc(empresa, acesso, body, baseUrl(req));
  if (!out) return res.status(202).end();
  return res.status(200).json(out);
}

module.exports = { handler, ferramentas };
