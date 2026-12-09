// Empresa de demonstração (TecnoPonto, fictícia), semeada a partir de
// data/default-state.json. Só roda fora de produção, ou com VITRINE_SEED_DEMO=1.
// Login do painel da demo: demo@vitrine.local / vitrine-demo
const fs = require("fs");
const path = require("path");
const db = require("./db");
const auth = require("./auth");
const v = require("./validar");

const DEMO_SLUG = "tecnoponto";
const DEMO_EMAIL = "demo@vitrine.local";
const DEMO_SENHA = "vitrine-demo";

function seedLigado() {
  if ((process.env.VITRINE_SEED_DEMO || process.env.PONTUS_SEED_DEMO) === "1") return true;
  if ((process.env.VITRINE_SEED_DEMO || process.env.PONTUS_SEED_DEMO) === "0") return false;
  return process.env.NODE_ENV !== "production";
}

let feito = null;
function garantirDemo() {
  if (!seedLigado()) return Promise.resolve(false);
  if (!feito) feito = semear().catch((e) => { feito = null; throw e; });
  return feito;
}

async function semear() {
  if (await db.one("SELECT 1 FROM empresas WHERE slug = $1", [DEMO_SLUG])) return false;
  const s = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "default-state.json"), "utf-8"));
  const l = s.loja;
  await db.tx(async (q) => {
    if ((await q("SELECT 1 FROM empresas WHERE slug = $1", [DEMO_SLUG]))[0]) return;
    const [e] = await q(
      `INSERT INTO empresas (slug, nome, segmento, whatsapp, whatsapp_numero, horario, entrega, pagamento, garantia, endereco, sobre, assinatura_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'cortesia') RETURNING id`,
      [DEMO_SLUG, l.nome, l.segmento, l.whatsapp, l.whatsappNumero, l.horario, l.entrega,
        "Pix, cartão e dinheiro, combinados no WhatsApp.", l.garantia, l.endereco, l.sobre]
    );
    for (const p of s.catalogo) {
      await q(
        `INSERT INTO produtos (empresa_id, sku, nome, categoria, descricao, preco_centavos, estoque, origem)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'manual')`,
        [e.id, v.sku(p.id), p.nome, p.categoria || "", p.desc || "", v.precoParaCentavos(p.preco), v.estoqueInteiro(p.estoque)]
      );
    }
    await q("INSERT INTO usuarios (empresa_id, email, senha_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING",
      [e.id, DEMO_EMAIL, auth.hashSenha(DEMO_SENHA)]);
  });
  return true;
}

module.exports = { garantirDemo, DEMO_SLUG, DEMO_EMAIL, DEMO_SENHA };
