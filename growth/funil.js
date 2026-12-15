// ── Funil do EAD e da consultoria (13/12/2026) ──────────────────────────────
// O painel de crescimento mostrava sessões, leads, checkouts e pagamentos, sem
// cadastro de aluno, sem 1ª aula e sem a taxa de cada etapa: não dava para dizer
// onde o curso perde gente nem qual origem traz aluno pagante. Este bloco entra
// no /admin/crescimento (growth/painel.js) e é a página /admin/growth.
//
// De onde vem cada etapa (contagem por período, não coorte):
//   visita à página do curso  telemetry_events page_view em /ead/curso/<slug> (sessões; sem cookie)
//   oferta vista              cta_view dos botões da página do curso (data-cta-produto ead-curso-*)
//   cadastro                  ead_users.created_at
//   1ª aula concluída         menor ead_progress.completed_at do aluno
//   paywall                   paywall_view (servidor, ead/routes.js), pessoas distintas
//   checkout / pagamento      conversoes checkout_started / payment_succeeded, ref_tipo ead_order
//   consultoria               page_view em /contratar → checkout_started → payment_succeeded (consultoria_pedido)
// Receita só de venda não estornada (estornada_em IS NULL). purchase = payment_succeeded,
// gravado só pelo webhook conferido: nada é contado em dobro.
//
// LGPD: só agregados. Nenhum nome, e-mail ou telefone aparece aqui.

export const JANELAS = [7, 30, 90];

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const n = (v) => Number(v || 0).toLocaleString('pt-BR');

async function seguro(p, padrao) {
  try { return await p; } catch (err) { console.error('[funil]', err.message); return padrao; }
}

async function janela(sql, dias) {
  const [tel, alunos, conv] = await Promise.all([
    seguro(sql`
      SELECT COUNT(DISTINCT COALESCE(session_id, anonymous_id)) FILTER (WHERE event = 'page_view' AND props->>'path' ~ '^/ead/curso/[a-z0-9-]+(/aula-gratis)?$')::int AS visita_curso,
             COUNT(DISTINCT COALESCE(session_id, anonymous_id)) FILTER (WHERE event = 'cta_view' AND props->>'local' LIKE 'ead-curso-%')::int AS oferta_vista,
             COUNT(DISTINCT COALESCE(person_id, session_id)) FILTER (WHERE event = 'paywall_view')::int AS paywall,
             COUNT(DISTINCT COALESCE(session_id, anonymous_id)) FILTER (WHERE event = 'page_view' AND props->>'path' = '/contratar')::int AS contratar_vista
        FROM telemetry_events WHERE ts > NOW() - make_interval(days => ${dias}::int)`, [{}]),
    seguro(sql`
      SELECT (SELECT COUNT(*)::int FROM ead_users WHERE created_at > NOW() - make_interval(days => ${dias}::int)) AS cadastros,
             (SELECT COUNT(*)::int FROM (SELECT user_id, MIN(completed_at) AS primeira FROM ead_progress
                                          WHERE completed_at IS NOT NULL GROUP BY user_id) x
               WHERE x.primeira > NOW() - make_interval(days => ${dias}::int)) AS aula1`, [{}]),
    seguro(sql`
      SELECT COUNT(DISTINCT ref_id) FILTER (WHERE evento = 'checkout_started' AND ref_tipo = 'ead_order')::int AS ead_checkout,
             COUNT(*) FILTER (WHERE evento = 'payment_succeeded' AND ref_tipo = 'ead_order')::int AS ead_pago,
             COALESCE(SUM(valor) FILTER (WHERE evento = 'payment_succeeded' AND ref_tipo = 'ead_order'), 0)::float AS ead_receita,
             COUNT(DISTINCT ref_id) FILTER (WHERE evento = 'checkout_started' AND ref_tipo = 'consultoria_pedido')::int AS cons_pedido,
             COUNT(*) FILTER (WHERE evento = 'payment_succeeded' AND ref_tipo = 'consultoria_pedido')::int AS cons_pago,
             COALESCE(SUM(valor) FILTER (WHERE evento = 'payment_succeeded' AND ref_tipo = 'consultoria_pedido'), 0)::float AS cons_receita
        FROM conversoes
       WHERE ts > NOW() - make_interval(days => ${dias}::int) AND estornada_em IS NULL`, [{}]),
  ]);
  const t = tel[0] || {}, a = alunos[0] || {}, c = conv[0] || {};
  return {
    dias,
    ead: [
      ['Visita à página do curso', t.visita_curso],
      ['Oferta vista na página', t.oferta_vista],
      ['Cadastro', a.cadastros],
      ['1ª aula concluída', a.aula1],
      ['Oferta no fim da aula (paywall)', t.paywall],
      ['Checkout', c.ead_checkout],
      ['Pagamento', c.ead_pago],
    ].map(([etapa, qtd]) => ({ etapa, qtd: Number(qtd || 0) })),
    consultoria: [
      ['/contratar vista', t.contratar_vista],
      ['Pedido', c.cons_pedido],
      ['Pago', c.cons_pago],
    ].map(([etapa, qtd]) => ({ etapa, qtd: Number(qtd || 0) })),
    receita: { ead: Number(c.ead_receita || 0), consultoria: Number(c.cons_receita || 0) },
  };
}

