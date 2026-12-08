// Pedidos: criados pelo agente (MCP), registrados com status e montados
// para o WhatsApp da empresa. Sem pagamento nesta etapa.
//
// Regra: o pedido é tudo-ou-nada. Produto inexistente, inativo, quantidade
// inválida ou acima do estoque → nenhum pedido é criado e o motivo volta
// explicado. O estoque NÃO é baixado aqui (a venda só se confirma no WhatsApp).
const db = require("./db");
const { ErroHttp } = require("./http");
const v = require("./validar");
const clientes = require("./clientes");

function origemTexto(canal) {
  return canal === "vitrine" ? "Feito na vitrine da loja" : `Feito pelo assistente de IA (${canal})`;
}

class ErroPedido extends Error {
  constructor(mensagem, problemas) { super(mensagem); this.problemas = problemas || []; }
}

function linkWhatsApp(numero, texto) {
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

function montarMensagem(empresa, p) {
  const soServicos = p.itens.length && p.itens.every((i) => i.servico);
  const estimado = p.itens.some((i) => i.a_partir);
  const linhas = [
    `*${soServicos ? "Pedido de agendamento" : "Novo pedido"} #${p.numero} — ${empresa.nome}*`,
    `${origemTexto(p.canal)} em ${new Date(p.criado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
    "",
    "*Itens*",
    ...p.itens.map((i) => `• ${i.quantidade}x ${i.nome} (cód. ${i.sku}) — ${i.a_partir ? "a partir de " : ""}${v.BRL(i.preco_centavos)} cada = ${v.BRL(i.subtotal_centavos)}`),
    "",
    estimado ? `*Total estimado: a partir de ${v.BRL(p.total_centavos)}* (o valor final é combinado com a loja)` : `*Total: ${v.BRL(p.total_centavos)}*`,
    "",
    "*Cliente*",
    `Nome: ${p.cliente_nome}`,
    `WhatsApp: ${v.formatarTelefone(p.cliente_telefone)}`,
  ];
  if (p.preferencia) linhas.push(`Dia e horário que prefere: ${p.preferencia}`);
  if (p.observacao) linhas.push(`Observação: ${p.observacao}`);
  linhas.push("", soServicos ? "Confirmação do horário e pagamento: combinar por aqui." : "Pagamento e entrega: combinar por aqui.");
  return linhas.join("\n");
}

function publico(empresa, row) {
  return {
    numero: row.numero,
    status: row.status,
    cliente: { nome: row.cliente_nome, telefone: row.cliente_telefone, telefoneFormatado: v.formatarTelefone(row.cliente_telefone) },
    observacao: row.observacao,
    preferencia: row.preferencia || "",
    itens: row.itens.map((i) => ({ ...i, preco: i.preco_centavos / 100, subtotal: i.subtotal_centavos / 100 })),
    total: row.total_centavos / 100,
    totalCentavos: row.total_centavos,
    totalFormatado: v.BRL(row.total_centavos),
    canal: row.canal,
    criadoEm: row.criado_em,
    canceladoEm: row.cancelado_em,
    mensagem: row.mensagem,
    // Link para o CLIENTE enviar o pedido montado ao WhatsApp da empresa.
    whatsappEmpresa: linkWhatsApp(empresa.whatsapp_numero, row.mensagem),
    // Link para a EMPRESA chamar o cliente com o resumo do pedido.
    whatsappCliente: linkWhatsApp(row.cliente_telefone, `Olá, ${row.cliente_nome}! Recebemos seu pedido #${row.numero} na ${empresa.nome}:\n\n` + row.mensagem.split("\n").slice(3).join("\n")),
  };
}

function lerEntrada({ itens, cliente, observacao, preferencia }) {
  const problemas = [];
  if (!Array.isArray(itens) || !itens.length) throw new ErroPedido("Informe pelo menos um item: [{codigo, quantidade}].");
  if (itens.length > 50) throw new ErroPedido("Pedido com itens demais (máx. 50 linhas).");
  const pedidos = new Map();
  itens.forEach((it, i) => {
    const codigo = String(it?.codigo ?? it?.sku ?? it?.id ?? "").trim().toUpperCase();
    const qtd = it?.quantidade ?? it?.qtd;
    if (!codigo) { problemas.push(`Item ${i + 1}: informe o código do produto (use buscar_produtos para achar o código).`); return; }
    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 999) { problemas.push(`Item ${i + 1} (${codigo}): quantidade deve ser um número inteiro entre 1 e 999.`); return; }
    pedidos.set(codigo, (pedidos.get(codigo) || 0) + qtd);
  });
  let nome = "", tel = "";
  try { nome = v.textoObrigatorio(cliente?.nome, "nome do cliente", 120); } catch (e) { problemas.push("Informe o nome do cliente."); }
  try { tel = v.telefone(cliente?.telefone, "WhatsApp do cliente"); } catch (e) { problemas.push("Informe o WhatsApp do cliente com DDD (ex.: 71 98888-7777)."); }
  let obs = "";
  try { obs = v.textoOpcional(observacao, "observação", 500); } catch (e) { problemas.push(e.message); }
  let pref = "";
  try { pref = v.textoOpcional(preferencia, "dia e horário", 120); } catch (e) { problemas.push(e.message); }
  if (problemas.length) throw new ErroPedido("O pedido não foi criado. Corrija: " + problemas.join(" "), problemas);
  return { pedidos, nome, tel, obs, pref, aceita: cliente?.aceitaNovidades === true || cliente?.aceita_novidades === true };
}

