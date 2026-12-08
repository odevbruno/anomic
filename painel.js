// Painel da empresa no Pontus: conta, catálogo, pedidos, integração e conexão MCP.
// A tela só reflete o servidor: toda regra (validação, permissão) está na API.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const BRL = (v) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataHora = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

const ICONE = {
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  erro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>',
  caixa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>',
  alerta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17h.01"/></svg>',
  plug: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0ZM12 18v4"/></svg>',
  recibo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2h12v20l-3-2-3 2-3-2-3 2Z"/><path d="M9 7h6M9 11h6M9 15h4"/></svg>',
  dinheiro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  zap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/></svg>',
};

// ---------- Tradutor central de situações (estado da API → rótulo e cor) ----------
const SITUACAO = {
  pedido: { criado: ["Aguardando confirmação", "warning"], cancelado: ["Cancelado", "neutral"] },
  integracao: { ok: ["Sincronizado", "success"], erro: ["Erro na última sincronização", "danger"], nunca: ["Ainda não sincronizado", "neutral"] },
  origem: { manual: ["Cadastrado à mão", "neutral"], api: ["Do seu sistema", "purple"] },
};
function tag(grupo, estado) {
  const [rotulo, cor] = (SITUACAO[grupo] || {})[estado] || [estado, "neutral"];
  return `<span class="tag tag-${cor}">${esc(rotulo)}</span>`;
}
function avatar(nome) {
  const cores = ["info", "purple", "success", "warning", "neutral"];
  let h = 0; for (const c of String(nome)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const ini = String(nome).trim().split(/\s+/).slice(0, 2).map((p) => p[0] || "").join("").toUpperCase() || "?";
  return `<span class="avatar tag-${cores[h % cores.length]}" aria-hidden="true">${esc(ini)}</span>`;
}

let conta = null;
let produtosCache = [];
let editandoSku = null;
let timerPedidos = null;
let integracaoAtual = null;

async function api(metodo, caminho, corpo) {
  let r;
  try {
    r = await fetch(caminho, {
      method: metodo,
      headers: metodo !== "GET" ? { "Content-Type": "application/json" } : {},
      body: metodo !== "GET" ? JSON.stringify(corpo || {}) : undefined,
      credentials: "same-origin",
    });
  } catch (e) {
    return { ok: false, status: 0, error: "Sem conexão com o Pontus. Confira a internet e tente de novo." };
  }
  let json = {};
  try { json = await r.json(); } catch (e) { /* sem corpo */ }
  if (r.status === 401 && !caminho.startsWith("/api/conta")) mostrarEntrada();
  if (r.status >= 500 && !json.error) json.error = "O Pontus está com instabilidade. Tente de novo em instantes.";
  return { ok: r.ok, status: r.status, ...json };
}

// ---------- Avisos ----------
function toast(msg, tipo = "ok") {
  const el = document.createElement("div");
  el.className = "toast entrar" + (tipo === "erro" ? " erro" : "");
  el.innerHTML = (tipo === "erro" ? ICONE.erro : ICONE.ok) + `<div>${esc(msg)}</div>`;
  $("#toasts").appendChild(el);
  setTimeout(() => el.remove(), tipo === "erro" ? 8000 : 4500);
}
function erroForm(form, msg) {
  const el = $("[data-erro]", form);
  if (!el) return toast(msg, "erro");
  el.textContent = msg || "";
  el.classList.toggle("oculto", !msg);
}
async function ocupado(botao, fn) {
  botao.setAttribute("aria-busy", "true");
  try { return await fn(); } finally { botao.removeAttribute("aria-busy"); }
}
const dadosForm = (form) => Object.fromEntries(new FormData(form));

// ---------- Diálogos ----------
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fechar-dialogo]");
  if (b) b.closest("dialog").close();
});
function confirmar({ titulo, texto, acao }) {
  return new Promise((resolve) => {
    const d = $("#dlg-confirmar");
    $("#dlg-confirmar-titulo").textContent = titulo;
    $("#dlg-confirmar-texto").textContent = texto;
    const ok = $("#dlg-confirmar-ok");
    ok.textContent = acao;
    const fim = (v) => { d.removeEventListener("close", aoFechar); ok.onclick = null; resolve(v); };
    const aoFechar = () => fim(false);
    ok.onclick = () => { d.removeEventListener("close", aoFechar); d.close(); fim(true); };
    d.addEventListener("close", aoFechar);
    d.showModal();
  });
}

