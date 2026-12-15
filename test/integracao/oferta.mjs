// Teste de integração da oferta (frente B, 13/12/2026), no PGlite e por HTTP dentro
// do processo, como o aula-gratis.mjs: o roteador do EAD e o de crescimento sobem
// com sessão em memória. Cobre a página do curso (sem preço "de", garantia ao lado
// do botão, WhatsApp com origem, prova social só acima do mínimo), o /precos com o
// preço do banco e o depoimento do aluno certificado do formulário até a página,
// passando pela aprovação no painel.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const imp = (p) => import(pathToFileURL(join(raiz, p)).href);
const ok = (m) => console.log('ok  ' + m);

process.env.DATABASE_URL = 'postgres://teste@127.0.0.1:1/oferta';
process.env.ADMIN_API_KEY = 'chave-de-servico-do-prospecta-com-32-caracteres-ou-mais';
delete process.env.RESEND_API_KEY; delete process.env.ASAAS_API_KEY;
delete process.env.REGUA_ATIVA; delete process.env.OUTBOUND_ATIVO; delete process.env.TITULO_AB;

const { neon } = await import('@neondatabase/serverless');
const sql = neon('x');
const { runMigrations } = await imp('db/migrate.js');
await runMigrations(sql);

// preco_original 347 de propósito: a página não pode mostrar (nunca foi praticado).
const [curso] = await sql`INSERT INTO ead_courses (slug, titulo, subtitulo, carga_horaria, preco, preco_original, publico, prerequisito, objetivo, ativo, ordem)
  VALUES ('curso-oferta', 'Curso de Oferta', 'Sub', '6 horas', 197, 347, 'Quem compra', 'Nenhum', 'Aprender.', true, 1) RETURNING id`;
const [m1] = await sql`INSERT INTO ead_modules (course_id, titulo, ordem) VALUES (${curso.id}, 'Módulo 1', 1) RETURNING id`;
await sql`INSERT INTO ead_lessons (module_id, slug, titulo, conteudo, ordem) VALUES (${m1.id}, 'a1', 'Aula 1', '<p>x</p>', 1)`;

const express = (await import('express')).default;
const session = (await import('express-session')).default;
const { eadRouter } = await imp('ead/routes.js');
const { router: growthRouter } = await imp('growth/routes.js');
const app = express();
app.use(express.json());
app.use(session({ secret: 'teste', resave: false, saveUninitialized: false }));
app.use(eadRouter);
app.use(growthRouter({ adminAuth: (req, res) => res.status(401).end(), send404: (res) => res.status(404).end() }));
const srv = app.listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const B = `http://127.0.0.1:${srv.address().port}`;

function cliente() {
  let ck = '';
  const req = async (p, o = {}) => {
    const r = await fetch(B + p, { redirect: 'manual', ...o, headers: { ...(o.headers || {}), ...(ck ? { Cookie: ck } : {}) } });
    const s = r.headers.get('set-cookie'); if (s) ck = s.split(';')[0];
    return r;
  };
  return {
    get: (p) => req(p),
    post: (p, b) => req(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }),
    form: (p, campos) => req(p, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(campos).toString() }),
  };
}
const ld = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

