// Foto do produto: envio pelo painel, validação, loja online e assistente.
const test = require("node:test");
const assert = require("node:assert/strict");
const { subir, cliente, conectarOAuth, mcpRpc } = require("./ajuda");

// PNG 1x1 válido.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

let s, painel, rpc, slug;
test.before(async () => {
  s = await subir();
  painel = cliente(s.base);
  const r = await painel.post("/api/conta/cadastrar", { nome: "Papelaria Foto", whatsapp: "(71) 98888-1111", email: "foto@exemplo.com", senha: "foto-2026-ok" });
  slug = r.json.empresa ? r.json.empresa.slug : null;
  const tok = await conectarOAuth(r.json.mcpUrl, { nome: "Ana", telefone: "71 97777-2222" });
  rpc = mcpRpc(r.json.mcpUrl, tok.access_token);
  await painel.post("/api/produtos", { nome: "Caderno 96 folhas", preco: "18,90", estoque: 10, sku: "CAD" });
});
test.after(async () => { await s.fechar(); await require("../lib/db").fechar(); });

test("envia a foto, mostra na lista, na loja online e no assistente", async () => {
  let r = await painel.post("/api/produtos/CAD/imagem", { dados: "data:image/png;base64," + PNG });
  assert.equal(r.status, 200, r.texto);
  assert.match(r.json.produto.imagem, /^\/api\/imagens\//);
  const img = await fetch(s.base + r.json.produto.imagem);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get("content-type"), "image/png");
  const lista = await painel.get("/api/produtos");
  assert.equal(lista.json.produtos[0].imagem, r.json.produto.imagem);
  const b = await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "caderno" } });
  const sc = b.result.structuredContent;
  assert.equal(sc.produtos[0].imagem, s.base + r.json.produto.imagem);
  assert.match(sc.lojaOnline, /\/v\//);
  assert.match(b.result.content[0].text, /imagem/);
});

test("rejeita arquivo que não é foto, mesmo com nome de imagem", async () => {
  const falso = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>").toString("base64");
  const r = await painel.post("/api/produtos/CAD/imagem", { dados: "data:image/png;base64," + falso });
  assert.equal(r.status, 415);
  assert.match(r.json.error, /JPG, PNG ou WebP/);
});

test("rejeita foto grande demais e envio vazio", async () => {
  const grande = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(1_600_000)]).toString("base64");
  let r = await painel.post("/api/produtos/CAD/imagem", { dados: grande });
  assert.equal(r.status, 413);
  r = await painel.post("/api/produtos/CAD/imagem", {});
  assert.equal(r.status, 400);
});

test("produto de outro código ou de outra loja não aceita foto", async () => {
  let r = await painel.post("/api/produtos/NAO-EXISTE/imagem", { dados: PNG });
  assert.equal(r.status, 404);
  const outro = cliente(s.base);
  await outro.post("/api/conta/cadastrar", { nome: "Outra Loja", whatsapp: "(71) 98888-3333", email: "outra@exemplo.com", senha: "outra-2026-ok" });
  r = await outro.post("/api/produtos/CAD/imagem", { dados: PNG });
  assert.equal(r.status, 404);
});

test("remove a foto", async () => {
  const r = await painel.del("/api/produtos/CAD/imagem");
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.produto.imagem, null);
  const b = await rpc("tools/call", { name: "buscar_produtos", arguments: { busca: "caderno" } });
  assert.ok(!("imagem" in b.result.structuredContent.produtos[0]));
});

test("no Vercel Blob: envia com os dados certos e apaga a anterior", async () => {
  const chamadas = [];
  const imagens = require("../lib/imagens");
  imagens._definirCliente({
    put: async (nome, buf, op) => { chamadas.push(["put", nome, op]); return { url: "https://x.public.blob.vercel-storage.com/" + nome, pathname: nome }; },
    del: async (u) => { chamadas.push(["del", u]); },
  });
  process.env.BLOB_READ_WRITE_TOKEN = "teste";
  try {
    let r = await painel.post("/api/produtos/CAD/imagem", { dados: PNG });
    assert.equal(r.status, 200, r.texto);
    assert.match(r.json.produto.imagem, /^https:\/\/x\.public\.blob/);
    const put = chamadas.find((c) => c[0] === "put");
    assert.match(put[1], /^lojas\/\d+\/cad\.png$/);
    assert.equal(put[2].access, "public");
    assert.equal(put[2].addRandomSuffix, true);
    assert.equal(put[2].contentType, "image/png");
    r = await painel.post("/api/produtos/CAD/imagem", { dados: PNG });
    assert.ok(chamadas.some((c) => c[0] === "del"), "apaga a foto anterior");
  } finally { delete process.env.BLOB_READ_WRITE_TOKEN; imagens._definirCliente(null); }
});
