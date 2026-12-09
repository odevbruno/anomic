// Painel da empresa na Vitrine (padrão Ordim): entrada em um passo, catálogo,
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
const COR_ATOR = { voce: "info", assistente: "purple", sistema: "neutral", plataforma: "success" };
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
    return { ok: false, status: 0, error: "Sem conexão com a Vitrine. Confira a internet e tente de novo." };
  }
  let json = {};
  try { json = await r.json(); } catch (e) { /* sem corpo */ }
  if (r.status === 401 && !caminho.startsWith("/api/conta")) mostrarEntrada();
  if (r.status >= 500 && !json.error) json.error = "A Vitrine está com instabilidade. Tente de novo em instantes.";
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
    try { fechada = localStorage.getItem("vitrine.ajuda." + el.dataset.ajuda) === "fechada"; } catch (e) { /* */ }
    el.classList.toggle("oculto", fechada);
  });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fechar-ajuda]");
  if (!b) return;
  const box = b.closest("[data-ajuda]");
  try { localStorage.setItem("vitrine.ajuda." + box.dataset.ajuda, "fechada"); } catch (err) { /* */ }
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
const CONTA_LOCAL = "vitrine.conta";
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
const SECOES = ["resultados", "catalogo", "pedidos", "clientes", "atividade", "sistema", "assistentes", "empresa", "ajuda"];
function montarTabsMobile() {
  $(".tabs-mobile").innerHTML = $$("#nav-principal .nav-item").map((b) => b.outerHTML).join("");
}
function abrirSecao(nome, { empurrar = true } = {}) {
  if (!SECOES.includes(nome)) nome = "resultados";
  $$("[data-secao]").forEach((b) => (b.dataset.secao === nome ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  $$("[data-pagina]").forEach((s) => {
    const ativa = s.dataset.pagina === nome;
    s.classList.toggle("oculto", !ativa);
    if (ativa) { s.classList.remove("entrar"); void s.offsetWidth; s.classList.add("entrar"); }
  });
  if (empurrar && location.hash !== "#" + nome) history.replaceState(null, "", "#" + nome);
  const carregar = { resultados: carregarResultados, clientes: carregarClientes, catalogo: carregarProdutos, pedidos: carregarPedidos, atividade: carregarAtividade, sistema: carregarSistema, assistentes: carregarAssistentes }[nome];
  if (carregar) carregar();
  window.scrollTo({ top: 0 });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-secao]");
  if (b) abrirSecao(b.dataset.secao);
});
window.addEventListener("hashchange", () => {
  if (!conta) return;
  if (location.hash === "#colocar-no-ar") { history.replaceState(null, "", "#resultados"); abrirSecao("resultados", { empurrar: false }); abrirNoAr(); return; }
  abrirSecao(location.hash.slice(1), { empurrar: false });
});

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
    stat(ICONE.caixa, ativos.filter((p) => p.disponivel).length, "Oferecidos aos clientes") +
    stat(ICONE.alerta, ativos.filter((p) => !p.disponivel).length, "Sem estoque", true) +
    stat(ICONE.plug, ativos.filter((p) => p.origem === "api").length, "Vindos do seu sistema") +
    stat(ICONE.mao, ativos.filter((p) => p.origem === "manual").length, "Cadastrados à mão");
  const pend = integAtual && integAtual.pendente;
  $("#aviso-pendente-catalogo").innerHTML = pend ? `<div class="callout" style="align-items:center;margin:0">${ICONE.sync}<div style="flex:1"><b>O ${esc(integAtual.nomeSistema || "seu sistema")} quer atualizar o catálogo</b><p>${esc(pend.resumo.charAt(0).toUpperCase() + pend.resumo.slice(1))}. Nada muda até você aprovar.</p></div><button class="btn btn-tonal btn-sm" type="button" data-secao="sistema">Ver prévia</button></div>` : "";
  renderProdutos();
}

// ---------- Foto do produto ----------
// Reduz no próprio navegador (máx. 1000 px) para o envio ser rápido e leve.
function reduzirFoto(arquivo) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) return reject(new Error("Use uma foto JPG, PNG ou WebP."));
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, 1000 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL("image/jpeg", 0.85);
      if (dataUrl.length > 2_000_000) return reject(new Error("A foto ficou grande demais. Tente outra."));
      resolve(dataUrl);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Não consegui abrir essa foto. Tente outra.")); };
    img.src = url;
  });
}
const enviarFoto = (sku, dataUrl) => api("POST", `/api/produtos/${encodeURIComponent(sku)}/imagem`, { dados: dataUrl });
let fotoEstado = { atual: null, nova: null, remover: false };
function previaFoto() {
  const src = fotoEstado.remover ? null : fotoEstado.nova || fotoEstado.atual;
  $("#foto-previa").innerHTML = src ? `<img src="${esc(src)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">` : ICONE.caixa;
  $("#foto-remover").classList.toggle("oculto", !src);
  $("#foto-escolher").textContent = src ? "Trocar foto" : "Escolher foto";
}
$("#foto-escolher").addEventListener("click", () => $("#foto-arquivo").click());
$("#foto-arquivo").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try { fotoEstado.nova = await reduzirFoto(f); fotoEstado.remover = false; erroForm($("#form-produto"), ""); previaFoto(); }
  catch (err) { erroForm($("#form-produto"), err.message); }
});
$("#foto-remover").addEventListener("click", () => { fotoEstado.nova = null; fotoEstado.remover = true; previaFoto(); });
// Trocar a foto direto da lista (vale também para produto que vem do seu sistema).
let skuFotoLista = null;
const inputFotoLista = Object.assign(document.createElement("input"), { type: "file", accept: "image/jpeg,image/png,image/webp", hidden: true });
document.body.appendChild(inputFotoLista);
inputFotoLista.addEventListener("change", async () => {
  const f = inputFotoLista.files[0]; inputFotoLista.value = "";
  if (!f || !skuFotoLista) return;
  try {
    const r = await enviarFoto(skuFotoLista, await reduzirFoto(f));
    if (!r.ok) return toast(r.error || "Não foi possível enviar a foto.", "erro");
    toast("Foto salva. Ela já aparece na loja online.");
    carregarProdutos();
  } catch (err) { toast(err.message, "erro"); }
});

