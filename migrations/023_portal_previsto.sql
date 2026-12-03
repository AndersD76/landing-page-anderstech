-- 023 — Agenda e parcelas previstas no portal do cliente (03/12/2026).
-- events guardava só hora REALIZADA e payments só valor PAGO: lançar a agenda de
-- encontros ou as parcelas a vencer somava no "Total de horas realizadas" e no
-- "Total pago" do cliente. Agora cada linha tem situação; as somas contam só
-- realizado/pago, e o previsto aparece como agenda e saldo a vencer.
ALTER TABLE events ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'realizado';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pago';
