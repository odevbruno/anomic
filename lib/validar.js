// Validação de dados de produto. Regra da Vitrine: nada é "consertado" em
// silêncio. Se o valor não é claramente válido, vira erro legível.

class ErroValidacao extends Error {}

// Converte preço (número ou texto em formato BR/US) para centavos.
// Aceita: 249.9 | "249,90" | "249.90" | "1.299,00" | "R$ 1.299,00"
// Recusa: negativo, vazio, texto, mais de 2 casas decimais, formato ambíguo ("1.299").
function precoParaCentavos(v, campo = "preço") {
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v < 0) throw new ErroValidacao(`${campo} inválido: ${v}`);
    const c = Math.round(v * 100);
    if (Math.abs(c - v * 100) > 1e-6) throw new ErroValidacao(`${campo} com mais de 2 casas decimais: ${v}`);
    return c;
  }
  if (typeof v !== "string") throw new ErroValidacao(`${campo} ausente ou em formato desconhecido`);
  let s = v.trim().replace(/^R\$\s*/i, "");
  if (!s) throw new ErroValidacao(`${campo} vazio`);
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else if (/^\d+(\.\d{1,2})?$/.test(s)) { /* ok */ }
  else throw new ErroValidacao(`${campo} em formato não reconhecido: "${v}"`);
  return precoParaCentavos(Number(s), campo);
}

function estoqueInteiro(v, campo = "estoque") {
  let n = v;
  if (typeof v === "string" && /^\s*\d+\s*$/.test(v)) n = Number(v);
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0) {
    throw new ErroValidacao(`${campo} deve ser um número inteiro ≥ 0 (recebido: ${JSON.stringify(v)})`);
  }
  if (n > 10_000_000) throw new ErroValidacao(`${campo} grande demais: ${n}`);
  return n;
}

function textoObrigatorio(v, campo, max = 200) {
  if (typeof v === "number") v = String(v);
  if (typeof v !== "string" || !v.trim()) throw new ErroValidacao(`${campo} é obrigatório`);
  if (v.trim().length > max) throw new ErroValidacao(`${campo} muito longo (máx. ${max} caracteres)`);
  return v.trim();
}

function textoOpcional(v, campo, max = 2000) {
  if (v == null || v === "") return "";
  if (typeof v === "number") v = String(v);
  if (typeof v !== "string") throw new ErroValidacao(`${campo} deve ser texto`);
  if (v.trim().length > max) throw new ErroValidacao(`${campo} muito longo (máx. ${max} caracteres)`);
  return v.trim();
}

function sku(v) {
  const s = textoObrigatorio(v, "código (SKU)", 64);
  if (!/^[A-Za-z0-9._\-\/]+$/.test(s)) throw new ErroValidacao(`código (SKU) com caracteres inválidos: "${s}" (use letras, números, . _ - /)`);
  return s.toUpperCase();
}

// Telefone brasileiro → só dígitos com DDI 55.
function telefone(v, campo = "telefone") {
  const d = String(v == null ? "" : v).replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return "55" + d;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d;
  throw new ErroValidacao(`${campo} inválido: informe DDD + número (ex.: 71 99999-0000)`);
}

function formatarTelefone(d) {
  const m = String(d || "").match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : String(d || "");
}

const BRL = (centavos) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");

module.exports = { ErroValidacao, precoParaCentavos, estoqueInteiro, textoObrigatorio, textoOpcional, sku, telefone, formatarTelefone, BRL };
