// Catálogo da empresa. Fonte única para o painel, o MCP e os pedidos.
const db = require("./db");
const { ErroHttp } = require("./http");
const v = require("./validar");
const atividade = require("./atividade");
const csv = require("./csv");
const imagens = require("./imagens");

function precoTexto(p) {
  return (p.preco_a_partir ? "a partir de " : "") + v.BRL(p.preco_centavos);
}

function publico(p) {
  const servico = p.tipo === "servico";
  return {
    tipo: servico ? "servico" : "produto",
    servico,
    precoAPartir: !!p.preco_a_partir,
    precoTexto: precoTexto(p),
    sku: p.sku,
    nome: p.nome,
    categoria: p.categoria,
    descricao: p.descricao,
    preco: p.preco_centavos / 100,
    precoCentavos: p.preco_centavos,
    precoFormatado: v.BRL(p.preco_centavos),
    estoque: p.estoque,
    disponivel: p.ativo && (servico || p.estoque > 0),
    origem: p.origem,
    imagem: p.imagem_url || null,
    ativo: p.ativo,
    atualizadoEm: p.atualizado_em,
  };
}

function erro400(e) {
  if (e instanceof v.ErroValidacao) return new ErroHttp(400, e.message.charAt(0).toUpperCase() + e.message.slice(1) + ".");
  return e;
}

function lerTipo(t) {
  const n = normalizar(t).trim();
  if (n === "" || n === "produto") return "produto";
  if (n === "servico") return "servico";
  throw new v.ErroValidacao(`tipo deve ser "produto" ou "serviço" (recebido: "${t}")`);
}
function lerSimNao(x) {
  if (typeof x === "boolean") return x;
  const n = normalizar(x).trim();
  if (["sim", "s", "true", "1", "x", "on"].includes(n)) return true;
  if (["", "nao", "n", "false", "0", "off"].includes(n)) return false;
  throw new v.ErroValidacao(`"a partir de" deve ser sim ou não (recebido: "${x}")`);
}

function lerProduto(body, parcial) {
  const out = {};
  try {
    if (!parcial || body.tipo !== undefined) out.tipo = lerTipo(body.tipo);
    const servico = out.tipo === "servico" || (parcial && out.tipo === undefined && body._tipoAtual === "servico");
    if (!parcial || body.nome !== undefined) out.nome = v.textoObrigatorio(body.nome, servico ? "nome do serviço" : "nome do produto", 200);
    if (!parcial || body.preco !== undefined) out.preco_centavos = v.precoParaCentavos(body.preco, "preço");
    if (servico) {
      if (!parcial || body.estoque !== undefined || out.tipo === "servico") out.estoque = 0; // serviço não controla estoque
    } else if (!parcial || body.estoque !== undefined) {
      if (body.estoque === undefined || body.estoque === "") throw new v.ErroValidacao("estoque é obrigatório para produto (para serviço, escolha o tipo serviço)");
      out.estoque = v.estoqueInteiro(body.estoque, "estoque");
    }
    if (!parcial || body.aPartir !== undefined) out.preco_a_partir = servico ? lerSimNao(body.aPartir) : false;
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
      `INSERT INTO produtos (empresa_id, sku, nome, categoria, descricao, preco_centavos, estoque, origem, tipo, preco_a_partir)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'manual', $8, $9) RETURNING *`,
      [empresaId, d.sku, d.nome, d.categoria || "", d.descricao || "", d.preco_centavos, d.estoque, d.tipo, d.preco_a_partir]
    );
    await atividade.registrar(empresaId, { acao: `adicionou ${p.nome}`, detalhe: `${precoTexto(p)} · ${p.tipo === "servico" ? "serviço" : p.estoque + " em estoque"} · código ${p.sku}`, categoria: "catalogo" }, q);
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
  const d = lerProduto({ ...(body || {}), _tipoAtual: atual.tipo }, true);
  if (d.tipo === "produto" && atual.tipo === "servico" && d.estoque === undefined) throw new ErroHttp(400, "Informe o estoque para transformar o serviço em produto.");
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
  if (p.estoque !== atual.estoque && p.tipo === "produto") mud.push(`estoque de ${atual.estoque} para ${p.estoque}`);
  if (p.tipo !== atual.tipo) mud.push(p.tipo === "servico" ? "virou serviço" : "virou produto");
  if (p.preco_a_partir !== atual.preco_a_partir) mud.push(p.preco_a_partir ? "preço passou a ser a partir de" : "preço passou a ser fixo");
  if (p.nome !== atual.nome) mud.push(`nome para ${p.nome}`);
  await atividade.registrar(empresaId, { acao: `editou ${atual.nome}`, detalhe: mud.join(" · ") || "categoria ou descrição", categoria: "catalogo" });
  return publico(p);
}

