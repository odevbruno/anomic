// API de pedidos do Pontus — registra o pedido no servidor e baixa o estoque.
// POST /api/orders {itens:[{id, qtd}]} -> pedido confirmado (pagamento Pix é
// SIMULADO — não há integração real de Pix; o pedido é registrado como
// "aguardando pagamento", e o lojista confirma no WhatsApp).
// GET /api/orders -> lista de pedidos registrados.
const store = require("../lib/store");
const { withHelpers } = require("../lib/http");

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 500_000) req.destroy(); });
    req.on("end", () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch (e) { reject(new Error("JSON inválido")); }
    });
    req.on("error", reject);
  });
}

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

module.exports = async (req, res) => {
  withHelpers(res);
  cors(res);
  if (req.method === "OPTIONS") return res.status(200).end();
  try {
    const estado = await store.carregar();
    if (req.method === "GET") {
      return res.status(200).json({ loja: estado.loja.nome, pedidos: estado.pedidos });
    }
    if (req.method === "POST") {
      const body = await lerCorpo(req);
      if (!Array.isArray(body.itens) || !body.itens.length) {
        return res.status(400).json({ error: "Informe itens: [{id, qtd}]." });
      }
      const linhas = [];
      let total = 0;
      const problemas = [];
      for (const item of body.itens) {
        const p = estado.catalogo.find((x) => x.id === String(item.id).toUpperCase());
        if (!p) { problemas.push(`Produto não encontrado: ${item.id}`); continue; }
        const qtd = Math.max(1, parseInt(item.qtd, 10) || 1);
        if (p.estoque < qtd) problemas.push(`${p.nome}: só ${p.estoque} un. em estoque (pedido: ${qtd})`);
        const qtdOk = Math.min(qtd, p.estoque);
        if (qtdOk <= 0) continue;
        linhas.push({ id: p.id, nome: p.nome, qtd: qtdOk, preco: p.preco, subtotal: p.preco * qtdOk });
        total += p.preco * qtdOk;
      }
      if (!linhas.length) return res.status(400).json({ error: "Nenhum item válido para o pedido.", problemas });
      const numero = 1000 + estado.pedidos.length + Math.floor(Math.random() * 900);
      const pedido = {
        numero,
        itens: linhas,
        total,
        status: "aguardando-pagamento",
        pagamento: "Pix (SIMULADO — demonstração, sem cobrança real)",
        criadoEm: new Date().toISOString(),
        problemas,
      };
      // Baixa real do estoque no servidor.
      for (const l of linhas) {
        const p = estado.catalogo.find((x) => x.id === l.id);
        p.estoque = Math.max(0, p.estoque - l.qtd);
      }
      estado.pedidos.push(pedido);
      await store.salvar(estado);
      return res.status(201).json({ pedido, catalogo: estado.catalogo });
    }
    return res.status(405).json({ error: "Método não suportado" });
  } catch (e) {
    console.error("[pontus/orders-api]", e);
    return res.status(500).json({ error: e.message });
  }
};
