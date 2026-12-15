// ── Caminho de compra no orgânico: preço + leitura relacionada (13/12/2026) ──
// A auditoria de 13/12/2026 contou 0 links para /contratar nos 7 posts, nas 5
// landings por segmento, nas 7 páginas locais, nas 83 do glossário e nas 134 do
// PBQP-H por município. Quem chegava pelo Google lia e saía sem ver preço. Este
// bloco entra no fim do conteúdo (inject.js) com:
//   - um LINK DE TEXTO para /contratar?servico=<slug> (o WhatsApp continua sendo o
//     único botão: CLAUDE.md §1, um CTA dominante por página);
//   - 2 ou 3 posts do mesmo assunto, para a leitura continuar dentro do site.
// Sem data-cta: o cta_view mede o botão do WhatsApp e não pode ganhar ruído.

import { SERVICOS, VALOR_HORA, DISTANCIA_MAXIMA } from '../consultoria/preco.js';

// Posts publicados, com o assunto de cada um. Post novo entra aqui e no sitemap.
export const POSTS = [
  { slug: 'quanto-custa-certificacao-iso-9001', titulo: 'Quanto custa a certificação ISO 9001?', assuntos: ['custo', 'iso-9001'] },
  { slug: 'como-conseguir-certificacao-iso-9001', titulo: 'Como conseguir a certificação ISO 9001', assuntos: ['iso-9001'] },
  { slug: 'o-que-e-iso-9001', titulo: 'O que é ISO 9001 e por que sua empresa precisa', assuntos: ['iso-9001'] },
  { slug: 'erros-certificacao-iso-9001', titulo: '5 erros que impedem a certificação ISO 9001', assuntos: ['iso-9001', 'auditoria'] },
  { slug: 'iso-9001-para-industrias', titulo: 'ISO 9001 para indústrias: benefícios e passo a passo', assuntos: ['iso-9001'] },
  { slug: 'iso-9001-vale-a-pena-para-metalurgica', titulo: 'ISO 9001 vale a pena para metalúrgica?', assuntos: ['iso-9001', 'metalurgica'] },
  { slug: 'auditoria-interna-iso-9001-passo-a-passo', titulo: 'Auditoria interna da ISO 9001: passo a passo', assuntos: ['auditoria', 'pbqp-h', 'iso-9001'] },
  { slug: 'analise-critica-pela-direcao-iso-9001', titulo: 'Análise crítica pela direção na ISO 9001', assuntos: ['iso-9001', 'iso-9001-2026'] },
  { slug: 'indicadores-de-desempenho-iso-9001', titulo: 'Indicadores de desempenho na ISO 9001', assuntos: ['processos', 'iso-9001'] },
  { slug: 'pbqp-h-o-que-e-para-que-serve', titulo: 'PBQP-H: o que é e para que serve?', assuntos: ['pbqp-h'] },
  { slug: 'como-reduzir-retrabalho-na-producao', titulo: 'Como reduzir retrabalho na produção', assuntos: ['processos'] },
];

// Rota → serviço de /contratar e assunto dos posts. Primeira que casa vence.
const ROTAS = [
  [/^\/iso-9001-metalurgica$/, 'iso-9001', 'metalurgica'],
  [/^\/(iso-9001-construtora|iso-9001-cooperativa-agricola|iso-9001-vale-a-pena|quanto-tempo-implantar-iso-9001)$/, 'iso-9001', 'iso-9001'],
  [/^\/consultoria-iso-9001-[a-z-]+$/, 'iso-9001', 'iso-9001'],
  [/^\/(pbqp-h-construtora-residencial|pbqp-h-construtora-grande-porte|quanto-custa-pbqp-h)$/, 'pbqp-h', 'pbqp-h'],
  [/^\/pbqp-h\/(construtoras|certificadoras)(\/[a-z0-9-]+)*$/, 'pbqp-h', 'pbqp-h'],
  [/^\/(quanto-custa-auditoria-interna|auditoria-interna-propria-ou-terceirizada)$/, 'auditoria-interna', 'auditoria'],
  [/^\/quanto-custa-certificacao-iso$/, 'iso-9001', 'custo'],
  [/^\/(curso-iso-9001-ou-consultoria|fazer-iso-9001-sozinho-ou-com-consultoria)$/, 'iso-9001', 'iso-9001'],
  [/^\/diferenca-iso-9001-vs-bpm$/, 'mapeamento-processos', 'processos'],
  [/^\/glossario(\/[a-z0-9-]+)?$/, 'iso-9001', 'iso-9001'],
];

