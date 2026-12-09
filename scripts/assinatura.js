// Ajuste manual da assinatura (quando um pagamento não foi ligado à empresa).
//   node scripts/assinatura.js <slug>                 mostra a situação
//   node scripts/assinatura.js <slug> ativa 30        ativa por 30 dias
//   node scripts/assinatura.js <slug> cortesia        grátis, sem prazo
//   node scripts/assinatura.js <slug> pendente        tira do ar até assinar
// Usa o mesmo banco do servidor (DATABASE_URL).
const db = require("../lib/db");
const atividade = require("../lib/atividade");
const assinatura = require("../lib/assinatura");

(async () => {
  const [slug, status, dias] = process.argv.slice(2);
  if (!slug) { console.log("Uso: node scripts/assinatura.js <slug> [ativa <dias> | cortesia | pendente | cancelada]"); process.exit(1); }
  await db.iniciar();
  const e = await db.one("SELECT * FROM empresas WHERE slug = $1", [slug]);
  if (!e) { console.error(`Empresa "${slug}" não encontrada.`); process.exit(1); }
  if (status) {
    if (!["ativa", "cortesia", "pendente", "cancelada"].includes(status)) { console.error("Situação inválida."); process.exit(1); }
    const ate = status === "ativa" ? new Date(Date.now() + (Number(dias) || 30) * 86400000) : status === "cancelada" ? new Date() : null;
    await db.query("UPDATE empresas SET assinatura_status = $2, assinatura_ate = $3, assinatura_atualizada_em = now() WHERE id = $1", [e.id, status, ate]);
    await atividade.registrar(e.id, { ator_tipo: "plataforma", ator_nome: "Equipe Vitrine", acao: `ajustou a assinatura para ${status}`, detalhe: ate ? `até ${ate.toLocaleDateString("pt-BR")}` : "", categoria: "empresa" });
  }
  const atual = await db.one("SELECT * FROM empresas WHERE id = $1", [e.id]);
  console.log({ empresa: atual.nome, ...assinatura.publica(atual) });
  await db.fechar();
})().catch((err) => { console.error(err); process.exit(1); });
