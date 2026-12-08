# pontus — by 4nomic

**Pontus** coloca o catálogo de uma empresa dentro dos assistentes de IA
(Muse, ChatGPT e Claude) via **MCP com OAuth**. O cliente pergunta no chat,
o assistente responde só com o catálogo daquela empresa, e o pedido chega
**montado no WhatsApp da empresa** (itens, quantidades, preços, total e dados
do cliente), registrado no painel com status.

O dono da empresa faz tudo sozinho pelo **painel** (`/painel`):

1. cria a conta e cadastra os dados da empresa;
2. monta o catálogo à mão **ou** conecta o sistema que já usa (API);
3. copia a URL MCP e conecta no Muse / ChatGPT / Claude;
4. acompanha os pedidos (criado / cancelado).

Regra de ouro: **nada é inventado.** Produto, preço e estoque só existem se a
empresa cadastrou ou se a API dela devolveu. Dado inválido é recusado com
mensagem legível — nunca "consertado" em silêncio.

## Rodar na sua máquina

Pré-requisito: **Node.js 18+** (testado com Node 22). Não precisa instalar Postgres:
sem `DATABASE_URL`, o Pontus usa um Postgres embutido (PGlite) gravado em `data/pglite/`.

```bash
git clone https://github.com/odevbruno/anomic.git
cd anomic
npm install
npm run dev
```

- Painel da empresa: **http://localhost:5173/painel**
- Site (landing page): http://localhost:5173/
- Demonstração interativa antiga: http://localhost:5173/demo
- Empresa demo já criada (só em dev): `demo@pontus.local` / `pontus-demo` (TecnoPonto, fictícia)

Para zerar o banco local: pare o servidor e apague `data/pglite/`.

## Testes

```bash
npm run check   # "build": checa a sintaxe de todos os .js e se o servidor carrega
npm test        # 33 testes automáticos (onboarding, integração, MCP/OAuth, pedidos)
npm run e2e     # roteiro ponta a ponta com a empresa de exemplo (11 passos)
```

`npm test` e `npm run e2e` sobem tudo em memória numa porta livre e não tocam no
seu banco local. O e2e usa o **cliente MCP oficial** (`@modelcontextprotocol/sdk`),
que faz sozinho a descoberta OAuth, o registro, o PKCE e as chamadas — o mesmo
caminho que o Muse percorre.

## Roteiro de teste manual — empresa de exemplo "Casa Aurora Utilidades" (fictícia)

Terminal 1 — a API fictícia do sistema da empresa ("Gestor Fácil", porta 5180):

```bash
npm run erp-exemplo
```

Terminal 2 — o Pontus, liberando integração com `localhost` (só para este teste):

```bash
PONTUS_PERMITIR_REDE_LOCAL=1 npm run dev
```

1. **Cadastrar.** Abra http://localhost:5173/painel → *Criar conta*:
   nome `Casa Aurora Utilidades`, WhatsApp `(71) 98888-2222` (use o seu para
   receber de verdade), e-mail e senha quaisquer.
2. **Catálogo manual.** Aba *Catálogo* → adicione `Vela aromática lavanda`,
   preço `29,90`, estoque `8`. Tente preço `abc` e veja o erro.
3. **Conectar o sistema.** *(Oculto no painel: a tela mostra "Em breve, previsto para 2027". Para ligar de novo, mude `SISTEMA_EM_BREVE` para `false` em `painel.js`. A API e os testes seguem funcionando.)* Aba *Meu sistema*:

   | Campo | Valor |
   |---|---|
   | URL base da API | `http://localhost:5180` |
   | Caminho da lista de produtos | `/v2/produtos` |
   | Como enviar a chave | Header com nome próprio |
   | Nome do header | `X-API-Key` |
   | Chave da API | `chave-errada` (primeiro), depois `chave-exemplo-123` |
   | Lista de produtos em | `retorno.produtos` |
   | Parâmetro de página | `pagina` |
   | Código / Nome / Preço / Estoque | `codigo` / `descricao` / `preco_venda` / `saldo.disponivel` |
   | Categoria / Descrição | `grupo` / `detalhes` |

   *Testar conexão* com a chave errada → erro HTTP 401 legível, nada importado.
   Troque para a chave certa → *Testar* → *Salvar conexão* → *Sincronizar agora*.
   Aparece a prévia (*O Gestor Fácil quer atualizar seu catálogo*) com os 5
   produtos novos; nada muda até você clicar em *Aprovar sincronização*. Depois
   disso o catálogo tem 6 produtos (5 da API + 1 manual). *Recusar* mantém o
   catálogo como está; a prévia vale 48 horas.
   Em *O que o Pontus pode ver* você liga ou desliga categoria e descrição; em
   *Sincronização automática*, a leitura diária (06:00) e se mudanças só de
   estoque entram sozinhas. Preço novo, produto novo ou que sai sempre pede aprovação.
   Para ver a recusa de dado inválido, troque o caminho para `/v2/produtos-com-erro`,
   salve e sincronize: nada é importado e o painel lista os itens com problema.
