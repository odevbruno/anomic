// Link de convite: página pública /c/<slug>, QR Code e pergunta inicial editável.
const test = require("node:test");
const assert = require("node:assert/strict");
const { subir, cliente } = require("./ajuda");

let s;
test.before(async () => { s = await subir(); });
test.after(async () => { await s.fechar(); await require("../lib/db").fechar(); });

test("painel entrega link, QR e pergunta padrão que ensina o que o assistente faz", async () => {
  const c = cliente(s.base);
  assert.equal((await c.post("/api/conta/cadastrar", { nome: "Brular Construções", whatsapp: "(71) 98888-2222", email: "dono@brular.exemplo", senha: "segredo123" })).status, 201);
  const r = await c.get("/api/convite");
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.link, `${s.base}/c/brular-construcoes`);
  assert.equal(r.json.personalizada, false);
  assert.match(r.json.pergunta, /Brular Construções/);
  assert.match(r.json.pergunta, /\/api\/mcp\/brular-construcoes/);
  assert.match(r.json.pergunta, /pedido/);
  const nomes = r.json.agentes.map((a) => a.nome);
  assert.deepEqual(nomes, ["Muse", "ChatGPT", "Claude", "Claude Code", "Grok"]);
  const q = encodeURIComponent(r.json.pergunta);
  assert.equal(r.json.agentes[0].url, `https://muse.ai/?prompt=${q}`);
  assert.equal(r.json.agentes[1].url, `https://chatgpt.com/?q=${q}`);
  assert.equal(r.json.agentes[2].url, `https://claude.ai/new?q=${q}`);
  assert.equal(r.json.agentes[3].url, `claude://code/new?q=${q}`);
  assert.equal(r.json.agentes[4].url, `https://grok.com/?q=${q}`);
});

test("página pública mostra o endereço do conector, os assistentes e o QR", async () => {
  const r = await fetch(`${s.base}/c/brular-construcoes`);
  assert.equal(r.status, 200);
  const h = await r.text();
  assert.match(h, /<h1>Brular Construções<\/h1>/);
  assert.match(h, /Abrir no Muse/);
  assert.match(h, /chatgpt\.com\/\?q=/);
  assert.match(h, /\/api\/mcp\/brular-construcoes/);
  assert.match(h, /https:\/\/muse\.ai\/\?prompt=/);
  assert.match(h, /<svg[^>]*viewBox/);
  const qr = await fetch(`${s.base}/api/convite/brular-construcoes/qr.svg`);
  assert.equal(qr.status, 200);
  assert.match(qr.headers.get("content-type"), /image\/svg\+xml/);
  assert.match(await qr.text(), /^<svg/);
  const nada = await fetch(`${s.base}/c/nao-existe`);
  assert.equal(nada.status, 404);
  assert.match(await nada.text(), /Loja não encontrada/);
});

test("pergunta personalizada vai para os links, fica registrada e pode voltar ao padrão", async () => {
  const c = cliente(s.base);
  await c.post("/api/conta/entrar", { email: "dono@brular.exemplo", senha: "segredo123" });
  let r = await c.post("/api/convite", { pergunta: "Oi! Quero orçar cimento e areia na Brular." });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.personalizada, true);
  assert.match(r.json.agentes[1].url, /Quero%20or%C3%A7ar%20cimento/);
  const h = await (await fetch(`${s.base}/c/brular-construcoes`)).text();
  assert.match(h, /Quero%20or%C3%A7ar%20cimento/);
  const at = await c.get("/api/atividade?categoria=conexoes");
  assert.ok(at.json.feito.some((a) => /pergunta inicial/.test(a.acao)));
  r = await c.post("/api/convite", { pergunta: "x".repeat(601) });
  assert.equal(r.status, 422);
  assert.match(r.json.error, /600 caracteres/);
  r = await c.post("/api/convite", { pergunta: "  " });
  assert.equal(r.json.personalizada, false);
  assert.match(r.json.pergunta, /Use o conector/);
  c.sair();
  assert.equal((await c.get("/api/convite")).status, 401);
});
