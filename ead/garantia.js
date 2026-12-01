// Garantia de 7 dias dos cursos EAD (01/12/2026).
//
// Prompt de crescimento do Daniel: garantia de devolução pode ser criada, e dúvida de
// cliente se resolve dentro do app, sem passar por ele. O aluno pede em "Meus cursos";
// o estorno sai direto pelo Asaas e o webhook (PAYMENT_REFUNDED) revoga a matrícula.
// Nada chega no e-mail ou no WhatsApp do Daniel.

export const DIAS_GARANTIA = 7;

export function podeReembolsar(pedido, agora = new Date()) {
  if (!pedido || pedido.status !== 'aprovado') return { ok: false, motivo: 'Só pedidos pagos podem ser reembolsados.' };
  if (!pedido.asaas_payment_id || !(Number(pedido.valor) > 0)) return { ok: false, motivo: 'Este pedido não teve cobrança a devolver.' };
  const pago = pedido.paid_at ? new Date(pedido.paid_at) : null;
  if (!pago || Number.isNaN(pago.getTime())) return { ok: false, motivo: 'Pagamento sem data registrada.' };
  const limite = new Date(pago.getTime() + DIAS_GARANTIA * 24 * 3600 * 1000);
  if (agora > limite) return { ok: false, motivo: `A garantia de ${DIAS_GARANTIA} dias terminou em ${limite.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.` };
  return { ok: true, limite };
}
