-- 026 — Parcelas da consultoria (13/12/2026).
-- A consultoria pode ser paga em até 12 boletos ou parcelas mensais. Cada parcela
-- é uma cobrança própria no Asaas, mas o pedido só guardava a 1ª: parcela vencida
-- depois do pedido aprovado era ignorada, e parcela apagada ou estornada cancelava
-- o contrato inteiro. Agora cada parcela tem a sua linha, e o pedido só muda pelo
-- que acontece com a cobrança que o aprovou.
CREATE TABLE IF NOT EXISTS consultoria_parcelas (
  id SERIAL PRIMARY KEY,
  pedido_id INTEGER NOT NULL REFERENCES consultoria_pedidos(id),
  asaas_payment_id TEXT NOT NULL UNIQUE,
  numero INTEGER,
  vencimento DATE,
  valor NUMERIC(12,2),
  status TEXT NOT NULL DEFAULT 'pendente',
  pago_em TIMESTAMPTZ,
  invoice_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_consultoria_parcelas_pedido ON consultoria_parcelas(pedido_id);
CREATE INDEX IF NOT EXISTS idx_consultoria_parcelas_status ON consultoria_parcelas(status);
