// ── Sitemap dinâmico ──
// Substitui o sitemap.xml estático: as URLs do glossário vêm de glossario/terms.js,
// então novos termos entram no sitemap automaticamente. Servido em /sitemap.xml (server.js).

import { TERMOS } from './glossario/terms.js';

const SITE = 'https://anderstech.net';
const GLOSSARIO_LASTMOD = '2026-07-12'; // atualizar quando termos forem revisados/adicionados

// [path, lastmod, changefreq, priority]
const CORE_URLS = [
  ['/', '2026-08-25', 'weekly', '1.0'],

  // Blog
  ['/blog', '2026-06-06', 'weekly', '0.8'],
  // 13/12/2026: o post voltou a ser canônico de si mesmo (o Google já o tratava
  // assim e é a URL com mais impressões de "quanto custa ISO 9001").
  ['/blog/quanto-custa-certificacao-iso-9001', '2026-12-13', 'monthly', '0.9'],
  ['/blog/pbqp-h-o-que-e-para-que-serve', '2026-06-06', 'monthly', '0.8'],
  ['/blog/iso-9001-vale-a-pena-para-metalurgica', '2026-06-06', 'monthly', '0.8'],
  ['/blog/como-reduzir-retrabalho-na-producao', '2026-06-06', 'monthly', '0.8'],
  ['/blog/o-que-e-iso-9001', '2026-11-18', 'monthly', '0.9'],
  ['/blog/como-conseguir-certificacao-iso-9001', '2026-06-08', 'monthly', '0.9'],
  ['/blog/iso-9001-para-industrias', '2026-06-08', 'monthly', '0.8'],
  ['/blog/erros-certificacao-iso-9001', '2026-06-08', 'monthly', '0.8'],
  ['/blog/auditoria-interna-iso-9001-passo-a-passo', '2026-12-13', 'monthly', '0.8'],
  ['/blog/analise-critica-pela-direcao-iso-9001', '2026-12-13', 'monthly', '0.8'],
  ['/blog/indicadores-de-desempenho-iso-9001', '2026-12-13', 'monthly', '0.8'],

  // SEO Regional
  ['/consultoria-iso-9001-passo-fundo', '2026-07-12', 'monthly', '0.9'],
  ['/consultoria-iso-9001-erechim', '2026-07-12', 'monthly', '0.9'],
  ['/consultoria-iso-9001-caxias-do-sul', '2026-07-12', 'monthly', '0.8'],
  ['/consultoria-iso-9001-porto-alegre', '2026-07-12', 'monthly', '0.8'],
  ['/consultoria-iso-9001-bento-goncalves', '2026-07-12', 'monthly', '0.8'],
  ['/consultoria-iso-9001-carazinho', '2026-07-12', 'monthly', '0.9'],
  ['/consultoria-iso-9001-marau', '2026-07-12', 'monthly', '0.9'],

  // Onda ISO 9001:2026 (publicada em 16/09/2026): pilar + isca
  ['/iso-9001-2026', '2026-11-18', 'weekly', '1.0'],
  ['/transicao-iso-9001-2026', '2026-11-18', 'monthly', '0.9'],

  // Serviços
  ['/iso-9001', '2026-11-18', 'monthly', '0.9'],
  ['/pbqp-h', '2026-08-25', 'monthly', '0.9'],
  ['/servicos', '2026-08-29', 'monthly', '0.9'],
  // /sebraetec virou /unio: o Sebraetec deixou de existir com esse nome, a
  // plataforma se chama Unio. A rota antiga responde 301 (server.js) e por
  // isso NAO entra aqui — sitemap so lista URL canonica.
  ['/unio', '2026-08-29', 'monthly', '0.8'],

  // SEO Setorial
  ['/iso-9001-metalurgica', '2026-06-06', 'monthly', '0.8'],
  ['/iso-9001-cooperativa-agricola', '2026-06-06', 'monthly', '0.8'],
  ['/iso-9001-construtora', '2026-06-06', 'monthly', '0.8'],
  ['/pbqp-h-construtora-residencial', '2026-06-06', 'monthly', '0.8'],
  ['/pbqp-h-construtora-grande-porte', '2026-06-06', 'monthly', '0.8'],

  // Decisão / custo (BOFU)
  ['/iso-9001-vale-a-pena', '2026-06-06', 'monthly', '0.7'],
  ['/quanto-custa-certificacao-iso', '2026-07-12', 'monthly', '0.9'],
  ['/contratar', '2026-11-18', 'monthly', '0.9'],
  ['/precos', '2026-12-13', 'monthly', '0.9'],
  ['/quanto-custa-auditoria-interna', '2026-07-12', 'monthly', '0.8'],
  ['/quanto-custa-pbqp-h', '2026-07-12', 'monthly', '0.8'],
  ['/quanto-tempo-implantar-iso-9001', '2026-06-06', 'monthly', '0.7'],
  ['/diferenca-iso-9001-vs-bpm', '2026-06-06', 'monthly', '0.7'],

  // Comparativos (13/12/2026): só informação verificável, sem citar concorrente
  ['/curso-iso-9001-ou-consultoria', '2026-12-13', 'monthly', '0.8'],
  ['/fazer-iso-9001-sozinho-ou-com-consultoria', '2026-12-13', 'monthly', '0.8'],
  ['/auditoria-interna-propria-ou-terceirizada', '2026-12-13', 'monthly', '0.8'],

  // Ferramentas
  ['/calculadora-roi-certificacao', '2026-07-12', 'monthly', '0.7'],
  ['/checklist-iso-9001', '2026-06-06', 'monthly', '0.7'],

  // Cursos EAD. 08/12/2026: as páginas dos cursos ganharam título de busca,
  // certificado, avaliação e FAQ do curso (ead/render.js) e links das páginas
  // de serviço e de cidade (ead/catalogo.js).
  ['/ead/cursos', '2026-12-08', 'weekly', '0.9'],
  ['/ead/curso/iso-9001-2015-interpretacao', '2026-12-08', 'monthly', '0.9'],
  ['/ead/curso/auditor-interno-iso-9001', '2026-12-08', 'monthly', '0.9'],
  ['/ead/curso/gestao-processos-indicadores', '2026-12-08', 'monthly', '0.9'],
  ['/ead/curso/5s-pratica-industrial', '2026-12-08', 'monthly', '0.9'],

  // O índice do glossário fica só na parte "glossario" (GLOSSARIO_INDICE): estava
  // aqui também e saía duas vezes no índice do sitemap.

  // Termos de uso e política de privacidade NÃO entram: as duas páginas têm
  // `noindex`, e oferecê-las no sitemap era mandar o Google indexar o que a
  // página proíbe. O Search Console acusava "Excluída pela tag noindex".
  // test/urls.test.js barra qualquer URL do sitemap com noindex.
];

