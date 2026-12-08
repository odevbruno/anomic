// Integração com o sistema que a empresa já usa (ERP, PDV, loja virtual…).
//
// A empresa informa, a partir da documentação do fornecedor:
//   - URL base e caminho da listagem de produtos (ex.: https://api.erp.com + /v1/produtos)
//   - como a chave vai na requisição (Bearer, header com nome, parâmetro de URL)
//   - onde está a lista na resposta (ex.: "data" ou "retorno.produtos")
//   - qual campo da resposta é o código, nome, preço e estoque (e opcionais)
//
// Regras de segurança dos dados:
//   - "Testar" nunca grava nada.
//   - "Sincronizar" é tudo-ou-nada: se UM item vier inválido, nada é importado
//     e o erro aparece legível no painel.
//   - Produtos que sumiram da API são desativados (não apagados).
//   - Produtos cadastrados à mão não são tocados.
const dns = require("dns").promises;
const net = require("net");
const db = require("./db");
const { ErroHttp } = require("./http");
const { cifrar, decifrar } = require("./cripto");
const v = require("./validar");

const TIMEOUT_MS = Number(process.env.PONTUS_INTEGRACAO_TIMEOUT_MS || 15000);
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGINAS = 50;
const CAMPOS_OBRIG = ["sku", "nome", "preco", "estoque"];
const CAMPOS_OPC = ["categoria", "descricao"];

class ErroIntegracao extends Error {
  constructor(mensagem, detalhe) { super(mensagem); this.detalhe = detalhe; }
}

// ---------- Configuração ----------
function publica(row) {
  if (!row) return null;
  return {
    baseUrl: row.base_url, caminho: row.caminho, authTipo: row.auth_tipo, authNome: row.auth_nome,
    chaveConfigurada: !!row.chave_cifrada, chaveFinal: row.chave_final ? "••••" + row.chave_final : "",
    listaEm: row.lista_em, mapeamento: row.mapeamento, paginaParam: row.pagina_param,
    ultimoSyncEm: row.ultimo_sync_em, ultimoStatus: row.ultimo_status, ultimoResumo: row.ultimo_resumo,
  };
}

