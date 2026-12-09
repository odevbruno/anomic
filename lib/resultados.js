// Resultados da empresa: como foi o período (pedidos, clientes novos e que
// voltaram), o que mais saiu e o que os clientes procuraram e não acharam.
//
// "Procuras" registra cada busca feita pelo assistente (buscar_produtos) ou
// na loja online, com quantos produtos ela achou. Busca repetida do mesmo termo,
// no mesmo canal, em menos de 2 minutos conta uma vez só.
const db = require("./db");
const { ErroHttp } = require("./http");
const produtos = require("./produtos");
const v = require("./validar");

const MAX_TERMO = 80;

function limparTermo(t) {
  return String(t || "").replace(/\s+/g, " ").trim().slice(0, MAX_TERMO);
}

async function registrarProcura(empresaId, termo, encontrados, canal = "assistente") {
  const t = limparTermo(termo);
  const norm = produtos.normalizar(t);
  if (norm.replace(/[^a-z0-9]/g, "").length < 2) return;
  const repetida = await db.one(
    "SELECT 1 AS x FROM procuras WHERE empresa_id = $1 AND termo_norm = $2 AND canal = $3 AND criado_em > now() - interval '2 minutes' LIMIT 1",
    [empresaId, norm, canal]
  );
  if (repetida) return;
  await db.query("INSERT INTO procuras (empresa_id, termo, termo_norm, encontrados, canal) VALUES ($1,$2,$3,$4,$5)", [empresaId, t, norm, Math.max(0, Number(encontrados) || 0), canal]);
}

// Esconde um termo da lista "não acharam" (ex.: a loja não trabalha com isso).
// Se alguém procurar de novo depois, ele volta a aparecer.
async function ocultarProcura(empresaId, termo) {
  const norm = produtos.normalizar(limparTermo(termo));
  if (!norm) throw new ErroHttp(400, "Informe o termo.");
  await db.query("UPDATE procuras SET oculta = true WHERE empresa_id = $1 AND termo_norm = $2", [empresaId, norm]);
  return { ok: true };
}

function variacao(atual, anterior) {
  if (!anterior) return atual ? null : 0;
  return Math.round(((atual - anterior) / anterior) * 100);
}

