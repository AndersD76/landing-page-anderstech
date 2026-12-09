// Aula grátis com conta de aluno e páginas dos cursos (08/12/2026).
// O fluxo com banco e HTTP está em test/integracao/aula-gratis.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nivelDeAcesso, bloquearAlemDaPrimeira, resumoDoCurso, destinoInterno, duracaoIso } from '../ead/aula-gratis.js';
import { CURSOS, tituloDeBusca, cursosDaRota, blocoCursos } from '../ead/catalogo.js';
import { previaDaAula, schemaCurso, descricaoDeBusca, faqDoCurso, headDoCurso, renderGrade, qtd } from '../ead/render.js';
import { renderizar, MODELOS } from '../growth/mensageria.js';
import { injectShared } from '../inject.js';

const SLUGS = ['iso-9001-2015-interpretacao', 'auditor-interno-iso-9001', 'gestao-processos-indicadores', '5s-pratica-industrial'];
const FORA_DO_PORTFOLIO = /14001|45001|HACCP|\bBPF\b/;

test('acesso: matrícula abre tudo; sem ela, só a 1ª aula de curso ativo', () => {
  assert.equal(nivelDeAcesso({ matriculado: true, ehPrimeira: false, cursoAtivo: false }), 'completo');
  assert.equal(nivelDeAcesso({ matriculado: false, ehPrimeira: true, cursoAtivo: true }), 'aula-gratis');
  assert.equal(nivelDeAcesso({ matriculado: false, ehPrimeira: false, cursoAtivo: true }), null);
  assert.equal(nivelDeAcesso({ matriculado: false, ehPrimeira: true, cursoAtivo: false }), null);
});

test('player da aula grátis: só a 1ª aula aberta, mesmo com módulo vazio antes, sem mexer no original', () => {
  const mods = [{ titulo: 'Vazio', aulas: [] }, { titulo: 'M1', aulas: [{ id: 1, completed: true }, { id: 2, completed: true }] }, { titulo: 'M2', aulas: [{ id: 3 }] }];
  const b = bloquearAlemDaPrimeira(mods);
  assert.deepEqual(b.flatMap(m => m.aulas).map(a => [a.id, a.bloqueada, a.completed]), [[1, false, true], [2, true, false], [3, true, false]]);
  assert.equal(mods[1].aulas[1].bloqueada, undefined, 'o array recebido não muda');
  assert.deepEqual(bloquearAlemDaPrimeira(null), []);
  assert.deepEqual(resumoDoCurso(mods.map(m => ({ ...m, aulas: m.aulas.map((a, i) => ({ ...a, entregavel_titulo: i ? null : 'X' })) }))),
    { total_modulos: 3, total_aulas: 3, modelos: 2 });
});

test('destino depois do login/cadastro: só caminho interno', () => {
  assert.equal(destinoInterno('/ead/player/5s-pratica-industrial'), '/ead/player/5s-pratica-industrial');
  for (const ruim of ['//evil.test', '/\\evil.test', 'https://evil.test', 'javascript:alert(1)', '/ead/x y', '', null, undefined]) {
    assert.equal(destinoInterno(ruim), '/ead/meus-cursos', String(ruim));
  }
  assert.equal(destinoInterno('x', '/ead/cursos'), '/ead/cursos');
});

test('carga horária do banco vira duração ISO 8601 (courseWorkload)', () => {
  assert.equal(duracaoIso('12h'), 'PT12H');
  assert.equal(duracaoIso('16 horas'), 'PT16H');
  assert.equal(duracaoIso('10 horas'), 'PT10H');
  assert.equal(duracaoIso('6 horas'), 'PT6H');
  assert.equal(duracaoIso('1h30'), 'PT1H30M');
  assert.equal(duracaoIso('45 min'), 'PT45M');
  assert.equal(duracaoIso(''), undefined);
  assert.equal(duracaoIso(null), undefined);
});

test('começo da aula para a página pública: introdução, tópicos e o resto fechado', () => {
  const longa = 'x '.repeat(200);
  const p = previaDaAula(`<h2>Título</h2><p>${longa}</p><h3>Tópico 1</h3><p>fechado 1</p><h3 class="a">Tópico 2</h3><p>fechado 2</p>`);
  assert.doesNotMatch(p.previa, /Título|fechado/);
  assert.deepEqual(p.topicos, ['Tópico 1', 'Tópico 2']);
  assert.equal(p.cortada, true);
  const curta = previaDaAula('<p>curta</p><h3>Tópico 1</h3><p>parte 1</p><h3>Tópico 2</h3><p>fechado</p>');
  assert.match(curta.previa, /parte 1/, 'introdução curta puxa a 1ª seção');
  assert.doesNotMatch(curta.previa, /fechado/);
  const semH3 = previaDaAula('<p>1</p><p>2</p><p>3</p><p>4</p>');
  assert.equal(semH3.previa, '<p>1</p><p>2</p><p>3</p>');
  assert.equal(semH3.cortada, true);
  assert.equal(previaDaAula('<p>só isso</p>').cortada, false);
  assert.equal(previaDaAula(null).previa, '');
});

