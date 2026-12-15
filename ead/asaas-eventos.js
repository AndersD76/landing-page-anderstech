// ── Livro de eventos do Asaas (tabela asaas_eventos, migração 025) ───────────
// Cada entrega do webhook e cada conferência de reserva vira uma linha, com o
// resultado e o erro. Antes (até 12/12/2026) só havia o console do Railway: o
// aviso ao dono por e-mail está desligado, então falha de pagamento passava em
// silêncio. O painel /admin/operacao (aba Pagamentos) lê daqui.
//
// Dedupe pelo `id` do evento do Asaas (evt_...): o Asaas reenvia o MESMO id
// enquanto não recebe 200. Evento já processado responde 200 sem reprocessar;
// evento que deu erro é reprocessado na próxima entrega.

// Depois de tantas entregas com erro do mesmo evento, o webhook passa a
// responder 200: o Asaas entrega em fila sequencial e PAUSA a fila inteira
// depois de falhas seguidas, o que travaria todas as vendas por causa de um
// evento só. O pedido continua coberto pela conferência de reserva (rotina de
// 10 min em ead/liberacao.js) e o erro fica no painel.
export const MAX_TENTATIVAS = 5;

export function produtoDaReferencia(ref) {
  const r = String(ref || '');
  if (r.startsWith('ead-order-')) return 'ead';
  if (r.startsWith('cons-pedido-')) return 'consultoria';
  return null;
}

/**
 * Abre o registro do evento. `duplicado: true` = já processado (responder 200 e parar).
 * Sem id (corpo antigo ou conferência), grava sem dedupe.
 */
export async function abrirEvento(sql, { eventoId, evento, origem = 'webhook', paymentId = null, referencia = null }) {
  const produto = produtoDaReferencia(referencia);
  const id = eventoId ? String(eventoId).slice(0, 120) : null;
  if (!id) {
    const [r] = await sql`
      INSERT INTO asaas_eventos (evento, origem, payment_id, referencia, produto)
      VALUES (${String(evento || '?')}, ${origem}, ${paymentId}, ${referencia}, ${produto}) RETURNING id, tentativas`;
    return { id: r.id, tentativas: r.tentativas, duplicado: false };
  }
  // Reprocessa o que deu erro, ou o que ficou "recebido" por mais de 2 min (o
  // processo caiu no meio). O resto é entrega repetida.
  const r = await sql`
    INSERT INTO asaas_eventos (evento_id, evento, origem, payment_id, referencia, produto)
    VALUES (${id}, ${String(evento || '?')}, ${origem}, ${paymentId}, ${referencia}, ${produto})
    ON CONFLICT (evento_id) DO UPDATE SET tentativas = asaas_eventos.tentativas + 1, status = 'recebido', erro = NULL, atualizado_em = NOW()
     WHERE asaas_eventos.status = 'erro'
        OR (asaas_eventos.status = 'recebido' AND asaas_eventos.atualizado_em < NOW() - INTERVAL '2 minutes')
    RETURNING id, tentativas`;
  if (r.length) return { id: r[0].id, tentativas: r[0].tentativas, duplicado: false };
  await sql`UPDATE asaas_eventos SET duplicados = duplicados + 1 WHERE evento_id = ${id}`;
  return { id: null, duplicado: true };
}

// Resultado → status do evento no painel.
const IGNORADOS = new Set(['ignorado', 'ja_aprovado', 'pedido_inexistente', 'outra_cobranca', 'sem_mudanca', 'sem_referencia']);
export function statusDoResultado(resultado) {
  if (resultado === 'nao_conferiu') return 'nao_conferiu';
  if (IGNORADOS.has(resultado)) return 'ignorado';
  return 'processado';
}

export async function fecharEvento(sql, id, { resultado = null, motivo = null, erro = null } = {}) {
  if (!id) return;
  const status = erro ? 'erro' : statusDoResultado(resultado);
  const texto = [resultado, motivo].filter(Boolean).join(': ').slice(0, 300) || null;
  await sql`UPDATE asaas_eventos SET status = ${status}, resultado = ${texto}, erro = ${erro ? String(erro).slice(0, 500) : null}, atualizado_em = NOW()
             WHERE id = ${id}`;
}

/** Registro de uma conferência de reserva que mudou algo (liberou ou não conferiu). */
export async function registrarConferencia(sql, { referencia, paymentId, resultado, motivo }) {
  const ev = await abrirEvento(sql, { evento: 'CONFERENCIA_API', origem: 'conferencia', paymentId, referencia });
  await fecharEvento(sql, ev.id, { resultado, motivo });
}