function renderProdutos() {
  const termo = $("#busca-produto").value.trim().toLowerCase();
  const filtros = { todos: () => true, chat: (p) => p.disponivel, sem: (p) => p.ativo && !p.disponivel, servicos: (p) => p.servico, mao: (p) => p.origem === "manual" };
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
      <button class="miniatura" type="button" data-foto="${esc(p.sku)}" title="${p.imagem ? "Trocar a foto" : "Adicionar foto"}" aria-label="${p.imagem ? "Trocar a foto de " : "Adicionar foto a "}${esc(p.nome)}" style="cursor:pointer;padding:0">${p.imagem ? `<img src="${esc(p.imagem)}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">` : ICONE.caixa}</button>
      <div class="principal">
        <div class="titulo"><span class="nome">${esc(p.nome)}</span><span class="tags">${tag("origem", p.origem)}${p.servico ? '<span class="tag tag-info">Serviço</span>' : ""}${!p.ativo ? '<span class="tag tag-neutral">Saiu do seu sistema</span>' : !p.disponivel ? '<span class="tag tag-danger">Sem estoque</span>' : ""}</span></div>
        <div class="apoio">Código ${esc(p.sku)}${p.categoria ? " · " + esc(p.categoria) : ""} · ${p.servico ? "sem controle de estoque" : p.estoque + " em estoque"}</div>
      </div>
      <div class="acoes">${p.origem === "manual"
        ? `<button class="btn btn-ghost btn-sm" type="button" data-editar="${esc(p.sku)}">Editar</button><button class="btn btn-ghost btn-sm" type="button" data-remover="${esc(p.sku)}">Remover</button>`
        : ""}</div>
      <div class="valor">${esc(p.precoTexto)}</div>
    </div>`).join("");
}
$("#busca-produto").addEventListener("input", renderProdutos);
$("#filtros-produtos").addEventListener("click", (e) => {
  const b = e.target.closest("[data-filtro]"); if (!b) return;
  filtroProdutos = b.dataset.filtro; filtrar("filtros-produtos", filtroProdutos); renderProdutos();
});

function ajustarTipo() {
  const f = $("#form-produto");
  const servico = f.tipo.value === "servico";
  $("#campo-estoque").classList.toggle("oculto", servico);
  $("#campo-apartir").classList.toggle("oculto", !servico);
  $$("#prod-tipo .escolha").forEach((l) => { const at = $("input", l).checked; l.className = "btn btn-sm escolha " + (at ? "btn-tonal" : "btn-ghost"); });
  if (!editandoSku) $("#dlg-produto-titulo").textContent = servico ? "Adicionar serviço" : "Adicionar produto";
}
$("#prod-tipo").addEventListener("change", ajustarTipo);
function abrirProduto(p) {
  const f = $("#form-produto");
  f.reset(); erroForm(f, "");
  editandoSku = p ? p.sku : null;
  f.sku.readOnly = !!p;
  if (p) {
    f.nome.value = p.nome; f.categoria.value = p.categoria; f.descricao.value = p.descricao;
    f.preco.value = p.preco.toFixed(2).replace(".", ","); f.estoque.value = p.servico ? "" : p.estoque; f.sku.value = p.sku;
    f.tipo.value = p.tipo; f.aPartir.checked = !!p.precoAPartir;
  }
  fotoEstado = { atual: p ? p.imagem : null, nova: null, remover: false };
  previaFoto();
  ajustarTipo();
  $("#dlg-produto-titulo").textContent = p ? `Editar ${p.nome}` : f.tipo.value === "servico" ? "Adicionar serviço" : "Adicionar produto";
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
    ${r.amostra.length ? `<div class="mudancas" style="border:1px solid var(--border);border-radius:12px;margin-top:12px;overflow:hidden">${r.amostra.map((a) => `<div class="mud"><span>${esc(a.nome)} <span class="apoio">${a.sku ? esc(a.sku) : "código novo"} · linha ${a.linha}</span></span><span class="tag ${a.acao === "novo" ? "tag-success" : "tag-warning"}">${a.acao === "novo" ? `Novo · ${esc(a.preco)} · ${a.servico ? "serviço" : a.estoque + " em estoque"}` : `${a.antes ? esc(a.antes.preco) + " → " : ""}${esc(a.preco)}${a.servico ? " · serviço" : ` · estoque ${a.antes ? a.antes.estoque + " → " : ""}${a.estoque}`}`}</span></div>`).join("")}</div>` : ""}`;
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
  const ft = e.target.closest("[data-foto]");
  if (ft) { skuFotoLista = ft.dataset.foto; inputFotoLista.click(); }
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
  d.aPartir = f.aPartir.checked;
  if (d.tipo === "servico") delete d.estoque;
  await ocupado($("#btn-prod-salvar"), async () => {
    const r = editandoSku
      ? await api("POST", "/api/produtos/" + encodeURIComponent(editandoSku), { tipo: d.tipo, nome: d.nome, categoria: d.categoria, descricao: d.descricao, preco: d.preco, estoque: d.estoque, aPartir: d.aPartir })
      : await api("POST", "/api/produtos", d);
    if (!r.ok) return erroForm(f, r.error || "Não foi possível salvar o produto.");
    let avisoFoto = "";
    if (fotoEstado.nova) {
      const rf = await enviarFoto(r.produto.sku, fotoEstado.nova);
      if (!rf.ok) avisoFoto = ` A foto não foi enviada (${rf.error || "tente de novo"}); use a foto da lista para tentar outra vez.`;
    } else if (fotoEstado.remover && fotoEstado.atual) {
      await api("DELETE", `/api/produtos/${encodeURIComponent(r.produto.sku)}/imagem`);
    }
    $("#dlg-produto").close();
    toast((editandoSku ? "Produto atualizado. O assistente já usa o valor novo." : `${r.produto.nome} entrou no catálogo com o código ${r.produto.sku}.`) + avisoFoto, avisoFoto ? "erro" : "ok");
    carregarProdutos();
    if (!$('[data-pagina="resultados"]').classList.contains("oculto")) carregarResultados();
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
    stat(ICONE.chat, r.pedidos.filter((p) => new Date(p.criadoEm).toDateString() === hoje).length, "Feitos hoje") +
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
          <div class="apoio">${quando(p.criadoEm)} · ${p.canal === "vitrine" ? "feito na loja online" : "feito pelo " + esc(p.canal)}${p.canceladoEm ? " · cancelado " + quando(p.canceladoEm).toLowerCase() : ""}</div></div>
        <b style="font-size:22px;font-weight:500;letter-spacing:-.02em;color:var(--foreground);font-variant-numeric:tabular-nums">${esc(p.totalFormatado)}</b>
      </div>
      <div style="display:flex;gap:10px;align-items:center;margin:14px 0 12px">${avatar(p.cliente.nome)}<span><span style="font-weight:500;color:var(--foreground)">${esc(p.cliente.nome)}</span><br><span class="apoio">${esc(p.cliente.telefoneFormatado)}${p.preferencia ? " · prefere " + esc(p.preferencia) : ""}${p.observacao ? " · " + esc(p.observacao) : ""}</span></span></div>
      <div class="itens"><div class="it cab"><span>Produto</span><span class="q">Qtd.</span><span class="u">Preço</span><span>Subtotal</span></div>
        ${p.itens.map((i) => `<div class="it"><span>${i.quantidade}× ${esc(i.nome)} <span class="apoio">${esc(i.sku)}</span></span><span class="q">${i.quantidade}</span><span class="u">${i.a_partir ? "a partir de " : ""}${BRL(i.preco)}</span><span class="sub">${BRL(i.subtotal)}</span></div>`).join("")}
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

// ================= Resultados =================
let periodo = 7;
function statVar(icone, valor, rotulo, variacao, anterior) {
  let v = "";
  if (anterior && variacao != null) {
    const cor = variacao > 0 ? "success" : variacao < 0 ? "danger" : "neutral";
    v = `<span class="tag tag-${cor} stat-var">${variacao > 0 ? "+" : ""}${variacao}% vs. ${periodo} dias antes</span>`;
  }
  return `<div class="card stat"><span class="icone">${icone}</span><span class="valor">${esc(valor)}</span><span class="rotulo">${esc(rotulo)}</span>${v}</div>`;
}
const CANAL_PROCURA = { assistente: "no assistente", vitrine: "na loja online" };
async function carregarResultados() {
  const r = await api("GET", "/api/resultados?dias=" + periodo);
  if (!r.ok) return;
  $("#btn-resumo-whats").href = r.linkWhatsApp || "#";
  $("#btn-resumo-whats").classList.toggle("oculto", !r.linkWhatsApp);
  $("#stats-resultados").innerHTML =
    statVar(ICONE.recibo, r.pedidos.quantidade, "Pedidos", r.pedidos.variacao, r.pedidos.anterior) +
    statVar(ICONE.dinheiro, r.valor.formatado, "Valor em pedidos", r.valor.variacao, r.valor.anteriorCentavos) +
    statVar(ICONE.mao, r.clientes.novos, "Clientes novos") +
    statVar(ICONE.sync, r.clientes.voltaram, "Voltaram a comprar");
  const semNada = !r.pedidos.quantidade && !r.procuras.total;
  if (semNada) {
    $("#res-corpo").innerHTML = `<div class="card"><div class="vazio">${ICONE.olho}<h3>Seus resultados aparecem aqui</h3><p>Assim que os clientes buscarem e pedirem, você vê o que vendeu, quem voltou e o que procuraram e você não tem.</p>
      <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">${conta.assinatura && !conta.assinatura.noAr ? '<button class="btn btn-primary" type="button" data-colocar-no-ar>Colocar loja no ar</button>' : '<button class="btn btn-primary" type="button" data-secao="assistentes">Divulgar meu link</button>'}<button class="btn btn-outline" type="button" data-secao="catalogo">Revisar o catálogo</button></div></div></div>`;
    return;
  }
  const nao = r.naoAcharam;
  const cardNao = `<div class="card res-destaque">
    <div class="card-header">${ICONE.alerta}<h2>Procuraram e você não tem</h2><span class="contador">${nao.length ? nao.reduce((s, x) => s + x.semResultado, 0) + " busca(s) sem resultado" : ""}</span></div>
    ${nao.length ? `<p class="apoio" style="margin:6px 20px 0">Cada linha é um cliente que saiu sem comprar. Cadastre o que fizer sentido, e o assistente e a loja online passam a oferecer.</p>
    <div style="padding:8px 0 4px">${nao.map((x) => `<div class="list-row">
      <div class="principal"><div class="titulo">“${esc(x.termo)}”</div><div class="apoio">${x.semResultado === 1 ? "1 vez" : x.semResultado + " vezes"} · última ${quando(x.ultima).toLowerCase()} · ${x.canais.map((c) => CANAL_PROCURA[c] || c).join(" e ")}</div></div>
      <div class="acoes"><button class="btn btn-outline btn-sm" type="button" data-cadastrar-termo="${esc(x.termo)}">Cadastrar produto</button><button class="btn btn-ghost btn-sm" type="button" data-ocultar-termo="${esc(x.termo)}">Não trabalho com isso</button></div>
    </div>`).join("")}</div>`
    : `<div class="vazio" style="padding:24px 20px">${ICONE.ok}<h3>Ninguém saiu sem achar o que procurava</h3><p>Nos últimos ${r.dias} dias, toda busca encontrou algo no seu catálogo.</p></div>`}
    ${r.resolvidas.length ? `<div style="padding:4px 20px 16px"><span class="apoio">Agora você tem: </span>${r.resolvidas.map((x) => `<span class="tag tag-success" style="margin:2px">${esc(x.termo)}</span>`).join("")}</div>` : ""}
  </div>`;
  const cardPedidos = `<div class="card">
    <div class="card-header">${ICONE.recibo}<h2>Mais pedidos</h2><span class="contador">${r.canais.assistente} pelo assistente · ${r.canais.vitrine} pela loja online</span></div>
    <div style="padding:8px 0 4px">${r.maisPedidos.length ? r.maisPedidos.map((x, i) => `<div class="list-row"><span class="rank">${i + 1}</span><div class="principal"><div class="titulo">${esc(x.nome)}</div><div class="apoio">Código ${esc(x.codigo)}</div></div><div style="text-align:right"><div class="valor">${x.quantidade} un.</div><div class="apoio">${esc(x.valorFormatado)}</div></div></div>`).join("")
      : `<div class="vazio" style="padding:24px 20px"><p>Nenhum pedido nos últimos ${r.dias} dias.</p></div>`}</div></div>`;
  const cardProcurados = `<div class="card">
    <div class="card-header">${ICONE.olho}<h2>Mais procurados</h2><span class="contador">${r.procuras.total} busca(s)</span></div>
    <div style="padding:8px 0 4px">${r.maisProcurados.length ? r.maisProcurados.map((x) => `<div class="list-row"><div class="principal"><div class="titulo">${esc(x.termo)}</div><div class="apoio">${x.vezes === 1 ? "1 vez" : x.vezes + " vezes"}</div></div>${x.agoraTem || x.semResultado < x.vezes ? '<span class="tag tag-success">Você tem</span>' : '<span class="tag tag-warning">Não tem</span>'}</div>`).join("")
      : `<div class="vazio" style="padding:24px 20px"><p>Nenhuma busca nos últimos ${r.dias} dias.</p></div>`}</div></div>`;
  $("#res-corpo").innerHTML = cardNao + `<div class="res-grid">${cardPedidos}${cardProcurados}</div>`;
}
$("#filtros-periodo").addEventListener("click", (e) => {
  const b = e.target.closest("[data-filtro]");
  if (!b) return;
  periodo = Number(b.dataset.filtro);
  filtrar("filtros-periodo", b.dataset.filtro);
  carregarResultados();
});
$("#res-corpo").addEventListener("click", async (e) => {
  const cad = e.target.closest("[data-cadastrar-termo]");
  if (cad) {
    abrirProduto(null);
    const t = cad.dataset.cadastrarTermo;
    $("#form-produto").nome.value = t.charAt(0).toUpperCase() + t.slice(1);
    return;
  }
  const oc = e.target.closest("[data-ocultar-termo]");
  if (oc) {
    const r = await api("POST", "/api/resultados/ocultar", { termo: oc.dataset.ocultarTermo });
    if (!r.ok) return toast(r.error, "erro");
    toast(`“${oc.dataset.ocultarTermo}” saiu da lista. Se alguém procurar de novo, ele volta.`);
    carregarResultados();
  }
});

// ================= Clientes =================
let clientesCache = [];
let filtroClientes = "todos";
const avisados = new Set();
const LIMITE_AVISO = 1000;
function textoAviso() { return $("#aviso-texto").value.trim(); }
function mensagemPara(c) {
  const primeiro = String(c.nome || "").trim().split(/\s+/)[0] || "";
  return textoAviso().replace(/\{nome\}/gi, primeiro) + "\n\nPara não receber mais, responda SAIR.";
}
async function carregarClientes() {
  const r = await api("GET", "/api/clientes");
  if (!r.ok) return;
  clientesCache = r.clientes;
  const s = r.resumo;
  $("#stats-clientes").innerHTML =
    stat(ICONE.mao, s.total, "Clientes") +
    stat(ICONE.chat, s.aceitam, "Aceitam novidades") +
    stat(ICONE.sync, s.voltaram, "Voltaram a comprar") +
    stat(ICONE.dinheiro, BRLc(s.ticketMedioCentavos), "Gasto médio por pedido");
  renderClientes();
}
function renderClientes() {
  const termo = $("#busca-cliente").value.trim().toLowerCase();
  const filtros = { todos: () => true, aceitam: (c) => c.aceitaNovidades, voltaram: (c) => c.pedidos > 1 };
  const lista = clientesCache.filter(filtros[filtroClientes]).filter((c) => !termo || (c.nome + " " + c.telefone + " " + c.telefoneFormatado).toLowerCase().includes(termo));
  const aceitam = clientesCache.filter((c) => c.aceitaNovidades).length;
  const temTexto = !!textoAviso();
  $("#aviso-contagem").textContent = aceitam ? `${aceitam} aceitaram` : "";
  $("#aviso-alcance").textContent = !aceitam
    ? "Ninguém aceitou receber novidades ainda. A opção aparece para o cliente na hora do pedido."
    : temTexto ? `${aceitam === 1 ? "1 cliente pode" : aceitam + " clientes podem"} receber. Toque em Avisar em cada um: o WhatsApp abre com a mensagem pronta, e você só envia.`
      : `Escreva a mensagem para liberar o botão Avisar nos ${aceitam === 1 ? "1 cliente que aceitou" : aceitam + " clientes que aceitaram"}.`;
  $("#cli-contagem").textContent = clientesCache.length || "";
  const el = $("#lista-clientes");
  if (!clientesCache.length) {
    el.innerHTML = `<div class="vazio">${ICONE.mao}<h3>Nenhum cliente ainda</h3><p>Cada pedido feito no assistente ou na loja online traz o cliente para cá, com nome e WhatsApp.</p><button class="btn btn-primary" type="button" data-secao="assistentes">Divulgar meu link</button></div>`;
    return;
  }
  if (!lista.length) { el.innerHTML = `<div class="vazio"><p>Nenhum cliente com esse filtro.</p></div>`; return; }
  el.innerHTML = lista.map((c) => {
    const acao = c.aceitaNovidades && temTexto
      ? `<a class="btn ${avisados.has(c.id) ? "btn-outline" : "btn-primary"} btn-sm" data-avisar="${c.id}" target="_blank" rel="noopener" href="https://wa.me/${esc(c.telefone)}?text=${encodeURIComponent(mensagemPara(c))}">${avisados.has(c.id) ? "Avisado" : "Avisar"}</a>`
      : `<a class="btn btn-outline btn-sm" target="_blank" rel="noopener" href="https://wa.me/${esc(c.telefone)}">Chamar no WhatsApp</a>`;
    return `<div class="list-row">${avatar(c.nome)}
      <div class="principal"><div class="titulo">${esc(c.nome)} ${c.aceitaNovidades ? '<span class="tag tag-success">Aceita novidades</span>' : '<span class="tag tag-neutral">Não aceitou novidades</span>'}</div>
        <div class="apoio">${esc(c.telefoneFormatado)} · ${c.pedidos === 1 ? "1 pedido" : c.pedidos + " pedidos"} · ${esc(c.totalFormatado)}${c.ultimoPedido ? " · último " + quando(c.ultimoPedido).toLowerCase() : ""}</div></div>
      <div class="acoes">${acao}${c.aceitaNovidades ? `<button class="btn btn-ghost btn-sm" type="button" data-parar="${c.id}" data-nome="${esc(c.nome)}">Parar de enviar</button>` : ""}</div>
    </div>`;
  }).join("");
}
$("#busca-cliente").addEventListener("input", renderClientes);
$("#filtros-clientes").addEventListener("click", (e) => {
  const b = e.target.closest("[data-filtro]");
  if (!b) return;
  filtroClientes = b.dataset.filtro;
  filtrar("filtros-clientes", filtroClientes);
  renderClientes();
});
try { $("#aviso-texto").value = localStorage.getItem("vitrine.aviso") || ""; } catch (e) { /* */ }
let timerAviso = null;
$("#aviso-texto").addEventListener("input", () => {
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => {
    try { localStorage.setItem("vitrine.aviso", $("#aviso-texto").value.slice(0, LIMITE_AVISO)); } catch (e) { /* */ }
    renderClientes();
  }, 250);
});
$("#lista-clientes").addEventListener("click", async (e) => {
  const av = e.target.closest("[data-avisar]");
  if (av) { avisados.add(Number(av.dataset.avisar)); setTimeout(renderClientes, 300); return; }
  const b = e.target.closest("[data-parar]");
  if (!b) return;
  const sim = await confirmar({ titulo: `Parar de enviar novidades para ${b.dataset.nome}?`, texto: "Use quando o cliente pedir para não receber mais. Ele continua na lista de clientes, sem o botão Avisar. Só ele pode aceitar de novo, num próximo pedido.", acao: "Parar de enviar" });
  if (!sim) return;
  const r = await api("POST", `/api/clientes/${b.dataset.parar}/parar-novidades`);
  if (!r.ok) return toast(r.error, "erro");
  toast(`${b.dataset.nome} não recebe mais novidades.`);
  carregarClientes();
});

// ================= Ajuda =================
const normAjuda = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
function irAjuda(grupo) {
  const el = $("#ajuda-" + grupo);
  if (!el) return;
  const reduzido = matchMedia("(prefers-reduced-motion: reduce)").matches;
  setTimeout(() => el.scrollIntoView({ behavior: reduzido ? "auto" : "smooth", block: "start" }), 60);
}
$("#busca-ajuda").addEventListener("input", (e) => {
  const termos = normAjuda(e.target.value).split(/\s+/).filter((t) => t.length > 1);
  let total = 0;
  $$(".ajuda-grupo").forEach((g) => {
    let n = 0;
    $$(".ajuda-item", g).forEach((d) => {
      const ok = !termos.length || termos.every((t) => normAjuda(d.textContent).includes(t));
      d.classList.toggle("oculto", !ok);
      d.open = !!termos.length && ok;
      if (ok) n++;
    });
    g.classList.toggle("oculto", !n);
    total += n;
  });
  $("#ajuda-nada").classList.toggle("oculto", total > 0);
});
$("#ajuda-assuntos").addEventListener("click", (e) => {
  const b = e.target.closest("[data-assunto]");
  if (!b) return;
  if ($("#busca-ajuda").value) { $("#busca-ajuda").value = ""; $("#busca-ajuda").dispatchEvent(new Event("input")); }
  irAjuda(b.dataset.assunto);
});
// "Ver mais na Ajuda" nas faixas "Como funciona" das telas.
const AJUDA_DE = { resultados: "resultados", catalogo: "catalogo", pedidos: "pedidos", clientes: "clientes" };
$$(".callout.como-funciona[data-ajuda]").forEach((box) => {
  const g = AJUDA_DE[box.dataset.ajuda];
  const alvo = box.querySelector(":scope > div");
  if (g && alvo) alvo.insertAdjacentHTML("beforeend", `<button class="btn btn-link btn-sm ajuda-mais" type="button" data-ir-ajuda="${g}">Ver mais na Ajuda</button>`);
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-ir-ajuda]");
  if (!b) return;
  abrirSecao("ajuda");
  irAjuda(b.dataset.irAjuda);
});

// ================= Atividade =================
const ICONE_ATOR = { assistente: ICONE.chat, sistema: ICONE.plug, plataforma: ICONE.relogio };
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
  a.download = "atividade-vitrine.csv";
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
      <div class="card"><div class="card-header">${ICONE.olho}<h2>O que a Vitrine pode ver no seu sistema</h2></div><div class="card-body">
        ${opcao({ titulo: "Produtos, preços e códigos", ajuda: "Necessário para montar o catálogo", ligado: true, travado: true })}
        ${opcao({ titulo: "Estoque", ajuda: "Necessário para não oferecer o que acabou", ligado: true, travado: true })}
        ${opcao({ titulo: "Categorias", ajuda: pr.importarCategoria ? "Ajuda o cliente a filtrar no chat" : "Desligado: os produtos chegam sem categoria", ligado: pr.importarCategoria, chave: "importarCategoria", grupo: "integ" })}
        ${opcao({ titulo: "Descrições", ajuda: pr.importarDescricao ? "O assistente usa a descrição para explicar o produto" : "Desligado: o assistente mostra só nome e preço", ligado: pr.importarDescricao, chave: "importarDescricao", grupo: "integ" })}
        <p class="apoio" style="margin:8px 0 0">Mudanças aqui valem a partir da próxima sincronização.</p>
      </div></div>
      <div class="card"><div class="card-header">${ICONE.cadeado}<h2>O que a Vitrine pode fazer no seu sistema</h2></div><div class="card-body">
        <div style="display:flex;gap:12px;align-items:flex-start"><span class="icone-ev tag-neutral" style="width:34px;height:34px;border-radius:999px;display:grid;place-items:center;flex:none">${ICONE.cadeado}</span><div><div style="color:var(--foreground)">Nada. A Vitrine só lê.</div><p class="apoio" style="margin:4px 0 0">Ele nunca altera preço, estoque ou pedidos no ${esc(nome)}. A chave fica guardada cifrada e nunca volta para a tela.</p></div></div>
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
  $("#convite-vitrine").href = c.vitrineUrl;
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

// ================= Assinatura (Kiwify) =================
const dataBR = (iso) => new Date(iso).toLocaleDateString("pt-BR");
function mostrarAssinatura() {
  const a = conta && conta.assinatura;
  const faixa = $("#faixa-assinatura"), card = $("#card-assinatura");
  if (!a || !a.cobrancaLigada) { faixa.classList.add("oculto"); card.classList.add("oculto"); return; }
  const assinar = (rot) => `<a class="btn btn-primary" href="${esc(a.checkoutUrl)}" target="_blank" rel="noopener" data-assinar>${rot}</a>`;
  const jaPaguei = `<button class="btn btn-outline" type="button" data-atualizar-assinatura>Já paguei, atualizar</button>`;
  let aviso = null;
  if (a.status === "pendente") aviso = null; // ainda montando a loja: o passo é "Colocar loja no ar", no topo
  else if (!a.noAr) aviso = { cls: " perigo", titulo: "Sua loja saiu do ar para os clientes", texto: "A assinatura não está em dia. Seus dados continuam aqui. Assim que o pagamento for aprovado, a loja volta ao ar sozinha.", acoes: assinar("Assinar de novo") + jaPaguei };
  else if (a.emTolerancia) aviso = { cls: " atencao", titulo: "O pagamento da assinatura não passou", texto: `A Kiwify vai tentar cobrar de novo. Se não for aprovado, a loja sai do ar em ${dataBR(a.foraDoArEm)}. Confira o cartão na sua conta da Kiwify.`, acoes: jaPaguei };
  else if (a.status === "cancelada" && a.ate) aviso = { cls: " atencao", titulo: `Assinatura cancelada. A loja fica no ar até ${dataBR(a.ate)}`, texto: "Depois disso, o assistente, o link e a loja online param de vender. O painel continua aberto.", acoes: assinar("Assinar de novo") };
  faixa.classList.toggle("oculto", !aviso);
  if (aviso) faixa.innerHTML = `<div class="callout faixa-assinatura${aviso.cls}">${ICONE.alerta}<div><b>${esc(aviso.titulo)}</b><p>${esc(aviso.texto)}</p><div class="acoes">${aviso.acoes}</div></div></div>`;

  const TAG = { cortesia: ["success", "Cortesia · grátis"], pendente: ["neutral", "Ainda não está no ar"], ativa: ["success", "Ativa"], atrasada: ["warning", "Pagamento atrasado"], cancelada: ["neutral", "Cancelada"] };
  const [cor, rot] = TAG[a.status] || ["neutral", a.status];
  let texto = "";
  if (a.status === "cortesia") texto = "Sua empresa entrou no piloto da Vitrine e não paga mensalidade.";
  else if (a.status === "pendente") texto = `A loja ainda não está no ar. Monte e teste tudo à vontade; quando estiver pronto, coloque no ar por ${a.preco} por mês (cartão, Pix ou boleto, sem fidelidade).`;
  else if (a.status === "ativa") texto = `${a.preco} por mês. Em dia até ${dataBR(a.ate)}; a renovação é automática.`;
  else if (a.status === "atrasada") texto = a.noAr ? `A loja sai do ar em ${dataBR(a.foraDoArEm || a.ate)} se o pagamento não for aprovado.` : "A loja está fora do ar até o pagamento ser aprovado.";
  else if (a.status === "cancelada") texto = a.noAr ? `A loja fica no ar até ${dataBR(a.ate)}.` : "A loja está fora do ar. Assine de novo para voltar a vender.";
  const emDia = a.status === "cortesia" || (a.status === "ativa" && a.noAr && !a.emTolerancia);
  const botoes = emDia ? "" : a.status === "pendente" ? `<button class="btn btn-primary" type="button" data-colocar-no-ar>Colocar loja no ar</button>` + jaPaguei
    : (a.status === "cancelada" || !a.noAr ? assinar("Assinar de novo") : "") + jaPaguei;
  const nota = $("#convite-fora-do-ar");
  if (nota) nota.classList.toggle("oculto", a.noAr);
  const st = $("#status-loja");
  st.classList.remove("oculto");
  st.innerHTML = a.noAr
    ? `<span class="status-loja no-ar" title="Seus clientes já podem comprar"><span class="ponto" aria-hidden="true"></span>Loja no ar</span>`
    : `<span class="status-loja fora" aria-hidden="true"><span class="ponto"></span><span class="rot-fora">Fora do ar</span></span><button class="btn btn-primary btn-sm" type="button" data-colocar-no-ar>${a.status === "pendente" ? "Colocar loja no ar" : "Voltar ao ar"}</button>`;
  card.classList.remove("oculto");
  card.innerHTML = `<div class="card-header">${ICONE.recibo}<h2>Assinatura da Vitrine</h2><span class="tag tag-${cor}">${esc(rot)}</span></div>
    <div class="card-body"><p class="apoio" style="margin:0 0 ${botoes ? "14px" : "0"}">${esc(texto)}${a.status !== "cortesia" ? " Recibos, cartão e cancelamento ficam na sua conta da Kiwify." : ""}</p>${botoes ? `<div class="acoes-assinatura">${botoes}</div>` : ""}</div>`;
}

async function abrirNoAr() {
  const a = conta && conta.assinatura;
  if (!a || !a.cobrancaLigada || a.noAr) return;
  const e = conta.empresa;
  const r = await api("GET", "/api/produtos");
  const oferecidos = r.ok ? r.produtos.filter((p) => p.disponivel).length : 0;
  const ok = (feito, titulo, apoio, acao) => `<div class="check-item${feito ? " feito" : ""}"><span class="marca-check" aria-hidden="true">${feito ? "✓" : "!"}</span><div><b>${esc(titulo)}</b><span class="apoio">${esc(apoio)}</span></div>${acao || ""}</div>`;
  const temDados = !!(e.horario || e.entrega || e.pagamento);
  $("#no-ar-lista").innerHTML =
    ok(oferecidos > 0, oferecidos ? `Catálogo com ${oferecidos} ${oferecidos === 1 ? "item oferecido" : "itens oferecidos"}` : "Catálogo vazio", oferecidos ? "É o que os clientes vão ver." : "Cadastre pelo menos um produto ou serviço antes de colocar no ar.", oferecidos ? "" : `<button class="btn btn-outline btn-sm" type="button" data-secao="catalogo" data-fechar-no-ar>Cadastrar</button>`) +
    ok(true, `Pedidos chegam no WhatsApp ${e.whatsapp}`, "Confira se é o número certo.") +
    ok(temDados, temDados ? "Horário, entrega e pagamento preenchidos" : "Horário, entrega e pagamento", temDados ? "O assistente responde com essas informações." : "Recomendado: o cliente costuma perguntar.", temDados ? "" : `<button class="btn btn-ghost btn-sm" type="button" data-secao="empresa" data-fechar-no-ar>Preencher</button>`);
  $("#no-ar-previa").href = "/v/" + e.slug;
  const pagar = $("#no-ar-pagar");
  pagar.href = a.checkoutUrl;
  pagar.classList.toggle("desativado", !oferecidos);
  pagar.setAttribute("aria-disabled", String(!oferecidos));
  $("#dlg-no-ar-titulo").textContent = a.status === "pendente" ? "Colocar a loja no ar" : "Voltar a loja ao ar";
  $("#dlg-no-ar").showModal();
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-colocar-no-ar]")) { e.preventDefault(); abrirNoAr(); return; }
  if (e.target.closest("[data-fechar-no-ar]")) $("#dlg-no-ar").close();
  const pagar = e.target.closest("#no-ar-pagar");
  if (pagar && pagar.classList.contains("desativado")) { e.preventDefault(); toast("Cadastre pelo menos um produto ou serviço antes de colocar a loja no ar.", "erro"); return; }
  if (pagar) setTimeout(() => $("#dlg-no-ar").close(), 300);
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-atualizar-assinatura]");
  if (!b) return;
  const r = await api("GET", "/api/conta");
  if (!r.ok) return;
  const antes = conta.assinatura && conta.assinatura.noAr;
  conta = r; mostrarAssinatura();
  toast(r.assinatura.noAr && !antes ? "Pagamento confirmado. Sua loja está no ar." : r.assinatura.noAr ? "Sua assinatura está em dia." : "Ainda não recebemos a confirmação da Kiwify. Pix e cartão costumam levar poucos minutos; boleto, até 3 dias úteis.", r.assinatura.noAr ? undefined : "erro");
});
// Ao voltar do checkout (outra aba), confere a assinatura de novo.
document.addEventListener("visibilitychange", async () => {
  if (document.hidden || !conta || !conta.assinatura || conta.assinatura.noAr || !conta.assinatura.cobrancaLigada) return;
  const r = await api("GET", "/api/conta");
  if (r.ok) { const virou = r.assinatura.noAr; conta = r; mostrarAssinatura(); if (virou) toast("Pagamento confirmado. Sua loja está no ar."); }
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
  mostrarAssinatura();
  const pediuNoAr = location.hash === "#colocar-no-ar";
  if (pediuNoAr) history.replaceState(null, "", location.pathname + "#resultados");
  abrirSecao(pediuNoAr ? "resultados" : location.hash.slice(1) || "resultados", { empurrar: false });
  if (pediuNoAr) abrirNoAr();
  carregarPedidos();
  api("GET", "/api/integracao").then((x) => { if (x.ok) { integAtual = x.integracao; marcarPendente(); } });
  clearInterval(timerPedidos);
  timerPedidos = setInterval(() => { if (!$('[data-pagina="pedidos"]').classList.contains("oculto")) carregarPedidos(); }, 20000);
}
iniciar();
