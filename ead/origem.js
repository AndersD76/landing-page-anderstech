// ── Origem do aluno (13/12/2026) ─────────────────────────────────────────────
// O cadastro do EAD virou a 1ª conversão do curso (a aula grátis exige conta) e
// não guardava de onde a pessoa veio: com 0 cadastros em 90 dias, não havia como
// dizer qual página ou campanha traz aluno. A fonte é a mesma dos leads e dos
// pedidos: o cookie at_attr (só com consentimento de análise) ou, sem ele, o
// `atrib` que o próprio formulário manda (a página de entrada e a UTM desta
// visita, sem identificador de clique — telemetry-client.js, atribAtual).

import { origemDoLead } from '../growth/leads.js';
import { canalDoToque } from '../growth/atribuicao.js';

const corta = (v, max) => (v ? String(v).slice(0, max) : null);

/**
 * Colunas legíveis de ead_users a partir da origem (growth/leads.js origemDoLead).
 * UTM, referrer e gclid vêm do toque que decidiu o canal: o último, se não for
 * "direto"; senão o primeiro (a mesma regra de canalDe). A página de entrada é a
 * do primeiro toque, como no lead.
 */
export function colunasDeOrigem(o) {
  const a = o && o.atribuicao;
  const ft = (a && a.ft) || {};
  const lt = (a && a.lt) || {};
  const t = canalDoToque(lt) !== 'direto' ? lt : ft;
  return {
    utm_source: corta(t.utm_source, 120),
    utm_medium: corta(t.utm_medium, 120),
    utm_campaign: corta(t.utm_campaign, 120),
    referrer: corta(t.referrer || ft.referrer, 300),
    landing_page: corta(ft.landing || lt.landing, 300),
    // Só existe com consentimento de marketing: parseAtribuicao tira o clid sem ele.
    gclid: corta(t.gclid || ft.gclid || lt.gclid, 300),
    atribuicao: a || null,
    canal: (o && o.canal) || 'direto',
    parceiro_codigo: (o && o.parceiro_codigo) || null,
    consent_marketing: !!(o && o.consent_marketing),
  };
}

/** Origem do cadastro, lida da requisição (cookie ou `atrib` do formulário). */
export function origemDoCadastro(req) {
  const o = origemDoLead(req, {});
  return { origem: o, colunas: colunasDeOrigem(o) };
}

/**
 * Origem do pedido do EAD. Sem cookie e sem `atrib` no corpo, o pedido nascia
 * "direto" mesmo quando o cadastro da mesma pessoa tinha origem: a atribuição
 * do aluno é o melhor dado que existe, e foi ele quem a enviou ao se cadastrar.
 */
export async function origemDoPedido(sql, req, userId) {
  const o = origemDoLead(req, {});
  if (o.atribuicao || o.parceiro_codigo || !sql || !userId) return o;
  try {
    const [u] = await sql`SELECT atribuicao, canal, parceiro_codigo, consent_marketing FROM ead_users WHERE id = ${userId}`;
    if (u && (u.atribuicao || u.parceiro_codigo)) {
      return { ...o, atribuicao: u.atribuicao || null, canal: u.canal || o.canal, parceiro_codigo: u.parceiro_codigo || null, consent_marketing: !!u.consent_marketing };
    }
  } catch (err) { console.error('[ead] origem do aluno:', err.message); }
  return o;
}
