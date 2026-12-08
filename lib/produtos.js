// Catálogo da empresa. Fonte única para o painel, o MCP e os pedidos.
const db = require("./db");
const { ErroHttp } = require("./http");
const v = require("./validar");
const atividade = require("./atividade");

function publico(p) {
  return {
    sku: p.sku,
    nome: p.nome,
    categoria: p.categoria,
    descricao: p.descricao,
    preco: p.preco_centavos / 100,
    precoCentavos: p.preco_centavos,
    precoFormatado: v.BRL(p.preco_centavos),
    estoque: p.estoque,
    disponivel: p.ativo && p.estoque > 0,
    origem: p.origem,
    ativo: p.ativo,
    atualizadoEm: p.atualizado_em,
  };
}

function erro400(e) {
  if (e instanceof v.ErroValidacao) return new ErroHttp(400, e.message.charAt(0).toUpperCase() + e.message.slice(1) + ".");
  return e;
}

function lerProduto(body, parcial) {
  const out = {};
  try {
    if (!parcial || body.nome !== undefined) out.nome = v.textoObrigatorio(body.nome, "nome do produto", 200);
    if (!parcial || body.preco !== undefined) out.preco_centavos = v.precoParaCentavos(body.preco, "preço");
    if (!parcial || body.estoque !== undefined) out.estoque = v.estoqueInteiro(body.estoque, "estoque");
    if (body.categoria !== undefined) out.categoria = v.textoOpcional(body.categoria, "categoria", 80);
    if (body.descricao !== undefined) out.descricao = v.textoOpcional(body.descricao, "descrição", 2000);
    if (body.sku !== undefined && body.sku !== "") out.sku = v.sku(body.sku);
  } catch (e) { throw erro400(e); }
  return out;
}

async function listar(empresaId, { incluirInativos = false } = {}) {
  const rows = await db.query(
    `SELECT * FROM produtos WHERE empresa_id = $1 ${incluirInativos ? "" : "AND ativo"} ORDER BY categoria, nome`,
    [empresaId]
  );
  return rows.map(publico);
}

async function porSku(empresaId, skuTxt) {
  const s = String(skuTxt || "").trim().toUpperCase();
  if (!s) return null;
  const p = await db.one("SELECT * FROM produtos WHERE empresa_id = $1 AND sku = $2", [empresaId, s]);
  return p ? publico(p) : null;
}

async function criar(empresaId, body) {
  const d = lerProduto(body || {}, false);
  return db.tx(async (q) => {
    if (!d.sku) {
      const [{ ultimo_sku }] = await q("UPDATE empresas SET ultimo_sku = ultimo_sku + 1 WHERE id = $1 RETURNING ultimo_sku", [empresaId]);
      d.sku = "P" + String(ultimo_sku).padStart(4, "0");
    }
    if ((await q("SELECT 1 FROM produtos WHERE empresa_id = $1 AND sku = $2", [empresaId, d.sku]))[0]) {
      throw new ErroHttp(409, `Já existe um produto com o código ${d.sku}.`);
    }
    const [p] = await q(
      `INSERT INTO produtos (empresa_id, sku, nome, categoria, descricao, preco_centavos, estoque, origem)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'manual') RETURNING *`,
      [empresaId, d.sku, d.nome, d.categoria || "", d.descricao || "", d.preco_centavos, d.estoque]
    );
    await atividade.registrar(empresaId, { acao: `adicionou ${p.nome}`, detalhe: `${v.BRL(p.preco_centavos)} · ${p.estoque} em estoque · código ${p.sku}`, categoria: "catalogo" }, q);
    return publico(p);
  });
}

async function buscarDaEmpresa(empresaId, skuTxt) {
  const p = await db.one("SELECT * FROM produtos WHERE empresa_id = $1 AND sku = $2", [empresaId, String(skuTxt || "").toUpperCase()]);
  if (!p) throw new ErroHttp(404, `Produto ${skuTxt} não encontrado.`);
  return p;
}

async function atualizar(empresaId, skuTxt, body) {
  const atual = await buscarDaEmpresa(empresaId, skuTxt);
  if (atual.origem === "api") {
    throw new ErroHttp(409, "Este produto vem da integração com o seu sistema. Altere preço e estoque lá e clique em “Sincronizar agora”.");
  }
  const d = lerProduto(body || {}, true);
  delete d.sku; // o código não muda depois de criado (pedidos antigos apontam para ele)
  const chaves = Object.keys(d);
  if (!chaves.length) return publico(atual);
  const sets = chaves.map((k, i) => `${k} = $${i + 3}`).join(", ");
  const p = await db.one(
    `UPDATE produtos SET ${sets}, atualizado_em = now() WHERE empresa_id = $1 AND id = $2 RETURNING *`,
    [empresaId, atual.id, ...Object.values(d)]
  );
  const mud = [];
  if (p.preco_centavos !== atual.preco_centavos) mud.push(`preço de ${v.BRL(atual.preco_centavos)} para ${v.BRL(p.preco_centavos)}`);
  if (p.estoque !== atual.estoque) mud.push(`estoque de ${atual.estoque} para ${p.estoque}`);
  if (p.nome !== atual.nome) mud.push(`nome para ${p.nome}`);
  await atividade.registrar(empresaId, { acao: `editou ${atual.nome}`, detalhe: mud.join(" · ") || "categoria ou descrição", categoria: "catalogo" });
  return publico(p);
}

async function remover(empresaId, skuTxt) {
  const atual = await buscarDaEmpresa(empresaId, skuTxt);
  if (atual.origem === "api") {
    throw new ErroHttp(409, "Este produto vem da integração com o seu sistema. Remova ou desative lá e sincronize.");
  }
  await db.query("DELETE FROM produtos WHERE id = $1", [atual.id]);
  await atividade.registrar(empresaId, { acao: `removeu ${atual.nome}`, detalhe: `Código ${atual.sku}`, categoria: "catalogo" });
  return { ok: true };
}

// Busca para o agente: só produtos ativos; por padrão só os com estoque.
function normalizar(t) {
  return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}
async function buscar(empresaId, { busca, categoria, limite, incluirSemEstoque } = {}) {
  let lista = (await listar(empresaId)).filter((p) => incluirSemEstoque || p.estoque > 0);
  if (categoria) lista = lista.filter((p) => normalizar(p.categoria) === normalizar(categoria));
  const termos = normalizar(busca).split(/\s+/).filter((t) => t.length > 1);
  if (termos.length) {
    lista = lista.filter((p) => {
      const alvo = normalizar(`${p.sku} ${p.nome} ${p.categoria} ${p.descricao}`);
      return termos.every((t) => alvo.includes(t));
    });
  }
  const n = Math.min(Math.max(parseInt(limite, 10) || 10, 1), 50);
  return { total: lista.length, produtos: lista.slice(0, n) };
}

module.exports = { listar, porSku, criar, atualizar, remover, buscar, publico };
