-- Esquema da Vitrine. Idempotente: roda a cada inicialização do processo.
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

-- ===== Repaginada: aprovação, atividade e alcance =====
-- Alcance dos assistentes de IA (o que podem ver e fazer).
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS permite_pedidos BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS mostrar_sem_estoque BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS mostrar_dados_loja BOOLEAN NOT NULL DEFAULT true;

-- Preferências da integração.
ALTER TABLE integracoes ADD COLUMN IF NOT EXISTS nome_sistema TEXT NOT NULL DEFAULT '';
ALTER TABLE integracoes ADD COLUMN IF NOT EXISTS importar_categoria BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE integracoes ADD COLUMN IF NOT EXISTS importar_descricao BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE integracoes ADD COLUMN IF NOT EXISTS sync_automatico BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE integracoes ADD COLUMN IF NOT EXISTS aplicar_estoque_sozinho BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE integracoes ADD COLUMN IF NOT EXISTS pular_proxima BOOLEAN NOT NULL DEFAULT false;

-- Prévia de sincronização aguardando aprovação (ou já resolvida).
CREATE TABLE IF NOT EXISTS sincronizacoes (
  id            SERIAL PRIMARY KEY,
  empresa_id    INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  origem        TEXT NOT NULL CHECK (origem IN ('manual', 'automatica')),
  status        TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aprovada', 'recusada', 'substituida', 'expirada', 'aplicada_sozinha')),
  mudancas      JSONB NOT NULL,
  dados         JSONB NOT NULL,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolvido_em  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS sincronizacoes_empresa_idx ON sincronizacoes (empresa_id, criado_em DESC);

-- Registro do que foi feito (quem, o quê, quando).
CREATE TABLE IF NOT EXISTS atividades (
  id          SERIAL PRIMARY KEY,
  empresa_id  INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  ator_tipo   TEXT NOT NULL CHECK (ator_tipo IN ('voce', 'assistente', 'sistema', 'plataforma')),
  ator_nome   TEXT NOT NULL DEFAULT '',
  acao        TEXT NOT NULL,
  detalhe     TEXT NOT NULL DEFAULT '',
  categoria   TEXT NOT NULL DEFAULT 'catalogo' CHECK (categoria IN ('pedidos', 'catalogo', 'conexoes', 'empresa'))
);
CREATE INDEX IF NOT EXISTS atividades_empresa_idx ON atividades (empresa_id, criado_em DESC);

-- Cada assistente conectado por um cliente (uma autorização OAuth).
CREATE TABLE IF NOT EXISTS conexoes (
  id                SERIAL PRIMARY KEY,
  empresa_id        INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  client_id         TEXT NOT NULL REFERENCES oauth_clientes(client_id) ON DELETE CASCADE,
  cliente_nome      TEXT NOT NULL DEFAULT '',
  cliente_telefone  TEXT NOT NULL DEFAULT '',
  criado_em         TIMESTAMPTZ NOT NULL DEFAULT now(),
  ultimo_uso        TIMESTAMPTZ NOT NULL DEFAULT now(),
  revogada          BOOLEAN NOT NULL DEFAULT false,
  revogada_em       TIMESTAMPTZ
);
ALTER TABLE oauth_tokens ADD COLUMN IF NOT EXISTS conexao_id INTEGER REFERENCES conexoes(id) ON DELETE CASCADE;

-- Link de convite (página /c/<slug>): pergunta que abre no assistente.
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS pergunta_inicial TEXT;

-- ===== Resultados, clientes e loja online =====
-- Tudo o que os clientes procuraram (no assistente ou na loja online), com quantos produtos acharam.
CREATE TABLE IF NOT EXISTS procuras (
  id           SERIAL PRIMARY KEY,
  empresa_id   INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  termo        TEXT NOT NULL,
  termo_norm   TEXT NOT NULL,
  encontrados  INTEGER NOT NULL DEFAULT 0,
  canal        TEXT NOT NULL DEFAULT 'assistente' CHECK (canal IN ('assistente', 'vitrine')),
  oculta       BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS procuras_empresa_idx ON procuras (empresa_id, criado_em DESC);

-- Quem já comprou. O aceite de novidades só vem do próprio cliente (no pedido).
CREATE TABLE IF NOT EXISTS clientes (
  id                SERIAL PRIMARY KEY,
  empresa_id        INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  telefone          TEXT NOT NULL,
  nome              TEXT NOT NULL,
  aceita_novidades  BOOLEAN NOT NULL DEFAULT false,
  aceite_em         TIMESTAMPTZ,
  aceite_origem     TEXT NOT NULL DEFAULT '',
  revogado_em       TIMESTAMPTZ,
  criado_em         TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, telefone)
);
INSERT INTO clientes (empresa_id, telefone, nome, criado_em)
  SELECT DISTINCT ON (empresa_id, cliente_telefone) empresa_id, cliente_telefone, cliente_nome, criado_em
    FROM pedidos ORDER BY empresa_id, cliente_telefone, criado_em DESC
  ON CONFLICT (empresa_id, telefone) DO NOTHING;

-- Pedido feito por uma conexão de assistente (para o cliente repetir um pedido anterior).
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS conexao_id INTEGER REFERENCES conexoes(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS pedidos_conexao_idx ON pedidos (conexao_id, criado_em DESC);
ALTER TABLE atividades DROP CONSTRAINT IF EXISTS atividades_categoria_check;
ALTER TABLE atividades ADD CONSTRAINT atividades_categoria_check CHECK (categoria IN ('pedidos', 'catalogo', 'conexoes', 'empresa', 'clientes'));

-- ===== Serviços (prestadores) =====
-- Serviço não tem estoque (fica disponível enquanto ativo) e pode ter preço "a partir de".
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS tipo TEXT NOT NULL DEFAULT 'produto';
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS preco_a_partir BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE produtos DROP CONSTRAINT IF EXISTS produtos_tipo_check;
ALTER TABLE produtos ADD CONSTRAINT produtos_tipo_check CHECK (tipo IN ('produto', 'servico'));
-- Dia e horário que o cliente prefere (agendamento de serviço).
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS preferencia TEXT NOT NULL DEFAULT '';

-- ===== Assinatura (Kiwify, R$ 19,90/mês) =====
-- Empresas que já existiam quando a cobrança chegou ficam como "cortesia" (grátis).
-- As novas nascem "pendente" e só vendem depois de assinar.
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS assinatura_status TEXT;
UPDATE empresas SET assinatura_status = 'cortesia' WHERE assinatura_status IS NULL;
ALTER TABLE empresas ALTER COLUMN assinatura_status SET DEFAULT 'pendente';
ALTER TABLE empresas ALTER COLUMN assinatura_status SET NOT NULL;
ALTER TABLE empresas DROP CONSTRAINT IF EXISTS empresas_assinatura_status_check;
ALTER TABLE empresas ADD CONSTRAINT empresas_assinatura_status_check CHECK (assinatura_status IN ('cortesia', 'pendente', 'ativa', 'atrasada', 'cancelada'));
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS assinatura_ate TIMESTAMPTZ;
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS kiwify_assinatura_id TEXT;
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS assinatura_atualizada_em TIMESTAMPTZ;

-- Cada aviso da Kiwify fica guardado uma vez (o mesmo aviso pode chegar repetido).
CREATE TABLE IF NOT EXISTS pagamentos_eventos (
  id            SERIAL PRIMARY KEY,
  chave         TEXT NOT NULL UNIQUE,
  empresa_id    INTEGER REFERENCES empresas(id) ON DELETE SET NULL,
  evento        TEXT NOT NULL,
  order_id      TEXT NOT NULL DEFAULT '',
  order_status  TEXT NOT NULL DEFAULT '',
  recebido_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  corpo         JSONB NOT NULL
);
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS imagem_url TEXT;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS imagem_pathname TEXT;

-- Pontus virou Vitrine (dez/2026): o autor "pontus" passa a ser "plataforma" e a
-- página pública da loja passa a se chamar "Loja online". Roda uma vez só.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'atividades_ator_tipo_check' AND pg_get_constraintdef(oid) LIKE '%pontus%') THEN
    ALTER TABLE atividades DROP CONSTRAINT IF EXISTS atividades_ator_tipo_check;
    UPDATE atividades SET ator_tipo = 'plataforma' WHERE ator_tipo = 'pontus';
    UPDATE atividades SET ator_nome = 'Loja online' WHERE ator_tipo = 'sistema' AND ator_nome = 'Vitrine';
    UPDATE atividades SET ator_nome = 'Vitrine' WHERE ator_nome = 'Pontus';
    UPDATE atividades SET ator_nome = 'Equipe Vitrine' WHERE ator_nome = 'Equipe Pontus';
    UPDATE atividades SET acao = 'assinou a Vitrine' WHERE acao = 'assinou o Pontus';
    ALTER TABLE atividades ADD CONSTRAINT atividades_ator_tipo_check CHECK (ator_tipo IN ('voce', 'assistente', 'sistema', 'plataforma'));
  END IF;
EXCEPTION WHEN others THEN NULL; -- outra instância já migrou ao mesmo tempo
END $$;
