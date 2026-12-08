// Painel da empresa no Pontus (padrão Ordim): entrada em um passo, catálogo,
// pedidos, atividade, meu sistema (aprovação), assistentes de IA (alcance) e dados.
// A tela só reflete o servidor: toda regra (validação, permissão) está na API.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const BRL = (v) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const BRLc = (c) => BRL(c / 100);
const hora = (d) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
function quando(d) {
  const x = new Date(d), hoje = new Date(); const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  const mesmo = (a, b) => a.toDateString() === b.toDateString();
  if (mesmo(x, hoje)) return `Hoje, ${hora(x)}`;
  if (mesmo(x, ontem)) return `Ontem, ${hora(x)}`;
  const amanha = new Date(); amanha.setDate(hoje.getDate() + 1);
  if (mesmo(x, amanha)) return `Amanhã, ${hora(x)}`;
  return x.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function diaRotulo(d) {
  const x = new Date(d), hoje = new Date(); const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  if (x.toDateString() === hoje.toDateString()) return "Hoje";
  if (x.toDateString() === ontem.toDateString()) return "Ontem";
  return x.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}
const iniciais = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0] || "").join("").toUpperCase() || "?";

const S = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONE = {
  ok: S('<path d="M20 6 9 17l-5-5"/>'),
  erro: S('<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>'),
  caixa: S('<path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="m3 8 9 5 9-5M12 13v8"/>'),
  alerta: S('<path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17h.01"/>'),
  plug: S('<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0ZM12 18v4"/>'),
  mao: S('<path d="M7 11V6a2 2 0 0 1 4 0v5M11 10V4a2 2 0 0 1 4 0v6M15 10V6a2 2 0 0 1 4 0v8a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3.5L3 14a2 2 0 0 1 3.4-2L7 13"/>'),
  recibo: S('<path d="M6 2h12v20l-3-2-3 2-3-2-3 2Z"/><path d="M9 7h6M9 11h6M9 15h4"/>'),
  dinheiro: S('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>'),
  chat: S('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>'),
  x: S('<path d="M6 6l12 12M18 6 6 18"/>'),
  sync: S('<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>'),
  relogio: S('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  olho: S('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'),
  cadeado: S('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  link: S('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
  info: S('<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>'),
};

// ---------- Tradutor central de situações (estado da API → rótulo e cor) ----------
const SITUACAO = {
  pedido: { criado: ["Aguardando confirmação", "warning"], cancelado: ["Cancelado", "neutral"] },
  integracao: { ok: ["Em dia", "success"], erro: ["Erro na última leitura", "danger"], nunca: ["Ainda não sincronizado", "neutral"], pendente: ["Aguarda sua aprovação", "warning"], recusada: ["Última prévia recusada", "neutral"] },
  origem: { manual: ["Cadastrado à mão", "neutral"], api: ["Do seu sistema", "purple"] },
};
function tag(grupo, estado) {
  const [rotulo, cor] = (SITUACAO[grupo] || {})[estado] || [estado, "neutral"];
  return `<span class="tag tag-${cor}">${esc(rotulo)}</span>`;
}
const COR_ATOR = { voce: "info", assistente: "purple", sistema: "neutral", pontus: "success" };
function avatar(nome, cor) {
  if (!cor) {
    const cores = ["info", "purple", "success", "warning", "neutral"];
    let h = 0; for (const c of String(nome)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    cor = cores[h % cores.length];
  }
  return `<span class="avatar tag-${cor}" aria-hidden="true">${esc(iniciais(nome))}</span>`;
}

let conta = null;
let produtosCache = [];
let filtroProdutos = "todos";
let filtroAtividade = "";
let atividadeCache = [];
let editandoSku = null;
let timerPedidos = null;
let integAtual = null;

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

// ---------- Avisos e diálogos ----------
function toast(msg, tipo = "ok") {
  const el = document.createElement("div");
  el.className = "toast entrar" + (tipo === "erro" ? " erro" : "");
  el.innerHTML = (tipo === "erro" ? ICONE.erro : ICONE.ok) + `<div>${esc(msg)}</div>`;
  $("#toasts").appendChild(el);
  while ($("#toasts").children.length > 3) $("#toasts").firstElementChild.remove();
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
    const aoFechar = () => { d.removeEventListener("close", aoFechar); ok.onclick = null; resolve(false); };
    ok.onclick = () => { d.removeEventListener("close", aoFechar); ok.onclick = null; d.close(); resolve(true); };
    d.addEventListener("close", aoFechar);
    d.showModal();
  });
}

// ---------- Ajuda "Como funciona" ----------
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

// ================= Entrada em um passo =================
const ENT = { passo: "email", email: "", existe: false };
const CONTA_LOCAL = "pontus.conta";
function contaLembrada() { try { return JSON.parse(localStorage.getItem(CONTA_LOCAL) || "null"); } catch (e) { return null; } }
function lembrarConta(email, nome) { try { localStorage.setItem(CONTA_LOCAL, JSON.stringify({ email, nome })); } catch (e) { /* */ } }

const VALIDO = {
  email: (f) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim()),
  senha: (f) => f.senha.value.length >= 1,
  nome: (f) => f.nome.value.trim().length >= 2,
  zap: (f) => f.whatsapp.value.replace(/\D/g, "").length >= 10,
  nova: (f) => f.novaSenha.value.length >= 8,
};
function irPasso(p) {
  const f = $("#form-entrada");
  ENT.passo = p;
  $$("[data-passo]", f).forEach((el) => el.classList.toggle("oculto", el.dataset.passo !== p));
  erroForm(f, "");
  atualizarContinuar();
  const alvo = $(`[data-passo="${p}"] input`, f) || $(`[data-passo="${p}"] button`, f);
  if (alvo) setTimeout(() => alvo.focus(), 30);
}
function atualizarContinuar() {
  const f = $("#form-entrada");
  const b = $(`[data-passo="${ENT.passo}"] [data-continuar]`, f);
  if (b) b.disabled = VALIDO[ENT.passo] ? !VALIDO[ENT.passo](f) : false;
}
$("#form-entrada").addEventListener("input", atualizarContinuar);
$$("[data-outra-conta]").forEach((b) => b.addEventListener("click", () => {
  try { localStorage.removeItem(CONTA_LOCAL); } catch (e) { /* */ }
  const f = $("#form-entrada"); f.reset(); irPasso("email");
}));
$$("[data-voltar]").forEach((b) => b.addEventListener("click", () => {
  irPasso({ nome: "email", zap: "nome", nova: "zap" }[ENT.passo] || "email");
}));
$("#btn-continuar-como").addEventListener("click", () => {
  const c = contaLembrada();
  ENT.email = c.email;
  $("#form-entrada").email.value = c.email;
  mostrarEmailSenha();
  irPasso("senha");
});
function mostrarEmailSenha() {
  $("#senha-email").textContent = ENT.email;
  $("#senha-iniciais").textContent = iniciais((contaLembrada() || {}).nome || ENT.email);
}

