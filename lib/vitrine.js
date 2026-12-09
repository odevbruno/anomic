// Loja online da empresa: página pública /v/<slug> para o cliente que não usa
// assistente de IA. Mostra o catálogo (só o que a empresa cadastrou), deixa
// montar o pedido e envia pronto para o WhatsApp da loja, como no assistente.
//
// Proteções da página pública: campo-isca contra robôs, limite de pedidos por
// WhatsApp (5 por hora) e por loja (30 a cada 10 minutos).
const empresas = require("./empresas");
const produtos = require("./produtos");
const pedidos = require("./pedidos");
const resultados = require("./resultados");
const atividade = require("./atividade");
const { ErroHttp, esc, html } = require("./http");
const { cabeca } = require("./convite");

const LIMITE_POR_TELEFONE_HORA = 5;
const LIMITE_POR_LOJA_10MIN = 30;

async function produtosPublicos(empresa) {
  const lista = await produtos.listar(empresa.id);
  return lista
    .filter((p) => p.disponivel || empresa.mostrar_sem_estoque)
    .slice(0, 2000)
    .map((p) => ({ codigo: p.sku, nome: p.nome, categoria: p.categoria, descricao: p.descricao, preco: p.precoCentavos, precoFormatado: p.precoTexto, servico: p.servico, aPartir: p.precoAPartir, disponivel: p.disponivel, imagem: p.imagem }));
}

function dadosLoja(empresa) {
  const e = empresas.publica(empresa);
  const info = empresa.mostrar_dados_loja !== false;
  return {
    slug: e.slug, nome: e.nome, whatsapp: e.whatsapp, whatsappNumero: e.whatsappNumero,
    horario: info ? e.horario : "", entrega: info ? e.entrega : "", pagamento: info ? e.pagamento : "", endereco: info ? e.endereco : "",
  };
}

// JSON dentro de <script>: escapa "<" para não fechar a tag.
const jsonSeguro = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c");

async function pagina(res, base, empresa, { previa = false } = {}) {
  if (!previa && !require("./assinatura").noAr(empresa)) return require("./convite").paginaForaDoAr(res, empresa);
  const loja = dadosLoja(empresa);
  const lista = await produtosPublicos(empresa);
  const info = [loja.horario && `<span><b>Horário</b> ${esc(loja.horario)}</span>`, loja.entrega && `<span><b>Entrega</b> ${esc(loja.entrega)}</span>`, loja.pagamento && `<span><b>Pagamento</b> ${esc(loja.pagamento)}</span>`].filter(Boolean).join("");
  return html(res, 200, `${cabeca(`${empresa.nome}: produtos e pedido pelo WhatsApp`)}
<body class="vt-corpo">${previa ? require("./convite").faixaPrevia() : ""}<main class="vitrine">
  <header class="vt-topo">
    <a class="btn btn-ghost btn-sm" href="/c/${esc(loja.slug)}">Perguntar ao Muse</a>
    <button class="btn btn-ghost btn-icon" type="button" data-tema-alternar aria-label="Mudar tema"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg></button>
  </header>
  <section class="vt-cabeca entrar">
    <h1>${esc(empresa.nome)}</h1>
    <p>Escolha o que precisa e envie o pedido pronto para o WhatsApp da loja.</p>
    ${info ? `<div class="vt-info">${info}</div>` : ""}
  </section>
  <div class="vt-ferramentas">
    <label class="sr-only" for="vt-busca">Buscar produto</label>
    <input class="input" id="vt-busca" type="search" placeholder="O que você procura?" autocomplete="off">
    <div class="filtros vt-categorias" id="vt-categorias" role="group" aria-label="Categorias"></div>
  </div>
  <div class="card vt-lista" id="vt-lista" aria-live="polite"></div>
  <p class="apoio vt-rodape">Preços e disponibilidade informados pela ${esc(empresa.nome)}. Pagamento, entrega e horários você combina com a loja no WhatsApp.</p>
</main>

<div class="vt-barra oculto" id="vt-barra"><div><b id="vt-barra-total"></b><span class="apoio" id="vt-barra-itens"></span></div><button class="btn btn-primary" type="button" id="vt-ver-pedido">Ver pedido</button></div>

<dialog class="dialogo" id="vt-dlg" aria-labelledby="vt-dlg-titulo">
  <form id="vt-form" novalidate>
    <div class="d-corpo" id="vt-etapa-pedido">
      <h2 id="vt-dlg-titulo">Seu pedido</h2>
      <div class="vt-carrinho" id="vt-carrinho"></div>
      <div class="vt-total"><span>Total</span><b id="vt-total"></b></div>
      <div class="form-grid" style="margin-top:16px">
        <label class="campo inteiro">Seu nome<input name="nome" required maxlength="120" autocomplete="name"></label>
        <label class="campo inteiro">Seu WhatsApp<input name="telefone" required inputmode="tel" autocomplete="tel" placeholder="(77) 98888-7777"></label>
        <label class="campo inteiro oculto" id="vt-campo-quando">Dia e horário que você prefere<input name="quando" maxlength="120" placeholder="Ex.: sábado de manhã"><span class="ajuda">A loja confirma o horário com você no WhatsApp.</span></label>
        <label class="campo inteiro"><span>Observação <span class="opcional">opcional</span></span><textarea name="observacao" maxlength="500" placeholder="Ex.: entregar depois das 18h"></textarea></label>
        <label class="vt-aceite inteiro"><input type="checkbox" name="aceitaNovidades"><span>Quero receber novidades e promoções da ${esc(empresa.nome)} no WhatsApp. Você pode pedir para parar quando quiser.</span></label>
        <input class="vt-isca" name="site" tabindex="-1" autocomplete="off" aria-hidden="true">
      </div>
      <div class="alerta alerta-erro oculto" data-erro role="alert"></div>
    </div>
    <div class="d-rodape" id="vt-rodape-pedido">
      <button class="btn btn-outline" type="button" data-fechar-vt>Continuar escolhendo</button>
      <button class="btn btn-primary" type="submit" id="vt-enviar">Enviar pelo WhatsApp</button>
    </div>
  </form>
  <div class="d-corpo oculto vt-sucesso" id="vt-etapa-ok">
    <span class="vt-ok" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>
    <h2 id="vt-ok-titulo">Pedido registrado</h2>
    <p>Falta um passo: envie a mensagem pronta no WhatsApp da loja. O pedido só fica confirmado quando a loja responder.</p>
    <a class="btn btn-primary btn-lg" id="vt-abrir-whats" href="#" target="_blank" rel="noopener">Abrir o WhatsApp</a>
    <button class="btn btn-ghost" type="button" data-fechar-vt>Voltar para a loja</button>
  </div>
</dialog>
<script type="application/json" id="vt-dados">${jsonSeguro({ loja, produtos: lista })}</script>
<script src="/vitrine.js"></script>
</body></html>`);
}

