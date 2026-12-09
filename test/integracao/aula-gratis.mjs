// Teste de integração da aula grátis do EAD (08/12/2026), no PGlite e por HTTP
// dentro do processo: o servidor inteiro do fluxos-http.mjs guarda a sessão no
// Postgres de verdade (connect-pg-simple), então aqui o roteador do EAD sobe com
// sessão em memória. Cobre: só a 1ª aula abre sem matrícula, a ordem das aulas
// com empate, o e-mail de 24 h (um por pessoa e curso, com descadastro, e que
// não sai para quem comprou nem para e-mail suprimido) e as páginas públicas.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const imp = (p) => import(pathToFileURL(join(raiz, p)).href);
const ok = (m) => console.log('ok  ' + m);

// ead/routes.js cria o cliente do banco ao ser importado: a URL só precisa existir
// (o gancho troca o Neon pelo PGlite). Sem Resend e sem Asaas.
process.env.DATABASE_URL = 'postgres://teste@127.0.0.1:1/aula-gratis';
delete process.env.RESEND_API_KEY; delete process.env.ASAAS_API_KEY;
delete process.env.REGUA_ATIVA; delete process.env.OUTBOUND_ATIVO; delete process.env.EAD_EMAIL_AULA_GRATIS;

const { neon } = await import('@neondatabase/serverless');
const sql = neon('x');
const { runMigrations } = await imp('db/migrate.js');
await runMigrations(sql);

// Curso pequeno: dois módulos com a mesma `ordem` e duas aulas empatadas no 1º
// módulo, para provar que "a 1ª aula" é a mesma em todo lugar (desempate por id).
const [curso] = await sql`INSERT INTO ead_courses (slug, titulo, subtitulo, carga_horaria, preco, preco_original, publico, prerequisito, objetivo, ativo, ordem)
  VALUES ('curso-teste', 'Curso de Teste', 'Sub', '6 horas', 197, 347, 'Quem testa', 'Nenhum', 'Aprender a testar.', true, 1) RETURNING id`;
const [mA] = await sql`INSERT INTO ead_modules (course_id, titulo, descricao, ordem) VALUES (${curso.id}, 'Módulo A', 'Base', 1) RETURNING id`;
const [mB] = await sql`INSERT INTO ead_modules (course_id, titulo, ordem) VALUES (${curso.id}, 'Módulo B', 1) RETURNING id`;
const longa = 'Introdução pública da aula. ' + 'texto '.repeat(80);
const [a1] = await sql`INSERT INTO ead_lessons (module_id, slug, titulo, duracao, conteudo, entregavel_titulo, ordem)
  VALUES (${mA.id}, 'a1', 'Aula 1', '20 min', ${'<h2>Aula 1</h2><p>' + longa + '</p><h3>Tópico fechado</h3><p>Só com a conta.</p><div class="quiz-inline" data-correct="a"></div>'}, 'Checklist de teste', 1) RETURNING id`;
const [a2] = await sql`INSERT INTO ead_lessons (module_id, slug, titulo, duracao, conteudo, ordem) VALUES (${mA.id}, 'a2', 'Aula 2', '15 min', '<p>Conteúdo pago 2</p>', 1) RETURNING id`;
const [b1] = await sql`INSERT INTO ead_lessons (module_id, slug, titulo, conteudo, ordem) VALUES (${mB.id}, 'b1', 'Aula B1', '<p>Conteúdo pago B1</p>', 0) RETURNING id`;
const [inativo] = await sql`INSERT INTO ead_courses (slug, titulo, carga_horaria, preco, ativo) VALUES ('curso-inativo', 'Inativo', '2h', 97, false) RETURNING id`;
const [mI] = await sql`INSERT INTO ead_modules (course_id, titulo, ordem) VALUES (${inativo.id}, 'M', 1) RETURNING id`;
const [i1] = await sql`INSERT INTO ead_lessons (module_id, slug, titulo, conteudo, ordem) VALUES (${mI.id}, 'i1', 'I1', '<p>x</p>', 1) RETURNING id`;

