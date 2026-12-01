-- 022 — Tarefas e decisões do dono (01/12/2026).
-- O que depende do Daniel (decisão ou ação de menos de 10 minutos) fica aqui e aparece
-- no painel de crescimento, que o Prospecta mostra na aba Crescimento. Nada vai por
-- e-mail nem WhatsApp. A lista nasce do código (growth/tarefas.js) e só o status muda.
CREATE TABLE IF NOT EXISTS tarefas_dono (
  chave      TEXT PRIMARY KEY,
  tipo       TEXT NOT NULL DEFAULT 'tarefa',      -- tarefa | decisao
  titulo     TEXT NOT NULL,
  passos     TEXT NOT NULL,
  minutos    INT,
  status     TEXT NOT NULL DEFAULT 'aberta',      -- aberta | feita | aprovada | recusada | descartada
  criada_em  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  mudou_em   TIMESTAMPTZ
);
