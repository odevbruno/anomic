// Pedidos: criados pelo agente (MCP), registrados com status e montados
// para o WhatsApp da empresa. Sem pagamento nesta etapa.
//
// Regra: o pedido é tudo-ou-nada. Produto inexistente, inativo, quantidade
// inválida ou acima do estoque → nenhum pedido é criado e o motivo volta
// explicado. O estoque NÃO é baixado aqui (a venda só se confirma no WhatsApp).
const db = require("./db");
const { ErroHttp } = require("./http");
const v = require("./validar");

class ErroPedido extends Error {
  constructor(mensagem, problemas) { super(mensagem); this.problemas = problemas || []; }
}

function linkWhatsApp(numero, texto) {
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

function montarMensagem(empresa, p) {
  const linhas = [
    `*Novo pedido #${p.numero} — ${empresa.nome}*`,
    `Feito pelo assistente de IA (${p.canal}) em ${new Date(p.criado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
    "",
    "*Itens*",
    ...p.itens.map((i) => `• ${i.quantidade}x ${i.nome} (cód. ${i.sku}) — ${v.BRL(i.preco_centavos)} cada = ${v.BRL(i.subtotal_centavos)}`),
    "",
    `*Total: ${v.BRL(p.total_centavos)}*`,
    "",
    "*Cliente*",
    `Nome: ${p.cliente_nome}`,
    `WhatsApp: ${v.formatarTelefone(p.cliente_telefone)}`,
  ];
  if (p.observacao) linhas.push(`Observação: ${p.observacao}`);
  linhas.push("", "Pagamento e entrega: combinar por aqui.");
  return linhas.join("\n");
}

function publico(empresa, row) {
  return {
    numero: row.numero,
    status: row.status,
    cliente: { nome: row.cliente_nome, telefone: row.cliente_telefone, telefoneFormatado: v.formatarTelefone(row.cliente_telefone) },
    observacao: row.observacao,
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

function lerEntrada({ itens, cliente, observacao }) {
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
  if (problemas.length) throw new ErroPedido("O pedido não foi criado. Corrija: " + problemas.join(" "), problemas);
  return { pedidos, nome, tel, obs };
}

async function criar(empresa, entrada, canal = "mcp") {
  const { pedidos, nome, tel, obs } = lerEntrada(entrada || {});
  return db.tx(async (q) => {
    const codigos = [...pedidos.keys()];
    const rows = await q("SELECT * FROM produtos WHERE empresa_id = $1 AND sku = ANY($2::text[])", [empresa.id, codigos]);
    const porSku = new Map(rows.map((r) => [r.sku, r]));
    const problemas = [];
    const itens = [];
    for (const [codigo, qtd] of pedidos) {
      const p = porSku.get(codigo);
      if (!p || !p.ativo) { problemas.push(`Produto ${codigo} não existe no catálogo da ${empresa.nome}.`); continue; }
      if (p.estoque < qtd) {
        problemas.push(p.estoque === 0 ? `${p.nome} (${codigo}) está sem estoque.` : `${p.nome} (${codigo}): só há ${p.estoque} un. em estoque (pedido: ${qtd}).`);
        continue;
      }
      itens.push({ sku: p.sku, nome: p.nome, quantidade: qtd, preco_centavos: p.preco_centavos, subtotal_centavos: p.preco_centavos * qtd });
    }
    if (problemas.length) throw new ErroPedido("O pedido não foi criado. " + problemas.join(" "), problemas);
    const total = itens.reduce((s, i) => s + i.subtotal_centavos, 0);
    const [{ ultimo_pedido: numero }] = await q("UPDATE empresas SET ultimo_pedido = ultimo_pedido + 1 WHERE id = $1 RETURNING ultimo_pedido", [empresa.id]);
    const base = { numero, canal, itens, total_centavos: total, cliente_nome: nome, cliente_telefone: tel, observacao: obs, criado_em: new Date() };
    const mensagem = montarMensagem(empresa, base);
    const [row] = await q(
      `INSERT INTO pedidos (empresa_id, numero, status, cliente_nome, cliente_telefone, observacao, itens, total_centavos, canal, mensagem, criado_em)
       VALUES ($1,$2,'criado',$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [empresa.id, numero, nome, tel, obs, JSON.stringify(itens), total, canal, mensagem, base.criado_em]
    );
    return publico(empresa, row);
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

module.exports = { criar, listar, cancelar, montarMensagem, ErroPedido };
