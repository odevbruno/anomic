// GET /api/health — checagem rápida do v1.
const store = require("../lib/store");
const { withHelpers } = require("../lib/http");

module.exports = async (req, res) => {
  withHelpers(res);
  res.setHeader("Access-Control-Allow-Origin", "*");
  try {
    const estado = await store.carregar();
    return res.status(200).json({
      ok: true,
      produto: "pontus",
      versao: "1.0.0",
      fonte: store.fonte(),
      loja: estado.loja.nome,
      produtos: estado.catalogo.length,
      pedidos: estado.pedidos.length,
      mcp: "/api/mcp",
      atualizadoEm: estado.atualizadoEm,
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
};
