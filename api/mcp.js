// Servidor MCP real do Pontus — Streamable HTTP (JSON-RPC 2.0), sem estado.
// Endpoint público: POST /api/mcp
// Ferramentas: catalogo.consultar, catalogo.cotar, loja.info — todas leem o
// mesmo estado server-side (Vercel Blob) que o gerenciador edita. Só os dados
// desta loja; nunca de outra.
// NÃO existe app publicado no diretório do ChatGPT: a conexão é feita pelo
// cliente, em modo Desenvolvedor (ChatGPT) ou conector personalizado (Claude),
// apontando para este endpoint.
const store = require("../lib/store");
const { withHelpers } = require("../lib/http");

const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "pontus-mcp", version: "1.0.0" };

const BRL = (v) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function ferramentas() {
  return [
    {
      name: "catalogo.consultar",
      description: "Consulta o catálogo próprio da loja (produtos, preços e estoque). Use para responder dúvidas, recomendar produtos e verificar disponibilidade. Nunca invente preço ou estoque: só o que voltar daqui.",
      inputSchema: {
        type: "object",
        properties: {
          busca: { type: "string", description: "Texto livre para buscar por nome, categoria ou descrição (ex.: fone, notebook)." },
          categoria: { type: "string", description: "Filtrar por categoria exata (ex.: Áudio, Celulares, Computadores, Games, Acessórios, Vestíveis)." },
          limite: { type: "number", description: "Máximo de produtos retornados (padrão 10, máx. 50)." },
        },
      },
    },
    {
      name: "catalogo.cotar",
      description: "Monta uma cotação/orçamento a partir do catálogo da loja: valida estoque, soma os itens e devolve o total. Use quando o cliente pedir uma lista, um orçamento ou o preço de vários produtos juntos.",
      inputSchema: {
        type: "object",
        properties: {
          itens: {
            type: "array",
            description: "Itens da cotação.",
            items: {
              type: "object",
              properties: {
                id: { type: "string", description: "ID do produto no catálogo (ex.: P01). Prefira o id quando souber." },
                nome: { type: "string", description: "Nome (ou parte do nome) do produto, caso não saiba o id." },
                qtd: { type: "number", description: "Quantidade (padrão 1)." },
              },
            },
          },
        },
        required: ["itens"],
      },
    },
    {
      name: "loja.info",
      description: "Dados da empresa: nome, segmento, WhatsApp, horário, entrega, pagamento, garantia, endereço e sobre. Use para responder dúvidas sobre a loja.",
      inputSchema: { type: "object", properties: {} },
    },
  ];
}

function texto(obj) {
  return { content: [{ type: "text", text: typeof obj === "string" ? obj : JSON.stringify(obj, null, 2) }], structuredContent: typeof obj === "object" ? obj : undefined };
}

function erro(code, message) {
  return { content: [{ type: "text", text: `Erro (${code}): ${message}` }], isError: true };
}

async function chamarFerramenta(name, args = {}) {
  const estado = await store.carregar();
  const { loja, catalogo } = estado;

  if (name === "loja.info") {
    return texto({ loja: { nome: loja.nome, segmento: loja.segmento, whatsapp: loja.whatsapp, horario: loja.horario, entrega: loja.entrega, pagamento: loja.pagamento, garantia: loja.garantia, endereco: loja.endereco, sobre: loja.sobre } });
  }

  if (name === "catalogo.consultar") {
    let lista = catalogo.filter((p) => p.estoque > 0);
    if (args.categoria) lista = lista.filter((p) => p.categoria.toLowerCase() === String(args.categoria).toLowerCase());
    if (args.busca) {
      const b = String(args.busca).toLowerCase();
      lista = lista.filter((p) => (p.nome + " " + p.categoria + " " + (p.desc || "")).toLowerCase().includes(b));
    }
    const limite = Math.min(Math.max(parseInt(args.limite, 10) || 10, 1), 50);
    const itens = lista.slice(0, limite).map((p) => ({ id: p.id, nome: p.nome, categoria: p.categoria, preco: p.preco, precoFormatado: BRL(p.preco), estoque: p.estoque, descricao: p.desc }));
    return texto({ loja: loja.nome, totalEncontrado: lista.length, retornados: itens.length, produtos: itens });
  }

  if (name === "catalogo.cotar") {
    if (!Array.isArray(args.itens) || !args.itens.length) return erro("invalid_params", "Informe itens: [{id ou nome, qtd}].");
    const linhas = [];
    let total = 0;
    const problemas = [];
    for (const item of args.itens) {
      const qtd = Math.max(1, parseInt(item.qtd, 10) || 1);
      const p = item.id
        ? catalogo.find((x) => x.id === String(item.id).toUpperCase())
        : catalogo.find((x) => x.nome.toLowerCase().includes(String(item.nome || "").toLowerCase()));
      if (!p) { problemas.push(`Produto não encontrado no catálogo: ${item.id || item.nome}`); continue; }
      if (p.estoque < qtd) problemas.push(`${p.nome}: só ${p.estoque} un. em estoque (pedido: ${qtd})`);
      const subtotal = p.preco * Math.min(qtd, p.estoque);
      total += subtotal;
      linhas.push({ id: p.id, nome: p.nome, qtd: Math.min(qtd, p.estoque), precoUnitario: p.preco, subtotal });
    }
    if (!linhas.length) return erro("not_found", "Nenhum item da cotação foi encontrado no catálogo desta loja.");
    return texto({
      loja: loja.nome,
      cotacao: linhas,
      total,
      totalFormatado: BRL(total),
      problemas,
      validade: "Preços e estoque conforme o catálogo da loja no momento da consulta; confirme no WhatsApp antes de fechar.",
      fechamento: `Para fechar, chame a loja no WhatsApp ${loja.whatsapp} — pagamento via Pix.`,
    });
  }

  return erro("method_not_found", `Ferramenta desconhecida: ${name}`);
}