// As URLs do PBQP-H vêm dos MESMOS dados que renderizam as páginas, nunca de
// lista à mão: município abaixo do gate não é oferecido ao Google, e some do
// sitemap sozinho quando a carga seguinte o derrubar.
const GLOSSARIO_INDICE = ['/glossario', GLOSSARIO_LASTMOD, 'weekly', '0.8'];

export function buildSitemap(casesUrls, pbqphUrls) {
  const urls = [
    ...CORE_URLS,
    GLOSSARIO_INDICE,
    ...TERMOS.map(t => [`/glossario/${t.slug}`, GLOSSARIO_LASTMOD, 'monthly', '0.6']),
    ...(pbqphUrls || []),
    ...(casesUrls || []),
  ];
  const body = urls
    .map(([loc, lastmod, changefreq, priority]) =>
      `  <url><loc>${SITE}${loc}</loc><lastmod>${lastmod}</lastmod><changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

// ── Sitemap em índice, uma parte por tipo de página ──
// /sitemap.xml lista as partes com o lastmod mais recente de cada uma; cada
// parte é um urlset. `motorUrls` traz [path, lastmod, freq, prio, tipo].
export function partesSitemap(casesUrls, pbqphUrls, motorUrls = []) {
  const partes = {
    principal: CORE_URLS,
    glossario: [GLOSSARIO_INDICE, ...TERMOS.map(t => [`/glossario/${t.slug}`, GLOSSARIO_LASTMOD, 'monthly', '0.6'])],
    pbqph: pbqphUrls || [],
    cases: casesUrls || [],
  };
  for (const u of motorUrls) {
    const tipo = u[4] ? 'motor-' + u[4] : 'motor-hubs';
    (partes[tipo] = partes[tipo] || []).push(u.slice(0, 4));
  }
  for (const k of Object.keys(partes)) if (!partes[k].length) delete partes[k];
  return partes;
}

export function xmlUrlset(urls) {
  const body = urls.map(([loc, lastmod, changefreq, priority]) =>
    `  <url><loc>${SITE}${loc}</loc><lastmod>${lastmod}</lastmod><changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export function xmlIndice(partes) {
  const itens = Object.entries(partes).map(([nome, urls]) => {
    const lastmod = urls.map(u => u[1]).sort().pop();
    return `  <sitemap><loc>${SITE}/sitemaps/${nome}.xml</loc><lastmod>${lastmod}</lastmod></sitemap>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${itens}\n</sitemapindex>\n`;
}

export function sitemapUrlCount() {
  return CORE_URLS.length + 1 + TERMOS.length;
}
