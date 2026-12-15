// Teste de integração do funil (13/12/2026), no PGlite e por HTTP dentro do
// processo: /admin/growth e o bloco do /admin/crescimento contam cada etapa do EAD
// (visita → oferta → cadastro → 1ª aula → paywall → checkout → pagamento) e da
// consultoria (/contratar → pedido → pago), com % por etapa, receita sem estorno e
// conversão por origem em 7, 30 e 90 dias. Confere também a proteção das rotas.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const imp = (p) => import(pathToFileURL(join(raiz, p)).href);
const ok = (m) => console.log('ok  ' + m);

const ADMIN_KEY = 'chave-admin-do-teste';
const SERVICO = 'chave-de-servico-do-teste-com-mais-de-32-caracteres';
process.env.DATABASE_URL = 'postgres://teste@127.0.0.1:1/funil';
process.env.ADMIN_API_KEY = SERVICO;
delete process.env.RESEND_API_KEY; delete process.env.ASAAS_API_KEY; delete process.env.OUTBOUND_ATIVO;

const { neon } = await import('@neondatabase/serverless');
const sql = neon('x');
await (await imp('db/migrate.js')).runMigrations(sql);

// ── Dados: 3 visitas à página do curso, 2 viram oferta vista, 2 cadastros (google e
// sem utm), 1 aula concluída, 1 paywall, 2 checkouts e 1 pagamento de R$ 197. Um
// pagamento antigo (40 dias) só entra em 90 dias; uma venda estornada não entra.
const dias = (d) => new Date(Date.now() - d * 86400_000).toISOString();
for (const [s, path] of [['s1aaaaaaaa', '/ead/curso/iso-9001-2015-interpretacao'], ['s2aaaaaaaa', '/ead/curso/iso-9001-2015-interpretacao'], ['s3aaaaaaaa', '/ead/curso/5s-pratica-industrial/aula-gratis'], ['s4aaaaaaaa', '/contratar'], ['s5aaaaaaaa', '/contratar'], ['s6aaaaaaaa', '/blog/x']]) {
  await sql`INSERT INTO telemetry_events (ts, event, session_id, props) VALUES (${dias(1)}, 'page_view', ${s}, ${JSON.stringify({ path, contagem: 'sem_cookie' })}::jsonb)`;
}
await sql`INSERT INTO telemetry_events (ts, event, session_id, props) VALUES (${dias(1)}, 'cta_view', 's1aaaaaaaa', '{"local":"ead-curso-comprar-iso-9001-2015-interpretacao"}'::jsonb)`;
await sql`INSERT INTO telemetry_events (ts, event, session_id, props) VALUES (${dias(1)}, 'cta_view', 's2aaaaaaaa', '{"local":"ead-curso-aula-gratis-iso-9001-2015-interpretacao"}'::jsonb)`;
await sql`INSERT INTO telemetry_events (ts, event, session_id, props) VALUES (${dias(1)}, 'cta_view', 's6aaaaaaaa', '{"local":"whatsapp"}'::jsonb)`;
await sql`INSERT INTO telemetry_events (ts, event, person_id, props) VALUES (${dias(1)}, 'paywall_view', 'p1', '{"curso":"iso-9001-2015-interpretacao"}'::jsonb)`;
const [c] = await sql`INSERT INTO ead_courses (slug, titulo, carga_horaria, preco, ativo) VALUES ('iso-9001-2015-interpretacao', 'ISO', '12h', 197, true) RETURNING id`;
const [m] = await sql`INSERT INTO ead_modules (course_id, titulo, ordem) VALUES (${c.id}, 'M', 1) RETURNING id`;
const [l] = await sql`INSERT INTO ead_lessons (module_id, slug, titulo, conteudo, ordem) VALUES (${m.id}, 'a', 'A', 'x', 1) RETURNING id`;
const [u1] = await sql`INSERT INTO ead_users (email, senha_hash, nome, utm_source, created_at) VALUES ('a@t.test', 'x', 'A', 'google', ${dias(2)}) RETURNING id`;
await sql`INSERT INTO ead_users (email, senha_hash, nome, created_at) VALUES ('b@t.test', 'x', 'B', ${dias(3)})`;
await sql`INSERT INTO ead_users (email, senha_hash, nome, utm_source, created_at) VALUES ('velho@t.test', 'x', 'V', 'newsletter', ${dias(60)})`;
await sql`INSERT INTO ead_progress (user_id, lesson_id, completed, completed_at) VALUES (${u1.id}, ${l.id}, true, ${dias(2)})`;
const atr = (src) => JSON.stringify({ ft: { utm_source: src }, lt: { utm_source: src } });
const conv = (ev, tipo, id, valor, d, src, estornada = false) => sql`
  INSERT INTO conversoes (event_id, evento, ref_tipo, ref_id, ts, valor, canal, atribuicao, estornada_em)
  VALUES (${ev + ':' + tipo + ':' + id}, ${ev}, ${tipo}, ${id}, ${dias(d)}, ${valor}, 'x', ${src ? atr(src) : null}::jsonb, ${estornada ? dias(d) : null})`;
await conv('checkout_started', 'ead_order', 1, 197, 2, 'google');
await conv('checkout_started', 'ead_order', 2, 197, 3, null);
await conv('payment_succeeded', 'ead_order', 1, 197, 2, 'google');
await conv('payment_succeeded', 'ead_order', 9, 297, 40, 'newsletter');           // antigo: só em 90 dias
await conv('checkout_started', 'ead_order', 3, 197, 4, 'google');
await conv('payment_succeeded', 'ead_order', 3, 197, 4, 'google', true);           // estornada: nunca conta
await conv('checkout_started', 'consultoria_pedido', 7, 5400, 5, 'google');
await conv('payment_succeeded', 'consultoria_pedido', 7, 5400, 5, 'google');