// ---------- Ajuda "Como funciona" (fechável, escolha guardada) ----------
function aplicarAjudas() {
  $$("[data-ajuda]").forEach((el) => {
    let fechada = false;
    try { fechada = localStorage.getItem("pontus.ajuda." + el.dataset.ajuda) === "fechada"; } catch (e) { /* */ }
    el.classList.toggle("oculto", fechada);
  });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fechar-ajuda]");
  if (!b) return;
  const box = b.closest("[data-ajuda]");
  try { localStorage.setItem("pontus.ajuda." + box.dataset.ajuda, "fechada"); } catch (err) { /* */ }
  box.classList.add("oculto");
});

// ---------- Menu do usuário ----------
$("#btn-menu").addEventListener("click", (e) => {
  e.stopPropagation();
  const p = $("#menu-painel");
  const abrir = p.classList.contains("oculto");
  p.classList.toggle("oculto", !abrir);
  $("#btn-menu").setAttribute("aria-expanded", String(abrir));
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("#menu-usuario")) { $("#menu-painel").classList.add("oculto"); $("#btn-menu").setAttribute("aria-expanded", "false"); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#menu-painel").classList.add("oculto"); });

// ---------- Entrada ----------
function mostrarEntrada() {
  conta = null;
  $("#carregando").classList.add("oculto");
  clearInterval(timerPedidos);
  $("#entrada").classList.remove("oculto");
  $("#app").classList.add("oculto");
  $("#menu-usuario").classList.add("oculto");
  $("#topo-empresa").textContent = "";
}

$("#form-cadastro").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  await ocupado($("button", f), async () => {
    const r = await api("POST", "/api/conta/cadastrar", dadosForm(f));
    if (!r.ok) return erroForm(f, r.error || "Não foi possível criar a conta.");
    erroForm(f, "");
    await iniciar();
    toast("Conta criada. Agora cadastre seus produtos ou conecte o seu sistema.");
  });
});
$("#form-entrar").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  await ocupado($("button", f), async () => {
    const r = await api("POST", "/api/conta/entrar", dadosForm(f));
    if (!r.ok) return erroForm(f, r.error || "Não foi possível entrar.");
    erroForm(f, "");
    await iniciar();
  });
});
$("#btn-sair").addEventListener("click", async () => { await api("POST", "/api/conta/sair"); mostrarEntrada(); });

// ---------- Navegação ----------
const SECOES = ["catalogo", "pedidos", "integracao", "empresa", "conectar"];
function montarTabsMobile() {
  $(".tabs-mobile").innerHTML = $$("#nav-principal .nav-item").map((b) => b.outerHTML).join("");
}
function abrirSecao(nome, { empurrar = true } = {}) {
  if (!SECOES.includes(nome)) nome = "catalogo";
  $$("[data-secao]").forEach((b) => (b.dataset.secao === nome ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  $$("[data-pagina]").forEach((s) => {
    const ativa = s.dataset.pagina === nome;
    s.classList.toggle("oculto", !ativa);
    if (ativa) { s.classList.remove("entrar"); void s.offsetWidth; s.classList.add("entrar"); }
  });
  if (empurrar && location.hash !== "#" + nome) history.replaceState(null, "", "#" + nome);
  if (nome === "catalogo") carregarProdutos();
  if (nome === "pedidos") carregarPedidos();
  if (nome === "integracao") carregarIntegracao();
  window.scrollTo({ top: 0 });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-secao]");
  if (b) abrirSecao(b.dataset.secao);
});
window.addEventListener("hashchange", () => conta && abrirSecao(location.hash.slice(1), { empurrar: false }));

// ---------- Catálogo ----------
function stat(icone, valor, rotulo) {
  return `<div class="card stat"><span class="icone">${icone}</span><span class="valor">${esc(valor)}</span><span class="rotulo">${esc(rotulo)}</span></div>`;
}

async function carregarProdutos() {
  const r = await api("GET", "/api/produtos?inativos=1");
  if (!r.ok) return;
  produtosCache = r.produtos;
  const ativos = r.produtos.filter((p) => p.ativo);
  $("#stats-catalogo").innerHTML =
    stat(ICONE.caixa, ativos.filter((p) => p.estoque > 0).length, "Produtos oferecidos no chat") +
    stat(ICONE.alerta, ativos.filter((p) => p.estoque === 0).length, "Sem estoque (não são oferecidos)") +
    stat(ICONE.plug, ativos.filter((p) => p.origem === "api").length, "Vindos do seu sistema");
  renderProdutos();
}

