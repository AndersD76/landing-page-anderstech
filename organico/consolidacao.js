// Páginas do motor consolidadas em outra (canibalização).
//
// 01/12/2026: o Search Console mostrou 11 páginas /guia/* que eram variações da mesma
// busca ("quanto custa / preço da ISO 9001 2026 / transição"). Elas dividiam as
// impressões entre si, nenhuma passava da posição 7, e página quase igual em série é o
// que o Google trata como conteúdo repetido em escala. Fica a que melhor ranqueava; as
// outras respondem 301 para ela, saem do sitemap e do motor de links e ficam
// "arquivada" no banco (o painel /admin/organico mostra o estado real).
//
// Para desfazer: tirar a linha daqui e publicar a página de novo pelo painel.

// 13/12/2026: o destino era 'guia/quanto-custa-iso-9001-2026', que não chegou a ser
// publicada (ficou em revisão no banco) e respondia 404: as 10 variações faziam 301
// para uma página inexistente. Ela também passa a redirecionar. O destino é o post
// /blog/quanto-custa-certificacao-iso-9001: página estática (nunca some do banco) e
// a URL que o Google escolheu para "quanto custa ISO 9001" (GSC, 13/09 a 12/12/2026:
// cerca de 150 impressões, posição 9 a 13). Dado e decisão em growth/keywords.md.
export const DESTINO_PRECO = 'blog/quanto-custa-certificacao-iso-9001';

export const CONSOLIDADAS = new Map(Object.entries({
  'guia/quanto-custa-iso-9001-2026': DESTINO_PRECO,
  'guia/iso-9001-2026-mudancas-preco': DESTINO_PRECO,
  'guia/quanto-custa-iso-9001-2015-para-2026': DESTINO_PRECO,
  'guia/iso-9001-2026-preco': DESTINO_PRECO,
  'guia/quanto-custa-iso-9001-2026-mudancas': DESTINO_PRECO,
  'guia/quanto-custa-nova-iso-9001': DESTINO_PRECO,
  'guia/auditoria-de-transicao-iso-9001-preco': DESTINO_PRECO,
  'guia/iso-9001-2015-para-2026-preco': DESTINO_PRECO,
  'guia/nova-iso-9001-preco': DESTINO_PRECO,
  'guia/transicao-iso-9001-preco': DESTINO_PRECO,
  'guia/quanto-custa-auditoria-de-transicao-iso-9001': DESTINO_PRECO,
}));

export function destinoConsolidado(slug) {
  return CONSOLIDADAS.get(slug) || null;
}

// Tira da carga as páginas consolidadas: não publicam, não entram no sitemap nem
// viram vizinhas no motor de links.
export function semConsolidadas(paginas) {
  return paginas.filter(p => !CONSOLIDADAS.has(p.slug));
}