try {
  const anon = cliente();

  // ── Página do curso ──
  let r = await anon.get('/ead/curso/curso-oferta');
  let pg = await r.text();
  assert.equal(r.status, 200);
  assert.doesNotMatch(pg, /347/, 'preço "de" nunca praticado não aparece');
  assert.match(pg, /Comprar agora<\/a>\s*<p class="cta-card-sub garantia-perto" data-garantia>Garantia de 7 dias/);
  assert.match(pg, /class="wa-fab"/, 'botão do WhatsApp na página de venda do EAD');
  assert.match(pg, /data-at-local="curso-duvida"/);
  assert.doesNotMatch(pg, /já se matricularam/, 'abaixo do mínimo a página não fala de quantidade');
  const faq = ld(pg).find((x) => x['@type'] === 'FAQPage');
  assert.ok(faq.mainEntity.length >= 8, 'FAQPage com as objeções: ' + faq.mainEntity.length);
  r = await anon.get('/ead/api/courses/curso-oferta');
  assert.equal((await r.json()).preco_original, null, 'API também não expõe o preço "de"');
  ok('página do curso: sem preço "de", garantia ao lado do botão, WhatsApp com origem, FAQ com 8+ objeções');

  // 20 matrículas ativas: a contagem aparece.
  for (let i = 0; i < 20; i++) {
    const [u] = await sql`INSERT INTO ead_users (email, senha_hash, nome) VALUES (${'aluno' + i + '@teste.test'}, 'x', 'Aluno') RETURNING id`;
    await sql`INSERT INTO ead_enrollments (user_id, course_id) VALUES (${u.id}, ${curso.id})`;
  }
  pg = await (await anon.get('/ead/curso/curso-oferta')).text();
  assert.match(pg, /20 pessoas já se matricularam/);
  ok('prova social: número de alunos vem do banco e só aparece a partir de 20');

  // ── /precos ──
  r = await anon.get('/precos');
  pg = await r.text();
  assert.equal(r.status, 200);
  assert.match(pg, /Curso de Oferta<\/a><span class="pr-valor">R\$\s?197,00<\/span>/);
  assert.doesNotMatch(pg, /__[A-Z]/);
  const cat = ld(pg).find((x) => x['@type'] === 'OfferCatalog');
  assert.equal(cat.itemListElement[0].itemListElement[0].price, '197.00');
  assert.ok(cat.itemListElement[1].itemListElement.some((o) => o.priceSpecification.minPrice === 21600));
  ok('/precos: curso com o preço do banco e OfferCatalog com curso e consultoria');

  // ── Depoimento ──
  r = await anon.get('/ead/curso/curso-oferta/depoimento');
  assert.equal(r.status, 302, 'sem conta vai ao login');
  const ana = cliente();
  r = await ana.post('/ead/api/register', { nome: 'Ana Souza', email: 'ana@teste.test', senha: 'segredo1' });
  assert.equal(r.status, 200);
  const anaId = (await r.json()).user.id;
  assert.equal((await ana.get('/ead/curso/curso-oferta/depoimento')).status, 403, 'sem certificado não há depoimento');
  // Certificado de março: a legenda tem que mostrar o mês dele, não o da aprovação (hoje).
  await sql`INSERT INTO ead_certificates (user_id, course_id, code, created_at) VALUES (${anaId}, ${curso.id}, 'CERTOFERTA1', '2026-03-15T12:00:00-03:00')`;
  r = await ana.get('/ead/curso/curso-oferta/depoimento');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /name="consentimento" value="sim" required/);
  r = await ana.form('/ead/curso/curso-oferta/depoimento', { texto: 'Gostei muito, veja www.meusite.com.br', nome: 'Ana S.', consentimento: 'sim' });
  assert.equal(r.status, 400);
  r = await ana.form('/ead/curso/curso-oferta/depoimento', { texto: 'O curso organizou a nossa auditoria interna <b>de verdade</b>.', nome: 'Ana S.' });
  assert.equal(r.status, 400, 'sem autorização não grava');
  assert.equal((await sql`SELECT COUNT(*)::int AS n FROM ead_depoimentos`)[0].n, 0);
  r = await ana.form('/ead/curso/curso-oferta/depoimento', { texto: 'O curso organizou a nossa auditoria interna <b>de verdade</b>.', nome: 'Ana S.', consentimento: 'sim' });
  assert.equal(r.status, 200);
  const [dep] = await sql`SELECT id, status, consentimento_em FROM ead_depoimentos WHERE user_id = ${anaId}`;
  assert.equal(dep.status, 'pendente');
  assert.ok(dep.consentimento_em);
  pg = await (await anon.get('/ead/curso/curso-oferta')).text();
  assert.doesNotMatch(pg, /auditoria interna &lt;b&gt;/, 'pendente não aparece');
  ok('depoimento: só com certificado, filtro de link, autorização obrigatória, nasce pendente');

  // Aprovação no painel (chave de serviço), e só então aparece, escapado.
  const KS = { 'X-Admin-Key': process.env.ADMIN_API_KEY, 'Content-Type': 'application/x-www-form-urlencoded' };
  r = await fetch(B + '/admin/crescimento/depoimento', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `id=${dep.id}&acao=aprovar` });
  assert.equal(r.status, 401, 'sem a chave não aprova');
  r = await fetch(B + '/admin/crescimento', { headers: { 'X-Admin-Key': process.env.ADMIN_API_KEY } });
  const painel = await r.text();
  assert.match(painel, /Depoimentos de alunos \(1 para aprovar\)/);
  assert.match(painel, /&lt;b&gt;de verdade&lt;\/b&gt;/);
  r = await fetch(B + '/admin/crescimento/depoimento', { method: 'POST', headers: KS, body: `id=${dep.id}&acao=aprovar` });
  assert.equal(r.status, 200);
  pg = await (await anon.get('/ead/curso/curso-oferta')).text();
  assert.match(pg, /<blockquote>O curso organizou a nossa auditoria interna &lt;b&gt;de verdade&lt;\/b&gt;\.<\/blockquote>/);
  assert.match(pg, /<b>Ana S\.<\/b> · aluno certificado em 03\/2026<\/figcaption>/, 'mês do certificado, não da aprovação');
  ok('depoimento aprovado no painel aparece na página do curso, escapado');

  // Reescrever volta a pendente; retirar apaga.
  r = await ana.form('/ead/curso/curso-oferta/depoimento', { texto: 'Texto novo do depoimento, mais curto.', nome: 'Ana S.', consentimento: 'sim' });
  assert.equal((await sql`SELECT status FROM ead_depoimentos WHERE id = ${dep.id}`)[0].status, 'pendente');
  r = await ana.form('/ead/curso/curso-oferta/depoimento', { acao: 'retirar' });
  assert.equal(r.status, 200);
  assert.equal((await sql`SELECT COUNT(*)::int AS n FROM ead_depoimentos`)[0].n, 0);
  ok('texto novo precisa de nova aprovação; retirar a autorização apaga o depoimento');

  console.log('\nOFERTA OK NO POSTGRES (PGlite)');
} finally {
  srv.close();
}
process.exit(process.exitCode || 0);