$("#form-entrada").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const botao = $(`[data-passo="${ENT.passo}"] [data-continuar]`, f);
  if (!botao || botao.disabled) return;
  await ocupado(botao, async () => {
    if (ENT.passo === "email") {
      ENT.email = f.email.value.trim().toLowerCase();
      const r = await api("POST", "/api/conta/verificar", { email: ENT.email });
      if (!r.ok) return erroForm(f, r.error || "Não foi possível conferir o e-mail.");
      ENT.existe = r.existe;
      if (r.existe) { mostrarEmailSenha(); irPasso("senha"); } else irPasso("nome");
      return;
    }
    if (ENT.passo === "senha") {
      const r = await api("POST", "/api/conta/entrar", { email: ENT.email, senha: f.senha.value });
      if (!r.ok) return erroForm(f, r.error || "Não foi possível entrar.");
      await iniciar();
      return;
    }
    if (ENT.passo === "nome") return irPasso("zap");
    if (ENT.passo === "zap") return irPasso("nova");
    if (ENT.passo === "nova") {
      const r = await api("POST", "/api/conta/cadastrar", { nome: f.nome.value, whatsapp: f.whatsapp.value, email: ENT.email, senha: f.novaSenha.value });
      if (!r.ok) {
        const msg = r.error || "Não foi possível criar a conta.";
        if (/WhatsApp/i.test(msg)) irPasso("zap"); else if (/nome/i.test(msg)) irPasso("nome");
        erroForm(f, msg);
        return;
      }
      await iniciar();
      toast("Conta criada. Agora cadastre seus produtos ou conecte o seu sistema.");
    }
  });
});

function mostrarEntrada() {
  conta = null;
  clearInterval(timerPedidos);
  $("#carregando").classList.add("oculto");
  $("#entrada").classList.remove("oculto");
  $("#app").classList.add("oculto");
  $("#menu-usuario").classList.add("oculto");
  $("#btn-voltar-site").classList.remove("oculto");
  $("#topo-empresa").textContent = "";
  const f = $("#form-entrada");
  const c = contaLembrada();
  const doSite = new URLSearchParams(location.search).get("email");
  if (doSite) { f.email.value = doSite; irPasso("email"); return; }
  if (c && c.email) {
    $("#conhecida-nome").textContent = c.nome || c.email;
    $("#conhecida-email").textContent = c.email;
    $("#conhecida-iniciais").textContent = iniciais(c.nome || c.email);
    $("#btn-continuar-como").textContent = `Continuar como ${(c.nome || c.email).split(" ").slice(0, 2).join(" ")}`;
    irPasso("conhecida");
  } else irPasso("email");
}
$("#btn-sair").addEventListener("click", async () => { await api("POST", "/api/conta/sair"); mostrarEntrada(); });

// ================= Navegação =================
const SECOES = ["catalogo", "pedidos", "atividade", "sistema", "assistentes", "empresa"];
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
  const carregar = { catalogo: carregarProdutos, pedidos: carregarPedidos, atividade: carregarAtividade, sistema: carregarSistema, assistentes: carregarAssistentes }[nome];
  if (carregar) carregar();
  window.scrollTo({ top: 0 });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-secao]");
  if (b) abrirSecao(b.dataset.secao);
});
window.addEventListener("hashchange", () => conta && abrirSecao(location.hash.slice(1), { empurrar: false }));

function stat(icone, valor, rotulo, aviso) {
  return `<div class="card stat"><span class="icone${aviso ? " aviso" : ""}">${icone}</span><span class="valor">${esc(valor)}</span><span class="rotulo">${esc(rotulo)}</span></div>`;
}
function filtrar(grupo, valor) {
  $$(`#${grupo} [data-filtro]`).forEach((b) => {
    const at = b.dataset.filtro === valor;
    b.setAttribute("aria-pressed", String(at));
    b.className = "btn btn-sm " + (at ? "btn-tonal" : "btn-ghost");
  });
}

// ================= Catálogo =================
async function carregarProdutos() {
  const [r, ig] = await Promise.all([api("GET", "/api/produtos?inativos=1"), api("GET", "/api/integracao")]);
  if (!r.ok) return;
  produtosCache = r.produtos;
  if (ig.ok) integAtual = ig.integracao;
  marcarPendente();
  const ativos = r.produtos.filter((p) => p.ativo);
  $("#stats-catalogo").innerHTML =
    stat(ICONE.caixa, ativos.filter((p) => p.estoque > 0).length, "Oferecidos no chat") +
    stat(ICONE.alerta, ativos.filter((p) => p.estoque === 0).length, "Sem estoque", true) +
    stat(ICONE.plug, ativos.filter((p) => p.origem === "api").length, "Vindos do seu sistema") +
    stat(ICONE.mao, ativos.filter((p) => p.origem === "manual").length, "Cadastrados à mão");
  const pend = integAtual && integAtual.pendente;
  $("#aviso-pendente-catalogo").innerHTML = pend ? `<div class="callout" style="align-items:center;margin:0">${ICONE.sync}<div style="flex:1"><b>O ${esc(integAtual.nomeSistema || "seu sistema")} quer atualizar o catálogo</b><p>${esc(pend.resumo.charAt(0).toUpperCase() + pend.resumo.slice(1))}. Nada muda até você aprovar.</p></div><button class="btn btn-tonal btn-sm" type="button" data-secao="sistema">Ver prévia</button></div>` : "";
  renderProdutos();
}

