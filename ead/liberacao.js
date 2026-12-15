// ── Liberação do pagamento (EAD) e conferência de reserva ────────────────────
// Um caminho só para liberar o curso: o webhook do Asaas, a rota de status que a
// tela consulta e a rotina de 10 min chamam as MESMAS funções daqui. Antes
// (até 12/12/2026) a liberação morava dentro da rota do webhook, e três falhas
// passavam em silêncio, com o aviso ao dono desligado:
//   1. duas entregas do mesmo evento ao mesmo tempo liberavam duas vezes
//      (cupom contado em dobro, dois e-mails de matrícula);
//   2. PAYMENT_DELETED de um Pix abandonado revogava a matrícula do aluno que
//      tinha pago o MESMO curso por outro pedido (o UPDATE era por aluno+curso);
//   3. sem webhook (URL errada, fila pausada no Asaas) o Pix pago nunca liberava.
// Agora a aprovação é um UPDATE ... WHERE status <> 'aprovado' RETURNING (só uma
// entrega ganha), a revogação é por order_id e só de pedido pago, e a tela e a
// rotina consultam a cobrança na API quando o webhook não chega.

import { neon } from '@neondatabase/serverless';
import * as asaas from './asaas.js';
import { pagamentoConfere } from '../growth/pagamento.js';
import { registrarConversao, estornarConversao } from '../growth/conversoes.js';
import { aoCobrancaVencida, aoCartaoRecusado } from '../growth/mensageria.js';
import { registrar as registrarTelemetria } from '../telemetry.js';
import { criarResend } from '../config/email.js';
import { eadMatriculaConfirmada } from '../emails.js';
import { tratarWebhookConsultoria, conferirPedidoConsultoria } from '../consultoria/routes.js';
import { abrirEvento, fecharEvento, registrarConferencia, produtoDaReferencia, MAX_TENTATIVAS } from './asaas-eventos.js';

const sql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;
const resend = criarResend();

// Status de pedido que já teve dinheiro entrando: só eles podem perder o acesso.
const PAGOS = new Set(['aprovado', 'estorno_em_andamento', 'estornado_parcial', 'chargeback_disputa']);
// Status da cobrança na API que confirmam uma revogação (o corpo do webhook não é prova).
const API_REVOGA = {
  estornado: new Set(['REFUNDED', 'REFUND_IN_PROGRESS']),
  chargeback: new Set(['CHARGEBACK_REQUESTED', 'CHARGEBACK_DISPUTE', 'AWAITING_CHARGEBACK_REVERSAL']),
};

// Pedido criado há menos que isto não é conferido na API pela tela: ninguém paga
// um Pix em 15 s, e a consulta só gastaria limite do Asaas.
export const CONFERIR_APOS_MS = (parseInt(process.env.ASAAS_CONFERIR_APOS_S, 10) || 15) * 1000;

/** Valor mínimo da cobrança que libera: o total, ou a 1ª parcela no cartão parcelado. */
export function valorMinimoEad(order) {
  const n = Number(order.parcelas) || 1;
  const v = Number(order.valor);
  // Parcelado: a parcela arredondada para baixo, menos 1 centavo (o Asaas pode jogar o
  // centavo da divisão em qualquer parcela). Em centavos inteiros, sem erro de ponto flutuante.
  return n > 1 ? (Math.floor((v / n) * 100) - 1) / 100 : v;
}

// ── E-mail de matrícula = recibo (transacional) ──
export async function avisaMatricula(order, cobranca = null) {
  if (!resend || !sql) return;
  try {
    const [users, courses] = await Promise.all([
      sql`SELECT nome, email FROM ead_users WHERE id = ${order.user_id}`,
      sql`SELECT titulo FROM ead_courses WHERE id = ${order.course_id}`,
    ]);
    if (!users.length || !courses.length) return;
    await resend.emails.send({
      from: 'Anders Tech Cursos <noreply@anderstech.net>',
      to: users[0].email,
      subject: `Matrícula confirmada: ${courses[0].titulo}`,
      html: eadMatriculaConfirmada({
        nome: users[0].nome, curso: courses[0].titulo, pedido: order.id, valor: order.valor, metodo: order.metodo,
        parcelas: order.parcelas, pagoEm: order.paid_at, comprovante: cobranca?.transactionReceiptUrl || order.comprovante_url || null,
      }),
    });
  } catch (e) {
    // Falha de e-mail não invalida a matrícula, mas fica no log com o prefixo de sempre.
    console.error('[ead] e-mail de matrícula:', e.message);
  }
}

