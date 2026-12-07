// Pontus MVP — lógica da demo. Tudo roda no navegador; nenhum dado real é enviado.
// Fonte única da verdade: CAT (catálogo) e LOJA (dados da empresa).
// O gerenciador edita exatamente estes dois objetos e salva no localStorage;
// catálogo, chat do agente e pedido leem daqui — por isso a mudança vale na hora.
const CAT = window.PONTUS_CATALOGO;
const LOJA = window.PONTUS_LOJA;
const LS_LOJA = "pontus.v1.loja";
const LS_CAT = "pontus.v1.catalogo";
function carregarSalvo() {
  try {
    const l = JSON.parse(localStorage.getItem(LS_LOJA) || "null");
    if (l && typeof l === "object") Object.assign(LOJA, l);
    const c = JSON.parse(localStorage.getItem(LS_CAT) || "null");
    if (Array.isArray(c)) CAT.splice(0, CAT.length, ...c);
  } catch (e) { /* dados salvos corrompidos: segue com a demo padrão */ }
}
let servidorOk = false; // true quando o backend (/api/store) respondeu
async function syncServidor() {
  try {
    const r = await fetch("/api/store", { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const s = await r.json();
    if (s.loja && typeof s.loja === "object") Object.assign(LOJA, s.loja);
    if (Array.isArray(s.catalogo)) CAT.splice(0, CAT.length, ...s.catalogo);
    servidorOk = true;
    salvarLocal(); // espelha no navegador como cache offline
    return true;
  } catch (e) {
    servidorOk = false;
    return false; // sem backend: segue com localStorage/padrão
  }
}
function salvarLocal() {
  try {
    localStorage.setItem(LS_LOJA, JSON.stringify(LOJA));
    localStorage.setItem(LS_CAT, JSON.stringify(CAT));
  } catch (e) { /* armazenamento indisponível: mudanças valem só nesta sessão */ }
}
async function salvarTudo() {
  salvarLocal();
  // Persiste no servidor (vale em qualquer navegador/dispositivo).
  try {
    const r = await fetch("/api/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ loja: LOJA, catalogo: CAT }),
    });
    if (r.ok) servidorOk = true;
  } catch (e) { /* offline: fica só local até a próxima sincronização */ }
}
carregarSalvo();
const BRL = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const $ = (s) => document.querySelector(s);
const slug = (t) => (t || "loja").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "loja";

let carrinho = {}; // id -> qtd
let pedidoAtual = null;

function produto(id) { return CAT.find((p) => p.id === id); }

// ---------- Abas ----------
document.querySelectorAll(".tabs button").forEach((b) => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".tabs button").forEach((x) => x.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    document.getElementById("tab-" + b.dataset.tab).classList.add("active");
  });
});

// ---------- Catálogo ----------
function renderCatalogo(filtro = "") {
  const grid = $("#grid-catalogo");
  const lista = CAT.filter((p) =>
    (p.nome + " " + p.categoria + " " + p.desc).toLowerCase().includes(filtro.toLowerCase())
  );
  grid.innerHTML = lista.map((p) => `
    <article class="card">
      <span class="cat">${p.categoria} · ${p.id}</span>
      <h3>${p.nome}</h3>
      <p>${p.desc}</p>
      <div class="preco">${BRL(p.preco)}</div>
      <div class="estoque ${p.estoque === 0 ? "esgotado" : ""}">
        ${p.estoque > 0 ? `Em estoque: ${p.estoque} un.` : "Esgotado (demonstração)"}
      </div>
      <button class="btn" onclick="adicionar('${p.id}')" ${p.estoque === 0 ? "disabled" : ""}>
        Adicionar ao pedido
      </button>
    </article>`).join("") || "<p>Nenhum produto encontrado no catálogo da TecnoPonto.</p>";
}
$("#busca").addEventListener("input", (e) => renderCatalogo(e.target.value));

// ---------- Chat do agente ----------
function addMsg(texto, quem, html = false) {
  const box = $("#messages");
  const div = document.createElement("div");
  div.className = "msg " + quem;
  if (html) div.innerHTML = texto; else div.textContent = texto;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}
