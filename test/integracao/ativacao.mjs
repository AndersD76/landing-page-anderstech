// Teste de integração da ativação do EAD (13/12/2026), no PGlite e por HTTP dentro
// do processo, como test/integracao/aula-gratis.mjs. Cobre: cadastro com 2 campos
// (sem senha) e com a origem do aluno; e-mail repetido recebe o link de acesso em
// vez do 409; link de uso único que expira; limite de links por e-mail; eventos do
// funil gravados pelo servidor (signup, activation, paywall_view) e recusados do
// navegador; primeiros passos de "Meus cursos"; senha opcional; próximo curso
// depois do certificado; origem do pedido herdada do cadastro.
import assert from 'node:assert/strict';
import http from 'node:http';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const imp = (p) => import(pathToFileURL(join(raiz, p)).href);
const ok = (m) => console.log('ok  ' + m);

// Resend simulado: guarda cada e-mail para o teste ler o link.
const emails = [];
const srvResend = http.createServer((req, res) => {
  let b = ''; req.on('data', d => b += d); req.on('end', () => {
    if (req.method === 'POST' && req.url === '/emails') { emails.push(JSON.parse(b)); res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ id: 'em_' + emails.length })); }
    res.writeHead(404); res.end('{}');
  });
});
await new Promise(r => srvResend.listen(0, '127.0.0.1', r));

process.env.DATABASE_URL = 'postgres://teste@127.0.0.1:1/ativacao';
process.env.RESEND_API_KEY = 're_teste_local';
process.env.RESEND_BASE_URL = `http://127.0.0.1:${srvResend.address().port}`;
process.env.TELEMETRY_ENABLED = 'true';
delete process.env.ASAAS_API_KEY; delete process.env.REGUA_ATIVA; delete process.env.OUTBOUND_ATIVO;

const { neon } = await import('@neondatabase/serverless');
const sql = neon('x');
await (await imp('db/migrate.js')).runMigrations(sql);

const [ca] = await sql`INSERT INTO ead_courses (slug, titulo, carga_horaria, preco, ativo, ordem)
  VALUES ('iso-9001-2015-interpretacao', 'ISO 9001', '12h', 197, true, 1) RETURNING id`;
const [cb] = await sql`INSERT INTO ead_courses (slug, titulo, carga_horaria, preco, ativo, ordem)
  VALUES ('auditor-interno-iso-9001', 'Auditor Interno', '16h', 297, true, 2) RETURNING id`;
const [ma] = await sql`INSERT INTO ead_modules (course_id, titulo, ordem) VALUES (${ca.id}, 'M1', 1) RETURNING id`;
const [a1] = await sql`INSERT INTO ead_lessons (module_id, slug, titulo, conteudo, ordem) VALUES (${ma.id}, 'a1', 'Aula 1', '<p>Aula 1</p>', 1) RETURNING id`;
const [a2] = await sql`INSERT INTO ead_lessons (module_id, slug, titulo, conteudo, ordem) VALUES (${ma.id}, 'a2', 'Aula 2', '<p>Aula 2</p>', 2) RETURNING id`;
const [mb] = await sql`INSERT INTO ead_modules (course_id, titulo, ordem) VALUES (${cb.id}, 'M1', 1) RETURNING id`;
await sql`INSERT INTO ead_lessons (module_id, slug, titulo, conteudo, ordem) VALUES (${mb.id}, 'b1', 'B1', '<p>B1</p>', 1)`;
const [q1] = await sql`INSERT INTO ead_quiz_questions (course_id, pergunta, alternativas, resposta_correta, is_final)
  VALUES (${ca.id}, 'P?', '["a","b"]'::jsonb, 1, true) RETURNING id`;

const express = (await import('express')).default;
const session = (await import('express-session')).default;
const { eadRouter } = await imp('ead/routes.js');
const app = express();
app.use(express.json());
app.use(session({ secret: 'teste', resave: false, saveUninitialized: false }));
app.use(eadRouter);
const srv = app.listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const B = `http://127.0.0.1:${srv.address().port}`;