function renderProdutos() {
  const termo = $("#busca-produto").value.trim().toLowerCase();
  const lista = produtosCache.filter((p) => !termo || (p.nome + " " + p.sku + " " + p.categoria).toLowerCase().includes(termo));
  const ativos = produtosCache.filter((p) => p.ativo).length;
  $("#cat-contagem").textContent = `${ativos} ativo${ativos === 1 ? "" : "s"}`;
  const el = $("#lista-produtos");
  if (!produtosCache.length) {
    el.innerHTML = `<div class="vazio">${ICONE.caixa}<h3>Seu catálogo está vazio</h3><p>Adicione o primeiro produto ou conecte o sistema que você já usa para trazer tudo de uma vez.</p>
      <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn btn-primary" type="button" data-acao="novo-produto">Adicionar produto</button><button class="btn btn-outline" type="button" data-secao="integracao">Conectar meu sistema</button></div></div>`;
    return;
  }
  if (!lista.length) {
    el.innerHTML = `<div class="vazio"><h3>Nenhum produto com “${esc(termo)}”</h3><p>Confira o nome ou o código, ou limpe a busca.</p></div>`;
    return;
  }
  el.innerHTML = lista.map((p) => `
    <div class="list-row produto${p.ativo ? "" : " inativo"}">
      <div class="principal">
        <div class="titulo"><span class="nome">${esc(p.nome)}</span><span class="tags">${tag("origem", p.origem)}${!p.ativo ? ' <span class="tag tag-neutral">Desativado: saiu do seu sistema</span>' : p.estoque === 0 ? ' <span class="tag tag-danger">Sem estoque</span>' : ""}</span></div>
        <div class="apoio">Código ${esc(p.sku)}${p.categoria ? " · " + esc(p.categoria) : ""} · ${p.estoque} em estoque</div>
      </div>
      <div class="acoes">${p.origem === "manual"
        ? `<button class="btn btn-ghost btn-sm" type="button" data-editar="${esc(p.sku)}">Editar</button><button class="btn btn-ghost btn-sm" type="button" data-remover="${esc(p.sku)}">Remover</button>`
        : ""}</div>
      <div class="valor">${esc(p.precoFormatado)}</div>
    </div>`).join("");
}
$("#busca-produto").addEventListener("input", renderProdutos);

function abrirProduto(p) {
  const f = $("#form-produto");
  f.reset();
  erroForm(f, "");
  editandoSku = p ? p.sku : null;
  f.sku.readOnly = !!p;
  if (p) {
    f.nome.value = p.nome; f.categoria.value = p.categoria; f.descricao.value = p.descricao;
    f.preco.value = p.preco.toFixed(2).replace(".", ","); f.estoque.value = p.estoque; f.sku.value = p.sku;
  }
  $("#dlg-produto-titulo").textContent = p ? `Editar ${p.nome}` : "Adicionar produto";
  $("#btn-prod-salvar").textContent = p ? "Salvar alterações" : "Adicionar ao catálogo";
  $("#dlg-produto").showModal();
  f.nome.focus();
}
$("#btn-novo-produto").addEventListener("click", () => abrirProduto(null));
document.addEventListener("click", (e) => { if (e.target.closest('[data-acao="novo-produto"]')) abrirProduto(null); });

$("#lista-produtos").addEventListener("click", async (e) => {
  const ed = e.target.closest("[data-editar]");
  const rm = e.target.closest("[data-remover]");
  if (ed) abrirProduto(produtosCache.find((x) => x.sku === ed.dataset.editar));
  if (rm) {
    const p = produtosCache.find((x) => x.sku === rm.dataset.remover);
    const sim = await confirmar({ titulo: `Remover ${p.nome}?`, texto: "O produto sai do catálogo e o assistente deixa de oferecê-lo na hora. Pedidos antigos continuam guardados. Para ter o produto de volta, será preciso cadastrá-lo de novo.", acao: "Remover produto" });
    if (!sim) return;
    const r = await api("DELETE", "/api/produtos/" + encodeURIComponent(p.sku));
    if (!r.ok) return toast(r.error, "erro");
    toast(`${p.nome} foi removido do catálogo.`);
    carregarProdutos();
  }
});