/**
 * Libera o pedido do curso: confere a cobrança na API e aprova numa instrução só.
 * `obter` permite reaproveitar a cobrança que a conferência de reserva já buscou.
 * @returns {Promise<{resultado: string, motivo?: string}>}
 */
export async function liberarPedidoEad(orderId, payment, { obter = asaas.obterCobranca } = {}) {
  const [order] = await sql`SELECT * FROM ead_orders WHERE id = ${orderId}`;
  if (!order) return { resultado: 'pedido_inexistente' };
  if (order.status === 'aprovado') return { resultado: 'ja_aprovado' };
  // O corpo do webhook não é prova: confere na API do Asaas (growth/pagamento.js).
  const conf = await pagamentoConfere(payment, {
    referencia: `ead-order-${orderId}`, installment: order.asaas_installment_id, valorMinimo: valorMinimoEad(order),
  }, obter);
  if (!conf.ok) {
    console.error(`[ead] pagamento NÃO conferiu, pedido #${orderId}: ${conf.motivo} — nada liberado`);
    return { resultado: 'nao_conferiu', motivo: conf.motivo };
  }
  const comprovante = conf.cobranca?.transactionReceiptUrl || null;
  // Uma instrução: aprova só se ainda não estava aprovado, e matrícula e uso do
  // cupom saem do MESMO RETURNING. Duas entregas simultâneas: uma vê a linha, a
  // outra recebe vazio e para aqui (sem cupom em dobro, sem e-mail em dobro).
  // Cupom sem condição de limite: o aluno já pagou, o uso é honrado.
  const [aprovado] = await sql`
    WITH aprov AS (
      UPDATE ead_orders SET status = 'aprovado', paid_at = NOW(), recusado_em = NULL,
             comprovante_url = COALESCE(${comprovante}, comprovante_url)
       WHERE id = ${orderId} AND status <> 'aprovado'
      RETURNING *
    ), mat AS (
      INSERT INTO ead_enrollments (user_id, course_id, order_id)
      SELECT user_id, course_id, id FROM aprov
      ON CONFLICT (user_id, course_id) DO UPDATE SET revogada_em = NULL, revogada_motivo = NULL, order_id = EXCLUDED.order_id
      RETURNING id
    ), cup AS (
      UPDATE ead_coupons SET usos = usos + 1 WHERE id = (SELECT cupom_id FROM aprov) RETURNING id
    )
    SELECT aprov.*, (SELECT COUNT(*) FROM mat)::int AS matriculas FROM aprov`;
  if (!aprovado) return { resultado: 'ja_aprovado' };

  // Venda só existe a partir daqui (pagamento conferido), nunca pelo navegador.
  await registrarConversao(sql, {
    evento: 'payment_succeeded', refTipo: 'ead_order', refId: orderId, valor: order.valor,
    origem: { canal: order.canal, atribuicao: order.atribuicao, parceiro_codigo: order.parceiro_codigo, consent_marketing: order.consent_marketing },
  });
  try {
    await sql`
      UPDATE leads SET status = 'ganho', updated_at = NOW()
       WHERE source = 'ead_checkout' AND status IS DISTINCT FROM 'ganho'
         AND email = (SELECT email FROM ead_users WHERE id = ${order.user_id})
         AND interesse = (SELECT 'Curso: ' || titulo FROM ead_courses WHERE id = ${order.course_id})`;
  } catch (e) { console.error('[leads] ganho EAD:', e.message); }
  await avisaMatricula(aprovado, conf.cobranca);
  return { resultado: 'liberado' };
}

/**
 * Evento do Asaas para um pedido do curso (referência ead-order-N).
 * @returns {Promise<{resultado: string, motivo?: string}>}
 */