function cliente(cookieExtra = '') {
  let ck = '';
  const req = async (p, o = {}) => {
    const cookie = [ck, cookieExtra].filter(Boolean).join('; ');
    const r = await fetch(B + p, { redirect: 'manual', ...o, headers: { ...(o.headers || {}), ...(cookie ? { Cookie: cookie } : {}) } });
    const s = r.headers.get('set-cookie'); if (s) ck = s.split(';')[0];
    return r;
  };
  return {
    get: (p) => req(p),
    post: (p, b) => req(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }),
  };
}
const eventos = async (ev) => sql`SELECT person_id, props FROM telemetry_events WHERE event = ${ev} ORDER BY id`;
const linkDe = (em) => {
  const m = em.html.match(/\/ead\/entrar\?token=([a-f0-9]{64})&amp;redirect=([^"&]+)/);
  return m && { token: m[1], redirect: decodeURIComponent(m[2]) };
};

try {
  // ── Cadastro com 2 campos, origem pelo `atrib` do formulário (sem cookie) ──
  const ana = cliente();
  const atrib = { ft: { ts: new Date().toISOString(), landing: '/blog/iso-9001-2026', utm_source: 'newsletter', utm_medium: 'email', utm_campaign: 'dez', referrer: 'https://exemplo.test/' }, mkt: 0 };
  let r = await ana.post('/ead/api/register', { nome: 'Ana Souza', email: 'Ana@Teste.test', aula: 'iso-9001-2015-interpretacao', redirect: '/ead/player/iso-9001-2015-interpretacao', atrib });
  assert.equal(r.status, 200, await r.clone().text());
  const reg = await r.json();
  assert.equal(reg.redirect, '/ead/player/iso-9001-2015-interpretacao');
  const [u] = await sql`SELECT id, senha_definida, utm_source, utm_medium, utm_campaign, landing_page, referrer, gclid, canal FROM ead_users WHERE email = 'ana@teste.test'`;
  assert.equal(u.senha_definida, false);
  assert.deepEqual([u.utm_source, u.utm_medium, u.utm_campaign, u.landing_page, u.referrer, u.gclid], ['newsletter', 'email', 'dez', '/blog/iso-9001-2026', 'https://exemplo.test/', null]);
  assert.equal((await ana.get('/ead/api/me')).status, 200, 'sessão nasce no cadastro, sem confirmar e-mail');
  const boas = emails.find(e => /bem-vindo/.test(e.subject));
  assert.match(boas.html, /\/ead\/curso\/iso-9001-2015-interpretacao\/comecar\?utm_source=anderstech&amp;utm_medium=email&amp;utm_campaign=ead-boas-vindas|\/ead\/curso\/iso-9001-2015-interpretacao\/comecar\?utm_source=anderstech&utm_medium=email&utm_campaign=ead-boas-vindas/);
  assert.match(boas.html, /wa\.me\/\d+\?text=Ol%C3%A1!%20Vim%20pelo%20e-mail%20de%20boas-vindas/);
  const [sg] = await eventos('signup');
  assert.equal(sg.props.modo, 'aula-gratis');
  assert.equal(sg.props.utm_source, 'newsletter');
  assert.match(sg.person_id, /^[a-f0-9]{32}$/);
  assert.ok(!JSON.stringify(sg).includes('ana@teste'), 'sem e-mail na telemetria');
  assert.equal((await ana.post('/ead/api/register', { nome: 'X', email: 'nao-e-email' })).status, 400);
  assert.equal((await cliente().post('/ead/api/register', { email: 'sem-nome@teste.test' })).status, 400);
  ok('cadastro com nome e e-mail: sessão na hora, sem senha, origem gravada, signup com person_id');

  // Cookie at_attr com consentimento de marketing: gclid entra.
  const attr = encodeURIComponent(JSON.stringify({ ft: { ts: new Date().toISOString(), landing: '/ead/curso/auditor-interno-iso-9001', utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'ead', gclid: 'CjGclidTeste' }, mkt: 1, sid: 'sessaoteste12345' }));
  const bia = cliente('at_attr=' + attr);
  r = await bia.post('/ead/api/register', { nome: 'Bia', email: 'bia@teste.test', senha: 'segredo12' });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).redirect, '/ead/meus-cursos', 'destino padrão: Meus cursos');
  const [ub] = await sql`SELECT id, senha_definida, utm_source, gclid, canal, landing_page FROM ead_users WHERE email = 'bia@teste.test'`;
  assert.deepEqual([ub.senha_definida, ub.utm_source, ub.gclid, ub.canal, ub.landing_page], [true, 'google', 'CjGclidTeste', 'google_ads', '/ead/curso/auditor-interno-iso-9001']);
  ok('cookie at_attr com marketing: utm, gclid e canal google_ads no aluno');

  // Origem do pedido: sem cookie nem atrib, herda a do cadastro.
  const { origemDoPedido } = await imp('ead/origem.js');
  const oPed = await origemDoPedido(sql, { headers: {}, body: {} }, u.id);
  assert.equal(oPed.atribuicao.ft.utm_source, 'newsletter');
  assert.equal(oPed.canal, (await sql`SELECT canal FROM ead_users WHERE id = ${u.id}`)[0].canal);
  ok('pedido sem cookie herda a origem do cadastro do aluno');

  // ── E-mail repetido: link de acesso, sem 409 e sem sessão ──
  const intruso = cliente();
  const antes = emails.length;
  r = await intruso.post('/ead/api/register', { nome: 'Outro', email: 'ana@teste.test', redirect: '/ead/player/iso-9001-2015-interpretacao' });
  assert.equal(r.status, 200);
  const rep = await r.json();
  assert.equal(rep.linkEnviado, true);
  assert.ok(!('user' in rep));
  assert.equal((await intruso.get('/ead/api/me')).status, 401, 'cadastro repetido não abre a conta de ninguém');
  assert.equal(emails.length, antes + 1);
  const em = emails.at(-1);
  assert.equal(em.to, 'ana@teste.test');
  const lk = linkDe(em);
  assert.ok(lk, 'link no e-mail');
  assert.equal(lk.redirect, '/ead/player/iso-9001-2015-interpretacao');
  const [tk] = await sql`SELECT token_hash, escopo, expira_em FROM password_resets ORDER BY id DESC LIMIT 1`;
  assert.equal(tk.escopo, 'ead-link');
  assert.notEqual(tk.token_hash, lk.token, 'banco guarda só o hash');
  const min = (new Date(tk.expira_em) - Date.now()) / 60000;
  assert.ok(min > 29 && min <= 30, 'vale 30 min: ' + min);
  ok('e-mail repetido recebe link de acesso (só o hash no banco, 30 min), sem 409 e sem sessão');

  // GET só mostra a página; o POST consome. Uso único.
  assert.equal((await intruso.get('/ead/entrar?token=' + lk.token)).status, 200);
  const pelaCaixa = cliente();
  r = await pelaCaixa.post('/ead/api/entrar', { token: lk.token, redirect: lk.redirect });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).redirect, '/ead/player/iso-9001-2015-interpretacao');
  assert.equal((await (await pelaCaixa.get('/ead/api/me')).json()).email, 'ana@teste.test');
  assert.equal((await cliente().post('/ead/api/entrar', { token: lk.token })).status, 400, 'segundo uso recusado');
  assert.equal((await cliente().post('/ead/api/entrar', { token: 'x'.repeat(64) })).status, 400);
  const r2 = await cliente().post('/ead/api/entrar', { token: lk.token, redirect: '//evil.test' });
  assert.equal(r2.status, 400);
  ok('link de acesso: GET não gasta, POST entra uma vez só');

  // Link vencido e redirecionamento aberto.
  await cliente().post('/ead/api/link-acesso', { email: 'ana@teste.test', redirect: '//evil.test/x' });
  const lk2 = linkDe(emails.at(-1));
  assert.equal(lk2.redirect, '/ead/meus-cursos', 'destino externo vira Meus cursos');
  await cliente().post('/ead/api/link-acesso', { email: 'ana@teste.test' });
  const lk3 = linkDe(emails.at(-1));
  await sql`UPDATE password_resets SET expira_em = NOW() - INTERVAL '1 minute' WHERE escopo = 'ead-link' AND usado_em IS NULL`;
  assert.equal((await cliente().post('/ead/api/entrar', { token: lk3.token })).status, 400, 'link vencido');
  ok('link vencido recusado; redirect externo vira /ead/meus-cursos');

  // Resposta igual com e sem conta; no máximo 3 links por e-mail em 15 min.
  const n0 = emails.length;
  const sem = await (await cliente().post('/ead/api/link-acesso', { email: 'ninguem@teste.test' })).json();
  const com = await (await cliente().post('/ead/api/link-acesso', { email: 'bia@teste.test' })).json();
  assert.deepEqual(sem, com, 'resposta não revela se a conta existe');
  assert.equal(emails.length, n0 + 1);
  await cliente().post('/ead/api/link-acesso', { email: 'bia@teste.test' });
  await cliente().post('/ead/api/link-acesso', { email: 'bia@teste.test' });
  await cliente().post('/ead/api/link-acesso', { email: 'bia@teste.test' });
  assert.equal(emails.filter(e => e.to === 'bia@teste.test' && /link de acesso/.test(e.subject)).length, 3, 'limite por e-mail');
  ok('pedido de link: mesma resposta com ou sem conta, 3 por e-mail a cada 15 min');

  // ── Ativação: activation uma vez, paywall_view uma vez por sessão ──
  r = await ana.post(`/ead/api/lesson/${a1.id}/complete`);
  assert.equal(r.status, 200);
  await ana.post(`/ead/api/lesson/${a1.id}/complete`);
  const act = await eventos('activation');
  assert.equal(act.length, 1);
  assert.deepEqual([act[0].props.curso, act[0].props.modo], ['iso-9001-2015-interpretacao', 'aula-gratis']);
  for (let i = 0; i < 2; i++) assert.equal((await ana.post('/ead/api/player/iso-9001-2015-interpretacao/oferta-vista', { momento: 'fim-aula' })).status, 204);
  const pw = await eventos('paywall_view');
  assert.equal(pw.length, 1);
  assert.deepEqual([pw[0].props.curso, pw[0].props.momento, pw[0].props.preco], ['iso-9001-2015-interpretacao', 'fim-aula', 197]);
  assert.equal((await cliente().post('/ead/api/player/iso-9001-2015-interpretacao/oferta-vista')).status, 401);
  ok('activation na 1ª aula concluída (uma vez); paywall_view uma vez por sessão e curso');

  // O navegador não fabrica evento do funil.
  const { registrar } = await imp('telemetry.js');
  const g = await registrar(sql, [{ event: 'signup', session_id: 'sessaofalsa123' }, { event: 'purchase', props: { valor: 999 } }, { event: 'cancel' }]);
  assert.equal(g.gravados, 0);
  assert.equal((await eventos('purchase')).length, 0);
  ok('POST /api/telemetry descarta signup, purchase e cancel vindos do navegador');

  // ── Primeiros passos e senha opcional ──
  let ob = await (await ana.get('/ead/api/onboarding')).json();
  assert.deepEqual([ob.conta, ob.aula1, ob.quiz, ob.certificado, ob.matriculado, ob.senha_definida], [true, true, false, false, false, false]);
  assert.equal((await ana.post('/ead/api/minha-senha', { senha: 'curta' })).status, 400);
  assert.equal((await ana.post('/ead/api/minha-senha', { senha: 'senha-da-ana-1' })).status, 200);
  assert.equal((await cliente().post('/ead/api/login', { email: 'ana@teste.test', senha: 'senha-da-ana-1' })).status, 200);
  ok('onboarding marca conta e 1ª aula; senha criada depois funciona no login');

  // ── Matrícula, prova final e próximo curso ──
  const [ped] = await sql`INSERT INTO ead_orders (user_id, course_id, valor, status, paid_at) VALUES (${u.id}, ${ca.id}, 197, 'aprovado', NOW()) RETURNING id`;
  await sql`INSERT INTO ead_enrollments (user_id, course_id, order_id) VALUES (${u.id}, ${ca.id}, ${ped.id})`;
  r = await ana.post('/ead/api/quiz/iso-9001-2015-interpretacao/submit', { answers: { [q1.id]: 1 }, isFinal: true });
  const qz = await r.json();
  assert.equal(qz.passed, true);
  assert.match(qz.certificateCode, /^AT-/);
  assert.deepEqual([qz.proximo.slug, Number(qz.proximo.preco)], ['auditor-interno-iso-9001', 297]);
  ob = await (await ana.get('/ead/api/onboarding')).json();
  assert.deepEqual([ob.quiz, ob.certificado, ob.matriculado, ob.proximo.slug], [true, true, true, 'auditor-interno-iso-9001']);
  // Já tem o próximo: a trilha pula para o seguinte que estiver ativo.
  await sql`UPDATE ead_courses SET ativo = FALSE WHERE id = ${cb.id}`;
  ob = await (await ana.get('/ead/api/onboarding')).json();
  assert.equal(ob.proximo, null, 'curso inativo não é oferecido e não há outro ativo na trilha');
  await sql`UPDATE ead_courses SET ativo = TRUE WHERE id = ${cb.id}`;
  assert.equal((await ana.post(`/ead/api/lesson/${a2.id}/complete`)).status, 200);
  assert.equal((await eventos('activation')).length, 1, 'activation não repete com a matrícula');
  ok('prova final aprovada: certificado e próximo curso da trilha (ead/proximo.js)');

  console.log('\nATIVAÇÃO DO EAD OK NO POSTGRES (PGlite)');
} finally {
  srv.close();
  srvResend.close();
}
process.exit(process.exitCode || 0);