// Foto: vale também para produto vindo da integração (a sincronização não mexe na foto).
async function definirImagem(empresaId, skuTxt, dados) {
  const atual = await buscarDaEmpresa(empresaId, skuTxt);
  const nova = await imagens.salvar(empresaId, atual.sku, dados);
  const p = await db.one("UPDATE produtos SET imagem_url = $3, imagem_pathname = $4, atualizado_em = now() WHERE empresa_id = $1 AND id = $2 RETURNING *", [empresaId, atual.id, nova.url, nova.pathname]);
  await imagens.apagar(atual.imagem_pathname, atual.imagem_url);
  await atividade.registrar(empresaId, { acao: `${atual.imagem_url ? "trocou" : "adicionou"} a foto de ${atual.nome}`, detalhe: `Código ${atual.sku}`, categoria: "catalogo" });
  return publico(p);
}

async function removerImagem(empresaId, skuTxt) {
  const atual = await buscarDaEmpresa(empresaId, skuTxt);
  if (!atual.imagem_url) return publico(atual);
  const p = await db.one("UPDATE produtos SET imagem_url = NULL, imagem_pathname = NULL, atualizado_em = now() WHERE empresa_id = $1 AND id = $2 RETURNING *", [empresaId, atual.id]);
  await imagens.apagar(atual.imagem_pathname, atual.imagem_url);
  await atividade.registrar(empresaId, { acao: `removeu a foto de ${atual.nome}`, detalhe: `Código ${atual.sku}`, categoria: "catalogo" });
  return publico(p);
}

async function remover(empresaId, skuTxt) {
  const atual = await buscarDaEmpresa(empresaId, skuTxt);
  if (atual.origem === "api") {
    throw new ErroHttp(409, "Este produto vem da integração com o seu sistema. Remova ou desative lá e sincronize.");
  }
  await db.query("DELETE FROM produtos WHERE id = $1", [atual.id]);
  await imagens.apagar(atual.imagem_pathname, atual.imagem_url);
  await atividade.registrar(empresaId, { acao: `removeu ${atual.nome}`, detalhe: `Código ${atual.sku}`, categoria: "catalogo" });
  return { ok: true };
}

// Busca para o agente: só produtos ativos; por padrão só os com estoque.
function normalizar(t) {
  return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}
function filtrarPorTermo(lista, busca) {
  const termos = normalizar(busca).split(/\s+/).filter((t) => t.length > 1);
  if (!termos.length) return lista;
  return lista.filter((p) => {
    const alvo = normalizar(`${p.sku} ${p.nome} ${p.categoria} ${p.descricao}`);
    return termos.every((t) => alvo.includes(t));
  });
}
async function buscar(empresaId, { busca, categoria, limite, incluirSemEstoque } = {}) {
  let lista = (await listar(empresaId)).filter((p) => incluirSemEstoque || p.disponivel);
  if (categoria) lista = lista.filter((p) => normalizar(p.categoria) === normalizar(categoria));
  lista = filtrarPorTermo(lista, busca);
  const n = Math.min(Math.max(parseInt(limite, 10) || 10, 1), 50);
  return { total: lista.length, produtos: lista.slice(0, n) };
}

// ---------- Exportar e importar (CSV) ----------
const COLUNAS = ["codigo", "nome", "categoria", "descricao", "preco", "estoque", "origem", "tipo", "a_partir"];
const LIMITE_LINHAS = 2000;
const LIMITE_BYTES = 2_000_000;

