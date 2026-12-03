// Situação de evento e pagamento no portal (migração 023, 03/12/2026).
// events guardava só hora realizada e payments só valor pago: a agenda de encontros e
// as parcelas a vencer somavam no "Total de horas realizadas" e no "Total pago".
// Agora só 'realizado' e 'pago' entram nas somas; o previsto é agenda e saldo a vencer.
// Valor fora da lista vira null: o INSERT usa o padrão e o UPDATE mantém o que estava.
export const SITUACAO_EVENTO = ['previsto', 'realizado'];
export const SITUACAO_PAGAMENTO = ['previsto', 'pago'];

export function situacao(v, validos) {
  const s = String(v ?? '').trim().toLowerCase();
  return validos.includes(s) ? s : null;
}