$("#form-produto").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const d = dadosForm(f);
  await ocupado($("#btn-prod-salvar"), async () => {
    const r = editandoSku
      ? await api("POST", "/api/produtos/" + encodeURIComponent(editandoSku), { nome: d.nome, categoria: d.categoria, descricao: d.descricao, preco: d.preco, estoque: d.estoque })
      : await api("POST", "/api/produtos", d);
    if (!r.ok) return erroForm(f, r.error || "Não foi possível salvar o produto.");
    $("#dlg-produto").close();
    toast(editandoSku ? "Produto atualizado. O assistente já usa o valor novo." : `${r.produto.nome} entrou no catálogo com o código ${r.produto.sku}.`);
    carregarProdutos();
  });
});

// ---------- Pedidos ----------
async function carregarPedidos() {
  const r = await api("GET", "/api/pedidos");
  if (!r.ok) return;
  const abertos = r.pedidos.filter((p) => p.status === "criado");
  $$("[data-contador-pedidos]").forEach((c) => { c.textContent = abertos.length; c.classList.toggle("oculto", !abertos.length); c.setAttribute("aria-label", `${abertos.length} aguardando`); });
  $("#stats-pedidos").innerHTML =
    stat(ICONE.recibo, abertos.length, "Aguardando confirmação") +
    stat(ICONE.dinheiro, BRL(abertos.reduce((s, p) => s + p.total, 0)), "Em pedidos aguardando") +
    stat(ICONE.x, r.pedidos.length - abertos.length, "Cancelados");
  const el = $("#lista-pedidos");
  if (!r.pedidos.length) {
    el.innerHTML = `<div class="card"><div class="vazio">${ICONE.recibo}<h3>Nenhum pedido ainda</h3><p>Conecte o catálogo no Muse, no ChatGPT ou no Claude e faça um pedido de teste. Ele aparece aqui na hora.</p><button class="btn btn-primary" type="button" data-secao="conectar">Ver como conectar</button></div></div>`;
    return;
  }
  el.innerHTML = r.pedidos.map((p) => `
    <article class="card pedido-card">
      <div class="cabeca">
        <div>
          <div class="numero">Pedido ${p.numero} ${tag("pedido", p.status)}</div>
          <div class="apoio">${dataHora(p.criadoEm)} · feito pelo ${esc(p.canal)}${p.canceladoEm ? " · cancelado em " + dataHora(p.canceladoEm) : ""}</div>
        </div>
        <div class="total">${esc(p.totalFormatado)}</div>
      </div>
      <div class="card-body">
        <div class="list-row" style="padding:0 0 12px;border:0">
          ${avatar(p.cliente.nome)}
          <div class="principal"><div class="titulo">${esc(p.cliente.nome)}</div><div class="apoio">${esc(p.cliente.telefoneFormatado)}${p.observacao ? " · " + esc(p.observacao) : ""}</div></div>
        </div>
        <div class="tabela-wrap"><table class="tabela responsiva">
          <thead><tr><th>Produto</th><th class="num">Qtd.</th><th class="num">Preço</th><th class="num">Subtotal</th></tr></thead>
          <tbody>${p.itens.map((i) => `<tr><td><span class="so-celular">${i.quantidade}× </span>${esc(i.nome)} <span class="apoio">${esc(i.sku)}</span></td><td class="num qtd">${i.quantidade}</td><td class="num preco">${BRL(i.preco)}<span class="so-celular"> cada</span></td><td class="num sub">${BRL(i.subtotal)}</td></tr>`).join("")}</tbody>
        </table></div>
        <div class="rodape-form">
          <a class="btn btn-outline btn-sm" href="${esc(p.whatsappCliente)}" target="_blank" rel="noopener">Chamar o cliente no WhatsApp</a>
          ${p.status === "criado" ? `<button class="btn btn-ghost btn-sm" type="button" data-cancelar="${p.numero}">Cancelar pedido</button>` : ""}
        </div>
      </div>
    </article>`).join("");
}
$("#btn-atualizar-pedidos").addEventListener("click", (e) => ocupado(e.currentTarget, carregarPedidos));
$("#lista-pedidos").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-cancelar]");
  if (!b) return;
  const n = b.dataset.cancelar;
  const sim = await confirmar({ titulo: `Cancelar o pedido ${n}?`, texto: "O pedido fica marcado como cancelado e não volta a ficar em aberto. Avise o cliente pelo WhatsApp, se ainda não avisou.", acao: "Cancelar pedido" });
  if (!sim) return;
  const r = await api("POST", `/api/pedidos/${n}/cancelar`);
  if (!r.ok) return toast(r.error, "erro");
  toast(`Pedido ${n} cancelado.`);
  carregarPedidos();
});