const assinatura = require("./assinatura");
function exigirNoAr(empresa) {
  if (!assinatura.noAr(empresa)) throw new ErroHttp(403, `A ${empresa.nome} ainda não está recebendo pedidos por aqui. Fale direto com a loja pelo WhatsApp.`);
}

async function registrarProcura(empresa, corpo) {
  exigirNoAr(empresa);
  const termo = resultados.limparTermo(corpo && corpo.termo);
  if (termo.length < 2) return { ok: true };
  const r = await produtos.buscar(empresa.id, { busca: termo, limite: 1, incluirSemEstoque: !!empresa.mostrar_sem_estoque });
  await resultados.registrarProcura(empresa.id, termo, r.total, "vitrine");
  return { ok: true };
}

async function criarPedido(empresa, corpo) {
  exigirNoAr(empresa);
  corpo = corpo || {};
  if (corpo.site) throw new ErroHttp(422, "Não foi possível registrar o pedido. Recarregue a página e tente de novo.");
  const telefone = String(corpo.cliente?.telefone || "").replace(/\D/g, "");
  const tel = telefone.length === 10 || telefone.length === 11 ? "55" + telefone : telefone;
  if (tel && (await pedidos.contarRecentes(empresa.id, { telefone: tel, minutos: 60 })) >= LIMITE_POR_TELEFONE_HORA) {
    throw new ErroHttp(429, "Você já enviou vários pedidos na última hora. Fale direto com a loja pelo WhatsApp.");
  }
  if ((await pedidos.contarRecentes(empresa.id, { minutos: 10 })) >= LIMITE_POR_LOJA_10MIN) {
    throw new ErroHttp(429, "A loja recebeu muitos pedidos agora. Tente de novo em alguns minutos ou fale direto pelo WhatsApp.");
  }
  const itens = Array.isArray(corpo.itens) ? corpo.itens.map((i) => ({ codigo: i && i.codigo, quantidade: i && Number(i.quantidade) })) : [];
  try {
    const p = await pedidos.criar(empresa, {
      itens,
      cliente: { nome: corpo.cliente?.nome, telefone: corpo.cliente?.telefone, aceitaNovidades: corpo.cliente?.aceitaNovidades === true },
      observacao: corpo.observacao,
      preferencia: corpo.quando,
    }, "vitrine");
    await atividade.registrar(empresa.id, {
      ator_tipo: "sistema", ator_nome: "Loja online",
      acao: `recebeu o pedido ${p.numero} de ${p.cliente.nome}`,
      detalhe: `${p.itens.length} item(ns) · ${p.totalFormatado}${p.clienteAceitaNovidades ? " · aceitou receber novidades" : ""}`,
      categoria: "pedidos",
    });
    return { ok: true, numero: p.numero, totalFormatado: p.totalFormatado, whatsapp: p.whatsappEmpresa };
  } catch (e) {
    if (e instanceof pedidos.ErroPedido) throw new ErroHttp(422, e.message.replace("O pedido não foi criado. ", "O pedido não foi enviado. "), { problemas: e.problemas });
    throw e;
  }
}

module.exports = { pagina, produtosPublicos, registrarProcura, criarPedido };