4. **Conectar no assistente.** Aba *Assistentes de IA* → copie o endereço do catálogo (conector MCP).
   O assistente precisa alcançar o Pontus pela internet com HTTPS: use o deploy
   (abaixo) ou um túnel (ex.: `cloudflared tunnel --url http://localhost:5173`)
   e defina `PONTUS_URL_PUBLICA` com a URL do túnel antes de subir o servidor.
   No Muse: peça *"Crie um Custom Connector para o servidor MCP remoto `<URL>`,
   transporte streamable HTTP, autenticação OAuth"* → *Connect* → tela do Pontus →
   informe nome e WhatsApp → *Autorizar*.
5. **Buscar e pedir no chat.** Pergunte *"A Casa Aurora tem garrafa térmica? Quanto custa?"*,
   depois *"Quero 2 garrafas e 1 jogo de panelas"*. O assistente chama
   `iniciar_pedido` e devolve o link do WhatsApp.
6. **Pedido no WhatsApp e no painel.** Abra o link: a mensagem chega montada no
   WhatsApp da empresa. Na aba *Pedidos* o pedido aparece como **criado**; use
   *Chamar o cliente no WhatsApp* ou *Cancelar pedido*.

7. **Exportar e importar o catálogo.** No *Catálogo*, *Exportar* baixa um CSV
   (abre direto no Excel). *Importar* lê um CSV, mostra uma prévia do que vai
   mudar e só grava ao confirmar. Código igual ao de um produto seu atualiza esse
   produto; sem código, entra como novo. Se qualquer linha tiver problema (preço
   ou estoque inválido, código repetido, produto vindo do sistema), nada é importado
   e a tela lista as linhas. Limite: 2.000 produtos e 2 MB por arquivo.
8. **Link para os clientes.** Em *Assistentes de IA*, o cartão *Link para seus
   clientes* traz o link `/c/<empresa>`, o QR Code (com *Baixar QR Code*) e a
   pergunta que abre no assistente, que você pode editar. Abra *Ver página do
   cliente*: cada botão (Muse, ChatGPT, Claude, Claude Code, Grok) abre o
   assistente com a pergunta escrita. **O link não instala o conector**: na
   primeira vez o cliente adiciona o endereço MCP nas configurações do assistente
   (a página mostra o endereço com *Copiar*).
9. **Controle e registro.** Em *Assistentes de IA* desligue *Iniciar pedidos* ou
   *Dados da loja* e veja a ferramenta sumir no assistente; desconecte um
   cliente e o acesso dele cai na hora. Em *Atividade* aparece tudo o que foi
   feito (por você, pelos assistentes, pelo sistema) e o que está previsto, com
   *Pular esta* e *Baixar registro* (CSV).

Sem túnel/deploy, os passos 4–6 são cobertos por `npm run e2e`.

### Entrada no painel

Um campo por vez: e-mail → (conta conhecida) senha, ou (conta nova) nome da
empresa, WhatsApp e senha. O botão *Continuar* só acende com o valor válido. A
landing manda o e-mail digitado direto para o painel (`/painel?email=`).

## Ferramentas MCP

Endpoint por empresa: `POST https://<seu-domínio>/api/mcp/<slug-da-empresa>`
(Streamable HTTP, JSON-RPC 2.0, OAuth 2.1 com registro dinâmico e PKCE S256).

| Ferramenta | O que faz |
|---|---|
| `buscar_produtos` | busca por texto/categoria; devolve código, preço e estoque |
| `consultar_produto` | preço e estoque atuais de um código |
| `iniciar_pedido` | valida tudo-ou-nada, registra o pedido (status `criado`) e devolve a mensagem e o link `wa.me` |
| `informacoes_da_loja` | horário, entrega, pagamento, garantia, endereço, categorias |

