-- 024 — Venda estornada deixa de contar (08/12/2026).
-- O webhook do Asaas gravava `payment_succeeded` em `conversoes` ao aprovar o
-- pedido (curso EAD ou consultoria), mas o estorno e o chargeback só mudavam o
-- status do pedido: a venda seguia no painel de crescimento, no painel do
-- parceiro, na receita por canal/página e no feed das plataformas de anúncio.
-- A conversão agora é marcada (growth/conversoes.js, estornarConversao) e toda
-- leitura de `conversoes` filtra `estornada_em IS NULL`.
ALTER TABLE conversoes ADD COLUMN IF NOT EXISTS estornada_em TIMESTAMPTZ;
ALTER TABLE conversoes ADD COLUMN IF NOT EXISTS estorno_status TEXT;

-- Vendas estornadas antes desta correção: marca pelo status atual do pedido.
-- A data real do estorno não foi gravada em lugar nenhum; fica a da migração.
UPDATE conversoes c SET estornada_em = NOW(), estorno_status = o.status
  FROM ead_orders o
 WHERE c.evento = 'payment_succeeded' AND c.ref_tipo = 'ead_order' AND c.ref_id = o.id
   AND o.status IN ('estornado', 'estorno_em_andamento', 'chargeback', 'chargeback_disputa')
   AND c.estornada_em IS NULL;
UPDATE conversoes c SET estornada_em = NOW(), estorno_status = p.status
  FROM consultoria_pedidos p
 WHERE c.evento = 'payment_succeeded' AND c.ref_tipo = 'consultoria_pedido' AND c.ref_id = p.id
   AND p.status IN ('estornado', 'estorno_em_andamento', 'chargeback', 'chargeback_disputa')
   AND c.estornada_em IS NULL;