function mcpCard(consulta) {
  return `<span class="mcp">MCP · catalogo.consultar · fonte: catálogo próprio da ${LOJA.nome} · "${consulta}"</span>`;
}
function cardProduto(p) {
  return `<span class="prod"><b>${p.nome}</b><br>${BRL(p.preco)} · ${p.estoque > 0 ? "em estoque: " + p.estoque + " un." : "esgotado"}<br><button class="btn" style="margin-top:8px" onclick="adicionar('${p.id}')">Adicionar ao pedido</button></span>`;
}
function responder(pergunta) {
  const q = pergunta.toLowerCase();
  const agente = $("#agente").value;
  addMsg(mcpCard(pergunta), "agent", true);
  // Perguntas sobre a empresa — respondidas com os dados do gerenciador.
  if (/(hor[aá]rio|que horas|abre|fecha|funcionamento)/.test(q))
    return addMsg(`A ${LOJA.nome} atende ${LOJA.horario}. Fora desse horário, pode deixar sua pergunta aqui que a gente responde assim que abrir.`, "agent");
  if (/(entrega|frete|retirada|delivery)/.test(q))
    return addMsg(`Entrega da ${LOJA.nome}: ${LOJA.entrega}`, "agent");
  if (/(pagamento|paga|pix|cart[aã]o|parcela)/.test(q))
    return addMsg(`Pagamento na ${LOJA.nome}: ${LOJA.pagamento}`, "agent");
  if (/(garantia|troca|devolu)/.test(q))
    return addMsg(`Garantia da ${LOJA.nome}: ${LOJA.garantia}`, "agent");
  if (/(onde fica|endere[cç]o|localiza|como chego)/.test(q))
    return addMsg(`A ${LOJA.nome} fica em ${LOJA.endereco}.`, "agent");
  if (/(whatsapp|contato|telefone|falar com)/.test(q))
    return addMsg(`Você fala com a ${LOJA.nome} no WhatsApp ${LOJA.whatsapp} — o pedido também fecha por lá, com Pix.`, "agent");
  if (/(quem (é|vo[cê]s)|sobre a loja|o que (é|vo[cê]s vendem)|sobre)/.test(q))
    return addMsg(`A ${LOJA.nome} é uma loja de ${LOJA.segmento}. ${LOJA.sobre}`, "agent");
  // Regras simples, sempre a partir do catálogo — nunca de outra loja.
  const porPreco = q.match(/(\d+)\s*(reais|r\$)?/);
  let candidatos = CAT.filter((p) => p.estoque > 0);
  if (q.includes("fone")) candidatos = candidatos.filter((p) => p.categoria === "Áudio" && p.nome.toLowerCase().includes("fone"));
  else if (q.includes("notebook") || q.includes("note")) candidatos = candidatos.filter((p) => p.nome.toLowerCase().includes("notebook"));
  else if (q.includes("smartwatch") || q.includes("relógio")) candidatos = candidatos.filter((p) => p.categoria === "Vestíveis");
  else if (q.includes("celular") || q.includes("smartphone") || q.includes("telefone")) candidatos = candidatos.filter((p) => p.categoria === "Celulares");
  else if (q.includes("caixa") || q.includes("som")) candidatos = candidatos.filter((p) => p.nome.toLowerCase().includes("caixa"));
  else if (q.includes("monitor")) candidatos = candidatos.filter((p) => p.nome.toLowerCase().includes("monitor"));
  else if (q.includes("tablet")) candidatos = candidatos.filter((p) => p.nome.toLowerCase().includes("tablet"));
  else if (q.includes("console") || q.includes("game") || q.includes("jogo")) candidatos = candidatos.filter((p) => p.categoria === "Games");
  if (porPreco && (q.includes("até") || q.includes("menos") || q.includes("abaixo"))) {
    const teto = parseFloat(porPreco[1]);
    candidatos = candidatos.filter((p) => p.preco <= teto);
  }
  if (q.includes("estoque") || q.includes("tem ")) {
    const p = candidatos[0];
    if (p) return addMsg(`Sim! Na ${LOJA.nome} temos ${p.nome} em estoque (${p.estoque} un.) por ${BRL(p.preco)}. Quer que eu já coloque no seu pedido?`, "agent");
  }
  if (!candidatos.length) {
    return addMsg(`Não encontrei esse produto no catálogo da ${LOJA.nome}. Posso te mostrar o que temos em Áudio, Celulares, Computadores ou Games — tudo com preço e estoque daqui mesmo.`, "agent");
  }
  const top = candidatos.slice(0, 3);
  addMsg(`Aqui na ${LOJA.nome}, no ${agente}, encontrei ${top.length} opção(ões) no nosso catálogo:`, "agent");
  top.forEach((p) => addMsg(`${p.nome} — ${BRL(p.preco)} · em estoque: ${p.estoque} un.\n${p.desc}`, "agent"));
  top.forEach((p) => addMsg(cardProduto(p), "agent", true));
}
function enviarChat(texto) {
  const v = (texto || $("#chat-input").value).trim();
  if (!v) return;
  addMsg(v, "user");
  $("#chat-input").value = "";
  setTimeout(() => responder(v), 500);
}
$("#chat-send").addEventListener("click", () => enviarChat());
$("#chat-input").addEventListener("keydown", (e) => { if (e.key === "Enter") enviarChat(); });
document.querySelectorAll(".chips button").forEach((b) =>
  b.addEventListener("click", () => enviarChat(b.textContent))
);