async function exportarCsv(empresaId) {
  const lista = await listar(empresaId);
  const linhas = lista.map((p) => [p.sku, p.nome, p.categoria, p.descricao, (p.precoCentavos / 100).toFixed(2).replace(".", ","), p.servico ? "" : p.estoque, p.origem === "api" ? "sistema" : "manual", p.servico ? "serviço" : "produto", p.precoAPartir ? "sim" : ""]);
  await atividade.registrar(empresaId, { acao: "exportou o catálogo", detalhe: `${lista.length} produto(s) em CSV`, categoria: "catalogo" });
  return csv.escrever(COLUNAS, linhas);
}

const SINONIMOS = {
  codigo: ["codigo", "cod", "sku", "referencia", "ref"],
  nome: ["nome", "produto", "titulo", "nome do produto"],
  categoria: ["categoria", "grupo", "setor", "departamento"],
  descricao: ["descricao", "detalhes", "observacao", "obs"],
  preco: ["preco", "valor", "preco de venda", "preco venda", "preco_venda"],
  estoque: ["estoque", "qtd", "quantidade", "saldo", "disponivel"],
  tipo: ["tipo", "produto ou servico"],
  a_partir: ["a_partir", "a partir de", "apartir", "preco a partir de", "a partir"],
};
function achar(cabecalho) {
  const norm = cabecalho.map((c) => normalizar(c).trim());
  const out = {};
  for (const [campo, nomes] of Object.entries(SINONIMOS)) {
    const i = norm.findIndex((c) => nomes.includes(c));
    if (i >= 0) out[campo] = i;
  }
  return out;
}

// Lê o CSV, valida TUDO e devolve o que mudaria. Nada é gravado aqui.
// Se qualquer linha tiver problema, nada é importado (mesma regra da sincronização).
async function analisarCsv(empresaId, texto) {
  if (typeof texto !== "string" || !texto.trim()) throw new ErroHttp(400, "Escolha um arquivo CSV com os produtos.");
  if (Buffer.byteLength(texto) > LIMITE_BYTES) throw new ErroHttp(413, "O arquivo é grande demais (máximo de 2 MB). Divida em partes.");
  let lido;
  try { lido = csv.ler(texto); } catch (e) { throw new ErroHttp(400, e.message); }
  const [cab, ...dados] = lido.linhas;
  if (!cab || !dados.length) throw new ErroHttp(400, "O arquivo precisa ter a linha de títulos e pelo menos um produto.");
  if (dados.length > LIMITE_LINHAS) throw new ErroHttp(413, `O arquivo tem ${dados.length} produtos. O máximo por importação é ${LIMITE_LINHAS}.`);
  const col = achar(cab);
  const faltam = ["nome", "preco", ...(col.tipo === undefined ? ["estoque"] : [])].filter((c) => col[c] === undefined);
  if (faltam.length) {
    const rot = { nome: "nome", preco: "preço", estoque: "estoque" };
    throw new ErroHttp(422, `Não encontrei a coluna de ${faltam.map((f) => rot[f]).join(", ")}. Os títulos devem ser, por exemplo: codigo, nome, categoria, descricao, preco, estoque.`, { colunasLidas: cab });
  }
  const existentes = new Map((await db.query("SELECT * FROM produtos WHERE empresa_id = $1", [empresaId])).map((p) => [p.sku, p]));
  const vistos = new Set();
  const itens = [], erros = [];
  dados.forEach((l, idx) => {
    const linha = idx + 2;
    const pega = (c) => (col[c] === undefined ? undefined : String(l[col[c]] == null ? "" : l[col[c]]).trim());
    try {
      const d = lerProduto({ sku: pega("codigo") || undefined, nome: pega("nome"), preco: pega("preco"), estoque: pega("estoque"), categoria: pega("categoria"), descricao: pega("descricao"), tipo: pega("tipo"), aPartir: pega("a_partir") }, false);
      if (d.sku) {
        if (vistos.has(d.sku)) throw new ErroHttp(400, `O código ${d.sku} aparece mais de uma vez no arquivo.`);
        vistos.add(d.sku);
      }
      const atual = d.sku && existentes.get(d.sku);
      if (atual && atual.origem === "api") throw new ErroHttp(409, `O código ${d.sku} vem do seu sistema e não pode ser alterado por aqui.`);
      let acao = "novo";
      if (atual) {
        const igual = atual.nome === d.nome && atual.preco_centavos === d.preco_centavos && atual.estoque === d.estoque && atual.tipo === d.tipo && atual.preco_a_partir === d.preco_a_partir && (atual.categoria || "") === (d.categoria || "") && (atual.descricao || "") === (d.descricao || "");
        acao = igual ? "igual" : "atualiza";
      }
      itens.push({ linha, acao, dados: d, antes: atual ? { nome: atual.nome, precoCentavos: atual.preco_centavos, estoque: atual.estoque } : null });
    } catch (e) {
      erros.push({ linha, erro: (e.message || String(e)).replace(/^./, (c) => c.toUpperCase()) });
    }
  });
  const resumo = { novos: itens.filter((i) => i.acao === "novo").length, atualizados: itens.filter((i) => i.acao === "atualiza").length, iguais: itens.filter((i) => i.acao === "igual").length };
  return { itens, erros, resumo };
}

