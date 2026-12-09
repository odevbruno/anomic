// Assinatura de R$ 19,90 pela Kiwify: loja fora do ar sem pagamento, webhook
// assinado (HMAC-SHA1 do corpo cru com o token), tolerância de 3 dias e cortesia.
process.env.KIWIFY_CHECKOUT_URL = "https://pay.kiwify.com.br/teste123";
process.env.KIWIFY_WEBHOOK_TOKEN = "kiwify-token-de-teste";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { subir, cliente, conectarOAuth, mcpRpc } = require("./ajuda");
const assinatura = require("../lib/assinatura");

let s, painel, rpc;
const SLUG = "oficina-do-ze";
test.before(async () => {
  s = await subir();
  painel = cliente(s.base);
  const r = await painel.post("/api/conta/cadastrar", { nome: "Oficina do Zé", whatsapp: "(77) 98888-6666", email: "ze@oficina.exemplo", senha: "oficina-2026" });
  await painel.post("/api/produtos", { tipo: "servico", nome: "Troca de óleo", preco: "120,00", sku: "OLEO" });
  const tok = await conectarOAuth(r.json.mcpUrl, { nome: "Rui", telefone: "77 97777-0000" });
  rpc = mcpRpc(r.json.mcpUrl, tok.access_token);
});
test.after(async () => { await s.fechar(); await require("../lib/db").fechar(); });

function avisar(corpo, { token = process.env.KIWIFY_WEBHOOK_TOKEN, assinaturaFixa } = {}) {
  const cru = JSON.stringify(corpo);
  const sig = assinaturaFixa || crypto.createHmac("sha1", token).update(cru).digest("hex");
  return fetch(`${s.base}/api/kiwify/webhook?signature=${sig}`, { method: "POST", headers: { "content-type": "application/json" }, body: cru })
    .then(async (r) => ({ status: r.status, json: await r.json() }));
}
const daqui = (dias) => new Date(Date.now() + dias * 86400000).toISOString();

test("assinatura confere com o vetor de teste da documentação da Kiwify", () => {
  const cru = '{"order_id":"9b1c2d3e-0000-4000-8000-000000000001","order_status":"paid","webhook_event_type":"order_approved"}';
  assert.equal(assinatura.assinaturaValida(cru, "bf18f352a4f981b91dfa3f6d8742a81080ab8c86", "kiwify-token-de-teste"), true);
  assert.equal(assinatura.assinaturaValida(cru + " ", "bf18f352a4f981b91dfa3f6d8742a81080ab8c86", "kiwify-token-de-teste"), false);
});

test("empresa nova nasce sem assinatura: loja fora do ar, painel aberto com o link de checkout", async () => {
  const c = (await painel.get("/api/conta")).json.assinatura;
  assert.equal(c.status, "pendente");
  assert.equal(c.noAr, false);
  assert.equal(c.preco, "R$ 19,90");
  const u = new URL(c.checkoutUrl);
  assert.equal(u.origin + u.pathname, "https://pay.kiwify.com.br/teste123");
  assert.equal(u.searchParams.get("sck"), SLUG);
  assert.equal(u.searchParams.get("email"), "ze@oficina.exemplo");
  // Assistente, loja online e link não vendem.
  const r = await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "óleo" } });
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /temporariamente indisponível/);
  const v = await (await fetch(`${s.base}/v/${SLUG}`)).text();
  assert.match(v, /temporariamente indisponível/);
  assert.match(v, /wa\.me\/5577988886666/);
  const c2 = await (await fetch(`${s.base}/c/${SLUG}`)).text();
  assert.match(c2, /temporariamente indisponível/);
  const p = await fetch(`${s.base}/api/vitrine/${SLUG}/pedido`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ itens: [{ codigo: "OLEO", quantidade: 1 }], cliente: { nome: "A", telefone: "77 99999-0000" } }) });
  assert.equal(p.status, 403);
  // O painel continua funcionando.
  assert.equal((await painel.get("/api/produtos")).status, 200);
});

test("o dono logado vê a prévia do link e da loja online; os clientes não", async () => {
  const v = await painel.get(`/v/${SLUG}`);
  assert.match(v.texto, /Prévia:/);
  assert.match(v.texto, /Troca de óleo/);
  assert.match(v.texto, /\/painel#colocar-no-ar/);
  const c = await painel.get(`/c/${SLUG}`);
  assert.match(c.texto, /Prévia:/);
  assert.match(c.texto, /Abrir no Muse/);
  const anonimo = await (await fetch(`${s.base}/v/${SLUG}`)).text();
  assert.doesNotMatch(anonimo, /Prévia:/);
  assert.doesNotMatch(anonimo, /Troca de óleo/);
  // Outra empresa logada também não vê a prévia desta.
  const outra = cliente(s.base);
  await outra.post("/api/conta/cadastrar", { nome: "Loja Vizinha", whatsapp: "(77) 98888-1212", email: "vizinha@exemplo.com", senha: "vizinha-2026" });
  assert.doesNotMatch((await outra.get(`/v/${SLUG}`)).texto, /Troca de óleo/);
  // Na prévia, pedido continua bloqueado até a loja entrar no ar.
  const p = await painel.post(`/api/vitrine/${SLUG}/pedido`, { itens: [{ codigo: "OLEO", quantidade: 1 }], cliente: { nome: "Zé", telefone: "77 98888-6666" } });
  assert.equal(p.status, 403);
  assert.match(p.json.error, /ainda não está recebendo pedidos/);
});

test("webhook recusa assinatura errada e token ausente no corpo não importa", async () => {
  const r = await avisar({ order_id: "x", webhook_event_type: "order_approved" }, { token: "outro-token" });
  assert.equal(r.status, 401);
  const r2 = await avisar({ order_id: "x" }, { assinaturaFixa: "nao-hex" });
  assert.equal(r2.status, 401);
});

test("compra aprovada pelo link (sck) põe a loja no ar até o fim do período", async () => {
  const corpo = { order_id: "ord-1", order_status: "paid", webhook_event_type: "order_approved", subscription_id: "sub-ze",
    Customer: { email: "outro-email@exemplo.com" }, TrackingParameters: { sck: SLUG },
    Subscription: { status: "active", next_payment: daqui(30), customer_access: { has_access: true, active_period: true, access_until: daqui(30) } } };
  let r = await avisar(corpo);
  assert.equal(r.status, 200);
  assert.equal(r.json.status, "ativa");
  r = await avisar(corpo);
  assert.equal(r.json.repetido, true, "o mesmo aviso repetido não conta duas vezes");
  const c = (await painel.get("/api/conta")).json.assinatura;
  assert.equal(c.status, "ativa");
  assert.equal(c.noAr, true);
  const b = await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "óleo" } });
  assert.ok(!b.result.isError);
  const ativ = (await painel.get("/api/atividade?categoria=empresa")).json.feito;
  assert.equal(ativ[0].acao, "assinou a Vitrine");
  assert.equal(ativ[0].atorNome, "Kiwify");
});