// ---------- Pedido / checkout ----------
window.adicionar = function (id) {
  const p = produto(id);
  if (!p || p.estoque === 0) return;
  carrinho[id] = Math.min((carrinho[id] || 0) + 1, p.estoque);
  renderPedido();
  addMsg(`Adicionei ${p.nome} (${BRL(p.preco)}) ao seu pedido.`, "agent");
};
function renderPedido() {
  const linhas = Object.entries(carrinho);
  const box = $("#pedido-conteudo");
  if (!linhas.length) {
    box.innerHTML = "<p>Seu pedido está vazio. Adicione produtos pelo catálogo ou pelo chat do agente.</p>";
    $("#btn-whats").disabled = true;
    return;
  }
  let total = 0;
  box.innerHTML = `<table><tr><th>Produto</th><th>Qtd.</th><th>Preço</th><th></th></tr>${linhas.map(([id, qtd]) => {
    const p = produto(id); const sub = p.preco * qtd; total += sub;
    return `<tr><td>${p.nome}</td><td>${qtd}</td><td>${BRL(sub)}</td><td><button class="btn ghost" onclick="remover('${id}')">Remover</button></td></tr>`;
  }).join("")}</table><div class="total">Total: ${BRL(total)}</div>
  <p style="color:var(--muted);font-size:13px">Entrega combinada no WhatsApp da ${LOJA.nome}. Pagamento via Pix (código simulado, demonstração).</p>`;
  $("#btn-whats").disabled = false;
  pedidoAtual = { itens: linhas.map(([id, qtd]) => ({ ...produto(id), qtd })), total };
}
window.remover = function (id) { delete carrinho[id]; renderPedido(); };

