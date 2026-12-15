-- 029 — Depoimentos de aluno certificado (13/12/2026).
-- A página do curso não tinha prova nenhuma e o repositório não pode inventar
-- depoimento (regra 3). Quem passa na avaliação final pode deixar um texto curto,
-- com o nome que quer ver publicado e a autorização explícita gravada com a data
-- (LGPD). Nada vai ao ar sozinho: o texto nasce 'pendente' e só aparece na página
-- do curso depois de aprovado no painel de crescimento (ead/depoimentos.js).
-- Um por aluno e curso: escrever de novo substitui o anterior e volta a pendente.
-- Conta de aluno apagada leva o depoimento junto (ON DELETE CASCADE).
CREATE TABLE IF NOT EXISTS ead_depoimentos (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES ead_users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES ead_courses(id),
  texto TEXT NOT NULL CHECK (char_length(texto) BETWEEN 20 AND 400),
  nome_exibicao TEXT NOT NULL CHECK (char_length(nome_exibicao) BETWEEN 2 AND 60),
  consentimento_em TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aprovado', 'rejeitado')),
  moderado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, course_id)
);

CREATE INDEX IF NOT EXISTS idx_ead_depoimentos_curso_status ON ead_depoimentos (course_id, status);
