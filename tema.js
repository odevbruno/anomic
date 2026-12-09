// Tema claro/escuro da Vitrine. Preferência pessoal, guardada no navegador.
// O script inline no <head> já aplicou o tema antes da primeira pintura;
// aqui ficam a troca, o observador do sistema e os controles.
(function () {
  var CHAVE = "vitrine.tema"; // "sistema" | "claro" | "escuro"
  var midia = window.matchMedia("(prefers-color-scheme: dark)");

  function preferencia() {
    try { return localStorage.getItem(CHAVE) || "sistema"; } catch (e) { return "sistema"; }
  }
  function escuro(p) { return p === "escuro" || (p === "sistema" && midia.matches); }
  function aplicar() {
    var p = preferencia();
    document.documentElement.classList.toggle("dark", escuro(p));
    document.querySelectorAll("[data-tema-opcao]").forEach(function (el) {
      el.setAttribute("aria-checked", String(el.getAttribute("data-tema-opcao") === p));
    });
    document.querySelectorAll("[data-tema-alternar]").forEach(function (el) {
      el.setAttribute("aria-label", escuro(p) ? "Mudar para tema claro" : "Mudar para tema escuro");
      el.setAttribute("title", escuro(p) ? "Tema claro" : "Tema escuro");
    });
  }
  function definir(p) {
    try { localStorage.setItem(CHAVE, p); } catch (e) { /* sem armazenamento: vale só nesta página */ }
    aplicar();
  }

  midia.addEventListener("change", aplicar);
  document.addEventListener("click", function (e) {
    var op = e.target.closest("[data-tema-opcao]");
    if (op) return definir(op.getAttribute("data-tema-opcao"));
    if (e.target.closest("[data-tema-alternar]")) definir(escuro(preferencia()) ? "claro" : "escuro");
  });
  document.addEventListener("DOMContentLoaded", aplicar);
  window.vitrineTema = { definir: definir, preferencia: preferencia };
})();
