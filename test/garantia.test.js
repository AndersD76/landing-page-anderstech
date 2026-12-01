// Garantia de 7 dias e aula grátis do EAD (01/12/2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { podeReembolsar, DIAS_GARANTIA } from '../ead/garantia.js';
import { renderAulaGratis, renderDetalhe, cssDaAula, faqCursoJsonLd, TEXTO_GARANTIA } from '../ead/render.js';

const pago = (dias) => ({ status: 'aprovado', valor: '197.00', asaas_payment_id: 'pay_1', paid_at: new Date(Date.now() - dias * 86400000).toISOString() });

test('reembolso só dentro de 7 dias, de pedido pago e com cobrança no Asaas', () => {
  assert.equal(DIAS_GARANTIA, 7);
  assert.equal(podeReembolsar(pago(1)).ok, true);
  assert.equal(podeReembolsar(pago(6.9)).ok, true);
  const vencida = podeReembolsar(pago(8));
  assert.equal(vencida.ok, false);
  assert.match(vencida.motivo, /garantia de 7 dias terminou/);
  assert.equal(podeReembolsar({ ...pago(1), status: 'pendente' }).ok, false);
  assert.equal(podeReembolsar({ ...pago(1), asaas_payment_id: null }).ok, false, 'cupom de 100% não tem cobrança');
  assert.equal(podeReembolsar({ ...pago(1), valor: '0' }).ok, false);
  assert.equal(podeReembolsar(null).ok, false);
});

const curso = { titulo: 'Auditor Interno ISO 9001', slug: 'auditor-interno', preco: 297, preco_original: 497, carga_horaria: '16h', subtitulo: 's', objetivo: 'o' };

test('aula grátis: conteúdo da 1ª aula, botão de compra, garantia e canonical', () => {
  const css = cssDaAula(readFileSync(new URL('../ead/pages/player.html', import.meta.url), 'utf8'));
  assert.match(css, /\.lesson-body \.kpi-grid/);
  assert.match(css, /^:root\{/);
  const h = renderAulaGratis(curso, { titulo: 'O que é a ISO 9001', duracao: '30 min', conteudo: '<h2>Conteúdo real</h2>' }, 12, css);
  assert.match(h, /<h2>Conteúdo real<\/h2>/);
  assert.match(h, /href="\/ead\/checkout\/auditor-interno"/);
  assert.match(h, /link rel="canonical" href="https:\/\/anderstech\.net\/ead\/curso\/auditor-interno\/aula-gratis"/);
  assert.match(h, /Mais 11 aulas/);
  assert.ok(h.includes(TEXTO_GARANTIA.replace(/"/g, '&quot;')));
  assert.match(h, /id="shared-nav"/);
});

test('página do curso: botão da aula grátis, garantia e perguntas frequentes (fora da promoção)', () => {
  const pagoHtml = renderDetalhe(curso, [{ titulo: 'M1', aulas: [{ titulo: 'A1' }] }], false);
  assert.match(pagoHtml, /\/ead\/curso\/auditor-interno\/aula-gratis/);
  assert.match(pagoHtml, /Perguntas frequentes/);
  assert.match(pagoHtml, /Garantia de 7 dias/);
  const promo = renderDetalhe(curso, [], true);
  assert.doesNotMatch(promo, /Perguntas frequentes/);
  const ld = JSON.parse(faqCursoJsonLd());
  assert.equal(ld['@type'], 'FAQPage');
  assert.ok(ld.mainEntity.length >= 5);
});

test('o redesenho da página do curso no navegador mantém aula grátis, garantia e FAQ', () => {
  // O JS de curso-detail.html refaz o conteúdo por cima do HTML do servidor: já apagou
  // o botão da aula grátis e a FAQ uma vez (01/12/2026).
  const h = readFileSync(new URL('../ead/pages/curso-detail.html', import.meta.url), 'utf8');
  assert.match(h, /\/aula-gratis/);
  assert.match(h, /getElementById\('faqCurso'\)/);
  assert.match(h, /\[data-garantia\]/);
});