test("renovação e atraso são achados pelo id da assinatura; atraso tem 3 dias de tolerância", async () => {
  // Renovação sem sck: acha pelo subscription_id.
  let r = await avisar({ order_id: "ord-2", order_status: "paid", webhook_event_type: "subscription_renewed", subscription_id: "sub-ze",
    Subscription: { status: "active", next_payment: daqui(60), customer_access: { has_access: true, access_until: daqui(60) } } });
  assert.equal(r.json.status, "ativa");
  r = await avisar({ order_id: "ord-3", order_status: "refused", webhook_event_type: "subscription_late", subscription_id: "sub-ze", Subscription: { status: "waiting_payment" } });
  assert.equal(r.json.status, "atrasada");
  assert.equal((await painel.get("/api/conta")).json.assinatura.noAr, true, "ainda dentro do período pago");
  // Regras de data (sem depender do relógio do teste).
  const agora = Date.now();
  const e = (status, diasAte) => ({ assinatura_status: status, assinatura_ate: new Date(agora + diasAte * 86400000) });
  assert.equal(assinatura.noAr(e("atrasada", -2), agora), true, "2 dias depois do vencimento: ainda na tolerância");
  assert.equal(assinatura.noAr(e("atrasada", -4), agora), false, "4 dias depois: fora do ar");
  assert.equal(assinatura.noAr(e("cancelada", 5), agora), true, "cancelada fica no ar até o fim do período");
  assert.equal(assinatura.noAr(e("cancelada", -1), agora), false);
  assert.equal(assinatura.noAr(e("pendente", 10), agora), false);
  assert.equal(assinatura.noAr({ assinatura_status: "cortesia" }, agora), true);
});

test("reembolso tira a loja do ar na hora; cancelamento comum vale até o fim do período", async () => {
  let r = await avisar({ order_id: "ord-2", order_status: "refunded", webhook_event_type: "order_refunded", subscription_id: "sub-ze" });
  assert.equal(r.json.status, "cancelada");
  assert.equal((await painel.get("/api/conta")).json.assinatura.noAr, false);
  // Assina de novo (novo checkout, achado pelo e-mail da conta).
  r = await avisar({ order_id: "ord-4", order_status: "paid", webhook_event_type: "order_approved", subscription_id: "sub-ze-2", Customer: { email: "ZE@oficina.exemplo" },
    Subscription: { status: "active", customer_access: { has_access: true, access_until: daqui(30) } } });
  assert.equal(r.json.status, "ativa");
  r = await avisar({ order_id: "ord-4", order_status: "paid", webhook_event_type: "subscription_canceled", subscription_id: "sub-ze-2",
    Subscription: { status: "canceled", customer_access: { has_access: true, access_until: daqui(30) } } });
  assert.equal(r.json.status, "cancelada");
  const c = (await painel.get("/api/conta")).json.assinatura;
  assert.equal(c.noAr, true, "cancelou, mas o mês pago continua valendo");
});

test("empresa em cortesia continua grátis mesmo com aviso de cancelamento", async () => {
  const db = require("../lib/db");
  const outro = cliente(s.base);
  await outro.post("/api/conta/cadastrar", { nome: "Brular Teste", whatsapp: "(77) 98888-7777", email: "brular@teste.exemplo", senha: "brular-2026" });
  await db.query("UPDATE empresas SET assinatura_status = 'cortesia' WHERE slug = 'brular-teste'");
  assert.equal((await outro.get("/api/conta")).json.assinatura.noAr, true);
  const r = await avisar({ order_id: "ord-9", order_status: "chargedback", webhook_event_type: "chargeback", TrackingParameters: { sck: "brular-teste" } });
  assert.equal(r.json.cortesia, true);
  const c = (await outro.get("/api/conta")).json.assinatura;
  assert.equal(c.status, "cortesia");
  assert.equal(c.noAr, true);
});

test("aviso de empresa desconhecida é guardado e respondido com 200 (a Kiwify não reenvia)", async () => {
  const r = await avisar({ order_id: "ord-x", order_status: "paid", webhook_event_type: "order_approved", Customer: { email: "ninguem@exemplo.com" } });
  assert.equal(r.status, 200);
  assert.equal(r.json.empresa, null);
});