// ── Roteador de crescimento com a mesma barreira do server.js ──
const express = (await import('express')).default;
const { router } = await imp('growth/routes.js');
const adminAuth = (req, res, next) => (req.headers.authorization === 'Bearer ' + ADMIN_KEY ? next() : res.status(401).json({ error: 'Não autorizado' }));
const app = express();
app.use(express.json());
app.use(router({ adminAuth, send404: (res) => res.status(404).end() }));
const srv = app.listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const B = `http://127.0.0.1:${srv.address().port}`;

try {
  // Proteção: sem chave, a página estática (sem dado); a API pede o Bearer.
  let r = await fetch(B + '/admin/growth');
  let html = await r.text();
  assert.equal(r.status, 200);
  assert.match(html, /Chave de administração/);
  assert.doesNotMatch(html, /Funil dos cursos EAD/);
  assert.equal((await fetch(B + '/api/admin/growth')).status, 401);
  assert.equal((await fetch(B + '/api/admin/growth', { headers: { Authorization: 'Bearer errada' } })).status, 401);
  assert.doesNotMatch(await (await fetch(B + '/admin/growth', { headers: { 'X-Admin-Key': 'errada-errada-errada-errada-errada-errada' } })).text(), /Funil dos cursos EAD/);
  ok('/admin/growth sem chave: página que pede a chave; /api/admin/growth exige o Bearer');

  r = await fetch(B + '/api/admin/growth?dias=30', { headers: { Authorization: 'Bearer ' + ADMIN_KEY } });
  assert.equal(r.status, 200);
  const { dados, html: bloco } = await r.json();
  const j7 = dados.janelas.find(j => j.dias === 7), j90 = dados.janelas.find(j => j.dias === 90);
  assert.deepEqual(j7.ead.map(e => e.qtd), [3, 2, 2, 1, 1, 3, 1], 'visita, oferta, cadastro, aula 1, paywall, checkout, pagamento');
  assert.deepEqual(j7.consultoria.map(e => e.qtd), [2, 1, 1]);
  assert.deepEqual(j7.receita, { ead: 197, consultoria: 5400 });
  assert.deepEqual(j90.receita, { ead: 494, consultoria: 5400 }, '90 dias inclui o pagamento antigo, nunca o estornado');
  assert.equal(j90.ead[2].qtd, 3, 'cadastro de 60 dias entra em 90');
  ok('funil EAD 3 → 2 → 2 → 1 → 1 → 3 → 1 e consultoria 2 → 1 → 1; receita sem estorno');

  // % por etapa: 2/3 = 66,7%, 1/2 = 50%; sem base, "—".
  assert.match(bloco, /66,7%/);
  assert.match(bloco, /50%/);
  const { taxa } = await imp('growth/funil.js');
  assert.equal(taxa(1, 0), '—');
  assert.equal(taxa(1, 3), '33,3%');
  ok('taxa de passagem por etapa (66,7%, 50%, — sem base)');

  // Conversão por origem (30 dias): google tem cadastro, 2 checkouts, 2 pagamentos e R$ 5.597.
  const g = dados.origens.find(o => o.origem === 'google');
  assert.deepEqual([g.cadastros, g.checkouts, g.pagamentos, g.receita], [1, 3, 2, 5597]);
  const sem = dados.origens.find(o => o.origem === '(sem utm)');
  assert.deepEqual([sem.cadastros, sem.checkouts, sem.pagamentos], [1, 1, 0]);
  assert.ok(!dados.origens.some(o => o.origem === 'newsletter'), 'newsletter só em 90 dias');
  const d90 = (await (await fetch(B + '/api/admin/growth?dias=90', { headers: { Authorization: 'Bearer ' + ADMIN_KEY } })).json()).dados;
  assert.deepEqual(d90.origens.find(o => o.origem === 'newsletter').receita, 297);
  ok('conversão por origem (utm_source) em 30 e 90 dias');

  // Com a chave de serviço (Prospecta): página inteira montada no servidor.
  html = await (await fetch(B + '/admin/growth?dias=7', { headers: { 'X-Admin-Key': SERVICO } })).text();
  assert.match(html, /Funil dos cursos EAD/);
  assert.match(html, /Funil da consultoria/);
  assert.match(html, /Conversão por origem/);
  assert.match(html, /noindex/);
  assert.doesNotMatch(html, /@t\.test/, 'nenhum e-mail no painel');
  ok('/admin/growth com X-Admin-Key: funil, receita e origem montados no servidor, sem dado pessoal');

  // Bloco reaproveitado no /admin/crescimento, com o texto de visitas corrigido.
  const { dadosPainel, htmlPainel } = await imp('growth/painel.js');
  const painel = htmlPainel(await dadosPainel(sql));
  assert.match(painel, /Funil dos cursos EAD/);
  assert.doesNotMatch(painel, /Visitas contam só quem aceitou/);
  assert.match(painel, /sem cookie e sem dado pessoal/);
  ok('/admin/crescimento traz o mesmo funil e o texto certo sobre a contagem de visitas');

  console.log('\nPAINEL DO FUNIL OK NO POSTGRES (PGlite)');
} finally {
  srv.close();
}
process.exit(process.exitCode || 0);