Quem autoriza o OAuth é o **cliente** da loja (o catálogo é público): a tela só
confirma o acesso e guarda, opcionalmente, nome e WhatsApp para os pedidos.
O token vale só para a empresa autorizada.

## Deploy (Vercel + Neon)

1. Crie um banco Postgres (ex.: Neon) e copie a connection string.
2. Na Vercel, importe o repositório (framework "Other") e configure:
   `DATABASE_URL`, `PONTUS_SEGREDO` (obrigatório), `PONTUS_URL_PUBLICA`, `CRON_SECRET`.
   Veja `.env.example`.
3. Deploy. As tabelas são criadas sozinhas na primeira requisição.
   A sincronização com a API roda todo dia às 9h UTC (Vercel Cron) e a qualquer
   momento pelo botão *Sincronizar agora*.

## Rotas do painel (sessão da empresa, POST em JSON)

| Rota | O quê |
|---|---|
| `POST /api/conta/verificar` | diz se o e-mail já tem conta (entrada em um passo) |
| `POST /api/integracao/sincronizar` | lê o sistema e cria a prévia (não muda o catálogo) |
| `POST /api/integracao/aprovar` · `/recusar` | decide a prévia `{id}` |
| `POST /api/integracao/preferencias` | escopo (categoria, descrição) e sincronização automática |
| `GET /api/atividade?categoria=` | `{previsto, feito}` |
| `GET /api/assistentes` · `POST /api/assistentes/permissoes` · `POST /api/assistentes/:id/desconectar` | alcance dos assistentes e conexões |
| `GET /api/produtos/exportar` · `POST /api/produtos/importar {csv, aplicar}` | exporta e importa o catálogo em CSV (sem `aplicar`, só mostra a prévia) |
| `GET/POST /api/convite` | link de convite, QR e pergunta inicial |
| `GET /c/<slug>` · `GET /api/convite/<slug>/qr.svg` | página pública do convite e QR (sem login) |

## Estrutura

| Arquivo | O quê |
|---|---|
| `painel.html`, `painel.js` | Painel da empresa (conta, catálogo, pedidos, integração, conexão MCP) |
| `api/router.js` | Roteador único (local e Vercel) |
| `lib/db.js`, `lib/schema.sql` | Banco (Postgres/Neon ou PGlite) e esquema |
| `lib/auth.js` | Login e sessão da empresa |
| `lib/empresas.js`, `lib/produtos.js`, `lib/csv.js` | Cadastro da empresa, catálogo e leitura/escrita de CSV |
| `lib/integracao.js`, `lib/cripto.js` | Integração via API e cifra das chaves |
| `lib/oauth.js`, `lib/mcp.js` | Servidor de autorização OAuth e servidor MCP |
| `lib/pedidos.js` | Pedidos e mensagem do WhatsApp |
| `lib/atividade.js` | Registro do que foi feito e do que está previsto |
| `lib/conexoes.js` | Assistentes conectados e permissões |
| `lib/convite.js` | Link de convite `/c/<slug>`, QR Code e pergunta inicial |
| `lib/validar.js` | Validação de preço, estoque, telefone |
| `scripts/erp-exemplo.js` | API fictícia "Gestor Fácil" para testar a integração |
| `scripts/e2e.js` | Roteiro ponta a ponta automatizado |
| `test/` | Testes automáticos (`node:test`) |
| `index.html` | Site / landing page |
| `ui.css`, `tema.js`, `fonts/` | Padrão visual (tokens Ordim, Figtree, tema claro/escuro) |
| `demo.html`, `app.js`, `catalogo.js`, `styles.css` | Demonstração antiga (TecnoPonto), em /demo |

## Limitações conhecidas (desta etapa)

- O pedido chega ao WhatsApp da empresa quando o cliente abre o link `wa.me` e
  envia; ele fica registrado no painel na hora, mesmo que o cliente não envie.
  Envio automático exige a WhatsApp Cloud API (conta business + template aprovado).
- Sem pagamento (Pix fica para a próxima etapa). O estoque não é baixado no
  pedido: a venda se confirma no WhatsApp e o estoque vem do cadastro/da API.
- A integração lê APIs REST que devolvem JSON com chave fixa (Bearer, header ou
  parâmetro). APIs com OAuth próprio do fornecedor ou XML ainda não são suportadas.
- Sem limite de tentativas de login nem recuperação de senha.

## Pontus × 4nomic

**4nomic** é a empresa. **Pontus** é o produto — do latim *pons* (ponte): a
ponte entre a empresa e o cliente, entre o sistema dela e o assistente.