export async function processarEventoEad(event, payment) {
  const ref = String(payment?.externalReference || '');
  if (!ref.startsWith('ead-order-')) return { resultado: 'sem_referencia' };
  const orderId = parseInt(ref.slice('ead-order-'.length), 10);
  if (!Number.isInteger(orderId)) return { resultado: 'sem_referencia' };
  const [order] = await sql`SELECT * FROM ead_orders WHERE id = ${orderId}`;
  if (!order) return { resultado: 'pedido_inexistente' };

  // Cartão recusado: o pedido segue "pendente" (a mesma fatura aceita outro cartão),
  // a tela de retorno mostra a recusa e sai 1 e-mail com o link para tentar de novo.
  if (asaas.RECUSAS.has(event)) {
    if (order.status !== 'pendente') return { resultado: 'ignorado', motivo: `pedido ${order.status}` };
    await sql`UPDATE ead_orders SET recusado_em = NOW(), recusa_motivo = ${event} WHERE id = ${orderId}`;
    const [u] = await sql`SELECT u.email, c.titulo, c.slug FROM ead_users u, ead_courses c WHERE u.id = ${order.user_id} AND c.id = ${order.course_id}`;
    if (u) await aoCartaoRecusado(sql, { refTipo: 'ead_order', refId: orderId, email: u.email, produto: 'Curso ' + u.titulo,
      fatura: order.asaas_invoice_url, voltar: '/ead/checkout/' + u.slug }).catch(e => console.error('[regua] recusa EAD:', e.message));
    return { resultado: 'recusa_registrada', motivo: event };
  }

  const { status, libera, revoga } = asaas.traduzEvento(event);
  if (!status) return { resultado: 'ignorado', motivo: 'evento sem tradução' };
  if (libera) return liberarPedidoEad(orderId, payment);

  const pago = PAGOS.has(order.status);
  if (revoga) {
    if (!pago) {
      // Cobrança de pedido que nunca foi pago foi apagada: só registra, não há acesso a tirar.
      if (status === 'cancelado' && (order.status === 'pendente' || order.status === 'vencido')) {
        await sql`UPDATE ead_orders SET status = 'cancelado' WHERE id = ${orderId} AND status IN ('pendente', 'vencido')`;
        return { resultado: 'cancelado' };
      }
      return { resultado: 'ignorado', motivo: `pedido ${order.status}, nada a revogar` };
    }
    // Apagar uma cobrança que não é a que pagou não tira o acesso de ninguém.
    if (status === 'cancelado' && String(payment?.id) !== String(order.asaas_payment_id)) {
      return { resultado: 'outra_cobranca', motivo: `cobrança ${payment?.id} não é a que pagou o pedido` };
    }
    // Estorno e chargeback conferidos na API antes de tirar o acesso de quem pagou.
    if (API_REVOGA[status]) {
      const real = await asaas.obterCobranca(String(payment.id));
      const refOk = real?.externalReference === ref || (order.asaas_installment_id && String(real?.installment) === String(order.asaas_installment_id));
      if (!refOk || !API_REVOGA[status].has(String(real?.status))) {
        return { resultado: 'nao_conferiu', motivo: `API diz ${real?.status} para ${status}` };
      }
    }
    await sql.transaction([
      sql`UPDATE ead_orders SET status = ${status} WHERE id = ${orderId}`,
      // Só a matrícula que ESTE pedido abriu (achado de 13/12/2026: era por aluno+curso).
      sql`UPDATE ead_enrollments SET revogada_em = NOW(), revogada_motivo = ${event}
           WHERE order_id = ${orderId} AND revogada_em IS NULL`,
    ]);
    await estornarConversao(sql, { refTipo: 'ead_order', refId: orderId, status });
    console.warn(`[ead] matrícula revogada: pedido #${orderId}, evento ${event}`);
    return { resultado: 'revogado', motivo: status };
  }

  if (status === 'vencido') {
    if (order.status !== 'pendente') return { resultado: 'ignorado', motivo: `pedido ${order.status}` };
    await sql`UPDATE ead_orders SET status = 'vencido' WHERE id = ${orderId} AND status = 'pendente'`;
    const [u] = await sql`SELECT u.email, c.titulo FROM ead_users u, ead_courses c WHERE u.id = ${order.user_id} AND c.id = ${order.course_id}`;
    if (u) await aoCobrancaVencida(sql, { refTipo: 'ead_order', refId: orderId, email: u.email, produto: 'Curso ' + u.titulo, fatura: order.asaas_invoice_url })
      .catch(e => console.error('[regua] vencida EAD:', e.message));
    return { resultado: 'vencido' };
  }
  // Estorno em andamento, parcial, disputa: só faz sentido em pedido pago.
  if (!pago) return { resultado: 'ignorado', motivo: `pedido ${order.status}` };
  if (order.status === status) return { resultado: 'sem_mudanca' };
  await sql`UPDATE ead_orders SET status = ${status} WHERE id = ${orderId}`;
  await estornarConversao(sql, { refTipo: 'ead_order', refId: orderId, status });
  return { resultado: 'status', motivo: status };
}

/**
 * Qualquer evento do webhook (EAD ou consultoria). Lança em falha de rede ou de
 * banco: o webhook responde 5xx e o Asaas reenvia.
 */