$("#btn-whats").addEventListener("click", () => {
  if (!pedidoAtual) return;
  const linhas = pedidoAtual.itens.map((p) => `• ${p.qtd}x ${p.nome} — ${BRL(p.preco * p.qtd)}`).join("\n");
  const msg = `Olá, ${LOJA.nome}! Vim pelo Pontus e quero fechar meu pedido:%0A${encodeURIComponent(linhas)}%0A%0ATotal: ${BRL(pedidoAtual.total)}`;
  $("#whats-link").href = `https://wa.me/${LOJA.whatsappNumero}?text=${msg}`;
  // Pix copia e cola SIMULADO — código fictício, só demonstração.
  const pix = "00020126580014BR.GOV.BCB.PIX0136" + Math.random().toString(36).slice(2, 14).toUpperCase() + "52040000530398654" + pedidoAtual.total.toFixed(2) + "5802BR5913" + (LOJA.nome.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 13) || "LOJA") + " DEMO6008SAO PAULO62070503***6304DEMO";
  $("#pix-codigo").textContent = pix;
  $("#pix-area").style.display = "block";
  $("#btn-paguei").style.display = "inline-block";
  $("#whats-link").style.display = "inline-block";
});
$("#btn-copiar-pix").addEventListener("click", () => {
  navigator.clipboard.writeText($("#pix-codigo").textContent).then(() => {
    $("#btn-copiar-pix").textContent = "Copiado!";
    setTimeout(() => { $("#btn-copiar-pix").textContent = "Copiar código Pix"; }, 2000);
  });
});
$("#btn-paguei").addEventListener("click", async () => {
  if (!pedidoAtual) return;
  const itens = pedidoAtual.itens.map((p) => ({ id: p.id, qtd: p.qtd }));
  let num = Math.floor(1000 + Math.random() * 9000);
  let servidor = false;
  try {
    const r = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itens }),
    });
    if (r.ok) {
      const d = await r.json();
      num = d.pedido.numero;
      servidor = true;
      // Estoque baixado no servidor: espelha no catálogo local.
      if (Array.isArray(d.catalogo)) CAT.splice(0, CAT.length, ...d.catalogo);
      salvarLocal();
    }
  } catch (e) { /* sem backend: baixa local, como antes */ }
  if (!servidor) {
    pedidoAtual.itens.forEach((p) => { const orig = produto(p.id); orig.estoque = Math.max(0, orig.estoque - p.qtd); });
    salvarLocal();
  }
  $("#confirmacao").innerHTML = `<div class="notice" style="background:#eafaf0;border-color:#bfe8c9;color:#1d5c2e">
    <b>Pedido #${num} confirmado (demonstração)!</b><br>
    Pagamento via Pix registrado como <b>simulado</b> — nenhum valor real foi cobrado.
    ${servidor ? "O pedido foi registrado no servidor e o estoque foi baixado para todos os dispositivos." : "O pedido foi registrado neste navegador (o servidor não respondeu)."}
    O pedido cairia agora no painel da ${LOJA.nome}. Obrigado por testar o Pontus!</div>`;
  carrinho = {}; pedidoAtual = null;
  renderPedido(); renderCatalogo($("#busca").value);
  $("#pix-area").style.display = "none";
  $("#btn-paguei").style.display = "none";
  $("#whats-link").style.display = "none";
});

// ---------- Gerenciador ----------
function applyLoja() {
  const nome = LOJA.nome || "TecnoPonto";
  $("#nome-loja-notice").textContent = nome;
  $("#agent-nome").textContent = "Agente da " + nome;
  $("#pedido-titulo").textContent = "Meu pedido — " + nome;
  $("#ger-nome-titulo").textContent = nome;
  $("#chat-input").placeholder = "Pergunte ao agente da " + nome + "…";
  const saudacao = document.querySelector("#messages .msg.agent");
  if (saudacao) saudacao.textContent = `Olá! Eu sou o agente da ${nome}. Pergunte por um produto — eu respondo só com o nosso catálogo, com preço e estoque de verdade (da demonstração). Quer um fone, um notebook ou um smartwatch?`;
  document.title = `Pontus by 4nomic — ${nome} dentro dos agentes`;
}
function avisoGer(msg) {
  const el = $("#ger-aviso");
  el.style.display = "block";
  el.textContent = msg;
  setTimeout(() => { el.style.display = "none"; }, 5000);
}
function preencherGerenciador() {
  $("#ger-nome").value = LOJA.nome || "";
  $("#ger-segmento").value = LOJA.segmento || "";
  $("#ger-whatsapp").value = LOJA.whatsapp || "";
  $("#ger-whatsapp-numero").value = LOJA.whatsappNumero || "";
  $("#ger-horario").value = LOJA.horario || "";
  $("#ger-entrega").value = LOJA.entrega || "";
  $("#ger-pagamento").value = LOJA.pagamento || "";
  $("#ger-garantia").value = LOJA.garantia || "";
  $("#ger-endereco").value = LOJA.endereco || "";
  $("#ger-sobre").value = LOJA.sobre || "";
}
$("#btn-salvar-loja").addEventListener("click", () => {
  const nome = $("#ger-nome").value.trim();
  if (!nome) return avisoGer("Dê um nome para a loja antes de salvar.");
  Object.assign(LOJA, {
    nome,
    segmento: $("#ger-segmento").value.trim(),
    whatsapp: $("#ger-whatsapp").value.trim(),
    whatsappNumero: $("#ger-whatsapp-numero").value.replace(/\D/g, ""),
    horario: $("#ger-horario").value.trim(),
    entrega: $("#ger-entrega").value.trim(),
    pagamento: $("#ger-pagamento").value.trim(),
    garantia: $("#ger-garantia").value.trim(),
    endereco: $("#ger-endereco").value.trim(),
    sobre: $("#ger-sobre").value.trim(),
  });
  salvarTudo();
  applyLoja(); renderCatalogo($("#busca").value); renderPedido(); renderMCP(); gerarLinks();
  avisoGer("Dados da empresa salvos. Catálogo, chat do agente e pedido já estão usando o nome e as informações novas.");
});
$("#btn-reset-demo").addEventListener("click", async () => {
  if (!confirm("Restaurar os dados originais da demonstração (TecnoPonto)? Suas edições serão apagadas no servidor.")) return;
  try { await fetch("/api/store", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "reset" }) }); } catch (e) {}
  localStorage.removeItem(LS_LOJA);
  localStorage.removeItem(LS_CAT);
  location.reload();
});