function lerConfig(body, atual) {
  const erro = (msg) => { throw new ErroHttp(400, msg); };
  const cfg = {
    base_url: String(body.baseUrl ?? atual?.base_url ?? "").trim(),
    caminho: String(body.caminho ?? atual?.caminho ?? "").trim(),
    auth_tipo: String(body.authTipo ?? atual?.auth_tipo ?? "bearer").trim(),
    auth_nome: String(body.authNome ?? atual?.auth_nome ?? "").trim(),
    lista_em: String(body.listaEm ?? atual?.lista_em ?? "").trim(),
    pagina_param: String(body.paginaParam ?? atual?.pagina_param ?? "").trim(),
    mapeamento: body.mapeamento ?? atual?.mapeamento ?? {},
  };
  let u;
  try { u = new URL(cfg.base_url); } catch (e) { erro("URL base inválida. Use o endereço completo, ex.: https://api.seusistema.com.br"); }
  if (!/^https?:$/.test(u.protocol)) erro("A URL base precisa começar com https://");
  if (u.protocol === "http:" && !redeLocalPermitida()) erro("Use https:// na URL base (conexões sem criptografia não são aceitas).");
  if (cfg.caminho && !/^\/?[\w\-./~%:@!$&'()*+,;=?]*$/.test(cfg.caminho)) erro("Caminho da listagem inválido.");
  if (!["bearer", "header", "query", "nenhuma"].includes(cfg.auth_tipo)) erro("Tipo de autenticação inválido.");
  if ((cfg.auth_tipo === "header" || cfg.auth_tipo === "query") && !/^[A-Za-z0-9_\-]{1,64}$/.test(cfg.auth_nome)) {
    erro(cfg.auth_tipo === "header" ? "Informe o nome do header da chave (ex.: X-API-Key)." : "Informe o nome do parâmetro da chave (ex.: apikey).");
  }
  if (cfg.pagina_param && !/^[A-Za-z0-9_\-]{1,64}$/.test(cfg.pagina_param)) erro("Nome do parâmetro de página inválido.");
  if (typeof cfg.mapeamento !== "object" || Array.isArray(cfg.mapeamento)) erro("Mapeamento de campos inválido.");
  const mapa = {};
  for (const c of [...CAMPOS_OBRIG, ...CAMPOS_OPC]) {
    const val = String(cfg.mapeamento[c] ?? "").trim();
    if (!val && CAMPOS_OBRIG.includes(c)) erro(`Informe qual campo da API corresponde a "${c}".`);
    if (val) mapa[c] = val;
  }
  cfg.mapeamento = mapa;
  // Chave: se vier vazia na edição, mantém a atual.
  const novaChave = body.chave != null ? String(body.chave).trim() : "";
  cfg.chave = novaChave || (atual?.chave_cifrada ? decifrar(atual.chave_cifrada) : "");
  if (cfg.auth_tipo !== "nenhuma" && !cfg.chave) erro("Informe a chave da API.");
  return cfg;
}

async function linha(empresaId) { return db.one("SELECT * FROM integracoes WHERE empresa_id = $1", [empresaId]); }
async function obter(empresaId) { return publica(await linha(empresaId)); }

async function salvar(empresaId, body) {
  const cfg = lerConfig(body || {}, await linha(empresaId));
  const row = await db.one(
    `INSERT INTO integracoes (empresa_id, base_url, caminho, auth_tipo, auth_nome, chave_cifrada, chave_final, lista_em, mapeamento, pagina_param)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (empresa_id) DO UPDATE SET base_url=$2, caminho=$3, auth_tipo=$4, auth_nome=$5, chave_cifrada=$6,
       chave_final=$7, lista_em=$8, mapeamento=$9, pagina_param=$10, atualizado_em=now()
     RETURNING *`,
    [empresaId, cfg.base_url, cfg.caminho, cfg.auth_tipo, cfg.auth_nome, cfg.chave ? cifrar(cfg.chave) : "",
      cfg.chave ? cfg.chave.slice(-4) : "", cfg.lista_em, JSON.stringify(cfg.mapeamento), cfg.pagina_param]
  );
  return publica(row);
}

async function remover(empresaId) {
  await db.query("DELETE FROM integracoes WHERE empresa_id = $1", [empresaId]);
  return { ok: true };
}

// ---------- Rede (com proteção contra acesso à rede interna) ----------
function redeLocalPermitida() { return process.env.PONTUS_PERMITIR_REDE_LOCAL === "1"; }

function ipPrivado(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const s = ip.toLowerCase();
  if (s.startsWith("::ffff:")) return ipPrivado(s.slice(7));
  return s === "::1" || s === "::" || s.startsWith("fc") || s.startsWith("fd") || s.startsWith("fe80");
}

async function checarDestino(url) {
  if (redeLocalPermitida()) return;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  let ips;
  try {
    ips = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  } catch (e) {
    throw new ErroIntegracao(`Não encontrei o endereço "${host}". Confira a URL base na documentação do seu sistema.`);
  }
  if (ips.some((x) => ipPrivado(x.address))) {
    throw new ErroIntegracao(`O endereço "${host}" aponta para uma rede interna, que o Pontus não acessa. Use a URL pública da API.`);
  }
}

function montarUrl(cfg, pagina) {
  const base = cfg.base_url.replace(/\/+$/, "");
  const cam = cfg.caminho ? "/" + cfg.caminho.replace(/^\/+/, "") : "";
  const u = new URL(base + cam);
  if (cfg.auth_tipo === "query") u.searchParams.set(cfg.auth_nome, cfg.chave);
  if (cfg.pagina_param && pagina) u.searchParams.set(cfg.pagina_param, String(pagina));
  return u;
}

function urlSemChave(u, cfg) {
  const c = new URL(u);
  if (cfg.auth_tipo === "query") c.searchParams.set(cfg.auth_nome, "****");
  return c.toString();
}

async function buscarPagina(cfg, pagina) {
  const url = montarUrl(cfg, pagina);
  await checarDestino(url);
  const headers = { Accept: "application/json", "User-Agent": "Pontus/2.0 (+catalogo)" };
  if (cfg.auth_tipo === "bearer") headers.Authorization = `Bearer ${cfg.chave}`;
  if (cfg.auth_tipo === "header") headers[cfg.auth_nome] = cfg.chave;
  const onde = urlSemChave(url, cfg);
  let res;
  try {
    res = await fetch(url, { headers, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    if (e.name === "TimeoutError" || e.name === "AbortError") throw new ErroIntegracao(`A API não respondeu em ${TIMEOUT_MS / 1000} segundos.`, onde);
    throw new ErroIntegracao("Não foi possível conectar na API. Confira a URL base e se o serviço está no ar.", `${onde} — ${e.cause?.code || e.message}`);
  }
  if (res.status >= 300 && res.status < 400) {
    throw new ErroIntegracao(`A API respondeu com redirecionamento (HTTP ${res.status}). Use a URL final indicada na documentação.`, `${onde} → ${res.headers.get("location") || "?"}`);
  }
  const texto = await lerLimitado(res);
  if (!res.ok) {
    const trecho = texto.slice(0, 300).replace(/\s+/g, " ");
    const dicas = {
      400: "A API recusou a requisição (parâmetros inválidos). Confira o caminho e os parâmetros.",
      401: "A API recusou a chave (HTTP 401). Confira a chave e o tipo de autenticação.",
      403: "A chave não tem permissão para listar produtos (HTTP 403). Confira as permissões da chave no seu sistema.",
      404: "Caminho não encontrado na API (HTTP 404). Confira a URL base e o caminho da listagem.",
      429: "A API limitou as requisições (HTTP 429). Aguarde alguns minutos e tente de novo.",
    };
    const msg = dicas[res.status] || (res.status >= 500 ? `A API do seu sistema está com erro (HTTP ${res.status}). Tente de novo mais tarde.` : `A API respondeu com erro HTTP ${res.status}.`);
    throw new ErroIntegracao(msg, `${onde} — resposta: ${trecho || "(vazia)"}`);
  }
  try {
    return JSON.parse(texto);
  } catch (e) {
    throw new ErroIntegracao("A API não devolveu JSON. Confira se o caminho aponta para a listagem de produtos da API (não para uma página do site).", `${onde} — início da resposta: ${texto.slice(0, 120)}`);
  }
}

async function lerLimitado(res) {
  const reader = res.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_BYTES) { reader.cancel(); throw new ErroIntegracao("A resposta da API passou de 10 MB. Use paginação (parâmetro de página)."); }
    partes.push(value);
  }
  return Buffer.concat(partes.map((p) => Buffer.from(p))).toString("utf8");
}

// ---------- Mapeamento ----------
function pegar(obj, caminho) {
  if (!caminho) return obj;
  let atual = obj;
  for (const parte of caminho.split(".")) {
    if (atual == null) return undefined;
    atual = Array.isArray(atual) && /^\d+$/.test(parte) ? atual[Number(parte)] : atual[parte];
  }
  return atual;
}

function extrairLista(json, cfg) {
  const lista = pegar(json, cfg.lista_em);
  if (!Array.isArray(lista)) {
    const chaves = json && typeof json === "object" && !Array.isArray(json) ? Object.keys(json).slice(0, 10).join(", ") : typeof json;
    throw new ErroIntegracao(
      cfg.lista_em ? `Não encontrei uma lista em "${cfg.lista_em}" na resposta da API.` : "A resposta da API não é uma lista. Informe em “Lista de produtos em” onde a lista está.",
      `Campos no topo da resposta: ${chaves}`
    );
  }
  return lista;
}

function mapear(itens, cfg, posicaoInicial = 0) {
  const validos = [];
  const erros = [];
  const vistos = new Set();
  itens.forEach((item, i) => {
    const pos = posicaoInicial + i + 1;
    const mp = cfg.mapeamento;
    const bruto = pegar(item, mp.sku);
    try {
      if (!item || typeof item !== "object") throw new v.ErroValidacao("item não é um objeto");
      const faltando = CAMPOS_OBRIG.filter((c) => pegar(item, mp[c]) === undefined || pegar(item, mp[c]) === null);
      if (faltando.length) throw new v.ErroValidacao(`campo(s) ausente(s): ${faltando.map((c) => `${c} ← "${mp[c]}"`).join(", ")}`);
      const p = {
        sku: v.sku(pegar(item, mp.sku)),
        nome: v.textoObrigatorio(pegar(item, mp.nome), "nome", 200),
        preco_centavos: v.precoParaCentavos(pegar(item, mp.preco), "preço"),
        estoque: v.estoqueInteiro(pegar(item, mp.estoque), "estoque"),
        categoria: mp.categoria ? v.textoOpcional(pegar(item, mp.categoria), "categoria", 80) : "",
        descricao: mp.descricao ? v.textoOpcional(pegar(item, mp.descricao), "descrição", 2000) : "",
      };
      if (vistos.has(p.sku)) throw new v.ErroValidacao(`código ${p.sku} repetido na resposta da API`);
      vistos.add(p.sku);
      validos.push(p);
    } catch (e) {
      if (!(e instanceof v.ErroValidacao)) throw e;
      erros.push({ posicao: pos, codigo: bruto == null ? "" : String(bruto), motivo: e.message });
    }
  });
  return { validos, erros };
}

async function buscarTudo(cfg, { soPrimeiraPagina = false } = {}) {
  const todos = [];
  let paginas = 0;
  let assinaturaAnterior = null;
  for (let pagina = cfg.pagina_param ? 1 : 0; ; pagina++) {
    const json = await buscarPagina(cfg, pagina);
    const lista = extrairLista(json, cfg);
    paginas++;
    if (!lista.length) break;
    const assinatura = JSON.stringify(lista[0]);
    if (assinatura === assinaturaAnterior) break; // API ignorou o parâmetro de página
    assinaturaAnterior = assinatura;
    todos.push(...lista);
    if (!cfg.pagina_param || soPrimeiraPagina) break;
    if (paginas >= MAX_PAGINAS) throw new ErroIntegracao(`A API tem mais de ${MAX_PAGINAS} páginas. Aumente o tamanho da página no seu sistema, se possível.`);
  }
  return { itens: todos, paginas };
}

function resumoErros(erros) {
  const linhas = erros.slice(0, 5).map((e) => `item ${e.posicao}${e.codigo ? ` (código ${e.codigo})` : ""}: ${e.motivo}`);
  return `${erros.length} item(ns) com problema. Nada foi importado. ` + linhas.join("; ") + (erros.length > 5 ? "; …" : "");
}

// ---------- Ações ----------
async function testar(empresaId, body) {
  const cfg = lerConfig(body || {}, await linha(empresaId));
  try {
    const { itens } = await buscarTudo(cfg, { soPrimeiraPagina: true });
    const { validos, erros } = mapear(itens, cfg);
    return {
      ok: erros.length === 0 && validos.length > 0,
      recebidos: itens.length,
      validos: validos.length,
      amostra: validos.slice(0, 5).map((p) => ({ ...p, precoFormatado: v.BRL(p.preco_centavos) })),
      erros: erros.slice(0, 20),
      mensagem: !itens.length ? "A API respondeu, mas a lista de produtos veio vazia."
        : erros.length ? resumoErros(erros).replace("Nada foi importado. ", "")
        : `Conexão OK: ${validos.length} produto(s) lidos na primeira página. Nada foi gravado ainda.`,
    };
  } catch (e) {
    if (e instanceof ErroIntegracao) return { ok: false, mensagem: e.message, detalhe: e.detalhe };
    throw e;
  }
}

async function registrar(empresaId, status, resumo) {
  await db.query("UPDATE integracoes SET ultimo_sync_em = now(), ultimo_status = $2, ultimo_resumo = $3 WHERE empresa_id = $1", [empresaId, status, resumo]);
}

async function sincronizar(empresaId) {
  const row = await linha(empresaId);
  if (!row) throw new ErroHttp(404, "Nenhuma integração configurada. Salve a configuração primeiro.");
  let cfg;
  try { cfg = { ...row, chave: decifrar(row.chave_cifrada) }; }
  catch (e) { throw new ErroHttp(500, "Não foi possível ler a chave salva. Informe a chave de novo e salve."); }
  let validos;
  try {
    const { itens } = await buscarTudo(cfg);
    const m = mapear(itens, cfg);
    if (m.erros.length) {
      const resumo = resumoErros(m.erros);
      await registrar(empresaId, "erro", resumo);
      return { ok: false, mensagem: resumo, erros: m.erros.slice(0, 50) };
    }
    if (!m.validos.length) {
      const resumo = "A API devolveu 0 produtos. Por segurança, nada foi alterado no catálogo.";
      await registrar(empresaId, "erro", resumo);
      return { ok: false, mensagem: resumo };
    }
    validos = m.validos;
  } catch (e) {
    if (!(e instanceof ErroIntegracao)) throw e;
    await registrar(empresaId, "erro", e.message);
    return { ok: false, mensagem: e.message, detalhe: e.detalhe };
  }

  try {
    const r = await db.tx(async (q) => {
      const existentes = await q("SELECT id, sku, origem FROM produtos WHERE empresa_id = $1", [empresaId]);
      const porSku = new Map(existentes.map((p) => [p.sku, p]));
      const conflitos = validos.filter((p) => porSku.get(p.sku)?.origem === "manual").map((p) => p.sku);
      if (conflitos.length) {
        throw new ErroIntegracao(`Os códigos ${conflitos.slice(0, 5).join(", ")}${conflitos.length > 5 ? "…" : ""} já existem como produtos cadastrados à mão. Remova-os do catálogo manual (ou mude o código) e sincronize de novo. Nada foi importado.`);
      }
      let novos = 0, atualizados = 0;
      for (const p of validos) {
        const ja = porSku.get(p.sku);
        if (ja) {
          await q(`UPDATE produtos SET nome=$2, categoria=$3, descricao=$4, preco_centavos=$5, estoque=$6, ativo=true, atualizado_em=now() WHERE id=$1`,
            [ja.id, p.nome, p.categoria, p.descricao, p.preco_centavos, p.estoque]);
          atualizados++;
        } else {
          await q(`INSERT INTO produtos (empresa_id, sku, nome, categoria, descricao, preco_centavos, estoque, origem) VALUES ($1,$2,$3,$4,$5,$6,$7,'api')`,
            [empresaId, p.sku, p.nome, p.categoria, p.descricao, p.preco_centavos, p.estoque]);
          novos++;
        }
      }
      const skus = validos.map((p) => p.sku);
      const desat = await q(`UPDATE produtos SET ativo=false, atualizado_em=now() WHERE empresa_id=$1 AND origem='api' AND ativo AND NOT (sku = ANY($2::text[])) RETURNING sku`, [empresaId, skus]);
      return { novos, atualizados, desativados: desat.length };
    });
    const resumo = `${validos.length} produto(s) sincronizado(s): ${r.novos} novo(s), ${r.atualizados} atualizado(s), ${r.desativados} desativado(s) por não virem mais da API.`;
    await registrar(empresaId, "ok", resumo);
    return { ok: true, mensagem: resumo, ...r };
  } catch (e) {
    if (!(e instanceof ErroIntegracao)) throw e;
    await registrar(empresaId, "erro", e.message);
    return { ok: false, mensagem: e.message };
  }
}

async function sincronizarTodas() {
  const rows = await db.query("SELECT empresa_id FROM integracoes");
  const resultados = [];
  for (const r of rows) {
    try { resultados.push({ empresaId: r.empresa_id, ...(await sincronizar(r.empresa_id)) }); }
    catch (e) { resultados.push({ empresaId: r.empresa_id, ok: false, mensagem: e.message }); }
  }
  return { total: rows.length, resultados };
}

module.exports = { obter, salvar, remover, testar, sincronizar, sincronizarTodas, mapear, extrairLista, ipPrivado, ErroIntegracao };
