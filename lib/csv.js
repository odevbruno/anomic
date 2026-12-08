// CSV simples (sem dependências): leitura com aspas e detecção do separador,
// e escrita pensada para abrir direto no Excel brasileiro (; e BOM).

function detectarSeparador(texto) {
  const primeira = texto.split(/\r?\n/, 1)[0] || "";
  const conta = (c) => (primeira.match(new RegExp(c === "\t" ? "\\t" : "\\" + c, "g")) || []).length;
  const opcoes = [";", ",", "\t"].map((c) => [c, conta(c)]).sort((a, b) => b[1] - a[1]);
  return opcoes[0][1] > 0 ? opcoes[0][0] : ";";
}

// Devolve { linhas: string[][] }. Lança Error com mensagem legível se as aspas não fecham.
function ler(texto) {
  texto = String(texto || "").replace(/^﻿/, "");
  const sep = detectarSeparador(texto);
  const linhas = [];
  let campo = "", linha = [], aspas = false, i = 0;
  while (i < texto.length) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i += 2; continue; }
      if (c === '"') { aspas = false; i++; continue; }
      campo += c; i++; continue;
    }
    if (c === '"' && campo === "") { aspas = true; i++; continue; }
    if (c === sep) { linha.push(campo); campo = ""; i++; continue; }
    if (c === "\r") { i++; continue; }
    if (c === "\n") { linha.push(campo); linhas.push(linha); linha = []; campo = ""; i++; continue; }
    campo += c; i++;
  }
  if (aspas) throw new Error("Há um texto entre aspas que não foi fechado. Confira o arquivo.");
  if (campo !== "" || linha.length) { linha.push(campo); linhas.push(linha); }
  return { linhas: linhas.filter((l) => l.some((x) => String(x).trim() !== "")), separador: sep };
}

// Evita que o Excel execute fórmulas vindas de texto (=, +, -, @).
function seguro(v) {
  const s = String(v == null ? "" : v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}
function celula(v) {
  const s = seguro(v);
  return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function escrever(cabecalho, linhas) {
  return "﻿" + [cabecalho, ...linhas].map((l) => l.map(celula).join(";")).join("\r\n") + "\r\n";
}

module.exports = { ler, escrever, seguro };
