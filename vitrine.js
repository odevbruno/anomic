// Loja online pública da loja (/v/<slug>): busca, categorias, carrinho e pedido
// enviado pronto para o WhatsApp da loja. Regras (preço, estoque, limites)
// ficam no servidor; aqui só a tela.
(function () {
  var D = JSON.parse(document.getElementById("vt-dados").textContent);
  var loja = D.loja, produtos = D.produtos;
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var BRL = function (c) { return (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); };
  var norm = function (t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); };
  var CHAVE = "vitrine.carrinho." + loja.slug;
  var porCodigo = {};
  produtos.forEach(function (p) { porCodigo[p.codigo] = p; });

  var carrinho = {};
  try { carrinho = JSON.parse(localStorage.getItem(CHAVE) || "{}") || {}; } catch (e) { carrinho = {}; }
  Object.keys(carrinho).forEach(function (k) { if (!porCodigo[k] || !porCodigo[k].disponivel) delete carrinho[k]; });
  function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(carrinho)); } catch (e) { /* sem armazenamento */ } }

  var categoria = "", termo = "";

  // ---------- Categorias ----------
  var cats = [];
  produtos.forEach(function (p) { if (p.categoria && cats.indexOf(p.categoria) < 0) cats.push(p.categoria); });
  function renderCategorias() {
    var el = $("#vt-categorias");
    if (cats.length < 2) { el.classList.add("oculto"); return; }
    el.innerHTML = ['<button class="btn btn-sm ' + (categoria ? "btn-ghost" : "btn-tonal") + '" type="button" data-cat="" aria-pressed="' + !categoria + '">Tudo</button>']
      .concat(cats.map(function (c) { var at = c === categoria; return '<button class="btn btn-sm ' + (at ? "btn-tonal" : "btn-ghost") + '" type="button" data-cat="' + esc(c) + '" aria-pressed="' + at + '">' + esc(c) + "</button>"; })).join("");
  }
  $("#vt-categorias").addEventListener("click", function (e) {
    var b = e.target.closest("[data-cat]");
    if (!b) return;
    categoria = b.getAttribute("data-cat");
    renderCategorias(); renderLista();
  });

  // ---------- Lista ----------
  function controle(p) {
    if (!p.disponivel) return '<span class="tag tag-neutral">Esgotado</span>';
    var q = carrinho[p.codigo] || 0;
    if (!q) return '<button class="btn btn-outline btn-sm" type="button" data-mais="' + esc(p.codigo) + '" aria-label="Adicionar ' + esc(p.nome) + '">Adicionar</button>';
    return '<div class="vt-qtd" role="group" aria-label="Quantidade de ' + esc(p.nome) + '"><button class="btn btn-outline btn-icon btn-sm" type="button" data-menos="' + esc(p.codigo) + '" aria-label="Tirar um">−</button><span aria-live="polite">' + q + '</span><button class="btn btn-outline btn-icon btn-sm" type="button" data-mais="' + esc(p.codigo) + '" aria-label="Pôr mais um">+</button></div>';
  }
  function filtrados() {
    var termos = norm(termo).split(/\s+/).filter(function (t) { return t.length > 1; });
    return produtos.filter(function (p) {
      if (categoria && p.categoria !== categoria) return false;
      if (!termos.length) return true;
      var alvo = norm(p.codigo + " " + p.nome + " " + p.categoria + " " + p.descricao);
      return termos.every(function (t) { return alvo.indexOf(t) >= 0; });
    });
  }
  function renderLista() {
    var el = $("#vt-lista");
    if (!produtos.length) {
      el.innerHTML = '<div class="vazio"><h3>A loja ainda não publicou produtos aqui</h3><p>Fale direto com a ' + esc(loja.nome) + ' pelo WhatsApp.</p><a class="btn btn-primary" target="_blank" rel="noopener" href="https://wa.me/' + esc(loja.whatsappNumero) + '">Chamar no WhatsApp</a></div>';
      return;
    }
    var lista = filtrados();
    if (!lista.length) {
      var pergunta = "Olá! Vocês têm " + termo.trim() + "?";
      el.innerHTML = '<div class="vazio"><h3>Não achamos “' + esc(termo.trim() || categoria) + '” aqui</h3><p>A loja fica sabendo que alguém procurou. Se quiser, pergunte direto:</p><a class="btn btn-outline" target="_blank" rel="noopener" href="https://wa.me/' + esc(loja.whatsappNumero) + "?text=" + encodeURIComponent(pergunta) + '">Perguntar no WhatsApp da loja</a></div>';
      return;
    }
    el.innerHTML = lista.slice(0, 300).map(function (p) {
      return '<div class="vt-item' + (p.disponivel ? "" : " inativo") + '">' + (p.imagem ? '<img class="vt-foto" src="' + esc(p.imagem) + '" alt="' + esc(p.nome) + '" loading="lazy" width="72" height="72">' : "") + '<div class="vt-item-texto"><span class="vt-nome">' + esc(p.nome) + "</span>" +
        (p.descricao ? '<span class="apoio vt-desc">' + esc(p.descricao) + "</span>" : "") +
        '<span class="vt-preco">' + esc(p.precoFormatado) + "</span></div>" + controle(p) + "</div>";
    }).join("") + (lista.length > 300 ? '<p class="apoio" style="padding:12px 20px;margin:0">Mostrando 300 de ' + lista.length + ". Use a busca para achar o que precisa.</p>" : "");
  }
  function mudar(codigo, delta) {
    var p = porCodigo[codigo];
    if (!p || !p.disponivel) return;
    var q = Math.max(0, Math.min(999, (carrinho[codigo] || 0) + delta));
    if (q) carrinho[codigo] = q; else delete carrinho[codigo];
    salvar(); renderLista(); renderBarra(); if ($("#vt-dlg").open) renderCarrinho();
  }
  document.addEventListener("click", function (e) {
    var mais = e.target.closest("[data-mais]"), menos = e.target.closest("[data-menos]");
    if (mais) mudar(mais.getAttribute("data-mais"), 1);
    if (menos) mudar(menos.getAttribute("data-menos"), -1);
  });

  // ---------- Busca (a loja fica sabendo o que procuraram) ----------
  var timer = null, ultimaEnviada = "";
  $("#vt-busca").addEventListener("input", function (e) {
    termo = e.target.value;
    renderLista();
    clearTimeout(timer);
    var t = termo.trim();
    if (t.length < 3 || norm(t) === ultimaEnviada) return;
    timer = setTimeout(function () {
      ultimaEnviada = norm(t);
      fetch("/api/vitrine/" + loja.slug + "/procura", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ termo: t }) }).catch(function () { /* sem rede: tudo bem */ });
    }, 1500);
  });

  // ---------- Carrinho ----------
  function itens() { return Object.keys(carrinho).map(function (k) { return { p: porCodigo[k], q: carrinho[k] }; }).filter(function (x) { return x.p; }); }
  function total() { return itens().reduce(function (s, x) { return s + x.p.preco * x.q; }, 0); }
  function renderBarra() {
    var n = itens().reduce(function (s, x) { return s + x.q; }, 0);
    $("#vt-barra").classList.toggle("oculto", !n);
    document.body.classList.toggle("vt-com-barra", !!n);
    $("#vt-barra-total").textContent = (itens().some(function (x) { return x.p.aPartir; }) ? "a partir de " : "") + BRL(total());
    $("#vt-barra-itens").textContent = n === 1 ? "1 item" : n + " itens";
  }
  function renderCarrinho() {
    var lista = itens();
    $("#vt-carrinho").innerHTML = lista.length ? lista.map(function (x) {
      return '<div class="vt-linha"><span class="vt-linha-nome">' + esc(x.p.nome) + '<span class="apoio">' + esc(x.p.precoFormatado) + " cada</span></span>" + controle(x.p) + '<span class="vt-linha-sub">' + BRL(x.p.preco * x.q) + "</span></div>";
    }).join("") : '<p class="apoio">Seu pedido está vazio.</p>';
    var estimado = lista.some(function (x) { return x.p.aPartir; });
    $("#vt-total").textContent = (estimado ? "a partir de " : "") + BRL(total());
    $("#vt-enviar").disabled = !lista.length;
    $("#vt-campo-quando").classList.toggle("oculto", !lista.some(function (x) { return x.p.servico; }));
  }

  var dlg = $("#vt-dlg"), form = $("#vt-form");
  try {
    var c = JSON.parse(localStorage.getItem("vitrine.cliente") || "null");
    if (c) { form.nome.value = c.nome || ""; form.telefone.value = c.telefone || ""; }
  } catch (e) { /* */ }
  $("#vt-ver-pedido").addEventListener("click", function () {
    $("#vt-etapa-pedido").classList.remove("oculto"); $("#vt-rodape-pedido").classList.remove("oculto"); $("#vt-etapa-ok").classList.add("oculto");
    erro("");
    renderCarrinho(); dlg.showModal();
  });
  document.addEventListener("click", function (e) { if (e.target.closest("[data-fechar-vt]")) dlg.close(); });
  function erro(msg) { var el = form.querySelector("[data-erro]"); el.textContent = msg || ""; el.classList.toggle("oculto", !msg); }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var nome = form.nome.value.trim(), tel = form.telefone.value.replace(/\D/g, "");
    if (!nome) return erro("Informe seu nome.");
    if (tel.length < 10 || tel.length > 13) return erro("Informe seu WhatsApp com DDD, ex.: (77) 98888-7777.");
    var b = $("#vt-enviar");
    b.setAttribute("aria-busy", "true");
    fetch("/api/vitrine/" + loja.slug + "/pedido", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        itens: itens().map(function (x) { return { codigo: x.p.codigo, quantidade: x.q }; }),
        cliente: { nome: nome, telefone: form.telefone.value, aceitaNovidades: form.aceitaNovidades.checked },
        observacao: form.observacao.value, quando: $("#vt-campo-quando").classList.contains("oculto") ? "" : form.quando.value, site: form.site.value,
      }),
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        b.removeAttribute("aria-busy");
        if (!x.ok) return erro(x.j.error || "Não foi possível enviar o pedido. Tente de novo.");
        try { localStorage.setItem("vitrine.cliente", JSON.stringify({ nome: nome, telefone: form.telefone.value })); } catch (err) { /* */ }
        carrinho = {}; salvar(); renderLista(); renderBarra();
        form.observacao.value = ""; form.quando.value = ""; form.aceitaNovidades.checked = false;
        $("#vt-ok-titulo").textContent = "Pedido " + x.j.numero + " registrado · " + x.j.totalFormatado;
        $("#vt-abrir-whats").href = x.j.whatsapp;
        $("#vt-etapa-pedido").classList.add("oculto"); $("#vt-rodape-pedido").classList.add("oculto"); $("#vt-etapa-ok").classList.remove("oculto");
      })
      .catch(function () { b.removeAttribute("aria-busy"); erro("Sem conexão. Confira a internet e tente de novo."); });
  });

  renderCategorias(); renderLista(); renderBarra();
})();