function renderProdutos() {
  const termo = $("#busca-produto").value.trim().toLowerCase();
  const filtros = { todos: () => true, chat: (p) => p.ativo && p.estoque > 0, sem: (p) => p.ativo && p.estoque === 0, mao: (p) => p.origem === "manual" };
  const lista = produtosCache.filter(filtros[filtroProdutos]).filter((p) => !termo || (p.nome + " " + p.sku + " " + p.categoria).toLowerCase().includes(termo));
  const ativos = produtosCache.filter((p) => p.ativo).length;
  $("#cat-contagem").textContent = `${ativos} ativo${ativos === 1 ? "" : "s"}`;
  const el = $("#lista-produtos");
  if (!produtosCache.length) {
    el.innerHTML = `<div class="vazio">${ICONE.caixa}<h3>Seu catálogo está vazio</h3><p>Adicione o primeiro produto ou importe uma planilha CSV para trazer tudo de uma vez.</p>
      <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn btn-primary" type="button" data-acao="novo-produto">Adicionar produto</button><button class="btn btn-outline" type="button" data-importar-vazio>Importar planilha</button></div></div>`;
    return;
  }
  if (!lista.length) {
    el.innerHTML = `<div class="vazio"><h3>Nenhum produto ${termo ? `com “${esc(termo)}”` : "neste filtro"}</h3><p>Confira o nome ou o código, ou mude o filtro.</p></div>`;
    return;
  }
  el.innerHTML = lista.map((p) => `
    <div class="list-row produto${p.ativo ? "" : " inativo"}">
      <div class="principal">
        <div class="titulo"><span class="nome">${esc(p.nome)}</span><span class="tags">${tag("origem", p.origem)}${!p.ativo ? '<span class="tag tag-neutral">Saiu do seu sistema</span>' : p.estoque === 0 ? '<span class="tag tag-danger">Sem estoque</span>' : ""}</span></div>
        <div class="apoio">Código ${esc(p.sku)}${p.categoria ? " · " + esc(p.categoria) : ""} · ${p.estoque} em estoque</div>
      </div>
      <div class="acoes">${p.origem === "manual"
        ? `<button class="btn btn-ghost btn-sm" type="button" data-editar="${esc(p.sku)}">Editar</button><button class="btn btn-ghost btn-sm" type="button" data-remover="${esc(p.sku)}">Remover</button>`
        : ""}</div>
      <div class="valor">${esc(p.precoFormatado)}</div>
    </div>`).join("");
}
$("#busca-produto").addEventListener("input", renderProdutos);
$("#filtros-produtos").addEventListener("click", (e) => {
  const b = e.target.closest("[data-filtro]"); if (!b) return;
  filtroProdutos = b.dataset.filtro; filtrar("filtros-produtos", filtroProdutos); renderProdutos();
});

function abrirProduto(p) {
  const f = $("#form-produto");
  f.reset(); erroForm(f, "");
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
// ---------- Importar catálogo (CSV) ----------
let impTexto = "";
function resumoImp(r) {
  const t = [];
  if (r.resumo.novos) t.push(`${r.resumo.novos} novo(s)`);
  if (r.resumo.atualizados) t.push(`${r.resumo.atualizados} atualizado(s)`);
  if (r.resumo.iguais) t.push(`${r.resumo.iguais} sem mudança`);
  return t.join(" · ") || "nada para mudar";
}
$("#btn-importar").addEventListener("click", () => {
  impTexto = "";
  $("#imp-arquivo").value = "";
  $("#imp-resultado").innerHTML = "";
  $("#imp-aplicar").disabled = true;
  $("#dlg-importar").showModal();
});
$("#imp-arquivo").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  $("#imp-aplicar").disabled = true;
  if (!f) return;
  if (f.size > 2_000_000) { $("#imp-resultado").innerHTML = `<div class="alerta alerta-erro">O arquivo tem mais de 2 MB. Divida em partes menores.</div>`; return; }
  impTexto = await f.text();
  $("#imp-resultado").innerHTML = `<p class="apoio">Conferindo o arquivo…</p>`;
  const r = await api("POST", "/api/produtos/importar", { csv: impTexto });
  if (r.error && !r.resumo) { $("#imp-resultado").innerHTML = `<div class="alerta alerta-erro">${esc(r.error)}</div>`; return; }
  if (!r.ok) {
    $("#imp-resultado").innerHTML = `<div class="alerta alerta-erro"><b>${esc(r.mensagem)}</b><ul style="margin:8px 0 0;padding-left:18px">${r.erros.map((x) => `<li>Linha ${x.linha}: ${esc(x.erro)}</li>`).join("")}</ul>${r.totalErros > r.erros.length ? `<p style="margin:8px 0 0">…e mais ${r.totalErros - r.erros.length}.</p>` : ""}</div>`;
    return;
  }
  const mudou = r.resumo.novos + r.resumo.atualizados;
  $("#imp-resultado").innerHTML = `<div class="callout" style="margin:0">${ICONE.ok}<div><b>${esc(resumoImp(r))}</b><p>${mudou ? "Confira alguns exemplos abaixo e clique em Importar produtos." : "Todos os produtos do arquivo já estão assim no catálogo."}</p></div></div>
    ${r.amostra.length ? `<div class="mudancas" style="border:1px solid var(--border);border-radius:12px;margin-top:12px;overflow:hidden">${r.amostra.map((a) => `<div class="mud"><span>${esc(a.nome)} <span class="apoio">${a.sku ? esc(a.sku) : "código novo"} · linha ${a.linha}</span></span><span class="tag ${a.acao === "novo" ? "tag-success" : "tag-warning"}">${a.acao === "novo" ? `Novo · ${esc(a.preco)} · ${a.estoque} em estoque` : `${a.antes ? esc(a.antes.preco) + " → " : ""}${esc(a.preco)} · estoque ${a.antes ? a.antes.estoque + " → " : ""}${a.estoque}`}</span></div>`).join("")}</div>` : ""}`;
  $("#imp-aplicar").disabled = !mudou;
});
$("#imp-aplicar").addEventListener("click", async (e) => {
  await ocupado(e.currentTarget, async () => {
    const r = await api("POST", "/api/produtos/importar", { csv: impTexto, aplicar: true });
    if (!r.ok) return toast(r.mensagem || r.error, "erro");
    $("#dlg-importar").close();
    toast(r.mensagem);
    carregarProdutos();
  });
});

