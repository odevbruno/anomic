# pontus — by 4nomic

**Pontus** é o catálogo próprio de uma empresa dentro dos agentes de IA
(ChatGPT, Muse e Claude), com fechamento no WhatsApp com Pix.

> **Demonstração (MVP).** A loja "TecnoPonto — Eletrônicos", os 20 produtos,
> preços, estoques, o código Pix e os pedidos são **todos fictícios**.
> Nenhuma loja real está conectada, nenhum cliente real e nenhum pagamento
> real acontecem aqui.

## O que o MVP faz

- **Catálogo** (`Catálogo`): 20 produtos fictícios com preço e estoque, busca e
  botão "Adicionar ao pedido".
- **Chat do agente** (`Chat do agente`): simula o agente da TecnoPonto dentro
  do Muse, do ChatGPT ou do Claude (dá para trocar no seletor). O agente
  responde **só** a partir do catálogo da TecnoPonto, mostra o cartão da
  chamada MCP (`catalogo.consultar`) e sugere produtos com preço e estoque.
  Não há comparação com nenhuma outra loja — é uma empresa só.
- **Pedido / checkout** (`Meu pedido`): monta o pedido, mostra o total, gera
  o link do WhatsApp com o resumo do pedido e um código **Pix copia e cola
  simulado** (fictício). O botão "Já paguei (simulação)" confirma o pedido
  e baixa o estoque fictício.
- **Gerenciador** (`Gerenciador`): painel do dono da loja. Edita os dados da
  empresa (nome, WhatsApp, horário, entrega, pagamento, garantia, endereço,
  sobre), adiciona/edita/remove produtos do catálogo, mostra os detalhes da
  conexão MCP (`catalogo.consultar`, `catalogo.cotar`, `loja.info`) e gera o
  link da loja para divulgar — um link universal e um por canal (ChatGPT,
  Muse, Claude), cada um com botão de copiar. Tudo o que é mudado no
  gerenciador é salvo no navegador (localStorage) e passa a valer na hora no
  catálogo, no chat do agente (que passa a responder horário, entrega,
  pagamento, garantia e os preços/estoques novos) e no pedido, porque todos
  leem a mesma fonte. O botão "Restaurar dados da demonstração" volta para
  a TecnoPonto original. O MCP e os links diretos para dentro dos agentes
  são **demonstração/simulação**: o servidor MCP real ainda não está
  implantado e o app ainda não foi publicado no diretório do ChatGPT — o
  link abre a página da loja no Pontus e passará a abrir dentro do agente
  quando a publicação sair.

## Rodar na sua máquina (local)

Pré-requisitos: **Node.js 18 ou superior** (testado com Node 24).

```bash
git clone https://github.com/odevbruno/pontus.git
cd pontus
npm install   # não há dependências externas; só cria o package-lock
npm run dev
```

Abra **http://localhost:5173** no navegador.

Para parar: `Ctrl+C` no terminal.

### Testar o fluxo completo

1. Abra o **Catálogo** e adicione um fone ao pedido.
2. Vá em **Chat do agente**, pergunte "Qual o melhor fone até 300 reais?"
   e adicione um produto sugerido pelo agente.
3. Vá em **Meu pedido**, confira o total e clique em
   **"Fechar no WhatsApp com Pix"**.
4. Copie o código Pix simulado e clique em **"Já paguei (simulação)"** —
   o pedido é confirmado e o estoque fictício é baixado.

## Deploy na Vercel

O projeto é estático (HTML/CSS/JS puro) e não precisa de build.

- **Pela Vercel (importando o GitHub):** em
  [vercel.com/new](https://vercel.com/new), importe o repositório
  `odevbruno/pontus`, deixe o framework em "Other" e faça o deploy.
- **Pela linha de comando:** `npx vercel` dentro da pasta do projeto
  (a primeira vez pede login na Vercel).

## Estrutura

| Arquivo | O quê |
|---|---|
| `index.html` | Página do MVP (catálogo, chat, pedido, gerenciador) |
| `styles.css` | Visual Pontus (gradiente coral → rosa → roxo → azul) |
| `app.js` | Lógica do chat, do pedido, do Pix simulado e do gerenciador |
| `catalogo.js` | Catálogo fictício (20 produtos) e dados da loja |
| `server.js` | Servidor estático local (porta 5173) |
| `vercel.json` | Configuração de deploy estático na Vercel |

## Pontus × 4nomic

**4nomic** é a empresa. **Pontus** é o produto dentro dela — como o
Claude Code é um produto da Anthropic. O nome vem do latim *pons*
(ponte) / grego *Pontus* (travessia): a ponte entre a empresa e o
cliente, entre o sistema dela e o agente. A logo é o oposto do Claude:
em vez de sair do centro para o caos, os traços convergem do caos para
um único ponto central — organização e centralização.