/** Serviço e assunto da rota, ou null se a página não recebe o bloco. */
export function relacionadosDaRota(urlPath) {
  if (!urlPath) return null;
  const blog = /^\/blog\/([a-z0-9-]+)$/.exec(urlPath);
  if (blog) {
    const p = POSTS.find(x => x.slug === blog[1]);
    if (!p) return null;
    const a = p.assuntos[0];
    const servico = a === 'pbqp-h' ? 'pbqp-h' : a === 'auditoria' ? 'auditoria-interna' : a === 'processos' ? 'mapeamento-processos' : 'iso-9001';
    return { servico, assunto: a, proprio: p.slug };
  }
  for (const [re, servico, assunto] of ROTAS) if (re.test(urlPath)) return { servico, assunto, proprio: null };
  return null;
}

/** Até `n` posts do assunto que a página ainda não linka (depois completa com ISO 9001). */
export function postsRelacionados(assunto, { excluir = null, html = '', n = 3 } = {}) {
  const jaLinkados = (p) => html.includes(`href="/blog/${p.slug}"`);
  const candidatos = [
    ...POSTS.filter(p => p.assuntos.includes(assunto)),
    ...POSTS.filter(p => p.assuntos.includes('iso-9001')),
  ];
  const vistos = new Set();
  const saida = [];
  for (const p of candidatos) {
    if (saida.length >= n) break;
    if (p.slug === excluir || vistos.has(p.slug) || jaLinkados(p)) continue;
    vistos.add(p.slug);
    saida.push(p);
  }
  return saida;
}

const esc = (t) => String(t == null ? '' : t)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Bloco "Próximo passo" no fim do conteúdo. Idempotente: não repete o link de preço
 * que a página já tem, não lista post que ela já linka e não entra duas vezes.
 */
export function blocoPrecoERelacionados(urlPath, html = '') {
  if (/data-bloco="preco-relacionados"/.test(html)) return '';
  const r = relacionadosDaRota(urlPath);
  if (!r) return '';
  const s = SERVICOS.find(x => x.slug === r.servico);
  if (!s) return '';
  const linkPreco = `/contratar?servico=${s.slug}`;
  const temPreco = html.includes(`href="${linkPreco}"`);
  const posts = postsRelacionados(r.assunto, { excluir: r.proprio, html });
  if (temPreco && !posts.length) return '';
  const preco = temPreco ? '' : `<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#16233f">Quer saber quanto custa para a sua empresa? `
    + `<a href="${linkPreco}" style="color:#0b1730;font-weight:700;text-decoration:underline">Calcule o preço: ${esc(s.nome)}</a>. `
    + `O valor sai na hora, a partir de R$ ${VALOR_HORA} por hora, conforme o porte e a distância (atendimento presencial a até ${DISTANCIA_MAXIMA} km de Passo Fundo).</p>`;
  const lista = posts.length
    ? '<p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#46577a;text-transform:uppercase;letter-spacing:.06em">Leia também</p>'
      + '<ul style="margin:0;padding-left:20px;display:grid;gap:6px">'
      + posts.map(p => `<li><a href="/blog/${p.slug}" style="color:#0b1730;text-decoration:underline">${esc(p.titulo)}</a></li>`).join('')
      + '</ul>'
    : '';
  return '<section data-bloco="preco-relacionados" aria-labelledby="proximo-passo-tit" style="max-width:880px;margin:0 auto;padding:8px 16px 32px">'
    + '<div style="border-top:1px solid #d9e0ec;padding-top:20px">'
    + '<h2 id="proximo-passo-tit" style="font-size:20px;margin:0 0 10px;color:#0b1730">Próximo passo</h2>'
    + preco + lista + '</div></section>';
}
