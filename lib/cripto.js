// Cifra as chaves de API das empresas (AES-256-GCM) antes de gravar no banco.
// Chave mestra: VITRINE_SEGREDO (aceita o antigo PONTUS_SEGREDO) (obrigatória em produção). Em dev, se não
// existir, é gerada uma vez em data/.segredo-dev (fora do git).
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

let chaveMestra = null;

function mestra() {
  if (chaveMestra) return chaveMestra;
  let segredo = (process.env.VITRINE_SEGREDO || process.env.PONTUS_SEGREDO);
  if (!segredo) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("VITRINE_SEGREDO não configurado: defina essa variável de ambiente antes de salvar integrações.");
    }
    const arq = path.join(__dirname, "..", "data", ".segredo-dev");
    if ((process.env.VITRINE_DB || process.env.PONTUS_DB) === "memoria") segredo = "segredo-de-teste";
    else if (fs.existsSync(arq)) segredo = fs.readFileSync(arq, "utf-8").trim();
    else {
      segredo = crypto.randomBytes(32).toString("base64");
      fs.mkdirSync(path.dirname(arq), { recursive: true });
      fs.writeFileSync(arq, segredo, { mode: 0o600 });
    }
  }
  chaveMestra = crypto.createHash("sha256").update(segredo).digest();
  return chaveMestra;
}

function cifrar(texto) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", mestra(), iv);
  const enc = Buffer.concat([c.update(String(texto), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

function decifrar(pacote) {
  if (!pacote) return "";
  const [ver, iv, tag, enc] = String(pacote).split(".");
  if (ver !== "v1") throw new Error("formato de chave cifrada desconhecido");
  const d = crypto.createDecipheriv("aes-256-gcm", mestra(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
}

module.exports = { cifrar, decifrar };