// ---------- Integração ----------
const CAMPOS_MAPA = ["sku", "nome", "preco", "estoque", "categoria", "descricao"];
function lerFormInteg() {
  const d = dadosForm($("#form-integ"));
  const mapeamento = {};
  for (const k of CAMPOS_MAPA) mapeamento[k] = d["map_" + k] || "";
  return { baseUrl: d.baseUrl, caminho: d.caminho, authTipo: d.authTipo, authNome: d.authNome, chave: d.chave, listaEm: d.listaEm, paginaParam: d.paginaParam, mapeamento };
}
function ajustarCampoAuth() {
  const t = $("#form-integ").authTipo.value;
  $("#campo-auth-nome").classList.toggle("oculto", !(t === "header" || t === "query"));
  $("#form-integ").chave.closest(".campo").classList.toggle("oculto", t === "nenhuma");
}
$("#form-integ").authTipo.addEventListener("change", ajustarCampoAuth);

function renderStatusInteg(i) {
  integracaoAtual = i;
  $("#btn-integ-sync").classList.toggle("oculto", !i);
  $("#btn-integ-salvar").className = "btn " + (i ? "btn-secondary" : "btn-primary");
  if (!i) {
    $("#integ-status").innerHTML = `<p style="margin:0">${tag("integracao", "nunca")} <span class="apoio">Nenhum sistema conectado. Preencha os dados abaixo, teste e salve.</span></p>`;
    return;
  }
  $("#integ-status").innerHTML = `
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${tag("integracao", i.ultimoStatus)}
      <span class="apoio">${i.ultimoSyncEm ? "Última tentativa em " + dataHora(i.ultimoSyncEm) : "Configuração salva, falta sincronizar."}${i.chaveFinal ? " · chave guardada " + esc(i.chaveFinal) : ""} · todo dia às 6h o Pontus sincroniza sozinho</span></div>
    ${i.ultimoResumo ? (i.ultimoStatus === "erro" ? `<div class="alerta alerta-erro">${esc(i.ultimoResumo)}</div>` : `<p style="margin:10px 0 0">${esc(i.ultimoResumo)}</p>`) : ""}`;
}

async function carregarIntegracao() {
  const r = await api("GET", "/api/integracao");
  if (!r.ok) return;
  const i = r.integracao;
  renderStatusInteg(i);
  const f = $("#form-integ");
  if (i) {
    f.baseUrl.value = i.baseUrl; f.caminho.value = i.caminho; f.authTipo.value = i.authTipo; f.authNome.value = i.authNome;
    f.listaEm.value = i.listaEm; f.paginaParam.value = i.paginaParam; f.chave.value = "";
    f.chave.placeholder = i.chaveFinal ? `Chave guardada (${i.chaveFinal})` : "Cole a chave aqui";
  $("#ajuda-chave").textContent = i.chaveFinal ? "Deixe vazio para manter a chave guardada. Ela fica cifrada e nunca volta para a tela." : "Guardada cifrada. Ela nunca volta para a tela.";
    for (const k of CAMPOS_MAPA) f["map_" + k].value = (i.mapeamento || {})[k] || "";
  }
  ajustarCampoAuth();
}