test('título de busca por curso e padrão para curso novo', () => {
  for (const s of SLUGS) {
    assert.ok(CURSOS[s], s);
    assert.match(tituloDeBusca({ slug: s }), /^Curso de .+ com certificado/);
    assert.ok(tituloDeBusca({ slug: s }).length <= 65, s);
  }
  assert.equal(tituloDeBusca({ slug: 'novo', titulo: 'Novo' }), 'Novo: curso online com certificado | Anders Tech');
  assert.doesNotMatch(JSON.stringify(CURSOS), FORA_DO_PORTFOLIO);
});

test('links internos: páginas de serviço e de cidade indicam os cursos do assunto', () => {
  assert.deepEqual(cursosDaRota('/consultoria-iso-9001-passo-fundo'), ['iso-9001-2015-interpretacao', 'auditor-interno-iso-9001']);
  assert.deepEqual(cursosDaRota('/iso-9001-metalurgica'), ['iso-9001-2015-interpretacao', '5s-pratica-industrial']);
  assert.deepEqual(cursosDaRota('/servicos'), SLUGS);
  assert.deepEqual(cursosDaRota('/pbqp-h'), ['auditor-interno-iso-9001']);
  assert.deepEqual(cursosDaRota('/pbqp-h/construtoras/rs/passo-fundo'), ['auditor-interno-iso-9001']);
  for (const fora of ['/', '/contato', '/ead/cursos', '/pbqp-h/construtoras/rs', '/consultoria-iso-9001-passo-fundo/x', null]) {
    assert.deepEqual(cursosDaRota(fora), [], String(fora));
  }
  const b = blocoCursos('/iso-9001');
  assert.match(b, /href="\/ead\/curso\/iso-9001-2015-interpretacao"/);
  assert.match(b, /data-cta-produto="curso-auditor-interno-iso-9001"/);
  assert.match(b, /1ª aula grátis ao criar a conta de aluno/);
  assert.doesNotMatch(b, /R\$/, 'preço só na página do curso, lido do banco');
  assert.equal(blocoCursos('/'), '');
});

test('injectShared põe o bloco de cursos antes do rodapé só nas páginas com assunto', () => {
  const html = '<html><head></head><body><main>x</main><div id="shared-footer"></div></body></html>';
  const cidade = injectShared(html, '/consultoria-iso-9001-erechim');
  const pos = cidade.indexOf('cursos-ead-tit');
  assert.ok(pos > cidade.indexOf('</main>') && pos < cidade.indexOf('<footer'), 'entre o conteúdo e o rodapé');
  assert.doesNotMatch(injectShared(html, '/'), /cursos-ead-tit/);
  assert.doesNotMatch(injectShared(html, '/ead/curso/5s-pratica-industrial'), /cursos-ead-tit/);
});

const curso = { slug: 'auditor-interno-iso-9001', titulo: 'Auditor Interno ISO 9001:2015', carga_horaria: '16 horas', preco: '497.00', preco_original: '797.00',
  objetivo: 'Formar auditores internos.', prerequisito: 'Conhecimento básico da ISO 9001:2015' };
const modulos = [{ titulo: 'M1', descricao: 'D1', aulas: [{ titulo: 'A1', entregavel_titulo: 'Plano' }, { titulo: 'A2' }] }, { titulo: 'M2', aulas: [{ titulo: 'A3', entregavel_titulo: 'Relatório' }] }];

test('Course + Offer do banco: preço, carga ISO, ementa e pré-requisito', () => {
  const s = schemaCurso(curso, modulos, 'https://anderstech.net', 'desc');
  assert.equal(s['@type'], 'Course');
  assert.deepEqual([s.offers['@type'], s.offers.price, s.offers.priceCurrency, s.offers.category], ['Offer', '497.00', 'BRL', 'Paid']);
  assert.equal(s.hasCourseInstance.courseWorkload, 'PT16H');
  assert.equal(s.hasCourseInstance.courseMode, 'Online');
  assert.deepEqual(s.syllabusSections.map(x => x.name), ['M1', 'M2']);
  assert.equal(s.coursePrerequisites, curso.prerequisito);
  assert.equal(s.url, 'https://anderstech.net/ead/curso/auditor-interno-iso-9001');
  assert.equal(schemaCurso({ ...curso, prerequisito: 'Nenhum' }, [], 'https://x', 'd').coursePrerequisites, undefined);
});