/** Conversão por origem (utm_source) numa janela: cadastros, checkouts, pagamentos e receita. */
async function porOrigem(sql, dias) {
  const [alunos, conv] = await Promise.all([
    seguro(sql`
      SELECT COALESCE(NULLIF(utm_source, ''), '(sem utm)') AS origem, COUNT(*)::int AS cadastros
        FROM ead_users WHERE created_at > NOW() - make_interval(days => ${dias}::int) GROUP BY 1`, []),
    seguro(sql`
      SELECT COALESCE(NULLIF(atribuicao->'lt'->>'utm_source', ''), NULLIF(atribuicao->'ft'->>'utm_source', ''), '(sem utm)') AS origem,
             COUNT(DISTINCT ref_tipo || ':' || ref_id) FILTER (WHERE evento = 'checkout_started')::int AS checkouts,
             COUNT(*) FILTER (WHERE evento = 'payment_succeeded')::int AS pagamentos,
             COALESCE(SUM(valor) FILTER (WHERE evento = 'payment_succeeded'), 0)::float AS receita
        FROM conversoes
       WHERE ts > NOW() - make_interval(days => ${dias}::int) AND estornada_em IS NULL
         AND ref_tipo IN ('ead_order', 'consultoria_pedido')
       GROUP BY 1`, []),
  ]);
  const mapa = new Map();
  const linha = (o) => { if (!mapa.has(o)) mapa.set(o, { origem: o, cadastros: 0, checkouts: 0, pagamentos: 0, receita: 0 }); return mapa.get(o); };
  for (const r of alunos) linha(r.origem).cadastros = Number(r.cadastros || 0);
  for (const r of conv) Object.assign(linha(r.origem), { checkouts: Number(r.checkouts || 0), pagamentos: Number(r.pagamentos || 0), receita: Number(r.receita || 0) });
  return [...mapa.values()].sort((a, b) => b.receita - a.receita || b.pagamentos - a.pagamentos || b.cadastros - a.cadastros);
}

export async function dadosFunil(sql, diasOrigem = 30) {
  const d = JANELAS.includes(Number(diasOrigem)) ? Number(diasOrigem) : 30;
  const [janelas, origens] = await Promise.all([
    Promise.all(JANELAS.map(j => janela(sql, j))),
    porOrigem(sql, d),
  ]);
  return { janelas, origens, diasOrigem: d };
}

/** Passagem de uma etapa para a seguinte, em %; sem base, "—". */
export function taxa(atual, anterior) {
  if (!anterior) return '—';
  return (Math.round((atual / anterior) * 1000) / 10).toLocaleString('pt-BR') + '%';
}