function renderProdutosGer() {
  const box = $("#lista-produtos");
  box.innerHTML = CAT.map((p) => `
    <div class="prow">
      <div class="pinfo"><b>${p.nome}</b> <small>${p.categoria} · ${p.id}</small>
        <small>${BRL(p.preco)} · estoque: ${p.estoque} un. — ${p.desc}</small></div>
      <div class="pacts">
        <button class="btn ghost" onclick="editarProduto('${p.id}')">Editar</button>
        <button class="btn ghost" onclick="removerProduto('${p.id}')">Remover</button>
      </div>
    </div>`).join("") || "<p>Nenhum produto no catálogo.</p>";
  $("#lista-produtos").insertAdjacentHTML("beforeend",
    `<p style="color:var(--muted);font-size:13px">${CAT.length} produto(s) no catálogo.</p>`);
}
window.editarProduto = function (id) {
  const p = produto(id); if (!p) return;
  $("#prod-id").value = p.id;
  $("#prod-nome").value = p.nome;
  $("#prod-categoria").value = p.categoria;
  $("#prod-preco").value = p.preco;
  $("#prod-estoque").value = p.estoque;
  $("#prod-desc").value = p.desc;
  $("#btn-salvar-produto").textContent = "Salvar alterações";
  $("#btn-cancelar-edicao").style.display = "inline-block";
  $("#prod-nome").focus();
};
function limparFormProduto() {
  $("#prod-id").value = "";
  ["#prod-nome", "#prod-categoria", "#prod-preco", "#prod-estoque", "#prod-desc"].forEach((s) => { $(s).value = ""; });
  $("#btn-salvar-produto").textContent = "Adicionar produto";
  $("#btn-cancelar-edicao").style.display = "none";
}
$("#btn-cancelar-edicao").addEventListener("click", limparFormProduto);
$("#btn-salvar-produto").addEventListener("click", () => {
  const nome = $("#prod-nome").value.trim();
  const preco = parseFloat($("#prod-preco").value);
  const estoque = parseInt($("#prod-estoque").value, 10);
  if (!nome) return avisoGer("Informe o nome do produto.");
  if (isNaN(preco) || preco < 0) return avisoGer("Informe um preço válido (R$).");
  if (isNaN(estoque) || estoque < 0) return avisoGer("Informe um estoque válido (unidades).");
  const id = $("#prod-id").value;
  if (id) {
    const p = produto(id);
    Object.assign(p, { nome, categoria: $("#prod-categoria").value.trim() || "Geral", preco, estoque, desc: $("#prod-desc").value.trim() });
    avisoGer(`Produto "${nome}" atualizado. O agente já responde com o preço e o estoque novos.`);
  } else {
    const num = Math.max(0, ...CAT.map((p) => parseInt(String(p.id).replace(/\D/g, ""), 10) || 0)) + 1;
    CAT.push({ id: "P" + String(num).padStart(2, "0"), nome, categoria: $("#prod-categoria").value.trim() || "Geral", preco, estoque, desc: $("#prod-desc").value.trim() });
    avisoGer(`Produto "${nome}" adicionado ao catálogo.`);
  }
  salvarTudo(); limparFormProduto();
  renderCatalogo($("#busca").value); renderProdutosGer(); renderPedido();
});
window.removerProduto = function (id) {
  const p = produto(id); if (!p) return;
  if (!confirm(`Remover "${p.nome}" do catálogo? O agente deixará de oferecê-lo.`)) return;
  CAT.splice(CAT.indexOf(p), 1);
  delete carrinho[id];
  salvarTudo(); renderCatalogo($("#busca").value); renderProdutosGer(); renderPedido();
  avisoGer(`Produto "${p.nome}" removido do catálogo.`);
};

