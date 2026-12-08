// Registro de atividade: quem fez o quê e quando, e o que está previsto.
// Tudo o que age em nome da empresa (assistente, sistema, rotina automática)
// deixa rastro aqui.
const db = require("./db");

const CATEGORIAS = ["pedidos", "catalogo", "conexoes", "empresa", "clientes"];

// q opcional: dentro de uma transação, passe a função de query dela.
async function registrar(empresaId, { ator_tipo = "voce", ator_nome = "", acao, detalhe = "", categoria = "catalogo" }, q = db.query) {
  await q(
    "INSERT INTO atividades (empresa_id, ator_tipo, ator_nome, acao, detalhe, categoria) VALUES ($1,$2,$3,$4,$5,$6)",
    [empresaId, ator_tipo, String(ator_nome).slice(0, 120), String(acao).slice(0, 300), String(detalhe).slice(0, 600), categoria]
  );
}

async function listar(empresaId, { categoria, limite = 200 } = {}) {
  const params = [empresaId];
  let filtro = "";
  if (categoria && CATEGORIAS.includes(categoria)) { params.push(categoria); filtro = "AND categoria = $2"; }
  const rows = await db.query(
    `SELECT id, criado_em, ator_tipo, ator_nome, acao, detalhe, categoria FROM atividades
      WHERE empresa_id = $1 ${filtro} ORDER BY criado_em DESC, id DESC LIMIT ${Math.min(Number(limite) || 200, 500)}`,
    params
  );
  return rows.map((r) => ({ id: r.id, criadoEm: r.criado_em, atorTipo: r.ator_tipo, atorNome: r.ator_nome, acao: r.acao, detalhe: r.detalhe, categoria: r.categoria }));
}

// Próxima execução da sincronização automática (Vercel Cron às 09:00 UTC = 06:00 em Salvador).
function proximaSincronizacao(agora = new Date()) {
  const p = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate(), 9, 0, 0));
  if (p <= agora) p.setUTCDate(p.getUTCDate() + 1);
  return p;
}

// O que está previsto para acontecer na conta.
async function previsto(empresaId) {
  const itens = [];
  const integ = await db.one("SELECT nome_sistema, sync_automatico, pular_proxima FROM integracoes WHERE empresa_id = $1", [empresaId]);
  if (integ && integ.sync_automatico) {
    itens.push({
      tipo: "sincronizacao",
      quando: proximaSincronizacao().toISOString(),
      titulo: `Sincronização automática${integ.nome_sistema ? " com o " + integ.nome_sistema : ""}`,
      detalhe: integ.pular_proxima ? "Esta vai ser pulada. A seguinte acontece normalmente." : "Se um preço mudar ou um produto sair, você aprova antes.",
      pulada: !!integ.pular_proxima,
    });
  }
  const expirando = await db.query(
    `SELECT c.id, c.cliente_nome, cl.client_name, max(t.expira_em) AS expira
       FROM conexoes c JOIN oauth_clientes cl ON cl.client_id = c.client_id
       JOIN oauth_tokens t ON t.conexao_id = c.id AND t.tipo = 'refresh' AND NOT t.revogado
      WHERE c.empresa_id = $1 AND NOT c.revogada
      GROUP BY c.id, c.cliente_nome, cl.client_name
     HAVING max(t.expira_em) < now() + interval '7 days'`,
    [empresaId]
  );
  for (const c of expirando) {
    itens.push({ tipo: "conexao", conexaoId: c.id, quando: new Date(c.expira).toISOString(), titulo: `Acesso do ${c.client_name}${c.cliente_nome ? " de " + c.cliente_nome : ""} expira`, detalhe: "Se não for usado de novo até lá." });
  }
  return itens.sort((a, b) => a.quando.localeCompare(b.quando));
}

module.exports = { registrar, listar, previsto, proximaSincronizacao };