function tabelaFunil(titulo, chave, janelas) {
  const etapas = janelas[0][chave].map(e => e.etapa);
  const linhas = etapas.map((etapa, i) => `<tr><td>${esc(etapa)}</td>${janelas.map(j => {
    const atual = j[chave][i].qtd;
    const ant = i ? j[chave][i - 1].qtd : null;
    return `<td class="num">${n(atual)}</td><td class="num tx">${i ? taxa(atual, ant) : ''}</td>`;
  }).join('')}</tr>`).join('');
  return `<h3>${esc(titulo)}</h3><div class="tab"><table class="funil"><thead><tr><th>Etapa</th>${janelas.map(j => `<th class="num">${j.dias} dias</th><th class="num">% da etapa anterior</th>`).join('')}</tr></thead><tbody>${linhas}</tbody></table></div>`;
}

/** Bloco HTML do funil (usado no /admin/crescimento e no /admin/growth). */
export function htmlFunil(f, { linkJanela = '/admin/growth' } = {}) {
  const j = f.janelas;
  const receita = `<div class="tab"><table><thead><tr><th>Receita (sem estornos)</th>${j.map(x => `<th class="num">${x.dias} dias</th>`).join('')}</tr></thead><tbody>
<tr><td>Cursos EAD</td>${j.map(x => `<td class="num">${brl(x.receita.ead)}</td>`).join('')}</tr>
<tr><td>Consultoria</td>${j.map(x => `<td class="num">${brl(x.receita.consultoria)}</td>`).join('')}</tr>
<tr><td><b>Total</b></td>${j.map(x => `<td class="num"><b>${brl(x.receita.ead + x.receita.consultoria)}</b></td>`).join('')}</tr></tbody></table></div>`;
  const abas = JANELAS.map(d => d === f.diasOrigem ? `<b>${d} dias</b>` : `<a href="${linkJanela}?dias=${d}">${d} dias</a>`).join(' · ');
  const origens = f.origens.length
    ? `<div class="tab"><table><thead><tr><th>Origem (utm_source)</th><th class="num">Cadastros EAD</th><th class="num">Checkouts</th><th class="num">Pagamentos</th><th class="num">Pagamento / checkout</th><th class="num">Receita</th></tr></thead><tbody>${f.origens.map(o => `<tr><td>${esc(o.origem)}</td><td class="num">${n(o.cadastros)}</td><td class="num">${n(o.checkouts)}</td><td class="num">${n(o.pagamentos)}</td><td class="num">${taxa(o.pagamentos, o.checkouts)}</td><td class="num">${brl(o.receita)}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="vazio">Nenhum cadastro nem pedido no período.</div>';
  return `<section id="funil">
${tabelaFunil('Funil dos cursos EAD', 'ead', j)}
${tabelaFunil('Funil da consultoria', 'consultoria', j)}
<p class="sub">Contagem por período (não é coorte): cada etapa conta o que aconteceu na janela. Visitas e ofertas contam sessões com o page_view sem cookie; ofertas e o /contratar dependem de o navegador ter carregado a página. Cadastro, 1ª aula e pagamento vêm do banco; quem está logado no EAD não entra nas visitas (regra 7).</p>
<h3>Receita</h3>${receita}
<h3>Conversão por origem</h3><p class="sub">${abas}</p>${origens}
</section>`;
}

export const CSS_FUNIL = '.num{text-align:right;font-variant-numeric:tabular-nums}.tx{color:#78716c;font-size:12px}table.funil td:first-child{white-space:nowrap}';

/** Página inteira do /admin/growth (montada no servidor). */
export function paginaFunil(f) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Growth · Anders Tech</title>
<style>body{font-family:system-ui,sans-serif;margin:0;background:#f5f5f4;color:#1c1917}main{max-width:1100px;margin:0 auto;padding:16px}
.tab{overflow-x:auto;background:#fff;border:1px solid #e7e5e4;border-radius:12px;margin:8px 0}table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:7px 9px;border-bottom:1px solid #f0efed}
.sub{color:#78716c;font-size:13px;line-height:1.5}.vazio{padding:12px;border:1px dashed #d6d3d1;border-radius:10px;color:#78716c}${CSS_FUNIL}</style>
</head><body><main><h1>Growth · funil e receita</h1><p class="sub">Atualizado em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. Mais números em <a href="/admin/crescimento">/admin/crescimento</a>.</p>
${htmlFunil(f)}
</main></body></html>`;
}
