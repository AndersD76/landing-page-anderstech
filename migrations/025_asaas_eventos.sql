-- 025 — Pagamento à prova de falha (13/12/2026).
-- Até aqui o webhook do Asaas só deixava rastro no console: evento que falhava,
-- que não conferia na API ou que chegava duas vezes era invisível, e o aviso ao
-- dono por e-mail está desligado. Cada entrega agora vira uma linha, com dedupe
-- pelo id do evento (o Asaas reenvia o mesmo id enquanto não recebe 200), o
-- resultado do processamento e o erro. O painel /admin/operacao lê daqui.
CREATE TABLE IF NOT EXISTS asaas_eventos (
  id SERIAL PRIMARY KEY,
  evento_id TEXT UNIQUE,
  evento TEXT NOT NULL,
  origem TEXT NOT NULL DEFAULT 'webhook',
  payment_id TEXT,
  referencia TEXT,
  produto TEXT,
  status TEXT NOT NULL DEFAULT 'recebido',
  resultado TEXT,
  erro TEXT,
  tentativas INTEGER NOT NULL DEFAULT 1,
  duplicados INTEGER NOT NULL DEFAULT 0,
  recebido_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_asaas_eventos_recebido ON asaas_eventos(recebido_em DESC);
CREATE INDEX IF NOT EXISTS idx_asaas_eventos_status ON asaas_eventos(status);

-- Conferência de reserva (sem depender do webhook): a rota de status e a rotina
-- de 10 min consultam a cobrança no Asaas, no máximo uma vez a cada poucos segundos.
ALTER TABLE ead_orders ADD COLUMN IF NOT EXISTS ultima_consulta_asaas TIMESTAMPTZ;
ALTER TABLE consultoria_pedidos ADD COLUMN IF NOT EXISTS ultima_consulta_asaas TIMESTAMPTZ;

-- Cartão recusado não muda o status (o pedido segue "pendente" e pode ser pago de
-- novo na mesma fatura), mas a tela de retorno precisa dizer que foi recusado.
ALTER TABLE ead_orders ADD COLUMN IF NOT EXISTS recusado_em TIMESTAMPTZ;
ALTER TABLE ead_orders ADD COLUMN IF NOT EXISTS recusa_motivo TEXT;
ALTER TABLE consultoria_pedidos ADD COLUMN IF NOT EXISTS recusado_em TIMESTAMPTZ;
ALTER TABLE consultoria_pedidos ADD COLUMN IF NOT EXISTS recusa_motivo TEXT;

-- Recibo: link do comprovante que o Asaas gera na confirmação (transactionReceiptUrl).
ALTER TABLE ead_orders ADD COLUMN IF NOT EXISTS comprovante_url TEXT;
ALTER TABLE consultoria_pedidos ADD COLUMN IF NOT EXISTS comprovante_url TEXT;

-- Cartão parcelado no EAD: o Asaas devolve a 1ª parcela e o id do parcelamento,
-- que é o que se estorna na garantia de 7 dias.
ALTER TABLE ead_orders ADD COLUMN IF NOT EXISTS parcelas INTEGER NOT NULL DEFAULT 1;
ALTER TABLE ead_orders ADD COLUMN IF NOT EXISTS asaas_installment_id TEXT;
CREATE INDEX IF NOT EXISTS idx_ead_orders_status_criado ON ead_orders(status, created_at);
