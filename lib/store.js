// Fonte única da verdade do Pontus — server-side.
//
// Persistência: Vercel Blob (store "pontus-store", região gru1, token na env
// BLOB_READ_WRITE_TOKEN, criada automaticamente quando o store foi ligado ao
// projeto). O estado inteiro (loja + catálogo + pedidos) vive num único
// objeto JSON em "pontus/store.json" no Blob.
// Sem token (dev local sem .env): cai para um arquivo local data/state.json.
// Nunca inventa dados: o seed é data/default-state.json (TecnoPonto, fictícia).
const fs = require("fs");
const path = require("path");

const BLOB_KEY = "pontus/store.json";
const LOCAL_STATE = path.join(__dirname, "..", "data", "state.json");
const DEFAULT_STATE = path.join(__dirname, "..", "data", "default-state.json");

let memCache = null; // cache por invocação (serverless é efêmero)

function defaultState() {
  const raw = fs.readFileSync(DEFAULT_STATE, "utf-8");
  const s = JSON.parse(raw);
  return { loja: s.loja, catalogo: s.catalogo, pedidos: Array.isArray(s.pedidos) ? s.pedidos : [], versao: 1, atualizadoEm: new Date().toISOString() };
}

function validarEstado(s) {
  if (!s || typeof s !== "object") throw new Error("estado inválido");
  if (!s.loja || typeof s.loja.nome !== "string" || !s.loja.nome.trim()) throw new Error("loja.nome é obrigatório");
  if (!Array.isArray(s.catalogo)) throw new Error("catalogo deve ser uma lista");
  for (const p of s.catalogo) {
    if (!p.id || !p.nome || typeof p.preco !== "number" || typeof p.estoque !== "number") throw new Error("produto inválido no catálogo");
  }
  if (!Array.isArray(s.pedidos)) s.pedidos = [];
  return s;
}

function blobToken() {
  return process.env.BLOB_READ_WRITE_TOKEN || "";
}

async function lerBlob() {
  const { list } = require("@vercel/blob");
  const { blobs } = await list({ prefix: BLOB_KEY });
  const b = blobs.find((x) => x.pathname === BLOB_KEY);
  if (!b) return null;
  const res = await fetch(b.url, { cache: "no-store" });
  if (!res.ok) throw new Error("falha ao ler o Blob: HTTP " + res.status);
  return validarEstado(await res.json());
}

async function escreverBlob(estado) {
  const { put } = require("@vercel/blob");
  await put(BLOB_KEY, JSON.stringify(estado, null, 2), {
    access: "public",
    addRandomSuffix: false,
    contentType: "application/json",
    allowOverwrite: true,
  });
}

function lerLocal() {
  if (!fs.existsSync(LOCAL_STATE)) return null;
  return validarEstado(JSON.parse(fs.readFileSync(LOCAL_STATE, "utf-8")));
}

function escreverLocal(estado) {
  fs.mkdirSync(path.dirname(LOCAL_STATE), { recursive: true });
  fs.writeFileSync(LOCAL_STATE, JSON.stringify(estado, null, 2));
}

// Carrega o estado. Se não existe nada persistido, semeia com o padrão e salva.
async function carregar() {
  if (memCache) return memCache;
  let estado = null;
  let origem = "seed";
  try {
    if (blobToken()) {
      estado = await lerBlob();
      origem = estado ? "blob" : "seed";
    } else {
      estado = lerLocal();
      origem = estado ? "local" : "seed";
    }
  } catch (e) {
    console.error("[pontus/store] falha ao carregar persistência:", e.message);
    estado = null;
  }
  if (!estado) {
    estado = defaultState();
    try { await salvar(estado); } catch (e) { console.error("[pontus/store] falha ao semear:", e.message); }
  }
  estado._origem = origem;
  memCache = estado;
  return estado;
}

async function salvar(estado) {
  validarEstado(estado);
  estado.versao = (estado.versao || 0) + 1;
  estado.atualizadoEm = new Date().toISOString();
  if (blobToken()) await escreverBlob(estado);
  else escreverLocal(estado);
  memCache = estado;
  return estado;
}

function fonte() {
  return blobToken() ? "vercel-blob" : "local-file";
}

function publico(estado) {
  const { _origem, ...resto } = estado;
  return resto;
}

module.exports = { carregar, salvar, validarEstado, defaultState, fonte, publico };
