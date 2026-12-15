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

test('aula grátis: começo da aula, porta para a conta, botão de compra, garantia e canonical', () => {
  const css = cssDaAula(readFileSync(new URL('../ead/pages/player.html', import.meta.url), 'utf8'));
  assert.match(css, /\.lesson-body \.kpi-grid/);
  assert.match(css, /^:root\{/);
  const conteudo = '<h2>O que é a ISO 9001</h2><p>Introdução real da aula, longa o bastante para não puxar a seção seguinte junto. '
    + 'x'.repeat(320) + '</p><h3>Os 7 princípios</h3><p>Parte que só abre com a conta.</p><h3>Estrutura de alto nível</h3><p>Mais.</p>';
  const h = renderAulaGratis(curso, { titulo: 'O que é a ISO 9001', duracao: '30 min', conteudo }, 12, css);
  assert.match(h, /Introdução real da aula/);
  assert.doesNotMatch(h, /Parte que só abre com a conta/, 'a página pública não entrega a aula inteira');
  assert.match(h, /<li>Os 7 princípios<\/li>/);
  assert.match(h, /href="\/ead\/curso\/auditor-interno\/comecar"/);
  assert.match(h, /\/ead\/login\?redirect=%2Fead%2Fplayer%2Fauditor-interno/);
  assert.match(h, /href="\/ead\/checkout\/auditor-interno"/);
  assert.match(h, /link rel="canonical" href="https:\/\/anderstech\.net\/ead\/curso\/auditor-interno\/aula-gratis"/);
  assert.match(h, /Mais 11 aulas/);
  assert.ok(h.includes(TEXTO_GARANTIA.replace(/"/g, '&quot;')));
  assert.match(h, /id="shared-nav"/);
  assert.doesNotMatch(h, /sem cadastro/i);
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

test('a página do curso no navegador não redesenha o HTML do servidor', () => {
  // O JS de curso-detail.html refazia o conteúdo por cima do HTML do servidor e já
  // apagou o botão da aula grátis e a FAQ uma vez (01/12/2026). Desde 08/12/2026
  // o servidor manda a página pronta e o script só liga o acordeão e o banner.
  const h = readFileSync(new URL('../ead/pages/curso-detail.html', import.meta.url), 'utf8');
  assert.doesNotMatch(h, /getElementById\('courseContent'\)\.innerHTML\s*=/);
  assert.match(h, /data-accordion/);
});

test('página do curso: aula grátis com a conta, fatos do banco e quem já comprou vai direto ao curso', () => {
  const c = { ...curso, publico: 'Quem vai auditar', prerequisito: 'Nenhum' };
  const mods = [{ titulo: 'M1', descricao: 'Base', aulas: [{ titulo: 'A1', duracao: '20 min', entregavel_titulo: 'Checklist' }, { titulo: 'A2' }] }];
  const h = renderDetalhe(c, mods, false);
  assert.match(h, /href="\/ead\/curso\/auditor-interno\/comecar"/);
  assert.match(h, /id="aula-gratis"/);
  assert.match(h, /Grátis com a conta/);
  assert.equal((h.match(/Grátis com a conta/g) || []).length, 1, 'só a 1ª aula é grátis');
  assert.match(h, /Carga horária<\/b><span>16h/);
  assert.match(h, /aprovação com 70%/);
  assert.match(h, /Quem vai auditar/);
  assert.match(h, /Quanto tempo dura o curso\?/);
  const dentro = renderDetalhe(c, mods, false, { matriculado: true });
  assert.match(dentro, /href="\/ead\/player\/auditor-interno" class="btn-enrolled"/);
  assert.doesNotMatch(dentro, /id="aula-gratis"/);
  assert.doesNotMatch(dentro, /href="\/ead\/checkout\//);
});

test('oferta antes do reembolso: troca só dentro da garantia, uma vez, por curso de mesmo preço', async () => {
  const { podeTrocar, opcoesDeTroca } = await import('../ead/garantia.js');
  assert.equal(podeTrocar(pago(2)).ok, true);
  assert.equal(podeTrocar(pago(8)).ok, false, 'fora dos 7 dias');
  assert.match(podeTrocar({ ...pago(2), trocado_em: new Date().toISOString() }).motivo, /já foi trocado/);
  assert.match(podeTrocar(pago(2), { certificado: true }).motivo, /certificado/);
  const cursos = [
    { id: 1, slug: 'a', titulo: 'A', preco: '197.00', ativo: true },
    { id: 2, slug: 'b', titulo: 'B', preco: '197.00', ativo: true },
    { id: 3, slug: 'c', titulo: 'C', preco: '297.00', ativo: true },
    { id: 4, slug: 'd', titulo: 'D', preco: '197.00', ativo: false },
    { id: 5, slug: 'e', titulo: 'E', preco: '197', ativo: true },
  ];
  assert.deepEqual(opcoesDeTroca(cursos[0], cursos, [5]).map(c => c.slug), ['b'], 'mesmo preço, ativo, que o aluno não tem');
  assert.deepEqual(opcoesDeTroca({ id: 9, preco: 0 }, cursos), [], 'curso grátis não tem troca');
});

test('Meus cursos: reembolso continua a um clique depois da oferta, com WhatsApp e troca', () => {
  const html = readFileSync(new URL('../ead/pages/meus-cursos.html', import.meta.url), 'utf8');
  assert.match(html, /id="reembolsoModal"/);
  assert.match(html, /data-confirmar-reembolso/, 'botão de confirmar o reembolso na mesma tela da oferta');
  assert.match(html, /\/troca'/);
  assert.doesNotMatch(html, /confirm\(/, 'o confirm() nativo saiu para dar lugar à tela com as opções');
});
