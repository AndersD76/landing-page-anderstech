// Oferta e páginas que vendem (frente B, 13/12/2026). Sem banco e sem servidor:
// injeção, regras de preço, título A/B, preço "de", prova social e depoimento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { injectShared, waDaPagina } from '../inject.js';
import { waOrigem } from '../config/empresa.js';
import { SERVICOS, VALOR_HORA, precoDePartida, textoPartida, servicosJsonLd, tabelaServicosHtml } from '../consultoria/preco.js';
import { clausulas } from '../consultoria/contrato.js';
import { TITULOS_HOME, tituloAbAtivo, sortearTitulo, aplicarTitulo } from '../growth/titulo-ab.js';
import { precoAnterior, comPrecoReal, PRECO_ANTERIOR_PRATICADO, MIN_ALUNOS_PROVA } from '../ead/catalogo.js';
import { renderDetalhe, renderGrade, faqDoCurso, precosCursosHtml, ofertasCursos, TEXTO_GARANTIA } from '../ead/render.js';
import { validarDepoimento, motivoBloqueio } from '../ead/depoimentos.js';
import { secaoTitulos, secaoDepoimentos } from '../growth/painel.js';

const ler = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
// Comentário de código explica o que saiu (e por quê): o teste olha só o que vai à tela.
const semComentario = (h) => h.replace(/<!--[\s\S]*?-->/g, '');
const MARCADOR = /__[A-Z][A-Z0-9_]*(?:_[a-z0-9-]+)?__/;
const jsonLd = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

// ── WhatsApp com origem ─────────────────────────────────────────────────────

test('waOrigem: mensagem "Olá! Vim pela página X (rota)" com UTM de canal whatsapp', () => {
  const u = new URL(waOrigem('/ead/curso/5s-pratica-industrial', 'Curso de 5S'));
  assert.equal(u.hostname, 'wa.me');
  assert.equal(u.searchParams.get('text'), 'Olá! Vim pela página Curso de 5S (/ead/curso/5s-pratica-industrial)');
  assert.equal(u.searchParams.get('utm_source'), 'anderstech');
  assert.equal(u.searchParams.get('utm_medium'), 'whatsapp');
  assert.equal(u.searchParams.get('utm_campaign'), 'ead_curso_5s-pratica-industrial');
});

