// Painel de crescimento feito no servidor, para o Prospecta (aba Crescimento).
//
// 01/12/2026: o Prospecta busca <site>/admin/crescimento com X-Admin-Key = ADMIN_API_KEY
// (chave de serviço, 32+ caracteres, só no Railway) e mostra a página; cada formulário
// vira POST em /admin/crescimento/<rota> pelo proxy dele. Sem a chave, /admin/crescimento
// continua a página estática do dono (admin/crescimento.html). A única ação é mudar o
// status de uma tarefa ou decisão (tarefas_dono).
//
// LGPD: só agregados. Nenhum nome, e-mail ou telefone de lead aparece aqui.

import crypto from 'crypto';
import { TAREFAS } from './tarefas.js';
import { placar, OFERTA, EXPERIMENTO, RESPOSTAS, ROTEIRO_RESPOSTA, LOTE_PADRAO_SUGERIDO } from '../comercial/index.js';
import { MODELOS, SEQ_OUTBOUND, montarContas } from './mensageria.js';
import { dados as dadosPbqph } from '../pbqph/dados.js';
import { readFileSync } from 'node:fs';
import { depoimentosParaModerar } from '../ead/depoimentos.js';
import { TITULOS_HOME, tituloAbAtivo } from './titulo-ab.js';
import { dadosFunil, htmlFunil, CSS_FUNIL } from './funil.js';
import { dadosSequencias, secaoSequencias } from './painel-sequencias.js';

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const n = (v) => Number(v || 0).toLocaleString('pt-BR');

export function chaveServicoOk(req) {
  const k = process.env.ADMIN_API_KEY || '';
  const v = String(req.get('x-admin-key') || '');
  if (k.length < 32 || !v) return false;
  const a = crypto.createHash('sha256').update(v).digest();
  const b = crypto.createHash('sha256').update(k).digest();
  return crypto.timingSafeEqual(a, b);
}

// A lista nasce do código; o banco guarda o status (idempotente).
export async function sincronizarTarefas(sql) {
  for (const t of TAREFAS) {
    await sql`INSERT INTO tarefas_dono (chave, tipo, titulo, passos, minutos)
              VALUES (${t.chave}, ${t.tipo}, ${t.titulo}, ${t.passos}, ${t.minutos})
              ON CONFLICT (chave) DO UPDATE SET tipo = EXCLUDED.tipo, titulo = EXCLUDED.titulo,
                passos = EXCLUDED.passos, minutos = EXCLUDED.minutos`;
  }
}

const STATUS_VALIDOS = { tarefa: ['aberta', 'feita', 'descartada'], decisao: ['aberta', 'aprovada', 'recusada'] };

export async function mudarStatusTarefa(sql, chave, status) {
  const t = TAREFAS.find(x => x.chave === chave);
  if (!t) return { ok: false, error: 'tarefa não existe' };
  if (!STATUS_VALIDOS[t.tipo].includes(status)) return { ok: false, error: 'status inválido' };
  await sincronizarTarefas(sql);
  await sql`UPDATE tarefas_dono SET status = ${status}, mudou_em = NOW() WHERE chave = ${chave}`;
  return { ok: true };
}

// Cada bloco cai sozinho: tabela que não existe num banco antigo não derruba o painel.
async function seguro(p, padrao) {
  try { return await p; } catch (err) { console.error('[painel crescimento]', err.message); return padrao; }
}