async function importarCsv(empresaId, texto, { aplicar = false } = {}) {
  const a = await analisarCsv(empresaId, texto);
  const amostra = a.itens.filter((i) => i.acao !== "igual").slice(0, 8).map((i) => ({
    acao: i.acao, linha: i.linha, sku: i.dados.sku || null, nome: i.dados.nome, preco: (i.dados.preco_a_partir ? "a partir de " : "") + v.BRL(i.dados.preco_centavos), estoque: i.dados.estoque, servico: i.dados.tipo === "servico",
    antes: i.antes ? { preco: v.BRL(i.antes.precoCentavos), estoque: i.antes.estoque } : null,
  }));
  if (a.erros.length) {
    return { ok: false, aplicado: false, resumo: a.resumo, erros: a.erros.slice(0, 50), totalErros: a.erros.length,
      mensagem: `Nada foi importado: ${a.erros.length} linha(s) com problema. Corrija o arquivo e envie de novo.` };
  }
  if (!aplicar) return { ok: true, aplicado: false, resumo: a.resumo, amostra };
  await db.tx(async (q) => {
    for (const it of a.itens) {
      if (it.acao === "igual") continue;
      const d = it.dados;
      if (it.acao === "atualiza") {
        await q("UPDATE produtos SET nome=$3, categoria=$4, descricao=$5, preco_centavos=$6, estoque=$7, tipo=$8, preco_a_partir=$9, atualizado_em=now() WHERE empresa_id=$1 AND sku=$2",
          [empresaId, d.sku, d.nome, d.categoria || "", d.descricao || "", d.preco_centavos, d.estoque, d.tipo, d.preco_a_partir]);
      } else {
        let sku = d.sku;
        if (!sku) {
          for (;;) {
            const [{ ultimo_sku }] = await q("UPDATE empresas SET ultimo_sku = ultimo_sku + 1 WHERE id = $1 RETURNING ultimo_sku", [empresaId]);
            sku = "P" + String(ultimo_sku).padStart(4, "0");
            if (!(await q("SELECT 1 FROM produtos WHERE empresa_id=$1 AND sku=$2", [empresaId, sku]))[0]) break;
          }
        }
        await q("INSERT INTO produtos (empresa_id, sku, nome, categoria, descricao, preco_centavos, estoque, origem, tipo, preco_a_partir) VALUES ($1,$2,$3,$4,$5,$6,$7,'manual',$8,$9)",
          [empresaId, sku, d.nome, d.categoria || "", d.descricao || "", d.preco_centavos, d.estoque, d.tipo, d.preco_a_partir]);
      }
    }
    await atividade.registrar(empresaId, { acao: "importou produtos de um arquivo CSV", detalhe: `${a.resumo.novos} novo(s) · ${a.resumo.atualizados} atualizado(s) · ${a.resumo.iguais} sem mudança`, categoria: "catalogo" }, q);
  });
  return { ok: true, aplicado: true, resumo: a.resumo, mensagem: `Importação concluída: ${a.resumo.novos} novo(s) e ${a.resumo.atualizados} atualizado(s).` };
}

module.exports = { listar, porSku, criar, atualizar, remover, buscar, publico, exportarCsv, importarCsv, normalizar, filtrarPorTermo, definirImagem, removerImagem };