async function resumo(empresaId, dias = 7) {
  dias = [7, 30].includes(Number(dias)) ? Number(dias) : 7;
  const intervalo = `${dias} days`;
  const empresa = await db.one("SELECT * FROM empresas WHERE id = $1", [empresaId]);

  const pedidosPeriodo = await db.query(
    "SELECT * FROM pedidos WHERE empresa_id = $1 AND criado_em > now() - $2::interval ORDER BY criado_em DESC", [empresaId, intervalo]);
  const [ant] = await db.query(
    `SELECT count(*) FILTER (WHERE status <> 'cancelado')::int AS n, coalesce(sum(total_centavos) FILTER (WHERE status <> 'cancelado'), 0)::int AS valor
       FROM pedidos WHERE empresa_id = $1 AND criado_em > now() - ($2::interval * 2) AND criado_em <= now() - $2::interval`, [empresaId, intervalo]);
  const validos = pedidosPeriodo.filter((p) => p.status !== "cancelado");
  const valor = validos.reduce((s, p) => s + p.total_centavos, 0);

  // Clientes: novo = primeiro pedido no período; voltou = já tinha pedido antes.
  const primeiros = await db.query(
    "SELECT cliente_telefone, min(criado_em) AS primeiro FROM pedidos WHERE empresa_id = $1 AND status <> 'cancelado' GROUP BY cliente_telefone", [empresaId]);
  const primeiroPor = new Map(primeiros.map((r) => [r.cliente_telefone, new Date(r.primeiro)]));
  const inicio = new Date(Date.now() - dias * 86400000);
  const noPeriodo = new Map();
  for (const p of validos) noPeriodo.set(p.cliente_telefone, (noPeriodo.get(p.cliente_telefone) || 0) + 1);
  let novos = 0, voltaram = 0;
  for (const [t, n] of noPeriodo) {
    const novo = primeiroPor.get(t) >= inicio;
    if (novo) novos++;
    if (!novo || n > 1) voltaram++; // já era cliente, ou comprou de novo dentro do período
  }

  // O que mais saiu (por quantidade).
  const porSku = new Map();
  for (const p of validos) for (const i of p.itens) {
    const a = porSku.get(i.sku) || { codigo: i.sku, nome: i.nome, quantidade: 0, valorCentavos: 0 };
    a.quantidade += i.quantidade; a.valorCentavos += i.subtotal_centavos;
    porSku.set(i.sku, a);
  }
  const maisPedidos = [...porSku.values()].sort((a, b) => b.quantidade - a.quantidade || b.valorCentavos - a.valorCentavos).slice(0, 5)
    .map((x) => ({ ...x, valorFormatado: v.BRL(x.valorCentavos) }));

  // Procuras.
  const procuras = await db.query(
    "SELECT termo, termo_norm, encontrados, canal, criado_em, oculta FROM procuras WHERE empresa_id = $1 AND criado_em > now() - $2::interval ORDER BY criado_em DESC", [empresaId, intervalo]);
  const catalogo = await produtos.listar(empresaId);
  const grupos = new Map();
  for (const p of procuras) {
    const g = grupos.get(p.termo_norm) || { termo: p.termo, vezes: 0, semResultado: 0, ultima: p.criado_em, canais: new Set(), oculta: true };
    g.vezes++; if (!p.encontrados) g.semResultado++;
    g.canais.add(p.canal);
    if (!p.oculta) g.oculta = false;
    grupos.set(p.termo_norm, g);
  }
  const lista = [...grupos.values()].map((g) => ({
    termo: g.termo, vezes: g.vezes, semResultado: g.semResultado, ultima: g.ultima, canais: [...g.canais], oculta: g.oculta,
    agoraTem: produtos.filtrarPorTermo(catalogo.filter((p) => p.disponivel), g.termo).length,
  }));
  const naoAcharam = lista.filter((g) => g.semResultado > 0 && !g.oculta && !g.agoraTem)
    .sort((a, b) => b.semResultado - a.semResultado || new Date(b.ultima) - new Date(a.ultima)).slice(0, 20);
  const resolvidas = lista.filter((g) => g.semResultado > 0 && !g.oculta && g.agoraTem).slice(0, 10);
  const maisProcurados = [...lista].sort((a, b) => b.vezes - a.vezes).slice(0, 8);

  const out = {
    dias,
    pedidos: { quantidade: validos.length, anterior: ant.n, variacao: variacao(validos.length, ant.n), cancelados: pedidosPeriodo.length - validos.length },
    valor: { centavos: valor, formatado: v.BRL(valor), anteriorCentavos: ant.valor, variacao: variacao(valor, ant.valor) },
    clientes: { novos, voltaram },
    canais: { assistente: validos.filter((p) => p.canal !== "vitrine").length, vitrine: validos.filter((p) => p.canal === "vitrine").length },
    procuras: { total: procuras.length, semResultado: procuras.filter((p) => !p.encontrados).length },
    maisPedidos, naoAcharam, resolvidas, maisProcurados,
  };
  out.mensagemWhatsApp = mensagem(empresa, out);
  out.linkWhatsApp = empresa.whatsapp_numero ? `https://wa.me/${empresa.whatsapp_numero}?text=${encodeURIComponent(out.mensagemWhatsApp)}` : "";
  return out;
}

function mensagem(empresa, r) {
  const linhas = [
    `*${empresa.nome}: resumo dos últimos ${r.dias} dias (Vitrine)*`,
    "",
    `Pedidos: ${r.pedidos.quantidade}${r.pedidos.variacao != null && r.pedidos.anterior ? ` (${r.pedidos.variacao >= 0 ? "+" : ""}${r.pedidos.variacao}% sobre o período anterior)` : ""}`,
    `Valor em pedidos: ${r.valor.formatado}`,
    `Clientes novos: ${r.clientes.novos} · voltaram a comprar: ${r.clientes.voltaram}`,
  ];
  if (r.maisPedidos.length) linhas.push("", "*Mais pedidos*", ...r.maisPedidos.map((x, i) => `${i + 1}. ${x.nome}: ${x.quantidade} un.`));
  if (r.naoAcharam.length) linhas.push("", "*Procuraram e você não tem*", ...r.naoAcharam.slice(0, 8).map((x) => `• ${x.termo} (${x.semResultado}x)`));
  return linhas.join("\n");
}

module.exports = { registrarProcura, ocultarProcura, resumo, limparTermo };