export async function dadosPainel(sql, dias = 30) {
  await seguro(sincronizarTarefas(sql), null);
  const intervalo = `${dias} days`;
  const [tarefas, visitas, porOrigem, leads, conv, filas, seo, mudancas, prospeccao, titulos, depoimentos, funil] = await Promise.all([
    seguro(sql`SELECT chave, tipo, titulo, passos, minutos, status, mudou_em FROM tarefas_dono`, []),
    seguro(sql`SELECT COUNT(DISTINCT COALESCE(session_id, anonymous_id)) FILTER (WHERE event = 'page_view')::int AS sessoes,
                      COUNT(DISTINCT COALESCE(session_id, anonymous_id)) FILTER (WHERE event = 'cta_whatsapp_click')::int AS whatsapp,
                      COUNT(DISTINCT COALESCE(session_id, anonymous_id)) FILTER (WHERE event IN ('isca_iniciada', 'isca_concluida'))::int AS iscas
                 FROM telemetry_events WHERE ts > NOW() - ${intervalo}::interval`, [{}]),
    seguro(sql`SELECT COALESCE(NULLIF(utm_source, ''), '(sem utm)') AS origem,
                      COUNT(DISTINCT COALESCE(session_id, anonymous_id))::int AS sessoes
                 FROM telemetry_events WHERE event = 'page_view' AND ts > NOW() - ${intervalo}::interval
                GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, []),
    seguro(sql`SELECT COUNT(*)::int AS leads, COUNT(*) FILTER (WHERE status = 'novo')::int AS sem_resposta
                 FROM leads WHERE created_at > NOW() - ${intervalo}::interval`, [{}]),
    seguro(sql`SELECT COALESCE(canal, 'sem registro') AS canal,
                      COUNT(*) FILTER (WHERE evento = 'lead_captured')::int AS leads,
                      COUNT(*) FILTER (WHERE evento = 'checkout_started')::int AS checkouts,
                      COUNT(*) FILTER (WHERE evento = 'payment_succeeded')::int AS vendas,
                      COALESCE(SUM(valor) FILTER (WHERE evento = 'payment_succeeded'), 0)::float AS receita
                 FROM conversoes WHERE ts > NOW() - ${intervalo}::interval AND estornada_em IS NULL GROUP BY 1 ORDER BY receita DESC, leads DESC`, []),
    seguro(Promise.all([
      sql`SELECT COUNT(*)::int AS n FROM leads WHERE status = 'novo'`,
      sql`SELECT COUNT(*)::int AS n FROM seo_paginas WHERE status = 'revisao'`,
      sql`SELECT COUNT(*)::int AS n FROM seo_fila WHERE status = 'aberta'`,
      sql`SELECT COUNT(*)::int AS n FROM mensagens WHERE tipo = 'tarefa' AND status = 'agendada'`,
      sql`SELECT COUNT(*)::int AS n FROM consultoria_pedidos WHERE status = 'aprovado' AND pago_em > NOW() - INTERVAL '30 days'`,
      sql`SELECT COUNT(*)::int AS n FROM ead_orders WHERE status = 'aprovado' AND paid_at > NOW() - INTERVAL '30 days'`,
    ]).then(([a, b, c, d, e, f]) => ({ leads: a[0].n, revisao: b[0].n, seo: c[0].n, ligacoes: d[0].n, consultoria: e[0].n, ead: f[0].n })), {}),
    seguro(sql`SELECT consulta, pagina, SUM(impressoes)::int AS impressoes, SUM(cliques)::int AS cliques,
                      ROUND((SUM(posicao * impressoes) / NULLIF(SUM(impressoes), 0))::numeric, 1)::float AS posicao
                 FROM seo_gsc WHERE dia > (NOW() - INTERVAL '28 days')::date
                GROUP BY 1, 2 HAVING SUM(impressoes) >= 5
                   AND SUM(posicao * impressoes) / NULLIF(SUM(impressoes), 0) BETWEEN 4 AND 20
                ORDER BY 3 DESC LIMIT 12`, []),
    seguro(sql`SELECT ts, tipo, texto FROM seo_anotacoes ORDER BY ts DESC LIMIT 10`, []),
    seguro(placar(sql), null),
    // Teste A/B do título da home (growth/titulo-ab.js): o título é sorteado a cada
    // carregamento, então a base é o carregamento (page_view), não a sessão.
    seguro(sql`SELECT props->>'titulo_var' AS var,
                      COUNT(*) FILTER (WHERE event = 'page_view')::int AS vistas,
                      COUNT(DISTINCT COALESCE(session_id, anonymous_id)) FILTER (WHERE event = 'cta_whatsapp_click')::int AS cliques
                 FROM telemetry_events
                WHERE props->>'titulo_var' IS NOT NULL AND ts > NOW() - ${intervalo}::interval
                GROUP BY 1 ORDER BY 1`, []),
    seguro(depoimentosParaModerar(sql), []),
    // Funil do EAD e da consultoria com % por etapa (growth/funil.js, 13/12/2026).
    seguro(dadosFunil(sql), null),
  ]);
  const ordem = new Map(TAREFAS.map((t, i) => [t.chave, i]));
  return {
    dias,
    tarefas: tarefas.filter(t => ordem.has(t.chave)).sort((a, b) => ordem.get(a.chave) - ordem.get(b.chave)),
    visitas: visitas[0] || {}, porOrigem, leads: leads[0] || {}, conv, filas, seo, mudancas, prospeccao,
    titulos, depoimentos, funil,
    sequencias: await seguro(dadosSequencias(sql, { dnsEmail: () => import('../organico/jobs.js').then(m => m.conferirDnsEmail()) }), null),
  };
}

const ROTULO = { aberta: 'aberta', feita: 'feita', descartada: 'descartada', aprovada: 'aprovada', recusada: 'recusada' };

function cartaoTarefa(t) {
  const botoes = t.tipo === 'decisao'
    ? '<button class="ok" name="status" value="aprovada">Aprovar</button> <button class="nao" name="status" value="recusada">Recusar</button>'
    : '<button class="ok" name="status" value="feita">Feita</button> <button class="nao" name="status" value="descartada">Descartar</button>';
  return `<div class="card"><b>${esc(t.titulo)}</b> <span>· ${t.tipo === 'decisao' ? 'decisão' : 'tarefa'}${t.minutos ? ` · ${t.minutos} min` : ''}</span>
<p>${esc(t.passos)}</p>
<form method="post" action="/admin/crescimento/tarefa"><input type="hidden" name="chave" value="${esc(t.chave)}">${botoes}</form></div>`;
}

// Antes da 1ª sincronização a tabela de contas está vazia: mostra o tamanho da base pelo
// cadastro do SiAC versionado (data/pbqph-siac.json), para a decisão de ligar ter número.
export function baseSiac(hoje = new Date()) {
  try {
    const dist = JSON.parse(readFileSync(new URL('../data/distancias-passo-fundo.json', import.meta.url), 'utf8')).municipios;
    const contas = montarContas(dadosPbqph().registros, dist, hoje);
    return { total: contas.length, vencem12m: contas.filter(c => c.segmento === 'A').length };
  } catch (err) { console.error('[painel crescimento] base SiAC:', err.message); return null; }
}

// Prospecção (comercial/index.js): estado, placar, decisão do experimento e prévia dos e-mails.
// A prévia usa empresa fictícia: nenhum dado de conta real aparece aqui.
function secaoProspeccao(p) {
  if (!p) return '';
  const faltam = [];
  if (process.env.OUTBOUND_ATIVO !== 'true') faltam.push('OUTBOUND_ATIVO=true');
  if (!process.env.OUTBOUND_REMETENTE) faltam.push('OUTBOUND_REMETENTE');
  if (!(parseInt(process.env.OUTBOUND_AUTO_LOTE, 10) > 0)) faltam.push(`OUTBOUND_AUTO_LOTE=${LOTE_PADRAO_SUGERIDO}`);
  const c = p.contas, m = p.mensagens, v = p.conversoes, meta = EXPERIMENTO.metaSemana1;
  const base = !c.total ? baseSiac() : null;
  const amostra = { empresa: 'Construtora Exemplo', validade: '2027-03-31', km: 161, uf: 'RS', segmento: 'a' };
  const previa = SEQ_OUTBOUND.A.map(([k, dia]) => `<details><summary>Dia ${dia}: ${esc(MODELOS[k].assunto(amostra))}</summary><div class="card">${MODELOS[k].html('previa', amostra)}</div></details>`).join('');
  return `<h2>Prospecção: ${esc(OFERTA.nome)}</h2>
<p class="sub">${esc(OFERTA.publico)}. ${esc(OFERTA.canal)}.</p>
<div class="card"><b>${faltam.length ? 'Desligada' : 'Ligada'}</b> · ${faltam.length ? 'falta no Railway: ' + faltam.map(esc).join(', ') : `lote de ${n(process.env.OUTBOUND_AUTO_LOTE)} construtoras por dia útil`}<br><b>Decisão do experimento:</b> ${esc(p.veredito.texto)}${base ? `<br><b>Base:</b> ${n(base.total)} construtoras no cadastro do SiAC a até 300 km, ${n(base.vencem12m)} com certificado vencendo em até 12 meses. A base entra no banco, com os e-mails públicos do SiAC, quando a prospecção for ligada.` : ''}</div>
<div class="tab"><table><thead><tr><th>Construtoras na base</th><th>Com e-mail</th><th>Na fila</th><th>Iniciadas</th><th>E-mails enviados</th><th>Erros</th><th>Clicaram</th><th>Saíram</th><th>Pedidos</th><th>Vendas</th><th>Receita líquida</th></tr></thead>
<tbody><tr><td>${n(c.total)}</td><td>${n(c.com_email)}</td><td>${n(c.na_fila)}</td><td>${n(c.iniciadas)}</td><td>${n(m.enviados)}</td><td>${n(m.erros)}</td><td>${n(m.contasClicaram)}</td><td>${n(c.sairam)}</td><td>${n(v.checkouts)}</td><td>${n(v.vendas)}</td><td>${brl(v.receita)}</td></tr></tbody></table></div>
<details><summary>Hipótese, meta e critérios</summary><div class="card"><p>${esc(EXPERIMENTO.hipotese)}</p><p><b>Ação:</b> ${esc(EXPERIMENTO.acao)}</p><p><b>Meta da 1ª semana:</b> ${n(meta.contasIniciadas)} construtoras iniciadas, ${n(meta.contasQueClicaram)} que clicaram ou ${n(meta.checkouts)} pedido. <b>Indicador:</b> ${esc(EXPERIMENTO.indicador)}</p><ul>${EXPERIMENTO.criterios.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></details>
<details><summary>Os e-mails (prévia com empresa fictícia)</summary>${previa}</details>
<details><summary>Quando a construtora responder</summary><div class="card"><ol>${ROTEIRO_RESPOSTA.map(x => `<li>${esc(x)}</li>`).join('')}</ol><div class="tab"><table><tbody>${RESPOSTAS.map(([o, r]) => `<tr><td><b>${esc(o)}</b></td><td>${esc(r)}</td></tr>`).join('')}</tbody></table></div></div></details>`;
}

// Cliques no WhatsApp por variação do título da home. Mostra todas as variações,
// mesmo as que ainda não têm dado, para o dono ver o que está no ar.
export function secaoTitulos(linhas = [], ativo = tituloAbAtivo()) {
  if (!ativo && !linhas.length) return '';
  const porVar = new Map(linhas.map((l) => [l.var, l]));
  const corpo = TITULOS_HOME.map((t) => {
    const l = porVar.get(t.id) || { vistas: 0, cliques: 0 };
    const taxa = l.vistas ? (100 * l.cliques / l.vistas).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—';
    return `<tr><td>${esc(t.id)}${t.id === 'v0' ? ' (atual)' : ''}</td><td>${esc(t.texto)}</td><td>${n(l.vistas)}</td><td>${n(l.cliques)}</td><td>${taxa}</td></tr>`;
  }).join('');
  return `<h2>Título da home: teste A/B</h2>
<p class="sub">${ativo ? 'Ligado (TITULO_AB=true): cada carregamento da home sorteia um título.' : 'Desligado: a home mostra o título atual. Os números abaixo são do período em que esteve ligado.'} Clique no WhatsApp só é contado de quem aceitou a medição no aviso de cookies, igual para todas as variações.</p>
<div class="tab"><table><thead><tr><th>Variação</th><th>Título</th><th>Home vista</th><th>Clicaram no WhatsApp</th><th>Taxa</th></tr></thead><tbody>${corpo}</tbody></table></div>`;
}

// Depoimentos de aluno: nada vai à página do curso sem passar por aqui.
export function secaoDepoimentos(lista = []) {
  const pend = lista.filter((d) => d.status === 'pendente');
  const pub = lista.filter((d) => d.status === 'aprovado');
  const cartao = (d, botoes) => `<div class="card"><b>${esc(d.nome_exibicao)}</b> <span>· ${esc(d.curso)}${d.criado_em ? ' · ' + new Date(d.criado_em).toLocaleDateString('pt-BR') : ''}</span>
<p>${esc(d.texto)}</p>
<form method="post" action="/admin/crescimento/depoimento"><input type="hidden" name="id" value="${esc(d.id)}">${botoes}</form></div>`;
  return `<h2>Depoimentos de alunos (${pend.length} para aprovar)</h2>
<p class="sub">Escritos por alunos certificados, com autorização de publicação. Só os aprovados aparecem na página do curso.</p>
${pend.length ? pend.map((d) => cartao(d, '<button class="ok" name="acao" value="aprovar">Publicar</button> <button class="nao" name="acao" value="rejeitar">Não publicar</button>')).join('') : '<div class="vazio">Nenhum esperando.</div>'}
${pub.length ? `<details><summary>Publicados (${pub.length})</summary>${pub.map((d) => cartao(d, '<button class="nao" name="acao" value="rejeitar">Tirar do ar</button>')).join('')}</details>` : ''}`;
}

export function htmlPainel(d) {
  const abertas = d.tarefas.filter(t => t.status === 'aberta');
  const fechadas = d.tarefas.filter(t => t.status !== 'aberta');
  const totConv = d.conv.reduce((s, c) => ({ checkouts: s.checkouts + c.checkouts, vendas: s.vendas + c.vendas, receita: s.receita + c.receita }), { checkouts: 0, vendas: 0, receita: 0 });
  const f = d.filas || {};
  const fila = (rot, qtd, link) => `<tr><td>${esc(rot)}</td><td>${n(qtd)}</td><td>${qtd ? `<a href="${link}">Agir no app</a>` : '—'}</td></tr>`;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Crescimento · Anders Tech</title>
<style>body{font-family:system-ui,sans-serif;margin:0;background:#f5f5f4;color:#1c1917}main{max-width:1100px;margin:0 auto;padding:16px}
.card{background:#fff;border:1px solid #e7e5e4;border-radius:12px;padding:12px 14px;margin:8px 0}.card p{margin:6px 0 10px;color:#44403c;line-height:1.5}
.tab{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #f0efed}
.sub{color:#78716c}${CSS_FUNIL}.vazio{padding:12px;border:1px dashed #d6d3d1;border-radius:10px;color:#78716c}button{cursor:pointer;padding:5px 10px}</style>
</head><body><main>
<h1>Crescimento · Anders Tech</h1><p class="sub">Últimos ${d.dias} dias. Ações ficam no app; aqui só o que depende de você.</p>

<h2>Decisões e tarefas (${abertas.length} abertas)</h2>
${abertas.length ? abertas.map(cartaoTarefa).join('') : '<div class="vazio">Nada pendente.</div>'}
${fechadas.length ? `<details><summary>Concluídas (${fechadas.length})</summary><div class="tab"><table><tbody>${fechadas.map(t => `<tr><td>${esc(t.titulo)}</td><td>${ROTULO[t.status] || esc(t.status)}</td><td>${t.mudou_em ? new Date(t.mudou_em).toLocaleDateString('pt-BR') : ''}</td><td><form method="post" action="/admin/crescimento/tarefa"><input type="hidden" name="chave" value="${esc(t.chave)}"><button name="status" value="aberta">Reabrir</button></form></td></tr>`).join('')}</tbody></table></div></details>` : ''}

<h2>Funil (${d.dias} dias)</h2>
<div class="tab"><table><thead><tr><th>Visitas (sessões)</th><th>Usaram ferramenta grátis</th><th>Clicaram no WhatsApp</th><th>Leads</th><th>Checkouts</th><th>Pagamentos</th><th>Receita</th></tr></thead>
<tbody><tr><td>${n(d.visitas.sessoes)}</td><td>${n(d.visitas.iscas)}</td><td>${n(d.visitas.whatsapp)}</td><td>${n(d.leads.leads)}</td><td>${n(totConv.checkouts)}</td><td>${n(totConv.vendas)}</td><td>${brl(totConv.receita)}</td></tr></tbody></table></div>
<p class="sub">Visitas contam sessões abertas no site, com ou sem aceite do aviso de cookies: desde 05/12/2026 o page_view sai sem cookie e sem dado pessoal (regra 7). Robôs, alunos e clientes logados e o navegador do dono ficam fora.</p>
${d.funil ? htmlFunil(d.funil, { linkJanela: '/admin/growth' }) : ''}
${d.conv.length ? `<div class="tab"><table><thead><tr><th>Canal</th><th>Leads</th><th>Checkouts</th><th>Pagamentos</th><th>Receita</th></tr></thead><tbody>${d.conv.map(c => `<tr><td>${esc(c.canal)}</td><td>${n(c.leads)}</td><td>${n(c.checkouts)}</td><td>${n(c.vendas)}</td><td>${brl(c.receita)}</td></tr>`).join('')}</tbody></table></div>` : ''}
${d.porOrigem.length ? `<h3>Visitas por origem (utm_source)</h3><div class="tab"><table><tbody>${d.porOrigem.map(o => `<tr><td>${esc(o.origem)}</td><td>${n(o.sessoes)}</td></tr>`).join('')}</tbody></table></div>` : ''}

<h2>Filas</h2>
<div class="tab"><table><thead><tr><th>Fila</th><th>Itens</th><th></th></tr></thead><tbody>
${fila('Leads novos sem resposta (contatar agora)', f.leads, '/admin')}
${fila('Vendas de consultoria pagas (30 dias): emitir NF', f.consultoria, '/admin')}
${fila('Vendas de curso EAD pagas (30 dias)', f.ead, '/admin')}
${fila('Páginas em revisão (aprovar antes de publicar)', f.revisao, '/admin/organico')}
${fila('Fila de SEO (títulos, reforço, atualização)', f.seo, '/admin/organico')}
</tbody></table></div>

${secaoTitulos(d.titulos || [])}

${secaoDepoimentos(d.depoimentos || [])}

${secaoProspeccao(d.prospeccao)}

${secaoSequencias(d.sequencias)}

<h2>SEO: buscas na posição 4–20 (28 dias)</h2>
${d.seo.length ? `<div class="tab"><table><thead><tr><th>Busca</th><th>Página</th><th>Impressões</th><th>Cliques</th><th>Posição</th></tr></thead><tbody>${d.seo.map(s => `<tr><td>${esc(s.consulta)}</td><td>${esc(String(s.pagina).replace(/^https?:\/\/[^/]+/, ''))}</td><td>${n(s.impressoes)}</td><td>${n(s.cliques)}</td><td>${s.posicao}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vazio">Sem dados do Search Console ainda.</div>'}

<h2>Mudanças recentes</h2>
${d.mudancas.length ? `<div class="tab"><table><tbody>${d.mudancas.map(m => `<tr><td>${new Date(m.ts).toLocaleDateString('pt-BR')}</td><td>${esc(m.tipo)}</td><td>${esc(m.texto)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vazio">Nenhuma registrada.</div>'}
</main></body></html>`;
}
