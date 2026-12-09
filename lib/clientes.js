// Clientes: quem já comprou da empresa (nome e WhatsApp vêm de cada pedido).
//
// Regra do aceite de novidades (LGPD): só o próprio cliente aceita, no momento
// do pedido (caixa na loja online ou resposta ao assistente). A empresa pode
// parar de enviar (quando o cliente pede), mas não pode marcar aceite por ele.
const db = require("./db");
const { ErroHttp } = require("./http");
const atividade = require("./atividade");
const csv = require("./csv");
const v = require("./validar");

// Chamado dentro da transação do pedido.
async function registrar(q, empresaId, { nome, telefone, aceitaNovidades, origem }) {
  const [c] = await q(
    `INSERT INTO clientes (empresa_id, telefone, nome) VALUES ($1,$2,$3)
     ON CONFLICT (empresa_id, telefone) DO UPDATE SET nome = EXCLUDED.nome, atualizado_em = now()
     RETURNING *`,
    [empresaId, telefone, nome]
  );
  if (aceitaNovidades === true && !c.aceita_novidades) {
    await q("UPDATE clientes SET aceita_novidades = true, aceite_em = now(), aceite_origem = $2, revogado_em = NULL WHERE id = $1", [c.id, origem]);
  }
  return c;
}

function publico(r) {
  const pedidos = Number(r.pedidos || 0);
  const total = Number(r.total_centavos || 0);
  return {
    id: r.id,
    nome: r.nome,
    telefone: r.telefone,
    telefoneFormatado: v.formatarTelefone(r.telefone),
    aceitaNovidades: r.aceita_novidades,
    aceiteEm: r.aceite_em,
    aceiteOrigem: r.aceite_origem,
    revogadoEm: r.revogado_em,
    pedidos,
    totalCentavos: total,
    totalFormatado: v.BRL(total),
    ticketMedioCentavos: pedidos ? Math.round(total / pedidos) : 0,
    primeiroPedido: r.primeiro_pedido,
    ultimoPedido: r.ultimo_pedido,
  };
}

async function listar(empresaId) {
  const rows = await db.query(
    `SELECT c.*,
            count(p.id) FILTER (WHERE p.status <> 'cancelado') AS pedidos,
            coalesce(sum(p.total_centavos) FILTER (WHERE p.status <> 'cancelado'), 0) AS total_centavos,
            min(p.criado_em) AS primeiro_pedido,
            max(p.criado_em) AS ultimo_pedido
       FROM clientes c
       LEFT JOIN pedidos p ON p.empresa_id = c.empresa_id AND p.cliente_telefone = c.telefone
      WHERE c.empresa_id = $1
      GROUP BY c.id
      ORDER BY max(p.criado_em) DESC NULLS LAST, c.nome`,
    [empresaId]
  );
  const lista = rows.map(publico);
  return {
    clientes: lista,
    resumo: {
      total: lista.length,
      aceitam: lista.filter((c) => c.aceitaNovidades).length,
      voltaram: lista.filter((c) => c.pedidos > 1).length,
      ticketMedioCentavos: (() => {
        const p = lista.reduce((s, c) => s + c.pedidos, 0);
        return p ? Math.round(lista.reduce((s, c) => s + c.totalCentavos, 0) / p) : 0;
      })(),
    },
  };
}

// A empresa só pode desligar (quando o cliente pede para parar).
async function pararNovidades(empresaId, id) {
  const c = await db.one("SELECT * FROM clientes WHERE id = $1 AND empresa_id = $2", [Number(id), empresaId]);
  if (!c) throw new ErroHttp(404, "Cliente não encontrado.");
  if (!c.aceita_novidades) return { ok: true };
  await db.query("UPDATE clientes SET aceita_novidades = false, revogado_em = now(), atualizado_em = now() WHERE id = $1", [c.id]);
  await atividade.registrar(empresaId, { acao: `parou de enviar novidades para ${c.nome}`, detalhe: v.formatarTelefone(c.telefone), categoria: "clientes" });
  return { ok: true };
}

async function exportarCsv(empresaId) {
  const { clientes } = await listar(empresaId);
  const fmt = (d) => (d ? new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");
  return csv.escrever(
    ["nome", "whatsapp", "pedidos", "total", "primeiro_pedido", "ultimo_pedido", "aceita_novidades", "aceite_em"],
    clientes.map((c) => [c.nome, c.telefoneFormatado, c.pedidos, (c.totalCentavos / 100).toFixed(2).replace(".", ","), fmt(c.primeiroPedido), fmt(c.ultimoPedido), c.aceitaNovidades ? "sim" : "não", fmt(c.aceiteEm)])
  );
}

module.exports = { registrar, listar, pararNovidades, exportarCsv };
