// Assinatura da Vitrine: R$ 19,90 por mês, cobrada pela Kiwify.
//
// Regras (decididas pelo dono da Vitrine):
//   - sem teste grátis: empresa nova só vende depois de assinar;
//   - empresas que já existiam ficam como "cortesia" (grátis);
//   - sem pagamento, a loja sai do ar para os clientes (assistente, loja online e
//     link), mas o painel continua abrindo para o dono ver tudo e assinar;
//   - atraso na renovação tem 3 dias de tolerância depois do fim do período.
//
// A cobrança só vale quando KIWIFY_CHECKOUT_URL está configurada. Sem ela
// (máquina local, testes), toda loja fica no ar.
//
// A Kiwify avisa cada pagamento num webhook (POST) com ?signature= igual ao
// HMAC-SHA1 (hex) do corpo cru, usando o token do webhook como chave.
// A empresa é achada pelo código "sck" do link de checkout (o slug), pelo id
// da assinatura (renovações) ou pelo e-mail da compra.
const crypto = require("crypto");
const db = require("./db");
const atividade = require("./atividade");

const PRECO = "R$ 19,90";
const TOLERANCIA_DIAS = 3;
const DIA = 86400000;

const cobrancaLigada = () => !!process.env.KIWIFY_CHECKOUT_URL;

function noAr(e, agora = Date.now()) {
  if (!cobrancaLigada()) return true;
  const st = e.assinatura_status;
  if (st === "cortesia") return true;
  if (!e.assinatura_ate) return false;
  const ate = new Date(e.assinatura_ate).getTime();
  if (st === "ativa" || st === "atrasada") return agora < ate + TOLERANCIA_DIAS * DIA;
  if (st === "cancelada") return agora < ate;
  return false;
}

function linkCheckout(e, email) {
  const base = process.env.KIWIFY_CHECKOUT_URL;
  if (!base) return "";
  const u = new URL(base);
  u.searchParams.set("sck", e.slug);
  if (email) u.searchParams.set("email", email);
  return u.toString();
}

function publica(e, email) {
  const ar = noAr(e);
  const ate = e.assinatura_ate ? new Date(e.assinatura_ate) : null;
  let emTolerancia = false;
  if (ar && ate && (e.assinatura_status === "ativa" || e.assinatura_status === "atrasada") && Date.now() > ate.getTime()) emTolerancia = true;
  return {
    cobrancaLigada: cobrancaLigada(),
    preco: PRECO,
    status: e.assinatura_status,
    ate: ate ? ate.toISOString() : null,
    noAr: ar,
    emTolerancia,
    foraDoArEm: emTolerancia ? new Date(ate.getTime() + TOLERANCIA_DIAS * DIA).toISOString() : null,
    checkoutUrl: linkCheckout(e, email),
  };
}

// ---------- Webhook ----------
function assinaturaValida(corpoCru, assinatura, token) {
  if (!token || !assinatura || !/^[0-9a-f]{40}$/i.test(assinatura)) return false;
  const esperado = crypto.createHmac("sha1", token).update(corpoCru, "utf8").digest("hex");
  return crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(assinatura.toLowerCase()));
}

const data = (s) => { const d = s ? new Date(s) : null; return d && !isNaN(d) ? d : null; };

async function acharEmpresa(c) {
  const sck = c.TrackingParameters?.sck || c.tracking_parameters?.sck;
  if (sck) { const e = await db.one("SELECT * FROM empresas WHERE slug = $1", [String(sck)]); if (e) return e; }
  if (c.subscription_id) { const e = await db.one("SELECT * FROM empresas WHERE kiwify_assinatura_id = $1", [String(c.subscription_id)]); if (e) return e; }
  const email = String(c.Customer?.email || "").trim().toLowerCase();
  if (email) {
    const e = await db.one("SELECT e.* FROM usuarios u JOIN empresas e ON e.id = u.empresa_id WHERE lower(u.email) = $1 LIMIT 1", [email]);
    if (e) return e;
  }
  return null;
}

const fmt = (d) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