test('páginas de venda do EAD ganham o botão do WhatsApp com a origem, uma vez só', () => {
  const pagina = '<html><head></head><body><main>curso</main></body></html>';
  for (const rota of ['/ead/cursos', '/ead/curso/auditor-interno-iso-9001', '/ead/checkout/auditor-interno-iso-9001']) {
    const html = injectShared(pagina, rota);
    assert.equal((html.match(/class="wa-fab"/g) || []).length, 1, rota);
    const href = html.match(/<a href="([^"]+)"[^>]*class="wa-fab"/)[1].replace(/&amp;/g, '&');
    assert.match(new URL(href).searchParams.get('text'), /^Olá! Vim pela página .+ \(\/ead\//, rota);
    // Injetar de novo não duplica (idempotência, CLAUDE.md §3).
    assert.equal((injectShared(html, rota).match(/class="wa-fab"/g) || []).length, 1, rota + ' 2x');
  }
  assert.match(new URL(waDaPagina('/ead/curso/auditor-interno-iso-9001')).searchParams.get('text'), /Curso de /);
  // Código de certificado não vai na mensagem (é identificador de pessoa).
  assert.doesNotMatch(waDaPagina('/ead/certificado/ABC123'), /ABC123/);
});

test('barra fixa do celular e botão do menu levam ao WhatsApp com origem, não ao formulário', () => {
  const html = injectShared(ler('pages/contratar.html'), '/contratar');
  const sticky = html.match(/<div class="sticky-cta" id="stickyCta">([\s\S]*?)<\/div>/)[1];
  assert.match(sticky, /href="https:\/\/wa\.me\//);
  assert.doesNotMatch(sticky, /#contato|Agendar diagn/);
  assert.match(sticky, /Dúvida\? Fale no WhatsApp/);
  assert.doesNotMatch(html, /__WA_HREF__|__STICKY_TEXTO__/);
});

// ── /contratar sem JavaScript ───────────────────────────────────────────────

test('/contratar: tabela "a partir de" com todos os serviços, garantia e FAQ, sem marcador sobrando', () => {
  const html = injectShared(ler('pages/contratar.html'), '/contratar');
  assert.doesNotMatch(html, MARCADOR);
  for (const s of SERVICOS) assert.ok(html.includes(s.nome), s.nome);
  assert.ok(html.includes('R$ 21.600'), 'ISO 9001: 120 h × R$ 180');
  assert.ok(html.includes('R$ 2.880'), 'auditoria interna: 16 h × R$ 180');
  // Garantia ao lado do botão "Contratar e pagar".
  assert.match(html, /id="btnContratar"[\s\S]{0,400}data-garantia/);
  // FAQ: nota fiscal, CPF/CNPJ, quem executa — no HTML e no FAQPage.
  const faq = jsonLd(html).find((x) => x['@type'] === 'FAQPage');
  const perguntas = faq.mainEntity.map((q) => q.name).join(' | ');
  for (const p of [/nota fiscal/i, /CPF/, /Quem executa/, /seguro/, /Quanto tempo/, /desistir/, /garantem/]) assert.match(perguntas, p);
  assert.ok(faq.mainEntity.length >= 8);
  const cat = jsonLd(html).find((x) => x['@type'] === 'OfferCatalog');
  assert.equal(cat.itemListElement.length, SERVICOS.length);
});

test('preço de partida = horas × R$ 180 da mesma regra da calculadora', () => {
  assert.equal(VALOR_HORA, 180);
  for (const s of SERVICOS) assert.equal(precoDePartida(s), s.horas * 180, s.slug);
  assert.equal(textoPartida('iso-9001'), 'R$ 21.600');
  assert.equal(textoPartida('manutencao-sgq'), 'R$ 2.880 por mês');
  assert.equal(textoPartida('nao-existe'), null);
  const ld = servicosJsonLd();
  for (const o of ld.itemListElement) assert.ok(o.priceSpecification.minPrice > 0);
  assert.match(tabelaServicosHtml(), /id="precos-servicos"/);
});

test('a garantia anunciada é a cláusula 9 do contrato (7 dias, sem atividade feita)', () => {
  const c9 = clausulas().find((c) => /^Cláusula 9 —/.test(c.titulo));
  assert.match(c9.titulo, /Arrependimento/);
  assert.match(JSON.stringify(c9), /desistir em até 7 dias após o aceite, com devolução integral do valor pago, desde que nenhuma atividade tenha sido realizada a pedido dela/);
  for (const f of ['pages/contratar.html', 'index.html', 'pages/precos.html']) {
    assert.match(ler(f), /7 dias[^<]*desistir|desistir[^<]*7 dias/, f);
  }
});

// QA de 15/12/2026: a FAQ dizia que a reunião de início era "feita em até 2 dias
// úteis"; a cláusula 5 só garante o CONTATO nesse prazo. Toda frase do /contratar
// que cita "2 dias úteis" (HTML e FAQPage JSON-LD) tem que prometer o contato,
// e a cláusula 5 tem que continuar dizendo o mesmo.
test('/contratar: prazo de 2 dias úteis e de 12 meses batem com a cláusula 5 do contrato', () => {
  const c5 = JSON.stringify(clausulas().find((c) => /^Cláusula 5 —/.test(c.titulo)));
  assert.match(c5, /entra em contato com a CONTRATANTE em até 2 dias úteis após a confirmação do primeiro pagamento, para agendar a reunião de início/);
  assert.match(c5, /utilizadas em até 12 meses a partir do primeiro pagamento/);

  const html = ler('pages/contratar.html');
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">\s*(\{[\s\S]*?"FAQPage"[\s\S]*?\})\s*<\/script>/)[1]);
  const respostasLd = ld.mainEntity.map((q) => q.acceptedAnswer.text);
  const visiveis = [...html.matchAll(/<details><summary>[^<]*<\/summary><p>([^<]*)<\/p><\/details>/g)].map((m) => m[1]);
  const frases = [...respostasLd, ...visiveis].flatMap((t) => t.split(/(?<=\.)\s+/)).filter((f) => /2 dias úteis/.test(f));
  assert.ok(frases.length >= 4, `esperava o prazo nas duas FAQs (HTML e JSON-LD), achei ${frases.length}`);
  for (const f of frases) {
    assert.match(f, /entra em contato em até 2 dias úteis depois da confirmação do (primeiro )?pagamento,? para agendar a reunião de início/, f);
  }
  assert.doesNotMatch(html, /reunião de início, feita em até/);
  const dura = respostasLd.find((t) => /12 meses/.test(t));
  assert.match(dura, /em até 12 meses a partir do primeiro pagamento/);
});

// ── Home ────────────────────────────────────────────────────────────────────

test('home: sem os números sem fonte do readout (18 meses, 25.000 mensagens, 400%)', () => {
  const html = semComentario(ler('index.html'));
  assert.doesNotMatch(html, /data-count="(400|18|25)"/);
  assert.doesNotMatch(html, /25\.000|400% da meta|18 meses de opera/);
  assert.doesNotMatch(html, /caso real/i);
});

test('home: "Quanto custa" com R$ 180/h e link para /contratar, no FAQ e no JSON-LD', () => {
  const html = injectShared(ler('index.html'));
  assert.doesNotMatch(html, MARCADOR);
  const faq = jsonLd(html).find((x) => x['@type'] === 'FAQPage');
  const custo = faq.mainEntity.find((q) => /Quanto custa/.test(q.name)).acceptedAnswer.text;
  assert.match(custo, /R\$ 180 por hora/);
  assert.match(custo, /contratar/);
  assert.doesNotMatch(custo, /Não existe preço de tabela/);
  assert.match(html, /<details class="faq-item reveal">\s*<summary>Quanto custa[\s\S]*?href="\/contratar"/);
});

test('home: bloco "Como contratar" com WhatsApp como botão, /contratar como texto e a garantia', () => {
  const html = injectShared(ler('index.html'));
  const bloco = html.match(/<section class="section contratar-home" id="como-contratar">([\s\S]*?)<\/section>/)[1];
  assert.match(bloco, /class="btn btn-red btn-lg"[^>]*>|data-wa[^>]*class="btn btn-red btn-lg"/);
  assert.match(bloco, /<a href="https:\/\/wa\.me\/[^"]+"[^>]*data-wa/);
  assert.doesNotMatch(bloco, /<a[^>]*href="\/contratar"[^>]*class="btn/);
  assert.match(bloco, /data-garantia/);
  // Horas citadas no texto batem com consultoria/preco.js.
  const horas = Object.fromEntries(SERVICOS.map((s) => [s.slug, s.horas]));
  assert.equal(horas['auditoria-interna'], 16); assert.equal(horas['iso-9001'], 120); assert.equal(horas['pbqp-h'], 120); assert.equal(horas['manutencao-sgq'], 16);
});

test('home: agenda (cal.com) só como link de texto; menu e barra fixa vão ao WhatsApp', () => {
  const html = semComentario(ler('index.html'));
  for (const m of html.matchAll(/<a [^>]*href="https:\/\/cal\.com[^"]*"[^>]*>/g)) assert.doesNotMatch(m[0], /class="[^"]*btn/);
  assert.doesNotMatch(html, /Agendar Conversa/);
  const sticky = html.match(/<div class="sticky-cta" id="stickyCta">([\s\S]*?)<\/div>/)[1];
  assert.doesNotMatch(sticky, /cal\.com/);
  assert.match(sticky, /data-wa/);
});

// ── Título A/B ──────────────────────────────────────────────────────────────

test('título A/B: desligado por padrão; 5 variações, v0 é o título atual', () => {
  assert.equal(tituloAbAtivo({}), false);
  assert.equal(tituloAbAtivo({ TITULO_AB: 'false' }), false);
  assert.equal(tituloAbAtivo({ TITULO_AB: 'true' }), true);
  assert.equal(TITULOS_HOME.length, 5);
  assert.equal(new Set(TITULOS_HOME.map((t) => t.id)).size, 5);
  const home = ler('index.html');
  const h1 = home.match(/<h1 data-titulo-home="v0">([\s\S]*?)<\/h1>/)[1].replace(/\s+/g, ' ');
  assert.equal(h1.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(), TITULOS_HOME[0].texto);
  // Nenhum título promete número que a página não sustenta (regra 3).
  for (const t of TITULOS_HOME) assert.doesNotMatch(t.texto.replace(/9001|R\$ 180/g, ''), /\d/, t.id);
});

test('título A/B: o servidor troca o h1 e marca data-titulo-ab; sem âncora não quebra', () => {
  const home = injectShared(ler('index.html'));
  const v = TITULOS_HOME[3];
  const html = aplicarTitulo(home, v);
  assert.match(html, /<h1 data-titulo-home="v0" data-titulo-ab="v3">/);
  assert.equal((html.match(/<h1/g) || []).length, (home.match(/<h1/g) || []).length);
  assert.equal(aplicarTitulo('<h1>outro</h1>', v), '<h1>outro</h1>');
  assert.equal(aplicarTitulo(home, null), home);
  assert.equal(sortearTitulo(() => 0).id, 'v0');
  assert.equal(sortearTitulo(() => 0.999999).id, 'v4');
  const vistos = new Set(); for (let i = 0; i < 5; i++) vistos.add(sortearTitulo(() => i / 5 + 0.01).id);
  assert.equal(vistos.size, 5);
});

test('título A/B: o cliente de telemetria leva titulo_var no page_view e no clique', () => {
  const js = ler('telemetry-client.js');
  assert.match(js, /data-titulo-ab/);
  assert.match(js, /props: comTitulo\(props \|\| \{\}\)/);
  assert.match(js, /comTitulo\(\{ path: ROTA, origem: ORIGEM, contagem: "sem_cookie" \}\)/);
  assert.match(ler('inject.js'), /telemetry-client\.js\?v=3/);
});

test('painel: cliques no WhatsApp por variação do título', () => {
  const html = secaoTitulos([{ var: 'v1', vistas: 40, cliques: 3 }], true);
  for (const t of TITULOS_HOME) assert.ok(html.includes(t.id));
  assert.match(html, /<td>40<\/td><td>3<\/td><td>7,5%<\/td>/);
  assert.equal(secaoTitulos([], false), '');
});

// ── Página do curso ─────────────────────────────────────────────────────────

const CURSO = { id: 1, slug: 'auditor-interno-iso-9001', titulo: 'Auditor Interno', preco: 297, preco_original: 797, carga_horaria: '12 horas', publico: 'Quem audita', prerequisito: null };
const MODS = [{ titulo: 'M1', aulas: [{ id: 1, titulo: 'A1' }, { id: 2, titulo: 'A2' }] }];

test('preço "de" nunca praticado não aparece (CDC art. 37, regra 3)', () => {
  assert.deepEqual(Object.keys(PRECO_ANTERIOR_PRATICADO), []);
  assert.equal(precoAnterior(CURSO), null);
  assert.equal(comPrecoReal(CURSO).preco_original, null);
  const html = renderDetalhe(CURSO, MODS, false, {});
  assert.doesNotMatch(html, /797/);
  assert.doesNotMatch(renderGrade([CURSO], false), /797/);
});

test('página do curso: garantia ao lado do botão de compra e dúvida pelo WhatsApp com origem', () => {
  const html = renderDetalhe(CURSO, MODS, false, {});
  assert.match(html, /Comprar agora<\/a>\s*<p class="cta-card-sub garantia-perto" data-garantia>/);
  assert.ok(html.includes(TEXTO_GARANTIA.replace(/"/g, '&quot;')));
  assert.match(html, /Dúvida antes de comprar\? Fale no WhatsApp/);
  const href = html.match(/<a href="([^"]+)"[^>]*data-at-local="curso-duvida"/)[1].replace(/&amp;/g, '&');
  assert.match(new URL(href).searchParams.get('text'), /\(\/ead\/curso\/auditor-interno-iso-9001\)$/);
});

test('página do curso: FAQ responde as 8 objeções', () => {
  const faq = faqDoCurso(CURSO, { total_aulas: 2, total_modulos: 1, modelos: 0 }).map(([p]) => p).join(' | ');
  for (const re of [/Quanto custa/, /Quem está por trás/, /Para quem é o curso\?/, /não gostar/, /perguntar/, /pagamento é seguro/, /Quanto tempo/, /nota fiscal/]) {
    assert.match(faq, re);
  }
  const itens = faqDoCurso(CURSO, { total_aulas: 2, total_modulos: 1, modelos: 0 });
  assert.equal(itens.find(([p]) => p === 'Para quem é o curso?')[1], 'Quem audita.');
});

test('página do curso: sem "publico" no banco, "Para quem é" responde sem inventar perfil', () => {
  const semPublico = { ...CURSO, publico: null };
  const itens = faqDoCurso(semPublico, { total_aulas: 2, total_modulos: 1, modelos: 0 });
  const par = itens.filter(([p]) => p === 'Para quem é o curso?');
  assert.equal(par.length, 1, 'a objeção "funciona para mim" continua respondida');
  assert.match(par[0][1], /^Para quem quer estudar Auditor Interno no próprio ritmo\./);
  assert.match(par[0][1], /1ª aula grátis antes de comprar/);
  assert.match(renderDetalhe(semPublico, MODS, false, {}), /Para quem é o curso\?/);
});

test('prova social só real: alunos a partir do mínimo, depoimento escapado', () => {
  const abaixo = renderDetalhe(CURSO, MODS, false, { prova: { alunos: MIN_ALUNOS_PROVA - 1, depoimentos: [] } });
  assert.doesNotMatch(abaixo, /já se matricularam/);
  assert.doesNotMatch(abaixo, /id="depoimentos"/);
  const acima = renderDetalhe(CURSO, MODS, false, { prova: { alunos: MIN_ALUNOS_PROVA, depoimentos: [{ texto: '<script>alert(1)</script> muito bom o curso', nome: 'Ana S.', mes: '12/2026' }] } });
  assert.match(acima, new RegExp(`${MIN_ALUNOS_PROVA} pessoas já se matricularam`));
  assert.match(acima, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(acima, /<script>alert/);
});

// ── Depoimento ──────────────────────────────────────────────────────────────

test('depoimento: tamanho, nome, consentimento explícito e filtro de link, e-mail e telefone', () => {
  const ok = { texto: 'O curso organizou a nossa auditoria interna.', nome: 'Ana Souza', consentimento: 'sim' };
  assert.deepEqual(validarDepoimento(ok), { texto: ok.texto, nome: ok.nome });
  assert.match(validarDepoimento({ ...ok, texto: 'curto' }).erro, /pelo menos 20/);
  assert.match(validarDepoimento({ ...ok, texto: 'x'.repeat(401) }).erro, /no máximo 400/);
  assert.match(validarDepoimento({ ...ok, consentimento: undefined }).erro, /autorização/);
  assert.match(validarDepoimento({ ...ok, consentimento: 'nao' }).erro, /autorização/);
  assert.match(validarDepoimento({ ...ok, nome: 'A' }).erro, /nome/);
  assert.match(validarDepoimento({ ...ok, nome: '<b>Ana</b>' }).erro, /nome/);
  assert.match(motivoBloqueio('veja em https://exemplo.com o meu site'), /site/);
  assert.match(motivoBloqueio('acesse www.empresa.com.br agora'), /site/);
  assert.match(motivoBloqueio('me escreva: ana@empresa.com.br'), /e-mail/);
  assert.match(motivoBloqueio('liga (54) 99999-1234 que eu explico'), /telefone/);
  assert.equal(motivoBloqueio('Aprendi a ISO 9001:2015 desde 2004 na empresa.'), null);
});

test('painel: depoimento pendente com botões de publicar e não publicar, texto escapado', () => {
  const html = secaoDepoimentos([
    { id: 7, texto: '<img src=x onerror=alert(1)> ótimo', nome_exibicao: 'Ana', status: 'pendente', curso: 'Auditor' },
    { id: 8, texto: 'Publicado já', nome_exibicao: 'Bia', status: 'aprovado', curso: 'Auditor' },
  ]);
  assert.match(html, /1 para aprovar/);
  assert.match(html, /action="\/admin\/crescimento\/depoimento"/);
  assert.match(html, /value="aprovar"/);
  assert.match(html, /Tirar do ar/);
  assert.doesNotMatch(html, /<img src=x/);
});

test('migration 029 só cria (aditiva), com status pendente por padrão', () => {
  const sql = ler('migrations/029_depoimentos.sql').replace(/^--.*$/gm, '');
  assert.doesNotMatch(sql, /\bDROP\b|\bDELETE\s+FROM\b|\bTRUNCATE\b|\bUPDATE\s+\w+\s+SET\b/i);
  assert.match(sql, /status TEXT NOT NULL DEFAULT 'pendente'/);
  assert.match(sql, /consentimento_em TIMESTAMPTZ NOT NULL/);
});

// ── /precos ─────────────────────────────────────────────────────────────────

test('/precos: três opções, sem plano anual inventado, no sitemap e no breadcrumb', () => {
  const pagina = semComentario(ler('pages/precos.html'));
  for (const id of ['curso-online', 'consultoria-hora', 'consultoria-recorrente']) assert.match(pagina, new RegExp(`id="${id}"`));
  assert.doesNotMatch(pagina, /mais escolhido/i, 'sem dado de vendas, sem selo de "mais escolhido"');
  assert.match(pagina, /Recomendado para indústria do RS/);
  assert.doesNotMatch(pagina, /plano anual<\/(h2|b)|R\$ [\d.]+ por ano/i);
  assert.match(ler('sitemap.js'), /\['\/precos'/);
  assert.match(ler('inject.js'), /'precos': 'Preços'/);
  const html = injectShared(pagina, '/precos');
  assert.doesNotMatch(html, MARCADOR);
  assert.match(html, /R\$ 180/);
  assert.match(html, /href="\/contratar"[^>]*data-cta-produto="precos-contratar"/);
});

test('/precos: cursos com o preço do banco (ou "Grátis" na promoção) e Offer com preço real', () => {
  const cursos = [{ slug: 'a', titulo: 'Curso A', preco: 197, preco_original: 347, carga_horaria: '6 horas' }];
  const html = precosCursosHtml(cursos, false);
  assert.match(html, /R\$\s?197,00/);
  assert.doesNotMatch(html, /347/);
  assert.match(precosCursosHtml(cursos, true), /Grátis/);
  assert.match(precosCursosHtml([], false), /\/ead\/cursos/);
  assert.equal(ofertasCursos(cursos, false)[0].price, '197.00');
  assert.equal(ofertasCursos(cursos, true)[0].price, '0.00');
});
