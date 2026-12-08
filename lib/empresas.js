// Cadastro e dados da empresa.
const db = require("./db");
const auth = require("./auth");
const { ErroHttp } = require("./http");
const v = require("./validar");

const CAMPOS_TEXTO = ["segmento", "horario", "entrega", "pagamento", "garantia", "endereco", "sobre"];

function slugify(t) {
  return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "loja";
}

function publica(e) {
  if (!e) return null;
  return {
    id: e.id, slug: e.slug, nome: e.nome, segmento: e.segmento,
    whatsapp: e.whatsapp, whatsappNumero: e.whatsapp_numero,
    horario: e.horario, entrega: e.entrega, pagamento: e.pagamento,
    garantia: e.garantia, endereco: e.endereco, sobre: e.sobre,
  };
}

function lerDados(body, parcial) {
  const out = {};
  try {
    if (!parcial || body.nome !== undefined) out.nome = v.textoObrigatorio(body.nome, "nome da empresa", 120);
    const numero = body.whatsappNumero !== undefined ? body.whatsappNumero : body.whatsapp;
    if (!parcial || numero !== undefined) {
      out.whatsapp_numero = v.telefone(numero, "WhatsApp da empresa");
      out.whatsapp = v.formatarTelefone(out.whatsapp_numero);
    }
    for (const c of CAMPOS_TEXTO) if (body[c] !== undefined) out[c] = v.textoOpcional(body[c], c, 1000);
  } catch (e) {
    if (e instanceof v.ErroValidacao) throw new ErroHttp(400, e.message.charAt(0).toUpperCase() + e.message.slice(1) + ".");
    throw e;
  }
  return out;
}

async function slugLivre(q, base) {
  let s = base;
  for (let i = 2; i < 1000; i++) {
    const existe = (await q("SELECT 1 FROM empresas WHERE slug = $1", [s]))[0];
    if (!existe) return s;
    s = `${base}-${i}`;
  }
  throw new ErroHttp(409, "Não foi possível gerar um endereço único para a empresa.");
}

// Cria empresa + usuário dono + sessão, tudo numa transação.
async function cadastrar(req, res, body) {
  const dados = lerDados(body || {}, false);
  const email = auth.validarEmail(body.email);
  auth.validarSenha(body.senha);
  const senhaHash = auth.hashSenha(body.senha);
  return db.tx(async (q) => {
    if ((await q("SELECT 1 FROM usuarios WHERE email = $1", [email]))[0]) {
      throw new ErroHttp(409, "Já existe uma conta com esse e-mail. Faça login.");
    }
    const slug = await slugLivre(q, slugify(dados.nome));
    const cols = ["slug", ...Object.keys(dados)];
    const vals = [slug, ...Object.values(dados)];
    const [emp] = await q(
      `INSERT INTO empresas (${cols.join(", ")}) VALUES (${cols.map((_, i) => "$" + (i + 1)).join(", ")}) RETURNING *`,
      vals
    );
    const [u] = await q("INSERT INTO usuarios (empresa_id, email, senha_hash) VALUES ($1, $2, $3) RETURNING id", [emp.id, email, senhaHash]);
    await auth.criarSessao(req, res, u.id, q);
    await require("./atividade").registrar(emp.id, { acao: "criou a conta da empresa", detalhe: email, categoria: "empresa" }, q);
    return publica(emp);
  });
}

async function porId(id) { return db.one("SELECT * FROM empresas WHERE id = $1", [id]); }
async function porSlug(slug) { return db.one("SELECT * FROM empresas WHERE slug = $1", [String(slug || "").toLowerCase()]); }

async function atualizar(empresaId, body) {
  const dados = lerDados(body || {}, true);
  const chaves = Object.keys(dados);
  if (!chaves.length) return publica(await porId(empresaId));
  const sets = chaves.map((k, i) => `${k} = $${i + 2}`).join(", ");
  const row = await db.one(`UPDATE empresas SET ${sets} WHERE id = $1 RETURNING *`, [empresaId, ...Object.values(dados)]);
  await require("./atividade").registrar(empresaId, { acao: "atualizou os dados da empresa", detalhe: "Os assistentes já usam as informações novas.", categoria: "empresa" });
  return publica(row);
}

module.exports = { cadastrar, porId, porSlug, atualizar, publica, slugify };