export async function processarEventoAsaas(event, payment) {
  if (!event || !payment) return { resultado: 'ignorado', motivo: 'corpo sem evento ou cobrança' };
  const ref = String(payment.externalReference || '');
  if (asaas.RECUSAS.has(event) && produtoDaReferencia(ref)) {
    await registrarTelemetria(sql, [{ event: 'pagamento_recusado', props: { produto: produtoDaReferencia(ref), motivo: event } }])
      .catch(e => console.error('[telemetria] pagamento_recusado:', e.message));
  }
  // O Asaas tem um webhook só: pagamentos de consultoria passam por aqui também.
  const rc = await tratarWebhookConsultoria(event, payment);
  if (rc) return rc;
  return processarEventoEad(event, payment);
}

/**
 * Entrega do webhook com o livro de eventos (asaas_eventos).
 * @returns {Promise<{http: number, resultado?: string}>}
 */
export async function receberWebhook(corpo) {
  const { event, payment } = corpo || {};
  const ev = await abrirEvento(sql, {
    eventoId: corpo?.id, evento: event, paymentId: payment?.id ? String(payment.id) : null,
    referencia: payment?.externalReference ? String(payment.externalReference) : null,
  });
  // Mesmo id já processado: 200 sem reprocessar (o Asaas só reenvia o que não teve 200).
  if (ev.duplicado) return { http: 200, resultado: 'duplicado' };
  try {
    const r = await processarEventoAsaas(event, payment);
    await fecharEvento(sql, ev.id, r);
    return { http: 200, resultado: r.resultado };
  } catch (err) {
    console.error('[asaas] webhook falhou:', err.message);
    await fecharEvento(sql, ev.id, { erro: err.message }).catch(() => {});
    // Erro devolve 500 para o Asaas reenviar o MESMO evento. Depois de MAX_TENTATIVAS
    // entregas com erro, responde 200: a fila do Asaas é sequencial e pausa inteira
    // depois de falhas seguidas, o que travaria todas as vendas por causa de um
    // evento só. O pedido continua coberto pela conferência de reserva.
    return { http: ev.tentativas >= MAX_TENTATIVAS ? 200 : 500, resultado: 'erro' };
  }
}

// ── Conferência de reserva ──────────────────────────────────────────────────
/**
 * Consulta a cobrança do pedido no Asaas e libera se estiver paga. Chamada pela
 * rota de status (a tela consulta a cada 3 s) e pela rotina de 10 min.
 * `forcar` ignora a espera de 15 s (rotina).
 * @returns {Promise<null | {resultado: string, motivo?: string}>} null = não consultou
 */
