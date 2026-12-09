// Foto do produto/serviço. Em produção fica no Vercel Blob (público, só leitura);
// sem BLOB_READ_WRITE_TOKEN (desenvolvimento e testes) fica em data/uploads e é servida por /api/imagens/<arquivo>.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { ErroHttp } = require("./http");

const LIMITE_BYTES = 1_500_000;
const PASTA_LOCAL = path.join(__dirname, "..", "data", "uploads");
const TIPOS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// Descobre o tipo pelos primeiros bytes; o que o navegador diz não vale (e SVG nunca entra).
function detectarTipo(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

function lerDados(dados) {
  if (typeof dados !== "string" || !dados) throw new ErroHttp(400, "Escolha uma foto.");
  const limpo = dados.replace(/^data:[^,]*,/, "");
  if (!/^[A-Za-z0-9+/=\s]+$/.test(limpo)) throw new ErroHttp(400, "Não consegui ler a foto. Tente outra.");
  const buf = Buffer.from(limpo, "base64");
  if (!buf.length) throw new ErroHttp(400, "A foto está vazia.");
  if (buf.length > LIMITE_BYTES) throw new ErroHttp(413, "A foto é grande demais (máximo de 1,5 MB). Use uma menor.");
  const tipo = detectarTipo(buf);
  if (!tipo) throw new ErroHttp(415, "Use uma foto JPG, PNG ou WebP.");
  return { buf, tipo };
}

function usaBlob() { return !!process.env.BLOB_READ_WRITE_TOKEN; }

let cliente = null; // permite trocar o cliente do Blob nos testes
function blob() { return cliente || require("@vercel/blob"); }
function _definirCliente(c) { cliente = c; }

// Guarda a foto e devolve { url, pathname }.
async function salvar(empresaId, sku, dados) {
  const { buf, tipo } = lerDados(dados);
  const nome = `lojas/${empresaId}/${String(sku).toLowerCase().replace(/[^a-z0-9_-]/g, "")}.${TIPOS[tipo]}`;
  if (usaBlob()) {
    const r = await blob().put(nome, buf, { access: "public", addRandomSuffix: true, contentType: tipo, cacheControlMaxAge: 31536000 });
    return { url: r.url, pathname: r.pathname };
  }
  if (process.env.VERCEL) throw new ErroHttp(503, "O envio de fotos ainda não está configurado neste ambiente.");
  const arq = `${empresaId}-${crypto.randomBytes(8).toString("hex")}.${TIPOS[tipo]}`;
  fs.mkdirSync(PASTA_LOCAL, { recursive: true });
  fs.writeFileSync(path.join(PASTA_LOCAL, arq), buf);
  return { url: `/api/imagens/${arq}`, pathname: `local/${arq}` };
}

// Apaga a foto antiga sem derrubar a operação se falhar (sobra no máximo um arquivo órfão).
async function apagar(pathname, url) {
  if (!pathname) return;
  try {
    if (pathname.startsWith("local/")) {
      const arq = path.basename(pathname);
      fs.rmSync(path.join(PASTA_LOCAL, arq), { force: true });
    } else if (usaBlob()) {
      await blob().del(url || pathname);
    }
  } catch (e) { console.error("Não consegui apagar a foto antiga:", e.message); }
}

// Para servir as fotos locais (só dev/testes).
function lerLocal(nome) {
  if (!/^[0-9]+-[a-f0-9]{16}\.(jpg|png|webp)$/.test(nome)) return null;
  const arq = path.join(PASTA_LOCAL, nome);
  if (!fs.existsSync(arq)) return null;
  const ext = nome.split(".").pop();
  return { buf: fs.readFileSync(arq), tipo: Object.keys(TIPOS).find((t) => TIPOS[t] === ext) };
}

module.exports = { salvar, apagar, lerLocal, detectarTipo, LIMITE_BYTES, _definirCliente };
