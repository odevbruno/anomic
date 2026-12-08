// Link de convite da empresa: página pública /c/<slug> onde o cliente escolhe
// o assistente (Muse, ChatGPT, Claude, Claude Code, Grok). Cada botão abre o
// assistente com a pergunta inicial já escrita. O link não instala o conector:
// a página mostra o endereço do catálogo para o cliente adicionar.
const QRCode = require("qrcode");
const db = require("./db");
const atividade = require("./atividade");
const { ErroHttp, esc, html } = require("./http");

const LIMITE_PERGUNTA = 600;

const AGENTES = [
  { id: "muse", nome: "Muse", url: (q) => `https://muse.ai/?prompt=${q}` },
  { id: "chatgpt", nome: "ChatGPT", url: (q) => `https://chatgpt.com/?q=${q}` },
  { id: "claude", nome: "Claude", url: (q) => `https://claude.ai/new?q=${q}` },
  { id: "claude-code", nome: "Claude Code", url: (q) => `claude://code/new?q=${q}`, aplicativo: true },
  { id: "grok", nome: "Grok", url: (q) => `https://grok.com/?q=${q}` },
];

function perguntaPadrao(empresa, mcpUrl) {
  return `Olá! Quero comprar na ${empresa.nome}. Use o conector da ${empresa.nome} no Pontus (${mcpUrl}) e me diga o que você consegue fazer por mim: buscar produtos, ver preço e estoque e montar meu pedido para eu confirmar no WhatsApp da loja.`;
}

function pergunta(empresa, mcpUrl) {
  const p = String(empresa.pergunta_inicial || "").trim();
  return p || perguntaPadrao(empresa, mcpUrl);
}

function agentes(texto) {
  const q = encodeURIComponent(texto);
  return AGENTES.map((a) => ({ id: a.id, nome: a.nome, url: a.url(q), aplicativo: !!a.aplicativo }));
}

function dados(base, empresa) {
  const mcpUrl = `${base}/api/mcp/${empresa.slug}`;
  const texto = pergunta(empresa, mcpUrl);
  return {
    link: `${base}/c/${empresa.slug}`,
    qrUrl: `${base}/api/convite/${empresa.slug}/qr.svg`,
    mcpUrl,
    pergunta: texto,
    perguntaPadrao: perguntaPadrao(empresa, mcpUrl),
    personalizada: !!String(empresa.pergunta_inicial || "").trim(),
    agentes: agentes(texto),
  };
}

async function salvarPergunta(empresaId, corpo) {
  const texto = String((corpo && corpo.pergunta) || "").trim();
  if (texto.length > LIMITE_PERGUNTA) throw new ErroHttp(422, `A pergunta pode ter até ${LIMITE_PERGUNTA} caracteres. Hoje ela tem ${texto.length}.`);
  await db.query("UPDATE empresas SET pergunta_inicial = $2 WHERE id = $1", [empresaId, texto || null]);
  await atividade.registrar(empresaId, {
    acao: texto ? "Você mudou a pergunta inicial do link de convite" : "Você voltou a pergunta inicial do link de convite ao padrão",
    detalhe: texto ? texto.slice(0, 200) : "",
    categoria: "conexoes",
  });
}

function qrSvg(texto) {
  return QRCode.toString(texto, { type: "svg", errorCorrectionLevel: "M", margin: 1, color: { dark: "#101214", light: "#ffffff" } });
}

const MARCA = `<svg viewBox="0 0 100 100" aria-hidden="true"><g stroke="currentColor" stroke-width="8" stroke-linecap="round"><line x1="20" y1="14" x2="42" y2="38"/><line x1="80" y1="14" x2="58" y2="38"/><line x1="12" y1="50" x2="36" y2="50"/><line x1="88" y1="50" x2="64" y2="50"/><line x1="20" y1="86" x2="42" y2="62"/><line x1="80" y1="86" x2="58" y2="62"/></g><circle cx="50" cy="50" r="7" fill="currentColor"/></svg>`;
const SETA = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>`;

function cabeca(titulo) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)}</title>
<script>(function(){try{var t=localStorage.getItem("pontus.tema")||"sistema";var d=t==="escuro"||(t==="sistema"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()</script>
<link rel="stylesheet" href="/ui.css"><script src="/tema.js"></script></head>`;
}

async function pagina(res, base, empresa) {
  const d = dados(base, empresa);
  const qr = await qrSvg(d.link);
  const botoes = d.agentes.map((a) => `<a class="agente" href="${esc(a.url)}" ${a.aplicativo ? "" : 'target="_blank" rel="noopener"'} data-agente="${a.id}"><span>${esc(a.nome)}</span>${a.aplicativo ? '<small>abre o aplicativo</small>' : ""}${SETA}</a>`).join("");
  return html(res, 200, `${cabeca(`${empresa.nome} no seu assistente de IA`)}
<body><main class="convite">
  <div class="convite-topo"><div class="marca">${MARCA}<span>Pontus</span></div><button class="btn btn-ghost btn-icon" type="button" data-tema-alternar aria-label="Mudar tema"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg></button></div>
  <div class="card entrar"><div class="card-body convite-corpo">
    <h1>Compre na ${esc(empresa.nome)} pelo seu assistente de IA</h1>
    <p class="apoio-grande">Pergunte pelos produtos, veja preço e estoque e monte o pedido. Você confirma tudo no WhatsApp da loja.</p>

    <div class="passo-convite">
      <span class="num">1</span>
      <div class="passo-texto">
        <h2>Conecte a loja no seu assistente</h2>
        <p class="apoio">Só na primeira vez. Nas configurações do assistente, adicione um conector personalizado com este endereço.</p>
        <div class="linkbox"><code id="mcp">${esc(d.mcpUrl)}</code><button class="btn btn-secondary btn-sm" type="button" id="copiar">Copiar</button></div>
      </div>
    </div>

    <div class="passo-convite">
      <span class="num">2</span>
      <div class="passo-texto">
        <h2>Escolha o assistente</h2>
        <p class="apoio">Ele abre com esta pergunta já escrita. É só enviar.</p>
        <blockquote class="pergunta">${esc(d.pergunta)}</blockquote>
        <div class="agentes">${botoes}</div>
      </div>
    </div>

    <div class="qr-convite">
      <div class="qr">${qr}</div>
      <p class="apoio">Está no computador? Aponte a câmera do celular para abrir esta página lá.</p>
    </div>
  </div></div>
  <p class="apoio convite-rodape">Cada assistente pede a sua autorização antes de acessar a ${esc(empresa.nome)}. Você pode desconectar quando quiser.</p>
</main>
<script>
document.getElementById("copiar").addEventListener("click", function (e) {
  var b = e.currentTarget, t = document.getElementById("mcp").textContent;
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { b.textContent = "Copiado"; }, function () { b.textContent = "Selecione e copie"; });
  setTimeout(function () { b.textContent = "Copiar"; }, 2500);
});
</script></body></html>`);
}

function paginaNaoEncontrada(res) {
  return html(res, 404, `${cabeca("Loja não encontrada")}<body><main class="convite"><div class="card"><div class="card-body convite-corpo"><h1>Loja não encontrada</h1><p class="apoio-grande">Este link não leva a nenhuma loja no Pontus. Confira o endereço com quem enviou.</p></div></div></main></body></html>`);
}

module.exports = { AGENTES, agentes, dados, perguntaPadrao, salvarPergunta, qrSvg, pagina, paginaNaoEncontrada, LIMITE_PERGUNTA };