test('meta description: termo de busca, números do banco, aula grátis e até 158 caracteres', () => {
  const r = resumoDoCurso(modulos);
  const d = descricaoDeBusca(curso, r);
  assert.match(d, /^Curso online de auditor interno ISO 9001 com certificado: 3 aulas, 16 horas, 2 modelos para baixar\. 1ª aula grátis/);
  assert.ok(d.length <= 158, d.length);
  const longo = descricaoDeBusca({ ...curso, slug: 'x', titulo: 'T'.repeat(200) }, r);
  assert.ok(longo.length <= 158, longo.length);
  const { titulo, head } = headDoCurso(curso, modulos, 'https://anderstech.net');
  assert.equal(titulo, 'Curso de Auditor Interno ISO 9001 online com certificado');
  assert.equal((head.match(/application\/ld\+json/g) || []).length, 3, 'Course, BreadcrumbList e FAQPage');
  assert.match(head, /rel="canonical" href="https:\/\/anderstech\.net\/ead\/curso\/auditor-interno-iso-9001"/);
});

test('FAQ do curso: duração e pré-requisito do banco antes das perguntas gerais', () => {
  const f = faqDoCurso(curso, resumoDoCurso(modulos));
  assert.equal(f[0][0], 'Quanto tempo dura o curso?');
  assert.match(f[0][1], /16 horas, em 3 aulas divididas em 2 módulos/);
  assert.match(f[1][1], /^Recomendado: Conhecimento básico da ISO 9001:2015\.$/);
  assert.equal(faqDoCurso({ ...curso, prerequisito: 'Nenhum' }, null)[1][1], 'Não. O curso não tem pré-requisito.');
  assert.ok(f.some(([p]) => p === 'Posso ver uma aula antes de comprar?'));
  assert.doesNotMatch(JSON.stringify(f), /sem cadastro/i);
});

test('grade dos cursos: link da 1ª aula grátis fora da promoção', () => {
  const g = renderGrade([{ ...curso, total_aulas: 3 }]);
  assert.match(g, /href="\/ead\/curso\/auditor-interno-iso-9001\/comecar"/);
  assert.doesNotMatch(renderGrade([{ ...curso, total_aulas: 3 }], true), /\/comecar/);
  assert.equal(qtd(1, 'aula', 'aulas'), '1 aula');
  assert.equal(qtd(0, 'aula', 'aulas'), '0 aulas');
});

test('e-mail de 24 h depois da aula grátis: fatos do banco, UTM, descadastro e nada fora do portfólio', () => {
  assert.ok(MODELOS['ead-aula1-24h']);
  const p = { nome: 'Ana', slug: 'auditor-interno-iso-9001', titulo: 'Auditor Interno ISO 9001:2015', preco: '497.00', preco_original: '797.00',
    carga_horaria: '16 horas', total_aulas: 16, total_modulos: 5, modelos: 1 };
  const r = renderizar('ead-aula1-24h', 'tok123', p);
  assert.equal(r.assunto, 'Ana, você concluiu a 1ª aula de Auditor Interno ISO 9001:2015');
  const h = decodeURIComponent(r.html);
  assert.match(h, /\/ead\/checkout\/auditor-interno-iso-9001\?utm_source=anderstech&utm_medium=email&utm_campaign=aula-gratis&utm_content=aula1-24h/);
  assert.match(h, /\/ead\/player\/auditor-interno-iso-9001\?utm_source=anderstech/);
  assert.match(h, /mais 15 aulas em 5 módulos, 1 modelo para baixar/);
  assert.match(r.html, /Carga horária: 16 horas/);
  assert.match(r.html, /R\$\s?497,00/);
  assert.match(r.html, /Garantia de 7 dias/);
  assert.match(r.html, /\/sair\/tok123/);
  assert.match(r.html, /É o único sobre este curso/);
  assert.doesNotMatch(r.html, FORA_DO_PORTFOLIO);
  assert.equal(renderizar('ead-aula1-24h', 't', { ...p, nome: null }).assunto, 'Você concluiu a 1ª aula de Auditor Interno ISO 9001:2015');
});