export async function conferirPedidoEad(orderId, { forcar = false } = {}) {
  if (!sql || !asaas.asaasConfigurado()) return null;
  const apos = forcar ? 0 : CONFERIR_APOS_MS;
  // Reserva a consulta numa instrução: duas abas abertas não consultam juntas.
  const [o] = await sql`
    UPDATE ead_orders SET ultima_consulta_asaas = NOW()
     WHERE id = ${orderId} AND status IN ('pendente', 'vencido') AND asaas_payment_id IS NOT NULL
       AND created_at < ${new Date(Date.now() - apos).toISOString()}::timestamptz
       AND (ultima_consulta_asaas IS NULL OR ultima_consulta_asaas < NOW() - INTERVAL '5 seconds')
    RETURNING id, asaas_payment_id`;
  if (!o) return null;
  const real = await asaas.obterCobranca(o.asaas_payment_id);
  if (!['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(String(real?.status))) return { resultado: 'sem_mudanca', motivo: real?.status };
  const r = await liberarPedidoEad(orderId, { id: real.id }, { obter: async () => real });
  if (r.resultado === 'liberado' || r.resultado === 'nao_conferiu') {
    await registrarConferencia(sql, { referencia: `ead-order-${orderId}`, paymentId: String(real.id), resultado: r.resultado, motivo: 'webhook não chegou; liberado pela consulta à API' + (r.motivo ? ` (${r.motivo})` : '') });
  }
  return r;
}

/** Rotina: pedidos pendentes das últimas 72 h (EAD e consultoria) conferidos na API. */
export async function reconciliarPendentes() {
  if (!sql || !asaas.asaasConfigurado()) return { conferidos: 0, liberados: 0 };
  const ead = await sql`SELECT id FROM ead_orders WHERE status IN ('pendente', 'vencido') AND asaas_payment_id IS NOT NULL
                          AND created_at > NOW() - INTERVAL '72 hours' ORDER BY created_at DESC LIMIT 100`;
  const cons = await sql`SELECT id FROM consultoria_pedidos WHERE status IN ('pendente', 'vencido') AND asaas_payment_id IS NOT NULL
                           AND created_at > NOW() - INTERVAL '72 hours' ORDER BY created_at DESC LIMIT 100`;
  let conferidos = 0, liberados = 0;
  for (const { id } of ead) {
    const r = await conferirPedidoEad(id, { forcar: true }).catch(e => { console.error(`[asaas] reconciliação EAD #${id}:`, e.message); return null; });
    if (r) conferidos++;
    if (r?.resultado === 'liberado') liberados++;
  }
  for (const { id } of cons) {
    const r = await conferirPedidoConsultoria(id, { forcar: true }).catch(e => { console.error(`[asaas] reconciliação consultoria #${id}:`, e.message); return null; });
    if (r) conferidos++;
    if (r?.resultado === 'liberado') liberados++;
  }
  if (liberados) console.warn(`[asaas] reconciliação liberou ${liberados} pedido(s) sem webhook`);
  return { conferidos, liberados };
}

// ── Configuração do webhook no Asaas (lida no boot e 1x por dia) ──
export const estadoWebhook = { resultado: null, erro: null };
export async function atualizarEstadoWebhook() {
  if (!asaas.asaasConfigurado()) { estadoWebhook.resultado = null; estadoWebhook.erro = 'ASAAS_API_KEY não configurada'; return estadoWebhook; }
  try {
    estadoWebhook.resultado = await asaas.conferirWebhookAsaas();
    estadoWebhook.erro = null;
  } catch (e) {
    estadoWebhook.erro = e.message;
  }
  return estadoWebhook;
}

/** Agendador próprio (chamado do organico/jobs.js): reconciliação a cada 10 min, webhook 1x por dia. */
export function iniciarConferencias() {
  if (!sql) return;
  const loga = (n) => (e) => console.error(`[asaas] ${n}:`, e.message);
  setTimeout(() => { atualizarEstadoWebhook().catch(loga('conferir webhook')); }, 20_000).unref();
  setInterval(() => { reconciliarPendentes().catch(loga('reconciliação')); }, 10 * 60_000).unref();
  setInterval(() => { atualizarEstadoWebhook().catch(loga('conferir webhook')); }, 24 * 3600_000).unref();
}

// ── Painel /admin/operacao (aba Pagamentos) ──
export async function painelPagamentos({ conferir = false } = {}) {
  if (conferir) await atualizarEstadoWebhook();
  const base = { webhook: estadoWebhook, modo: asaas.modoChave(), retornoRecusado: asaas.retornoRecusado,
    autoconfig: process.env.ASAAS_AUTOCONFIG_WEBHOOK === 'true' };
  if (!sql) return { ...base, eventos: [], falhas: [], resumo: [], pendentes: [], parcelas: [] };
  const [eventos, falhas, resumo, pendentes, parcelas] = await Promise.all([
    sql`SELECT id, evento_id, evento, origem, payment_id, referencia, produto, status, resultado, erro, tentativas, duplicados, recebido_em, atualizado_em
          FROM asaas_eventos ORDER BY recebido_em DESC LIMIT 50`,
    sql`SELECT id, evento, origem, referencia, status, resultado, erro, tentativas, recebido_em
          FROM asaas_eventos WHERE status IN ('erro', 'nao_conferiu') AND recebido_em > NOW() - INTERVAL '30 days'
         ORDER BY recebido_em DESC LIMIT 30`,
    sql`SELECT status, COUNT(*)::int AS n FROM asaas_eventos WHERE recebido_em > NOW() - INTERVAL '7 days' GROUP BY 1 ORDER BY 2 DESC`,
    sql`SELECT 'ead' AS produto, id, status, metodo, valor::float AS valor, created_at, recusado_em FROM ead_orders
         WHERE status IN ('pendente', 'vencido') AND asaas_payment_id IS NOT NULL AND created_at > NOW() - INTERVAL '72 hours'
        UNION ALL
        SELECT 'consultoria', id, status, metodo, total_pago::float, created_at, recusado_em FROM consultoria_pedidos
         WHERE status IN ('pendente', 'vencido') AND asaas_payment_id IS NOT NULL AND created_at > NOW() - INTERVAL '72 hours'
        ORDER BY created_at DESC LIMIT 30`,
    sql`SELECT pa.pedido_id, pa.numero, pa.vencimento, pa.valor::float AS valor, pa.status, pe.razao_social
          FROM consultoria_parcelas pa JOIN consultoria_pedidos pe ON pe.id = pa.pedido_id
         WHERE pa.status = 'vencido' ORDER BY pa.vencimento LIMIT 30`,
  ]);
  return { ...base, eventos, falhas, resumo, pendentes, parcelas };
}