function mostrarResultadoInteg(r) {
  const el = $("#integ-resultado");
  if (r.ok) {
    el.innerHTML = `<div class="alerta alerta-ok"><b>${esc(r.mensagem)}</b></div>` + (r.amostra && r.amostra.length
      ? `<div class="tabela-wrap" style="margin-top:12px"><table class="tabela"><thead><tr><th>Código</th><th>Nome</th><th class="num">Preço</th><th class="num">Estoque</th></tr></thead><tbody>${r.amostra.map((p) => `<tr><td>${esc(p.sku)}</td><td>${esc(p.nome)}</td><td class="num">${esc(p.precoFormatado)}</td><td class="num">${p.estoque}</td></tr>`).join("")}</tbody></table></div><p class="apoio" style="margin:8px 0 0">Amostra dos primeiros produtos lidos. Se estiver certo, salve a configuração e sincronize.</p>` : "");
  } else {
    const lista = (r.erros || []).slice(0, 10).map((e) => `• Item ${e.posicao}${e.codigo ? " (código " + e.codigo + ")" : ""}: ${e.motivo}`).join("\n");
    el.innerHTML = `<div class="alerta alerta-erro" role="alert"><b>${esc(r.mensagem || r.error || "Não deu certo.")}</b>${lista ? "\n\n" + esc(lista) : ""}${r.detalhe ? `\n\nDetalhe técnico: <code>${esc(r.detalhe)}</code>` : ""}</div>`;
  }
}

$("#btn-integ-testar").addEventListener("click", (e) => ocupado(e.currentTarget, async () => {
  $("#integ-resultado").innerHTML = `<p class="apoio" style="margin:12px 0 0">Testando a conexão com o seu sistema…</p>`;
  mostrarResultadoInteg(await api("POST", "/api/integracao/testar", lerFormInteg()));
}));
$("#form-integ").addEventListener("submit", (e) => {
  e.preventDefault();
  return ocupado($("#btn-integ-salvar"), async () => {
    const r = await api("POST", "/api/integracao", lerFormInteg());
    if (!r.ok) return mostrarResultadoInteg({ ok: false, mensagem: r.error });
    $("#integ-resultado").innerHTML = "";
    toast("Configuração salva. Agora clique em “Sincronizar agora” para trazer os produtos.");
    carregarIntegracao();
  });
});
$("#btn-integ-sync").addEventListener("click", (e) => ocupado(e.currentTarget, async () => {
  $("#integ-resultado").innerHTML = `<p class="apoio" style="margin:12px 0 0">Sincronizando com o seu sistema…</p>`;
  const r = await api("POST", "/api/integracao/sincronizar");
  if (r.ok) { $("#integ-resultado").innerHTML = ""; toast(r.mensagem); }
  else mostrarResultadoInteg(r.status === 404 ? { ok: false, mensagem: r.error } : r);
  await carregarIntegracao();
}));

// ---------- Empresa e conexão ----------
function preencherEmpresa() {
  const e = conta.empresa;
  const f = $("#form-empresa");
  for (const k of ["nome", "segmento", "whatsapp", "horario", "entrega", "pagamento", "garantia", "endereco", "sobre"]) f[k].value = e[k] || "";
  $("#topo-empresa").textContent = "· " + e.nome;
  $("#menu-email").textContent = conta.email;
  $("#menu-iniciais").textContent = e.nome.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  $("#mcp-url").textContent = conta.mcpUrl;
  $$(".mcp-url-inline").forEach((x) => { x.textContent = conta.mcpUrl; });
  $$(".nome-inline").forEach((x) => { x.textContent = e.nome; });
}
$("#form-empresa").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  await ocupado($("button", f), async () => {
    const r = await api("POST", "/api/empresa", dadosForm(f));
    if (!r.ok) return erroForm(f, r.error);
    erroForm(f, "");
    conta.empresa = r.empresa;
    preencherEmpresa();
    toast("Dados salvos. O assistente já usa as informações novas.");
  });
});
$("#btn-copiar-mcp").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText(conta.mcpUrl); b.textContent = "Copiado"; }
  catch (err) { b.textContent = "Selecione e copie"; }
  setTimeout(() => { b.textContent = "Copiar endereço"; }, 2000);
});

// ---------- Início ----------
async function iniciar() {
  const r = await api("GET", "/api/conta");
  if (!r.ok) return mostrarEntrada();
  conta = r;
  $("#carregando").classList.add("oculto");
  $("#entrada").classList.add("oculto");
  $("#app").classList.remove("oculto");
  $("#menu-usuario").classList.remove("oculto");
  montarTabsMobile();
  aplicarAjudas();
  preencherEmpresa();
  abrirSecao(location.hash.slice(1) || "catalogo", { empurrar: false });
  carregarPedidos();
  clearInterval(timerPedidos);
  timerPedidos = setInterval(() => { if (!$('[data-pagina="pedidos"]').classList.contains("oculto")) carregarPedidos(); }, 20000);
}
iniciar();
