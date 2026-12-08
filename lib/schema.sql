-- Esquema do Pontus. Idempotente: roda a cada inicialização do processo.
-- Valores em dinheiro ficam em centavos (inteiro) para não ter erro de arredondamento.

CREATE TABLE IF NOT EXISTS empresas (
  id              SERIAL PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  nome            TEXT NOT NULL,
  segmento        TEXT NOT NULL DEFAULT '',
  whatsapp        TEXT NOT NULL DEFAULT '',          -- como exibir: (71) 99999-0000
  whatsapp_numero TEXT NOT NULL DEFAULT '',          -- só dígitos, com DDI: 5571999990000
  horario         TEXT NOT NULL DEFAULT '',
  entrega         TEXT NOT NULL DEFAULT '',
  pagamento       TEXT NOT NULL DEFAULT '',
  garantia        TEXT NOT NULL DEFAULT '',
  endereco        TEXT NOT NULL DEFAULT '',
  sobre           TEXT NOT NULL DEFAULT '',
  ultimo_pedido   INTEGER NOT NULL DEFAULT 1000,     -- contador do número do pedido
  ultimo_sku      INTEGER NOT NULL DEFAULT 0,        -- contador do código automático (P0001…)
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS usuarios (
  id          SERIAL PRIMARY KEY,
  empresa_id  INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  email       TEXT NOT NULL UNIQUE,
  senha_hash  TEXT NOT NULL,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessoes (
  token_hash  TEXT PRIMARY KEY,
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_em   TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS produtos (
  id              SERIAL PRIMARY KEY,
  empresa_id      INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  sku             TEXT NOT NULL,                     -- código público do produto (o que o agente usa)
  nome            TEXT NOT NULL,
  categoria       TEXT NOT NULL DEFAULT '',
  descricao       TEXT NOT NULL DEFAULT '',
  preco_centavos  INTEGER NOT NULL CHECK (preco_centavos >= 0),
  estoque         INTEGER NOT NULL CHECK (estoque >= 0),
  origem          TEXT NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual', 'api')),
  ativo           BOOLEAN NOT NULL DEFAULT true,
  atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, sku)
);

CREATE TABLE IF NOT EXISTS integracoes (
  empresa_id        INTEGER PRIMARY KEY REFERENCES empresas(id) ON DELETE CASCADE,
  base_url          TEXT NOT NULL,
  caminho           TEXT NOT NULL DEFAULT '',
  auth_tipo         TEXT NOT NULL DEFAULT 'bearer' CHECK (auth_tipo IN ('bearer', 'header', 'query', 'nenhuma')),
  auth_nome         TEXT NOT NULL DEFAULT '',         -- nome do header ou do parâmetro
  chave_cifrada     TEXT NOT NULL DEFAULT '',
  chave_final       TEXT NOT NULL DEFAULT '',         -- últimos 4 caracteres, só para exibir
  lista_em          TEXT NOT NULL DEFAULT '',         -- caminho até a lista na resposta (ex.: data.items)
  mapeamento        JSONB NOT NULL,
  pagina_param      TEXT NOT NULL DEFAULT '',         -- opcional: nome do parâmetro de página
  ultimo_sync_em    TIMESTAMPTZ,
  ultimo_status     TEXT NOT NULL DEFAULT 'nunca',    -- nunca | ok | erro
  ultimo_resumo     TEXT NOT NULL DEFAULT '',
  atualizado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pedidos (
  id                SERIAL PRIMARY KEY,
  empresa_id        INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  numero            INTEGER NOT NULL,
  status            TEXT NOT NULL DEFAULT 'criado' CHECK (status IN ('criado', 'cancelado')),
  cliente_nome      TEXT NOT NULL,
  cliente_telefone  TEXT NOT NULL,
  observacao        TEXT NOT NULL DEFAULT '',
  itens             JSONB NOT NULL,                   -- [{sku, nome, quantidade, preco_centavos, subtotal_centavos}]
  total_centavos    INTEGER NOT NULL,
  canal             TEXT NOT NULL DEFAULT 'mcp',
  mensagem          TEXT NOT NULL,                    -- texto montado para o WhatsApp
  criado_em         TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelado_em      TIMESTAMPTZ,
  UNIQUE (empresa_id, numero)
);

-- OAuth 2.1 (para o Muse / ChatGPT / Claude conectarem no MCP de uma empresa).
CREATE TABLE IF NOT EXISTS oauth_clientes (
  client_id      TEXT PRIMARY KEY,
  client_name    TEXT NOT NULL DEFAULT '',
  redirect_uris  JSONB NOT NULL,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS oauth_codigos (
  codigo_hash       TEXT PRIMARY KEY,
  client_id         TEXT NOT NULL REFERENCES oauth_clientes(client_id) ON DELETE CASCADE,
  empresa_id        INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  redirect_uri      TEXT NOT NULL,
  code_challenge    TEXT NOT NULL,
  cliente_nome      TEXT NOT NULL DEFAULT '',
  cliente_telefone  TEXT NOT NULL DEFAULT '',
  expira_em         TIMESTAMPTZ NOT NULL,
  usado             BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS oauth_tokens (
  token_hash        TEXT PRIMARY KEY,
  tipo              TEXT NOT NULL CHECK (tipo IN ('access', 'refresh')),
  client_id         TEXT NOT NULL REFERENCES oauth_clientes(client_id) ON DELETE CASCADE,
  empresa_id        INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  cliente_nome      TEXT NOT NULL DEFAULT '',
  cliente_telefone  TEXT NOT NULL DEFAULT '',
  expira_em         TIMESTAMPTZ NOT NULL,
  revogado          BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS produtos_empresa_idx ON produtos (empresa_id, ativo);
CREATE INDEX IF NOT EXISTS pedidos_empresa_idx ON pedidos (empresa_id, criado_em DESC);