document.addEventListener("click", (e) => { if (e.target.closest('[data-acao="novo-produto"]')) abrirProduto(null); if (e.target.closest("[data-importar-vazio]")) $("#btn-importar").click(); });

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

// ================= Pedidos =================
async function carregarPedidos() {
  const r = await api("GET", "/api/pedidos");
  if (!r.ok) return;
  const abertos = r.pedidos.filter((p) => p.status === "criado");
  $$("[data-contador-pedidos]").forEach((c) => { c.textContent = abertos.length; c.classList.toggle("oculto", !abertos.length); c.setAttribute("aria-label", `${abertos.length} aguardando`); });
  if ($('[data-pagina="pedidos"]').classList.contains("oculto")) return;
  const hoje = new Date().toDateString();
  $("#stats-pedidos").innerHTML =
    stat(ICONE.recibo, abertos.length, "Aguardando confirmação", true) +
    stat(ICONE.dinheiro, BRL(abertos.reduce((s, p) => s + p.total, 0)), "Em pedidos aguardando") +
    stat(ICONE.chat, r.pedidos.filter((p) => new Date(p.criadoEm).toDateString() === hoje).length, "Feitos pelos assistentes hoje") +
    stat(ICONE.x, r.pedidos.length - abertos.length, "Cancelados");
  const el = $("#lista-pedidos");
  if (!r.pedidos.length) {
    el.innerHTML = `<div class="card"><div class="vazio">${ICONE.recibo}<h3>Nenhum pedido ainda</h3><p>Conecte o catálogo no Muse, no ChatGPT ou no Claude e faça um pedido de teste. Ele aparece aqui na hora.</p><button class="btn btn-primary" type="button" data-secao="assistentes">Ver como conectar</button></div></div>`;
    return;
  }
  el.innerHTML = r.pedidos.map((p) => `
    <article class="card" style="padding:18px 20px">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div><div style="font-weight:600;font-size:15px;color:var(--foreground);display:flex;gap:8px;align-items:center;flex-wrap:wrap">Pedido ${p.numero} ${tag("pedido", p.status)}</div>
          <div class="apoio">${quando(p.criadoEm)} · feito pelo ${esc(p.canal)}${p.canceladoEm ? " · cancelado " + quando(p.canceladoEm).toLowerCase() : ""}</div></div>
        <b style="font-size:22px;font-weight:500;letter-spacing:-.02em;color:var(--foreground);font-variant-numeric:tabular-nums">${esc(p.totalFormatado)}</b>
      </div>
      <div style="display:flex;gap:10px;align-items:center;margin:14px 0 12px">${avatar(p.cliente.nome)}<span><span style="font-weight:500;color:var(--foreground)">${esc(p.cliente.nome)}</span><br><span class="apoio">${esc(p.cliente.telefoneFormatado)}${p.observacao ? " · " + esc(p.observacao) : ""}</span></span></div>
      <div class="itens"><div class="it cab"><span>Produto</span><span class="q">Qtd.</span><span class="u">Preço</span><span>Subtotal</span></div>
        ${p.itens.map((i) => `<div class="it"><span>${i.quantidade}× ${esc(i.nome)} <span class="apoio">${esc(i.sku)}</span></span><span class="q">${i.quantidade}</span><span class="u">${BRL(i.preco)}</span><span class="sub">${BRL(i.subtotal)}</span></div>`).join("")}
      </div>
      <div class="rodape-form">
        <a class="btn btn-outline btn-sm" href="${esc(p.whatsappCliente)}" target="_blank" rel="noopener">Chamar ${esc(p.cliente.nome.split(" ")[0])} no WhatsApp</a>
        ${p.status === "criado" ? `<button class="btn btn-ghost btn-sm" type="button" data-cancelar="${p.numero}">Cancelar pedido</button><span class="apoio">Cancelar não volta atrás. Avise o cliente antes.</span>` : ""}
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

// ================= Atividade =================
const ICONE_ATOR = { assistente: ICONE.chat, sistema: ICONE.plug, pontus: ICONE.relogio };
function iconeEvento(a) {
  if (a.atorTipo === "voce") return avatar(conta ? conta.empresa.nome : "Você", "info");
  return `<span class="icone-ev tag-${COR_ATOR[a.atorTipo]}">${ICONE_ATOR[a.atorTipo]}</span>`;
}
async function carregarAtividade() {
  const r = await api("GET", "/api/atividade" + (filtroAtividade ? "?categoria=" + filtroAtividade : ""));
  if (!r.ok) return;
  atividadeCache = r.feito;
  $("#previsto-contagem").textContent = r.previsto.length || "";
  $("#lista-previsto").innerHTML = r.previsto.length ? r.previsto.map((p) => `
    <div class="evento">
      <span class="icone-ev tag-info">${p.tipo === "sincronizacao" ? ICONE.sync : ICONE.chat}</span>
      <div style="min-width:0;flex:1"><div style="color:var(--foreground)"><b style="font-weight:500">${esc(p.titulo)}</b> ${p.pulada ? '<span class="tag tag-neutral">Vai ser pulada</span>' : ""}</div><div class="apoio">${quando(p.quando)} · ${esc(p.detalhe)}</div></div>
      <div class="acoes-ev">${p.tipo === "sincronizacao"
        ? `<button class="btn btn-tonal btn-sm" type="button" data-pular="${p.pulada ? "0" : "1"}">${p.pulada ? "Não pular" : "Pular esta"}</button>`
        : `<button class="btn btn-ghost btn-sm" type="button" data-desconectar="${p.conexaoId}" data-nome="${esc(p.titulo.replace(/^Acesso do /, "").replace(/ expira$/, ""))}">Desconectar agora</button>`}</div>
    </div>`).join("") : `<div class="vazio" style="padding:20px"><p style="margin:0">Nada previsto. Quando houver sincronização automática ou um acesso para expirar, aparece aqui.</p></div>`;
  renderFeito();
}
function renderFeito() {
  const el = $("#lista-feito");
  if (!atividadeCache.length) {
    el.innerHTML = `<div class="vazio"><h3>Nada registrado ${filtroAtividade ? "neste filtro" : "ainda"}</h3><p>Pedidos, mudanças no catálogo e conexões aparecem aqui com quem fez e quando.</p></div>`;
    return;
  }
  let dia = "";
  el.innerHTML = atividadeCache.map((a) => {
    const d = diaRotulo(a.criadoEm);
    const cab = d !== dia ? `<div class="dia">${esc(d.charAt(0).toUpperCase() + d.slice(1))}</div>` : "";
    dia = d;
    const quem = a.atorTipo === "voce" ? "Você" : a.atorNome;
    return `${cab}<div class="evento">${iconeEvento(a)}<div style="min-width:0"><div style="color:var(--foreground)"><b style="font-weight:500">${esc(quem)}</b> ${esc(a.acao)}</div>${a.detalhe ? `<div class="apoio">${esc(a.detalhe)}</div>` : ""}</div><span class="apoio quando">${hora(a.criadoEm)}</span></div>`;
  }).join("");
}
$("#filtros-atividade").addEventListener("click", (e) => {
  const b = e.target.closest("[data-filtro]"); if (!b) return;
  filtroAtividade = b.dataset.filtro; filtrar("filtros-atividade", filtroAtividade); carregarAtividade();
});
$("#lista-previsto").addEventListener("click", async (e) => {
  const pular = e.target.closest("[data-pular]");
  if (pular) {
    const r = await api("POST", "/api/integracao/preferencias", { pularProxima: pular.dataset.pular === "1" });
    if (!r.ok) return toast(r.error, "erro");
    toast(pular.dataset.pular === "1" ? "A próxima sincronização automática vai ser pulada." : "A próxima sincronização automática volta a acontecer.");
    carregarAtividade();
  }
  const des = e.target.closest("[data-desconectar]");
  if (des) desconectar(des.dataset.desconectar, des.dataset.nome, carregarAtividade);
});
$("#btn-baixar-registro").addEventListener("click", async () => {
  const r = await api("GET", "/api/atividade");
  if (!r.ok) return;
  const linhas = [["quando", "quem", "o que", "detalhe", "categoria"], ...r.feito.map((a) => [new Date(a.criadoEm).toLocaleString("pt-BR"), a.atorTipo === "voce" ? "Você" : a.atorNome, a.acao, a.detalhe, a.categoria])];
  const csv = linhas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = "atividade-pontus.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

// ================= Meu sistema =================
// A conexão com o sistema da empresa está prevista para 2027. O código segue
// no repositório, mas a tela só mostra o aviso. Para reativar: false.
const SISTEMA_EM_BREVE = true;
function opcao({ titulo, ajuda, ligado, chave, travado, grupo }) {
  return `<div class="linha-opcao"><div class="texto"><div class="titulo-opcao">${esc(titulo)}</div><div class="apoio">${esc(ajuda)}</div></div><button class="sw" type="button" role="switch" aria-checked="${ligado ? "true" : "false"}" aria-label="${esc(titulo)}"${travado ? " disabled" : ` data-grupo="${grupo}" data-chave="${chave}"`}></button></div>`;
}
function marcarPendente() {
  if (SISTEMA_EM_BREVE) { $$("[data-contador-sistema]").forEach((c) => c.classList.add("oculto")); return; }
  const tem = !!(integAtual && integAtual.pendente);
  $$("[data-contador-sistema]").forEach((c) => c.classList.toggle("oculto", !tem));
}
async function carregarSistema() {
  if (SISTEMA_EM_BREVE) { $$("section[data-pagina=sistema] > *").forEach((el) => { if (!el.classList.contains("page-header") && el.id !== "sistema-em-breve") el.classList.add("oculto"); }); return; }
  const r = await api("GET", "/api/integracao");
  if (!r.ok) return;
  const i = integAtual = r.integracao;
  marcarPendente();
  const nome = (i && i.nomeSistema) || "seu sistema";
  $("#btn-integ-sync").classList.toggle("oculto", !i);
  $("#apoio-sync").classList.toggle("oculto", !i);
  const p = i && i.pendente;
  $("#sistema-aprovacao").innerHTML = p ? cartaoAprovacao(p, nome) : "";
  $("#sistema-resultado").innerHTML = i && i.ultimoResumo && i.ultimoStatus !== "pendente"
    ? `<div class="card" style="padding:14px 20px;display:flex;gap:12px;align-items:center;flex-wrap:wrap">${tag("integracao", i.ultimoStatus)}<span style="flex:1;min-width:220px;color:var(--foreground)">${esc(i.ultimoResumo)}</span><span class="apoio">${i.ultimoSyncEm ? quando(i.ultimoSyncEm) : ""}</span></div>` : "";
  if (!i) {
    $("#sistema-paineis").innerHTML = "";
    mostrarFormInteg(true, null);
    return;
  }
  const pr = i.preferencias;
  $("#sistema-paineis").innerHTML = `
    <div class="coluna">
      <div class="card"><div class="card-header">${ICONE.olho}<h2>O que o Pontus pode ver no seu sistema</h2></div><div class="card-body">
        ${opcao({ titulo: "Produtos, preços e códigos", ajuda: "Necessário para montar o catálogo", ligado: true, travado: true })}
        ${opcao({ titulo: "Estoque", ajuda: "Necessário para não oferecer o que acabou", ligado: true, travado: true })}
        ${opcao({ titulo: "Categorias", ajuda: pr.importarCategoria ? "Ajuda o cliente a filtrar no chat" : "Desligado: os produtos chegam sem categoria", ligado: pr.importarCategoria, chave: "importarCategoria", grupo: "integ" })}
        ${opcao({ titulo: "Descrições", ajuda: pr.importarDescricao ? "O assistente usa a descrição para explicar o produto" : "Desligado: o assistente mostra só nome e preço", ligado: pr.importarDescricao, chave: "importarDescricao", grupo: "integ" })}
        <p class="apoio" style="margin:8px 0 0">Mudanças aqui valem a partir da próxima sincronização.</p>
      </div></div>
      <div class="card"><div class="card-header">${ICONE.cadeado}<h2>O que o Pontus pode fazer no seu sistema</h2></div><div class="card-body">
        <div style="display:flex;gap:12px;align-items:flex-start"><span class="icone-ev tag-neutral" style="width:34px;height:34px;border-radius:999px;display:grid;place-items:center;flex:none">${ICONE.cadeado}</span><div><div style="color:var(--foreground)">Nada. O Pontus só lê.</div><p class="apoio" style="margin:4px 0 0">Ele nunca altera preço, estoque ou pedidos no ${esc(nome)}. A chave fica guardada cifrada e nunca volta para a tela.</p></div></div>
      </div></div>
    </div>
    <div class="coluna">
      <div class="card"><div class="card-header">${ICONE.relogio}<h2>Sincronização automática</h2></div><div class="card-body">
        ${opcao({ titulo: "Todo dia às 6h", ajuda: pr.syncAutomatico ? `Próxima: ${quando(i.proximaAutomatica).toLowerCase()}${pr.pularProxima ? " (vai ser pulada)" : ""}` : "Desligada: só quando você clicar em Sincronizar agora", ligado: pr.syncAutomatico, chave: "syncAutomatico", grupo: "integ" })}
        ${opcao({ titulo: "Aplicar sozinho quando só o estoque mudar", ajuda: "Preço novo, produto novo ou que sai sempre pede sua aprovação", ligado: pr.aplicarEstoqueSozinho, chave: "aplicarEstoqueSozinho", grupo: "integ" })}
      </div></div>
      <div class="card"><div class="card-header">${ICONE.link}<h2>Conexão</h2><div class="acoes"><button class="btn btn-outline btn-sm" type="button" id="btn-editar-conexao">Editar conexão</button></div></div><div class="card-body">
        <dl class="kv" style="margin:0"><dt>Sistema</dt><dd>${esc(nome)}</dd><dt>Endereço</dt><dd style="font-family:var(--font-mono);font-size:12.5px">${esc((i.baseUrl || "").replace(/\/$/, "") + (i.caminho ? "/" + i.caminho.replace(/^\//, "") : ""))}</dd><dt>Chave</dt><dd>${esc(i.chaveFinal || "sem chave")}</dd><dt>Última leitura</dt><dd>${i.ultimoSyncEm ? quando(i.ultimoSyncEm) : "ainda não sincronizado"}</dd></dl>
      </div></div>
    </div>`;
  mostrarFormInteg(false, i);
}

function cartaoAprovacao(p, nome) {
  const m = p.mudancas;
  const linhas = [
    ...m.novos.map((x) => `<div class="mud"><span>${esc(x.nome)} <span class="apoio">${esc(x.sku)}</span></span><span class="tag tag-success">Novo · ${BRLc(x.preco)}</span></div>`),
    ...m.precos.map((x) => `<div class="mud"><span>${esc(x.nome)} <span class="apoio">${esc(x.sku)}</span></span><span class="tag tag-warning">${BRLc(x.de)} → ${BRLc(x.para)}</span></div>`),
    ...m.saem.map((x) => `<div class="mud"><span>${esc(x.nome)} <span class="apoio">${esc(x.sku)}</span></span><span class="tag tag-danger">Sai do catálogo</span></div>`),
    ...m.estoque.slice(0, 20).map((x) => `<div class="mud"><span>${esc(x.nome)} <span class="apoio">${esc(x.sku)}</span></span><span class="tag tag-neutral">Estoque ${x.de} → ${x.para}</span></div>`),
  ];
  const restantes = m.estoque.length > 20 ? `<div class="mud apoio">e mais ${m.estoque.length - 20} mudança(s) de estoque</div>` : "";
  return `<div class="card aprovacao" style="padding:20px">
    <div class="topo-aprov"><span class="icone-aprov">${ICONE.plug}</span><div style="flex:1;min-width:220px"><div style="font-weight:600;font-size:15px;color:var(--foreground)">O ${esc(nome)} quer atualizar seu catálogo</div><div class="apoio">${p.origem === "automatica" ? "Pedido pela sincronização automática" : "Prévia pedida por você"} · ${quando(p.criadoEm).toLowerCase()}</div></div>${tag("integracao", "pendente")}</div>
    <dl class="kv"><dt>O que muda</dt><dd>${esc(p.resumo.charAt(0).toUpperCase() + p.resumo.slice(1))}</dd><dt>Onde</dt><dd>Catálogo da ${esc(conta.empresa.nome)}, visto pelos assistentes conectados</dd><dt>Efeito</dt><dd>Os assistentes passam a oferecer os valores novos assim que você aprovar</dd></dl>
    <div class="mudancas">${linhas.join("")}${restantes}</div>
    <div class="botoes-aprov"><button class="btn btn-primary" type="button" data-aprovar="${p.id}">Aprovar sincronização</button><button class="btn btn-tonal" type="button" data-recusar="${p.id}">Recusar</button></div>
    <p class="apoio" style="margin:10px 0 0">Recusar mantém o catálogo como está. A decisão fica registrada em Atividade. A prévia vale por 48 horas.</p>
  </div>`;
}

$("#sistema-aprovacao").addEventListener("click", async (e) => {
  const ap = e.target.closest("[data-aprovar]"), re = e.target.closest("[data-recusar]");
  const b = ap || re; if (!b) return;
  await ocupado(b, async () => {
    const r = await api("POST", `/api/integracao/${ap ? "aprovar" : "recusar"}`, { id: Number(b.dataset.aprovar || b.dataset.recusar) });
    if (!r.ok) toast(r.mensagem || r.error, "erro"); else toast(r.mensagem);
    await carregarSistema();
  });
});

$("#btn-integ-sync").addEventListener("click", (e) => ocupado(e.currentTarget, async () => {
  const nome = (integAtual && integAtual.nomeSistema) || "seu sistema";
  $("#sistema-ao-vivo").innerHTML = `<div class="card" style="padding:14px 20px"><span class="ao-vivo">Lendo o ${esc(nome)}…</span></div>`;
  const r = await api("POST", "/api/integracao/sincronizar");
  $("#sistema-ao-vivo").innerHTML = "";
  if (r.ok) toast(r.mensagem);
  else $("#sistema-ao-vivo").innerHTML = resultadoInteg(r);
  await carregarSistema();
}));

document.addEventListener("click", async (e) => {
  const sw = e.target.closest(".sw[data-chave]");
  if (!sw) return;
  const novo = sw.getAttribute("aria-checked") !== "true";
  sw.setAttribute("aria-checked", String(novo));
  const url = sw.dataset.grupo === "integ" ? "/api/integracao/preferencias" : "/api/assistentes/permissoes";
  const r = await api("POST", url, { [sw.dataset.chave]: novo });
  if (!r.ok) { sw.setAttribute("aria-checked", String(!novo)); return toast(r.error, "erro"); }
  if (sw.dataset.grupo === "integ") carregarSistema(); else carregarAssistentes();
});

// Formulário da conexão
const CAMPOS_MAPA = ["sku", "nome", "preco", "estoque", "categoria", "descricao"];
function lerFormInteg() {
  const d = dadosForm($("#form-integ"));
  const mapeamento = {};
  for (const k of CAMPOS_MAPA) mapeamento[k] = d["map_" + k] || "";
  return { nomeSistema: d.nomeSistema, baseUrl: d.baseUrl, caminho: d.caminho, authTipo: d.authTipo, authNome: d.authNome, chave: d.chave, listaEm: d.listaEm, paginaParam: d.paginaParam, mapeamento };
}
function ajustarCampoAuth() {
  const t = $("#form-integ").authTipo.value;
  $("#campo-auth-nome").classList.toggle("oculto", !(t === "header" || t === "query"));
  $("#form-integ").chave.closest(".campo").classList.toggle("oculto", t === "nenhuma");
}
$("#form-integ").authTipo.addEventListener("change", ajustarCampoAuth);
function mostrarFormInteg(aberto, i) {
  const f = $("#form-integ");
  f.classList.toggle("oculto", !aberto);
  $("#btn-integ-cancelar").classList.toggle("oculto", !i);
  $("#titulo-form-integ").textContent = i ? "Editar conexão" : "Conectar o seu sistema";
  if (!aberto) return;
  if (i) {
    f.nomeSistema.value = i.nomeSistema || ""; f.baseUrl.value = i.baseUrl; f.caminho.value = i.caminho; f.authTipo.value = i.authTipo; f.authNome.value = i.authNome;
    f.listaEm.value = i.listaEm; f.paginaParam.value = i.paginaParam; f.chave.value = "";
    f.chave.placeholder = i.chaveFinal ? `Chave guardada (${i.chaveFinal})` : "Cole a chave aqui";
    $("#ajuda-chave").textContent = i.chaveFinal ? "Deixe vazio para manter a chave guardada. Ela fica cifrada e nunca volta para a tela." : "Guardada cifrada. Ela nunca volta para a tela.";
    for (const k of CAMPOS_MAPA) f["map_" + k].value = (i.mapeamento || {})[k] || "";
  }
  ajustarCampoAuth();
}
document.addEventListener("click", (e) => {
  if (e.target.closest("#btn-editar-conexao")) { mostrarFormInteg(true, integAtual); $("#form-integ").scrollIntoView({ behavior: "smooth" }); }
});
$("#btn-integ-cancelar").addEventListener("click", () => { $("#integ-resultado").innerHTML = ""; mostrarFormInteg(false, integAtual); });

function resultadoInteg(r) {
  if (r.ok) {
    return `<div class="alerta alerta-ok"><b>${esc(r.mensagem)}</b></div>` + (r.amostra && r.amostra.length
      ? `<div class="tabela-wrap" style="margin-top:12px"><table class="tabela"><thead><tr><th>Código</th><th>Nome</th><th class="num">Preço</th><th class="num">Estoque</th></tr></thead><tbody>${r.amostra.map((p) => `<tr><td>${esc(p.sku)}</td><td>${esc(p.nome)}</td><td class="num">${esc(p.precoFormatado)}</td><td class="num">${p.estoque}</td></tr>`).join("")}</tbody></table></div><p class="apoio" style="margin:8px 0 0">Amostra dos primeiros produtos lidos. Se estiver certo, salve a conexão.</p>` : "");
  }
  const lista = (r.erros || []).slice(0, 10).map((e) => `• Item ${e.posicao}${e.codigo ? " (código " + e.codigo + ")" : ""}: ${e.motivo}`).join("\n");
  return `<div class="alerta alerta-erro" role="alert"><b>${esc(r.mensagem || r.error || "Não deu certo.")}</b>${lista ? "\n\n" + esc(lista) : ""}${r.detalhe ? `\n\nDetalhe técnico: <code>${esc(r.detalhe)}</code>` : ""}</div>`;
}
$("#btn-integ-testar").addEventListener("click", (e) => ocupado(e.currentTarget, async () => {
  $("#integ-resultado").innerHTML = `<p style="margin:12px 0 0"><span class="ao-vivo">Testando a conexão…</span></p>`;
  $("#integ-resultado").innerHTML = resultadoInteg(await api("POST", "/api/integracao/testar", lerFormInteg()));
}));
$("#form-integ").addEventListener("submit", (e) => {
  e.preventDefault();
  return ocupado($("#btn-integ-salvar"), async () => {
    const r = await api("POST", "/api/integracao", lerFormInteg());
    if (!r.ok) { $("#integ-resultado").innerHTML = resultadoInteg({ ok: false, mensagem: r.error }); return; }
    $("#integ-resultado").innerHTML = "";
    toast("Conexão salva. Clique em Sincronizar agora para ver a prévia do catálogo.");
    carregarSistema();
  });
});

// ================= Assistentes de IA =================
function mostrarConvite(c) {
  $("#convite-link").textContent = c.link;
  $("#convite-abrir").href = c.link;
  $("#convite-qr").src = c.qrUrl;
  $("#convite-baixar-qr").href = c.qrUrl + "?baixar=1";
  const t = $("#convite-pergunta");
  t.placeholder = c.perguntaPadrao;
  if (document.activeElement !== t) t.value = c.personalizada ? c.pergunta : "";
  $("#convite-situacao").textContent = c.personalizada ? "Usando a sua pergunta" : "Usando a pergunta padrão";
}
async function carregarAssistentes() {
  api("GET", "/api/convite").then((c) => { if (c.ok) mostrarConvite(c); });
  const r = await api("GET", "/api/assistentes");
  if (!r.ok) return;
  $("#mcp-url").textContent = r.mcpUrl;
  const p = r.permissoes;
  $("#perm-ver").innerHTML =
    opcao({ titulo: "Produtos com preço e estoque", ajuda: "Necessário para responder no chat", ligado: true, travado: true }) +
    opcao({ titulo: "Produtos sem estoque", ajuda: p.mostrarSemEstoque ? "O assistente avisa que acabou" : "Desligado: o assistente nem menciona o que acabou", ligado: p.mostrarSemEstoque, chave: "mostrarSemEstoque", grupo: "assist" }) +
    opcao({ titulo: "Dados da loja", ajuda: "Horário, entrega, pagamento, garantia e endereço", ligado: p.mostrarDadosLoja, chave: "mostrarDadosLoja", grupo: "assist" });
  $("#perm-fazer").innerHTML =
    opcao({ titulo: "Iniciar pedidos", ajuda: p.permitePedidos ? "O pedido chega montado no seu WhatsApp e fica em Pedidos" : "Desligado: o cliente vê os produtos e fala com você direto pelo WhatsApp", ligado: p.permitePedidos, chave: "permitePedidos", grupo: "assist" }) +
    `<div class="linha-opcao"><div class="texto"><div class="titulo-opcao">Cobrar, cancelar ou alterar pedidos</div><div class="apoio">Nunca. Só você faz isso, pelo painel.</div></div><span class="tag tag-neutral">Bloqueado</span></div>` +
    `<p class="apoio" style="margin:8px 0 0">Vale na hora para todos os assistentes conectados.</p>`;
  $("#conexoes-contagem").textContent = r.conexoes.length || "";
  $("#lista-conexoes").innerHTML = r.conexoes.length ? r.conexoes.map((c) => `
    <div class="list-row">${avatar(c.clienteNome || c.assistente)}
      <div class="principal"><div class="titulo"><b style="font-weight:500">${esc(c.assistente)}</b>${c.clienteNome ? ` <span style="font-weight:400">de ${esc(c.clienteNome)}</span>` : ""}</div><div class="apoio">Conectado ${quando(c.conectadoEm).toLowerCase()} · último uso ${quando(c.ultimoUso).toLowerCase()}${c.clienteTelefone ? " · " + esc(c.clienteTelefone) : ""}</div></div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px"><button class="btn btn-ghost btn-sm" type="button" data-desconectar="${c.id}" data-nome="${esc(c.assistente + (c.clienteNome ? " de " + c.clienteNome : ""))}">Desconectar</button><span class="apoio">Deixa de ver seu catálogo na hora</span></div>
    </div>`).join("") : `<div class="vazio"><h3>Nenhum assistente conectado</h3><p>Copie o endereço acima e conecte no Muse, no ChatGPT ou no Claude. Cada cliente que autorizar aparece aqui.</p></div>`;
}
async function desconectar(id, nome, depois) {
  const sim = await confirmar({ titulo: `Desconectar ${nome}?`, texto: "Esse assistente deixa de ver o seu catálogo e de fazer pedidos na hora. Para voltar, o cliente precisa conectar e autorizar de novo.", acao: "Desconectar" });
  if (!sim) return;
  const r = await api("POST", `/api/assistentes/${id}/desconectar`);
  if (!r.ok) return toast(r.error, "erro");
  toast("Assistente desconectado.");
  (depois || carregarAssistentes)();
}
$("#lista-conexoes").addEventListener("click", (e) => {
  const b = e.target.closest("[data-desconectar]");
  if (b) desconectar(b.dataset.desconectar, b.dataset.nome);
});
$("#btn-copiar-convite").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText($("#convite-link").textContent); b.textContent = "Copiado"; }
  catch (err) { b.textContent = "Selecione e copie"; }
  setTimeout(() => { b.textContent = "Copiar link"; }, 2000);
});
$("#form-convite").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  await ocupado($("button", f), async () => {
    const r = await api("POST", "/api/convite", { pergunta: $("#convite-pergunta").value });
    if (!r.ok) return erroForm(f, r.error);
    erroForm(f, "");
    $("#convite-pergunta").blur();
    mostrarConvite(r);
    toast(r.personalizada ? "Pergunta salva. O link já abre com ela." : "O link voltou a abrir com a pergunta padrão.");
  });
});
$("#btn-copiar-mcp").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText($("#mcp-url").textContent); b.textContent = "Copiado"; }
  catch (err) { b.textContent = "Selecione e copie"; }
  setTimeout(() => { b.textContent = "Copiar endereço"; }, 2000);
});

// ================= Empresa =================
function preencherEmpresa() {
  const e = conta.empresa;
  const f = $("#form-empresa");
  for (const k of ["nome", "segmento", "whatsapp", "horario", "entrega", "pagamento", "garantia", "endereco", "sobre"]) f[k].value = e[k] || "";
  $("#topo-empresa").textContent = "· " + e.nome;
  $("#menu-email").textContent = conta.email;
  $("#menu-iniciais").textContent = iniciais(e.nome);
  $("#mcp-url").textContent = conta.mcpUrl;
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
    lembrarConta(conta.email, conta.empresa.nome);
    toast("Dados salvos. Os assistentes já usam as informações novas.");
  });
});

// ================= Início =================
async function iniciar() {
  const r = await api("GET", "/api/conta");
  if (!r.ok) return mostrarEntrada();
  conta = r;
  lembrarConta(r.email, r.empresa.nome);
  if (location.search) history.replaceState(null, "", location.pathname + location.hash);
  $("#carregando").classList.add("oculto");
  $("#entrada").classList.add("oculto");
  $("#app").classList.remove("oculto");
  $("#menu-usuario").classList.remove("oculto");
  $("#btn-voltar-site").classList.add("oculto");
  montarTabsMobile();
  aplicarAjudas();
  preencherEmpresa();
  abrirSecao(location.hash.slice(1) || "catalogo", { empurrar: false });
  carregarPedidos();
  api("GET", "/api/integracao").then((x) => { if (x.ok) { integAtual = x.integracao; marcarPendente(); } });
  clearInterval(timerPedidos);
  timerPedidos = setInterval(() => { if (!$('[data-pagina="pedidos"]').classList.contains("oculto")) carregarPedidos(); }, 20000);
}
iniciar();
