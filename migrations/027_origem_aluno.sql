-- ── Origem do aluno e cadastro sem senha (13/12/2026) ────────────────────────
-- O pedido do EAD guardava a atribuição (018), o cadastro não: com a aula grátis
-- presa à conta de aluno, o cadastro virou a 1ª conversão do curso e não dava
-- para saber qual página ou campanha trazia aluno. As colunas seguem o lead
-- (utm_* e landing_page legíveis, atribuicao completa em JSONB, canal calculado
-- por growth/atribuicao.js). gclid só existe com consentimento de marketing: o
-- servidor tira o identificador de clique quando ele não veio (atribuicao.js).
-- Só colunas novas, nada apagado.
ALTER TABLE ead_users ADD COLUMN IF NOT EXISTS utm_source TEXT;
ALTER TABLE ead_users ADD COLUMN IF NOT EXISTS utm_medium TEXT;
ALTER TABLE ead_users ADD COLUMN IF NOT EXISTS utm_campaign TEXT;
ALTER TABLE ead_users ADD COLUMN IF NOT EXISTS referrer TEXT;
ALTER TABLE ead_users ADD COLUMN IF NOT EXISTS landing_page TEXT;
ALTER TABLE ead_users ADD COLUMN IF NOT EXISTS gclid TEXT;
ALTER TABLE ead_users ADD COLUMN IF NOT EXISTS atribuicao JSONB;
ALTER TABLE ead_users ADD COLUMN IF NOT EXISTS canal TEXT;
ALTER TABLE ead_users ADD COLUMN IF NOT EXISTS parceiro_codigo TEXT;
ALTER TABLE ead_users ADD COLUMN IF NOT EXISTS consent_marketing BOOLEAN NOT NULL DEFAULT FALSE;

-- Cadastro com 2 campos (nome e e-mail): a conta nasce sem senha escolhida e a
-- pessoa entra de novo pelo link de acesso no e-mail. senha_hash continua NOT NULL
-- (recebe um valor aleatório que ninguém conhece); esta coluna diz se a pessoa já
-- criou a própria senha. Contas antigas nasceram com senha: padrão TRUE.
ALTER TABLE ead_users ADD COLUMN IF NOT EXISTS senha_definida BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_ead_users_created ON ead_users (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ead_progress_completed ON ead_progress (completed_at) WHERE completed_at IS NOT NULL;
