// API de estado do Pontus — GET lê, POST salva (loja + catálogo).
// GET /api/store  -> {loja, catalogo, pedidos, versao, atualizadoEm, fonte}
// POST /api/store {loja, catalogo} -> estado salvo
// POST /api/store {acao:"reset"}    -> restaura a demonstração (TecnoPonto)
const store = require("../lib/store");
const { withHelpers } = require("../lib/http");

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 2_000_000) req.destroy(); });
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
    if (req.method === "GET") {
      const estado = await store.carregar();
      const pub = store.publico(estado);
      pub.fonte = store.fonte();
      return res.status(200).json(pub);
    }
    if (req.method === "POST") {
      const body = await lerCorpo(req);
      if (body && body.acao === "reset") {
        const novo = store.defaultState();
        await store.salvar(novo);
        const pub = store.publico(novo);
        pub.fonte = store.fonte();
        return res.status(200).json(pub);
      }
      const atual = await store.carregar();
      const novo = {
        loja: body.loja && typeof body.loja === "object" ? { ...atual.loja, ...body.loja } : atual.loja,
        catalogo: Array.isArray(body.catalogo) ? body.catalogo : atual.catalogo,
        pedidos: atual.pedidos,
        versao: atual.versao,
      };
      const salvo = await store.salvar(novo);
      const pub = store.publico(salvo);
      pub.fonte = store.fonte();
      return res.status(200).json(pub);
    }
    return res.status(405).json({ error: "Método não suportado" });
  } catch (e) {
    console.error("[pontus/store-api]", e);
    return res.status(500).json({ error: e.message });
  }
};