// ── Regra de acesso direto no banco ──
const ag = await imp('ead/aula-gratis.js');
const [semConta] = await sql`INSERT INTO ead_users (email, senha_hash, nome) VALUES ('sem@teste.test', 'x', 'Sem') RETURNING id`;
assert.equal((await ag.acessoAula(sql, semConta.id, a1.id)).nivel, 'aula-gratis');
assert.equal((await ag.acessoAula(sql, semConta.id, a2.id)).nivel, null, 'aula 2 empatada em ordem com a 1ª, id maior');
assert.equal((await ag.acessoAula(sql, semConta.id, b1.id)).nivel, null, 'módulo B empatado com o A, id maior');
assert.equal((await ag.acessoAula(sql, semConta.id, i1.id)).nivel, null, 'curso inativo não abre aula grátis');
assert.equal((await ag.acessoAula(sql, semConta.id, 999999)).existe, false);
assert.equal((await ag.acessoAula(sql, semConta.id, NaN)).existe, false);
assert.equal((await ag.primeiraAula(sql, curso.id)).id, a1.id);
ok('acesso: sem matrícula só a 1ª aula de curso ativo, com desempate por id');

// ── HTTP: roteador do EAD com sessão em memória ──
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
  };
}

try {
  const men = await imp('growth/mensageria.js');
  const anon = cliente();

  // Páginas públicas: a do curso (produto) e o começo da aula.
  let r = await anon.get('/ead/curso/curso-teste');
  const pg = await r.text();
  assert.equal(r.status, 200);
  assert.match(pg, /<title>Curso de Teste: curso online com certificado \| Anders Tech<\/title>/);
  const ld = [...pg.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
  const course = ld.find(x => x['@type'] === 'Course');
  assert.equal(course.hasCourseInstance.courseWorkload, 'PT6H');
  assert.equal(course.offers.price, '197.00');
  assert.equal(course.syllabusSections.length, 2);
  assert.ok(ld.some(x => x['@type'] === 'FAQPage') && ld.some(x => x['@type'] === 'BreadcrumbList'));
  assert.match(pg, /href="\/ead\/curso\/curso-teste\/comecar"/);
  assert.equal((pg.match(/Grátis com a conta/g) || []).length, 1);
  assert.doesNotMatch(pg, /Conteúdo pago/);
  r = await anon.get('/ead/curso/curso-teste/aula-gratis');
  const prev = await r.text();
  assert.equal(r.status, 200);
  assert.match(prev, /Introdução pública da aula/);
  assert.doesNotMatch(prev, /Só com a conta/, 'a página pública não entrega a aula inteira');
  assert.match(prev, /<li>Tópico fechado<\/li>/);
  assert.equal((await anon.get('/ead/curso/curso-inativo')).status, 404);
  ok('página do curso com Course/Offer (PT6H), FAQ e migalhas; página pública só com o começo da aula');

  // Porta da aula grátis: sem conta vai ao cadastro, que volta ao player.
  r = await anon.get('/ead/curso/curso-teste/comecar');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/ead/registro?aula=curso-teste&redirect=%2Fead%2Fplayer%2Fcurso-teste');
  assert.equal((await anon.get('/ead/api/player/curso-teste')).status, 401);

  // Cadastro e aula grátis.
  const ana = cliente();
  r = await ana.post('/ead/api/register', { nome: 'Ana Souza', email: 'Ana@Teste.test', senha: 'segredo1' });
  assert.equal(r.status, 200);
  const anaId = (await r.json()).user.id;
  assert.equal((await ana.get('/ead/curso/curso-teste/comecar')).headers.get('location'), '/ead/player/curso-teste');
  assert.equal((await ana.get('/ead/login?redirect=//evil.test/x')).headers.get('location'), '/ead/meus-cursos', 'redirecionamento aberto');
  assert.equal((await ana.get('/ead/registro?redirect=/ead/player/curso-teste')).headers.get('location'), '/ead/player/curso-teste');

  r = await ana.get('/ead/api/player/curso-teste');
  const pl = await r.json();
  assert.equal(pl.acesso, 'aula-gratis');
  const aulas = pl.modules.flatMap(m => m.aulas);
  assert.deepEqual(aulas.map(a => [a.id, a.bloqueada]), [[a1.id, false], [a2.id, true], [b1.id, true]]);
  assert.ok(aulas.every(a => !('conteudo' in a)), 'player não manda conteúdo de aula');
  assert.deepEqual([pl.oferta.total_aulas, pl.oferta.total_modulos, pl.oferta.modelos, Number(pl.oferta.preco)], [3, 2, 1, 197]);
  r = await ana.get('/ead/api/lesson/' + a1.id);
  const l1 = await r.json();
  assert.equal(r.status, 200);
  assert.equal(l1.aula_gratis, true);
  assert.equal(l1.next, null, 'na aula grátis o fim leva à oferta, não à aula 2');
  assert.match(l1.conteudo, /Só com a conta/);
  for (const id of [a2.id, b1.id]) {
    assert.equal((await ana.get('/ead/api/lesson/' + id)).status, 403);
    assert.equal((await ana.post(`/ead/api/lesson/${id}/complete`)).status, 403);
    assert.equal((await ana.get('/ead/api/template/' + id)).status, 403);
  }
  assert.equal((await ana.get('/ead/api/quiz/curso-teste')).status, 403, 'avaliação final continua só com matrícula');
  assert.equal((await ana.get('/ead/api/player/curso-inativo')).status, 403);
  assert.equal((await ana.get('/ead/api/lesson/' + i1.id)).status, 403);
  ok('cadastro → player só com a 1ª aula aberta; aulas pagas, template, quiz e curso inativo bloqueados');

  r = await ana.post(`/ead/api/lesson/${a1.id}/complete`);
  assert.deepEqual(await r.json(), { ok: true, aula_gratis: true });
  const [p1] = await sql`SELECT completed_at FROM ead_progress WHERE user_id = ${anaId} AND lesson_id = ${a1.id}`;
  await new Promise(res => setTimeout(res, 20));
  await ana.post(`/ead/api/lesson/${a1.id}/complete`);
  const [p2] = await sql`SELECT completed_at FROM ead_progress WHERE user_id = ${anaId} AND lesson_id = ${a1.id}`;
  assert.equal(new Date(p2.completed_at).getTime(), new Date(p1.completed_at).getTime(), 'reconcluir não empurra a data do "usou"');
  const filaAna = await sql`SELECT tipo, chave, email, agendada_para FROM mensagens WHERE ref_tipo = 'ead_aula1' AND ref_id = ${anaId + ':' + curso.id}`;
  assert.equal(filaAna.length, 1, 'um e-mail por pessoa e curso');
  assert.deepEqual([filaAna[0].tipo, filaAna[0].chave, filaAna[0].email], ['aluno', 'ead-aula1-24h', 'ana@teste.test']);
  const horas = (new Date(filaAna[0].agendada_para).getTime() - Date.now()) / 3600_000;
  assert.ok(horas > 23.5 && horas <= 24, 'agendado para 24 h depois: ' + horas);
  const gr = await (await ana.get('/ead/api/aulas-gratis')).json();
  assert.deepEqual(gr.map(c => [c.slug, c.aula1_concluida]), [['curso-teste', true]], 'curso inativo fora da lista');
  ok('concluir a aula grátis: 1ª data mantida e um e-mail agendado para 24 h depois');

  // Outros dois alunos: um compra antes das 24 h, o outro pede para sair.
  const bia = cliente();
  const biaId = (await (await bia.post('/ead/api/register', { nome: 'Bia', email: 'bia@teste.test', senha: 'segredo1' })).json()).user.id;
  await bia.post(`/ead/api/lesson/${a1.id}/complete`);
  const [ped] = await sql`INSERT INTO ead_orders (user_id, course_id, valor, status, paid_at) VALUES (${biaId}, ${curso.id}, 197, 'aprovado', NOW()) RETURNING id`;
  await sql`INSERT INTO ead_enrollments (user_id, course_id, order_id) VALUES (${biaId}, ${curso.id}, ${ped.id})`;
  const biaPl = await (await bia.get('/ead/api/player/curso-teste')).json();
  assert.equal(biaPl.acesso, 'completo');
  assert.ok(!('oferta' in biaPl) && biaPl.modules.flatMap(m => m.aulas).every(a => !a.bloqueada));
  const biaL1 = await (await bia.get('/ead/api/lesson/' + a1.id)).json();
  assert.equal(biaL1.next.id, a2.id);
  assert.equal((await bia.get('/ead/api/lesson/' + b1.id)).status, 200);
  const cris = cliente();
  await cris.post('/ead/api/register', { nome: 'Cris', email: 'cris@teste.test', senha: 'segredo1' });
  await cris.post(`/ead/api/lesson/${a1.id}/complete`);
  await sql`INSERT INTO supressao (email, motivo) VALUES ('cris@teste.test', 'teste')`;

  // Fila 25 h depois, com régua e outbound desligados: só o 'aluno' sai.
  const mandados = [];
  const resendFalso = { emails: { send: async (m) => { mandados.push(m); return { id: 'x' }; } } };
  const res1 = await men.processarFila(sql, resendFalso, { agora: Date.now() + 25 * 3600_000 });
  assert.equal(res1.enviadas, 1);
  assert.equal(mandados.length, 1);
  const em = mandados[0];
  assert.equal(em.to, 'ana@teste.test');
  assert.match(em.from, /^Anders Tech Cursos </);
  assert.equal(em.subject, 'Ana, você concluiu a 1ª aula de Curso de Teste');
  assert.match(em.headers['List-Unsubscribe'], /\/sair\/[a-f0-9]{36}>/);
  assert.equal(em.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  const html = decodeURIComponent(em.html);
  assert.match(html, /\/ead\/checkout\/curso-teste\?utm_source=anderstech&utm_medium=email&utm_campaign=aula-gratis&utm_content=aula1-24h/);
  assert.match(html, /mais 2 aulas em 2 módulos, 1 modelo para baixar/);
  assert.match(em.html, /R\$\s?197,00/);
  assert.match(em.html, /Não quero mais receber/);
  const st = Object.fromEntries((await sql`SELECT email, status FROM mensagens WHERE ref_tipo = 'ead_aula1'`).map(x => [x.email, x.status]));
  assert.deepEqual(st, { 'ana@teste.test': 'enviada', 'bia@teste.test': 'sem_sentido', 'cris@teste.test': 'suprimida' });
  assert.equal((await men.processarFila(sql, resendFalso, { agora: Date.now() + 26 * 3600_000 })).enviadas, 0);
  ok('fila: e-mail de 24 h com UTM e descadastro; quem comprou e quem saiu não recebem; não repete');

  // Fila parada por mais de 3 dias: o "24 h depois" perdeu o sentido.
  const [dani] = await sql`INSERT INTO ead_users (email, senha_hash, nome) VALUES ('dani@teste.test', 'x', 'Dani') RETURNING id`;
  assert.equal(await men.aoConcluirAulaGratis(sql, { userId: dani.id, courseId: curso.id, email: 'dani@teste.test', quando: Date.now() - 5 * 86400_000 }), true);
  assert.equal(await men.aoConcluirAulaGratis(sql, { userId: dani.id, courseId: curso.id, email: 'dani@teste.test' }), false, 'dedupe');
  await men.processarFila(sql, resendFalso);
  assert.equal(mandados.length, 1);
  assert.equal((await sql`SELECT status FROM mensagens WHERE email = 'dani@teste.test'`)[0].status, 'sem_sentido');
  // Desligado no Railway: não agenda nem envia.
  process.env.EAD_EMAIL_AULA_GRATIS = 'false';
  assert.equal(await men.aoConcluirAulaGratis(sql, { userId: semConta.id, courseId: curso.id, email: 'sem@teste.test' }), false);
  assert.equal((await men.processarFila(sql, resendFalso)).motivo, 'desligado');
  delete process.env.EAD_EMAIL_AULA_GRATIS;
  ok('fila parada há mais de 3 dias não envia; EAD_EMAIL_AULA_GRATIS=false desliga');

  console.log('\nAULA GRÁTIS OK NO POSTGRES (PGlite)');
} finally {
  srv.close();
}
process.exit(process.exitCode || 0);