// Devolve o que mudar na empresa para cada aviso, ou null se não muda nada.
function decidir(c, agora = new Date()) {
  const ev = c.webhook_event_type;
  const sub = c.Subscription || {};
  const ateSub = data(sub.customer_access?.access_until) || data(sub.next_payment);
  if (ev === "order_approved" || (ev === "subscription_renewed" && c.order_status === "paid")) {
    const ate = ateSub || new Date(agora.getTime() + 31 * DIA);
    return { status: "ativa", ate, acao: ev === "order_approved" ? "assinou a Vitrine" : "renovou a assinatura", detalhe: `${PRECO} · em dia até ${fmt(ate)}` };
  }
  if (ev === "subscription_late") return { status: "atrasada", ate: null, acao: "assinatura com pagamento recusado", detalhe: `A Kiwify vai tentar de novo. A loja fica no ar por ${TOLERANCIA_DIAS} dias depois do vencimento.` };
  if (ev === "order_refunded" || ev === "chargeback") return { status: "cancelada", ate: agora, acao: ev === "chargeback" ? "pagamento contestado no cartão (chargeback)" : "pagamento reembolsado", detalhe: "A loja saiu do ar para os clientes." };
  if (ev === "subscription_canceled") {
    const semAcesso = sub.customer_access && sub.customer_access.has_access === false;
    const ate = semAcesso ? (data(sub.customer_access.access_until) || agora) : (ateSub || agora);
    return { status: "cancelada", ate, acao: "cancelou a assinatura", detalhe: ate > agora ? `A loja fica no ar até ${fmt(ate)}.` : "A loja saiu do ar para os clientes." };
  }
  return null; // pix/boleto gerado, recusada: só registra
}

async function receberWebhook(corpoCru, assinatura) {
  const token = process.env.KIWIFY_WEBHOOK_TOKEN;
  if (!token) return { status: 503, corpo: { error: "Webhook da Kiwify não configurado." } };
  if (!assinaturaValida(corpoCru, assinatura, token)) return { status: 401, corpo: { error: "Assinatura inválida." } };
  let c;
  try { c = JSON.parse(corpoCru); } catch (e) { return { status: 400, corpo: { error: "JSON inválido." } }; }
  const ev = String(c.webhook_event_type || "");
  const chave = `${ev}:${c.order_id || ""}:${c.Subscription?.status || ""}:${c.Subscription?.customer_access?.access_until || ""}`;
  const empresa = await acharEmpresa(c);
  const [novo] = await db.query(
    `INSERT INTO pagamentos_eventos (chave, empresa_id, evento, order_id, order_status, corpo) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (chave) DO NOTHING RETURNING id`,
    [chave, empresa ? empresa.id : null, ev, String(c.order_id || ""), String(c.order_status || ""), corpoCru]
  );
  if (!novo) return { status: 200, corpo: { ok: true, repetido: true } };
  if (!empresa) { console.warn("[vitrine/kiwify] aviso sem empresa:", ev, c.order_id); return { status: 200, corpo: { ok: true, empresa: null } }; }
  const d = decidir(c);
  if (!d) return { status: 200, corpo: { ok: true } };
  if (empresa.assinatura_status === "cortesia") {
    // Cortesia continua grátis: só registra o aviso.
    await atividade.registrar(empresa.id, { ator_tipo: "sistema", ator_nome: "Kiwify", acao: `${d.acao} (empresa em cortesia, nada muda)`, detalhe: d.detalhe, categoria: "empresa" });
    return { status: 200, corpo: { ok: true, cortesia: true } };
  }
  await db.query(
    `UPDATE empresas SET assinatura_status = $2, assinatura_ate = COALESCE($3, assinatura_ate),
       kiwify_assinatura_id = COALESCE($4, kiwify_assinatura_id), assinatura_atualizada_em = now() WHERE id = $1`,
    [empresa.id, d.status, d.ate, c.subscription_id ? String(c.subscription_id) : null]
  );
  await atividade.registrar(empresa.id, { ator_tipo: "sistema", ator_nome: "Kiwify", acao: d.acao, detalhe: d.detalhe, categoria: "empresa" });
  return { status: 200, corpo: { ok: true, status: d.status } };
}

module.exports = { PRECO, TOLERANCIA_DIAS, cobrancaLigada, noAr, publica, linkCheckout, assinaturaValida, decidir, receberWebhook };
