// Assistentes de IA conectados à empresa (uma conexão por autorização OAuth)
// e o alcance do que eles podem ver e fazer.
const db = require("./db");
const { ErroHttp } = require("./http");
const atividade = require("./atividade");
const v = require("./validar");

async function listar(empresaId) {
  const rows = await db.query(
    `SELECT c.id, c.cliente_nome, c.cliente_telefone, c.criado_em, c.ultimo_uso, cl.client_name,
            (SELECT max(t.expira_em) FROM oauth_tokens t WHERE t.conexao_id = c.id AND t.tipo = 'refresh' AND NOT t.revogado) AS expira
       FROM conexoes c JOIN oauth_clientes cl ON cl.client_id = c.client_id
      WHERE c.empresa_id = $1 AND NOT c.revogada
      ORDER BY c.ultimo_uso DESC`,
    [empresaId]
  );
  return rows
    .filter((r) => r.expira && new Date(r.expira) > new Date())
    .map((r) => ({
      id: r.id, assistente: r.client_name, clienteNome: r.cliente_nome, clienteTelefone: v.formatarTelefone(r.cliente_telefone),
      conectadoEm: r.criado_em, ultimoUso: r.ultimo_uso, expiraEm: r.expira,
    }));
}

async function desconectar(empresaId, id) {
  return db.tx(async (q) => {
    const [c] = await q(
      `SELECT c.*, cl.client_name FROM conexoes c JOIN oauth_clientes cl ON cl.client_id = c.client_id
        WHERE c.id = $1 AND c.empresa_id = $2 AND NOT c.revogada FOR UPDATE`, [Number(id), empresaId]);
    if (!c) throw new ErroHttp(404, "Conexão não encontrada ou já desconectada.");
    await q("UPDATE conexoes SET revogada = true, revogada_em = now() WHERE id = $1", [c.id]);
    await q("UPDATE oauth_tokens SET revogado = true WHERE conexao_id = $1", [c.id]);
    await atividade.registrar(empresaId, { acao: `desconectou o ${c.client_name}${c.cliente_nome ? " de " + c.cliente_nome : ""}`, detalhe: "Esse assistente deixou de ver o catálogo e de fazer pedidos.", categoria: "conexoes" }, q);
    return { ok: true };
  });
}

const PERMISSOES = {
  permitePedidos: ["permite_pedidos", "iniciar pedidos pelo chat"],
  mostrarSemEstoque: ["mostrar_sem_estoque", "mostrar produtos sem estoque"],
  mostrarDadosLoja: ["mostrar_dados_loja", "mostrar os dados da loja"],
};

function permissoesDe(e) {
  return { permitePedidos: e.permite_pedidos, mostrarSemEstoque: e.mostrar_sem_estoque, mostrarDadosLoja: e.mostrar_dados_loja };
}

async function salvarPermissoes(empresaId, body) {
  const e = await db.one("SELECT * FROM empresas WHERE id = $1", [empresaId]);
  for (const [k, [col, rot]] of Object.entries(PERMISSOES)) {
    if (typeof body[k] !== "boolean" || body[k] === e[col]) continue;
    await db.query(`UPDATE empresas SET ${col} = $2 WHERE id = $1`, [empresaId, body[k]]);
    await atividade.registrar(empresaId, { acao: `${body[k] ? "permitiu" : "bloqueou"} os assistentes de ${rot}`, detalhe: "Vale na hora para todos os assistentes conectados.", categoria: "conexoes" });
  }
  return permissoesDe(await db.one("SELECT * FROM empresas WHERE id = $1", [empresaId]));
}

module.exports = { listar, desconectar, salvarPermissoes, permissoesDe };