// ---------- MCP (demonstração) ----------
async function renderMCP() {
  const endpoint = location.origin + "/api/mcp";
  let status = "online — servidor MCP real (Streamable HTTP)";
  try {
    const r = await fetch("/api/mcp");
    if (!r.ok) status = "endpoint respondeu HTTP " + r.status;
  } catch (e) { status = "não foi possível verificar agora (a página continua funcionando com o catálogo local)"; }
  $("#mcp-detalhes").textContent = JSON.stringify({
    servidor: "pontus-mcp",
    versao: "1.0.0",
    status,
    endpoint,
    transporte: "Streamable HTTP (JSON-RPC 2.0, POST)",
    ferramentas: ["catalogo.consultar", "catalogo.cotar", "loja.info"],
    escopo: "somente os dados desta loja: " + LOJA.nome,
    conectar: {
      chatgpt: "ChatGPT → Configurações → Conectores → Modo Desenvolvedor → criar conector com o endpoint acima.",
      claude: "Claude → Configurações → Conectores → Adicionar conector personalizado → colar o endpoint acima.",
    },
    aviso: "Não há app publicado no diretório do ChatGPT. A conexão é feita pelo usuário (modo Desenvolvedor / conector personalizado).",
  }, null, 2);
}

// ---------- Links para divulgar ----------
function linkBase() {
  return location.origin + location.pathname.replace(/index\.html$/, "");
}
function gerarLinks() {
  const base = linkBase();
  const s = slug(LOJA.nome);
  const universal = `${base}?loja=${s}`;
  $("#link-universal").value = universal;
  const canais = [
    { nome: "ChatGPT", link: `${universal}&canal=chatgpt`, nota: "Link da loja (abre o Pontus). Para ligar o catálogo dentro do ChatGPT, conecte o endpoint MCP no modo Desenvolvedor — veja a seção 3." },
    { nome: "Muse", link: `${universal}&canal=muse`, nota: "Link da loja (abre o Pontus). No Muse, o cliente chama a loja pela marca na conversa." },
    { nome: "Claude", link: `${universal}&canal=claude`, nota: "Link da loja (abre o Pontus). Para ligar o catálogo dentro do Claude, adicione o endpoint MCP como conector personalizado — veja a seção 3." },
  ];
  $("#links-canais").innerHTML = canais.map((c) => `
    <div class="linkrow"><b>${c.nome}</b><code>${c.link}</code>
      <button class="btn" onclick="copiarTexto('${c.link}', this)">Copiar</button></div>
    <p style="color:var(--muted);font-size:12px;margin:-2px 0 10px">${c.nota}</p>`).join("");
  $("#link-preview").textContent = `Texto pronto para divulgar: “${LOJA.nome} agora dentro do ChatGPT, do Muse e do Claude: ${universal} — pergunta, recebe o preço certo e fecha no WhatsApp com Pix.”`;
}
window.copiarTexto = function (texto, btn) {
  const done = () => { if (btn) { const t = btn.textContent; btn.textContent = "Copiado!"; setTimeout(() => { btn.textContent = t; }, 2000); } };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(texto).then(done).catch(() => copiarFallback(texto, done));
  } else copiarFallback(texto, done);
};
function copiarFallback(texto, done) {
  const ta = document.createElement("textarea");
  ta.value = texto; document.body.appendChild(ta); ta.select();
  try { document.execCommand("copy"); } catch (e) {}
  document.body.removeChild(ta); done();
}
$("#btn-copiar-link").addEventListener("click", (e) => copiarTexto($("#link-universal").value, e.currentTarget));
$("#btn-gerar-links").addEventListener("click", () => { gerarLinks(); avisoGer("Links gerados a partir dos dados atuais da loja."); });

// ---------- Inicialização ----------
// Sincroniza primeiro com o servidor (Vercel Blob): o que o gerenciador
// salvou vale em qualquer navegador/dispositivo. Sem backend, segue local.
(async () => {
  await syncServidor();
  applyLoja();
  preencherGerenciador();
  renderProdutosGer();
  renderMCP();
  gerarLinks();
  renderCatalogo();
  renderPedido();
})();
