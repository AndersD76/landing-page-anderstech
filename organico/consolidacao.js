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

export const CONSOLIDADAS = new Map(Object.entries({
  'guia/iso-9001-2026-mudancas-preco': 'guia/quanto-custa-iso-9001-2026',
  'guia/quanto-custa-iso-9001-2015-para-2026': 'guia/quanto-custa-iso-9001-2026',
  'guia/iso-9001-2026-preco': 'guia/quanto-custa-iso-9001-2026',
  'guia/quanto-custa-iso-9001-2026-mudancas': 'guia/quanto-custa-iso-9001-2026',
  'guia/quanto-custa-nova-iso-9001': 'guia/quanto-custa-iso-9001-2026',
  'guia/auditoria-de-transicao-iso-9001-preco': 'guia/quanto-custa-iso-9001-2026',
  'guia/iso-9001-2015-para-2026-preco': 'guia/quanto-custa-iso-9001-2026',
  'guia/nova-iso-9001-preco': 'guia/quanto-custa-iso-9001-2026',
  'guia/transicao-iso-9001-preco': 'guia/quanto-custa-iso-9001-2026',
  'guia/quanto-custa-auditoria-de-transicao-iso-9001': 'guia/quanto-custa-iso-9001-2026',
}));

export function destinoConsolidado(slug) {
  return CONSOLIDADAS.get(slug) || null;
}

// Tira da carga as páginas consolidadas: não publicam, não entram no sitemap nem
// viram vizinhas no motor de links.
export function semConsolidadas(paginas) {
  return paginas.filter(p => !CONSOLIDADAS.has(p.slug));
}