async function criar(empresa, entrada, canal = "mcp", { conexaoId = null } = {}) {
  const { pedidos, nome, tel, obs, pref, aceita } = lerEntrada(entrada || {});
  return db.tx(async (q) => {
    const codigos = [...pedidos.keys()];
    const rows = await q("SELECT * FROM produtos WHERE empresa_id = $1 AND sku = ANY($2::text[])", [empresa.id, codigos]);
    const porSku = new Map(rows.map((r) => [r.sku, r]));
    const problemas = [];
    const itens = [];
    for (const [codigo, qtd] of pedidos) {
      const p = porSku.get(codigo);
      if (!p || !p.ativo) { problemas.push(`Produto ${codigo} não existe no catálogo da ${empresa.nome}.`); continue; }
      if (p.tipo !== "servico" && p.estoque < qtd) {
        problemas.push(p.estoque === 0 ? `${p.nome} (${codigo}) está sem estoque.` : `${p.nome} (${codigo}): só há ${p.estoque} un. em estoque (pedido: ${qtd}).`);
        continue;
      }
      itens.push({ sku: p.sku, nome: p.nome, quantidade: qtd, preco_centavos: p.preco_centavos, subtotal_centavos: p.preco_centavos * qtd, ...(p.tipo === "servico" ? { servico: true } : {}), ...(p.preco_a_partir ? { a_partir: true } : {}) });
    }
    if (problemas.length) throw new ErroPedido("O pedido não foi criado. " + problemas.join(" "), problemas);
    const total = itens.reduce((s, i) => s + i.subtotal_centavos, 0);
    const [{ ultimo_pedido: numero }] = await q("UPDATE empresas SET ultimo_pedido = ultimo_pedido + 1 WHERE id = $1 RETURNING ultimo_pedido", [empresa.id]);
    const base = { numero, canal, itens, total_centavos: total, cliente_nome: nome, cliente_telefone: tel, observacao: obs, preferencia: pref, criado_em: new Date() };
    const mensagem = montarMensagem(empresa, base);
    const [row] = await q(
      `INSERT INTO pedidos (empresa_id, numero, status, cliente_nome, cliente_telefone, observacao, itens, total_centavos, canal, mensagem, criado_em, conexao_id, preferencia)
       VALUES ($1,$2,'criado',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [empresa.id, numero, nome, tel, obs, JSON.stringify(itens), total, canal, mensagem, base.criado_em, conexaoId, pref]
    );
    await clientes.registrar(q, empresa.id, { nome, telefone: tel, aceitaNovidades: aceita, origem: canal === "vitrine" ? "vitrine" : "assistente" });
    return { ...publico(empresa, row), clienteAceitaNovidades: aceita };
  });
}

async function listar(empresaId) {
  const e = await db.one("SELECT * FROM empresas WHERE id = $1", [empresaId]);
  const rows = await db.query("SELECT * FROM pedidos WHERE empresa_id = $1 ORDER BY criado_em DESC LIMIT 200", [empresaId]);
  return rows.map((r) => publico(e, r));
}

async function cancelar(empresaId, numero) {
  const e = await db.one("SELECT * FROM empresas WHERE id = $1", [empresaId]);
  const row = await db.one("SELECT * FROM pedidos WHERE empresa_id = $1 AND numero = $2", [empresaId, numero]);
  if (!row) throw new ErroHttp(404, `Pedido #${numero} não encontrado.`);
  if (row.status === "cancelado") return publico(e, row);
  const novo = await db.one("UPDATE pedidos SET status = 'cancelado', cancelado_em = now() WHERE id = $1 RETURNING *", [row.id]);
  await require("./atividade").registrar(empresaId, { acao: `cancelou o pedido ${numero}`, detalhe: `${row.cliente_nome} · ${v.BRL(row.total_centavos)}`, categoria: "pedidos" });
  return publico(e, novo);
}

// Pedidos feitos pela mesma conexão de assistente (o próprio cliente), para repetir.
async function daConexao(empresaId, conexaoId, limite = 5) {
  if (!conexaoId) return [];
  const rows = await db.query("SELECT * FROM pedidos WHERE empresa_id = $1 AND conexao_id = $2 ORDER BY criado_em DESC LIMIT $3", [empresaId, conexaoId, limite]);
  return rows.map((r) => ({ numero: r.numero, status: r.status, criadoEm: r.criado_em, itens: r.itens.map((i) => ({ codigo: i.sku, nome: i.nome, quantidade: i.quantidade, precoNaEpoca: i.preco_centavos / 100 })), totalNaEpoca: v.BRL(r.total_centavos) }));
}

// Limite simples contra abuso na vitrine (página pública).
async function contarRecentes(empresaId, { telefone, minutos }) {
  const params = [empresaId, `${Number(minutos)} minutes`];
  let filtro = "";
  if (telefone) { params.push(telefone); filtro = "AND cliente_telefone = $3"; }
  const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM pedidos WHERE empresa_id = $1 AND canal = 'vitrine' AND criado_em > now() - $2::interval ${filtro}`, params);
  return n;
}

module.exports = { criar, listar, cancelar, montarMensagem, daConexao, contarRecentes, ErroPedido };
