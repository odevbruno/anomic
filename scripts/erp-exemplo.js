// "Gestor Fácil" — API FICTÍCIA de um sistema de gestão (ERP), só para testar
// a integração da Vitrine. Simula um fornecedor com documentação própria:
//
//   GET /v2/produtos?pagina=N        (3 produtos por página)
//   Header: X-API-Key: chave-exemplo-123
//   Resposta: { "retorno": { "produtos": [ { "codigo", "descricao", "preco_venda",
//               "saldo": { "disponivel" }, "grupo", "detalhes" } ] }, "pagina": N }
//
//   GET /v2/produtos-com-erro        (mesma estrutura, com um item inválido)
//   POST /admin/alterar               (só para testes: muda preço/estoque/remove)
//
// Uso: npm run erp-exemplo   (porta 5180)
const http = require("http");

const CHAVE = "chave-exemplo-123";

function estadoInicial() {
  return [
    { codigo: "AUR-001", descricao: "Jogo de panelas antiaderente 5 peças", preco_venda: "349,90", saldo: { disponivel: 6 }, grupo: "Cozinha", detalhes: "Alumínio com revestimento antiaderente, cabos baquelite." },
    { codigo: "AUR-002", descricao: "Garrafa térmica inox 1L", preco_venda: "89,90", saldo: { disponivel: 15 }, grupo: "Cozinha", detalhes: "Mantém quente por 12h e gelado por 24h." },
    { codigo: "AUR-003", descricao: "Jogo de toalhas de banho (4 peças)", preco_venda: "159,00", saldo: { disponivel: 9 }, grupo: "Cama, mesa e banho", detalhes: "100% algodão, 450 g/m²." },
    { codigo: "AUR-004", descricao: "Organizador de gaveta (kit 6)", preco_venda: "39,90", saldo: { disponivel: 30 }, grupo: "Organização", detalhes: "Plástico resistente, encaixáveis." },
    { codigo: "AUR-005", descricao: "Luminária de mesa LED", preco_venda: "119,90", saldo: { disponivel: 0 }, grupo: "Iluminação", detalhes: "3 temperaturas de cor, USB." },
  ];
}

function criarErp() {
  let produtos = estadoInicial();
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const json = (status, obj) => { res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(obj)); };
    if (req.method === "POST" && u.pathname === "/admin/alterar") {
      let b = "";
      req.on("data", (c) => { b += c; });
      req.on("end", () => {
        const { codigo, preco_venda, disponivel, remover, reset } = JSON.parse(b || "{}");
        if (reset) produtos = estadoInicial();
        if (remover) produtos = produtos.filter((p) => p.codigo !== remover);
        const p = produtos.find((x) => x.codigo === codigo);
        if (p && preco_venda !== undefined) p.preco_venda = preco_venda;
        if (p && disponivel !== undefined) p.saldo.disponivel = disponivel;
        json(200, { ok: true });
      });
      return;
    }
    if (req.method !== "GET") return json(405, { erro: "método não permitido" });
    if (req.headers["x-api-key"] !== CHAVE) return json(401, { erro: "chave de API inválida" });
    if (u.pathname === "/v2/produtos") {
      const pagina = Math.max(1, parseInt(u.searchParams.get("pagina") || "1", 10));
      const fatia = produtos.slice((pagina - 1) * 3, pagina * 3);
      return json(200, { retorno: { produtos: fatia }, pagina });
    }
    if (u.pathname === "/v2/produtos-com-erro") {
      const lista = produtos.map((p) => ({ ...p }));
      lista[1] = { ...lista[1], preco_venda: "" };
      lista[3] = { ...lista[3], saldo: { disponivel: 2.5 } };
      return json(200, { retorno: { produtos: (u.searchParams.get("pagina") || "1") === "1" ? lista : [] } });
    }
    return json(404, { erro: "rota não encontrada" });
  });
  return srv;
}

if (require.main === module) {
  const PORT = process.env.PORT || 5180;
  criarErp().listen(PORT, () => {
    console.log(`API fictícia "Gestor Fácil" em http://localhost:${PORT}`);
    console.log(`  GET /v2/produtos?pagina=1   header X-API-Key: ${CHAVE}`);
  });
}

module.exports = { criarErp, CHAVE };