async function handleRpc(body) {
  if (!body || typeof body !== "object") return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } };
  const { id, method, params } = body;
  const isNotification = id === undefined || id === null;
  if (method === "notifications/initialized" || (typeof method === "string" && method.startsWith("notifications/"))) {
    return null; // notificações não respondem
  }
  const respond = (result) => ({ jsonrpc: "2.0", id: id ?? null, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

  try {
    switch (method) {
      case "initialize": {
        const reqVersion = params && params.protocolVersion;
        const version = PROTOCOL_VERSIONS.includes(reqVersion) ? reqVersion : PROTOCOL_VERSIONS[0];
        return respond({
          protocolVersion: version,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
          instructions: "Pontus MCP: catálogo próprio de uma loja dentro dos agentes. Ferramentas: catalogo.consultar, catalogo.cotar, loja.info. Responda sempre só com os dados retornados — nunca invente preço, estoque ou produto.",
        });
      }
      case "ping":
        return respond({});
      case "tools/list":
        return respond({ tools: ferramentas() });
      case "tools/call": {
        const name = params && params.name;
        if (!name) return fail(-32602, "tools/call exige params.name");
        const out = await chamarFerramenta(name, (params && params.arguments) || {});
        return respond(out);
      }
      default:
        return fail(-32601, `Método não suportado: ${method}`);
    }
  } catch (e) {
    console.error("[pontus/mcp]", e);
    return fail(-32603, "Erro interno: " + e.message);
  }
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 1_000_000) req.destroy(); });
    req.on("end", () => {
      if (!data) return resolve(null);
      try { resolve(JSON.parse(data)); } catch (e) { reject(new Error("JSON inválido")); }
    });
    req.on("error", reject);
  });
}

module.exports = async (req, res) => {
  withHelpers(res);
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version");
  if (req.method === "OPTIONS") return res.status(200).end();

  // GET: descrição humana do endpoint (não é parte do protocolo MCP).
  if (req.method === "GET") {
    return res.status(200).json({
      servidor: "pontus-mcp",
      versao: SERVER_INFO.version,
      protocolo: "MCP Streamable HTTP (JSON-RPC 2.0)",
      endpoint: "/api/mcp (POST)",
      ferramentas: ferramentas().map((t) => t.name),
      comoConectar: {
        chatgpt: "ChatGPT → Configurações → Conectores/Aplicativos → Modo Desenvolvedor → criar conector com a URL deste endpoint.",
        claude: "Claude → Configurações → Conectores → Adicionar conector personalizado → colar a URL deste endpoint.",
      },
      aviso: "Não há app publicado no diretório do ChatGPT. A conexão é feita pelo usuário no modo Desenvolvedor / conector personalizado.",
    });
  }

  if (req.method !== "POST") return res.status(405).json({ error: "Use POST com JSON-RPC 2.0" });

  let body;
  try {
    body = await lerCorpo(req);
  } catch (e) {
    return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: " + e.message } });
  }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(handleRpc))).filter(Boolean);
    return res.status(200).json(out);
  }
  const out = await handleRpc(body);
  if (!out) return res.status(202).end(); // notificação
  return res.status(200).json(out);
};
