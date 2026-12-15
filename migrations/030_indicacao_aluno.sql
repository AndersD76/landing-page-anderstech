-- 030 — Indicação do aluno e troca de curso na garantia (15/12/2026). Só aditiva.
--
-- Indicação: o aluno ganha um link pessoal em "Meus cursos" que é um parceiro do
-- programa /p/<codigo> (tipo 'aluno', ativo na hora, sem aprovação do dono). O
-- crédito usa o que o programa já grava: cookie at_parceiro, ead_orders.parceiro_codigo,
-- leads.parceiro_codigo e conversoes.parceiro_codigo. Aqui só a ligação parceiro → aluno.
ALTER TABLE parceiros ADD COLUMN IF NOT EXISTS ead_user_id INT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_parceiros_ead_user ON parceiros (ead_user_id) WHERE ead_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ead_orders_parceiro ON ead_orders (parceiro_codigo) WHERE parceiro_codigo IS NOT NULL;

-- Troca de curso dentro da garantia de 7 dias (ead/garantia.js): o pedido passa a
-- apontar para o curso novo e guarda de qual veio. Uma troca por pedido.
ALTER TABLE ead_orders ADD COLUMN IF NOT EXISTS trocado_de_course_id INT;
ALTER TABLE ead_orders ADD COLUMN IF NOT EXISTS trocado_em TIMESTAMPTZ;
