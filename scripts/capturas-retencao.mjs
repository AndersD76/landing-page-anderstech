// Capturas de tela da frente D (15/12/2026): oferta antes do reembolso e bloco de
// indicação/consultoria em "Meus cursos", em 1440 e 375 px, com Postgres em memória
// (PGlite) e dados de exemplo. Nada de banco de produção nem Asaas.
// Uso: node --import ./test/integracao/registra.mjs scripts/capturas-retencao.mjs
// Saída: growth/screenshots/dg-*.png. Usa o Edge instalado se o Chromium do Playwright faltar.
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(join(raiz, p)).href);
process.env.DATABASE_URL = 'postgres://teste@127.0.0.1:1/capturas';
for (const k of ['RESEND_API_KEY', 'ASAAS_API_KEY', 'REGUA_ATIVA']) delete process.env[k];
const { neon } = await import('@neondatabase/serverless');
const sql = neon('x');
await (await imp('db/migrate.js')).runMigrations(sql);
const cursos = [
  ['iso-9001-2015-interpretacao', 'Interpretação da ISO 9001', 197, '16 horas'],
  ['5s-pratica-industrial', '5S na prática industrial', 197, '8 horas'],
  ['auditor-interno-iso-9001', 'Auditor Interno ISO 9001', 297, '16 horas'],
];
const ids = {};
for (const [slug, titulo, preco, ch] of cursos) {
  const [c] = await sql`INSERT INTO ead_courses (slug, titulo, carga_horaria, preco, ativo, ordem) VALUES (${slug}, ${titulo}, ${ch}, ${preco}, true, 1) RETURNING id`;
  const [mo] = await sql`INSERT INTO ead_modules (course_id, titulo, ordem) VALUES (${c.id}, 'Módulo 1', 1) RETURNING id`;
  const aulas = [];
  for (let i = 1; i <= 4; i++) aulas.push((await sql`INSERT INTO ead_lessons (module_id, slug, titulo, conteudo, ordem) VALUES (${mo.id}, ${slug + i}, ${'Aula ' + i}, '<p>x</p>', ${i}) RETURNING id`)[0].id);
  ids[slug] = { id: c.id, aulas };
}
const express = (await import('express')).default;
const session = (await import('express-session')).default;
const { eadRouter } = await imp('ead/routes.js');
const { router: growthRouter } = await imp('growth/routes.js');
const app = express();
app.use(express.json());
app.use(session({ secret: 'cap', resave: false, saveUninitialized: false }));
app.use(eadRouter);
app.use(growthRouter({ adminAuth: (q, s, n) => n(), send404: (res) => res.sendStatus(404) }));
app.use(express.static(raiz, { index: false }));
const srv = app.listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
const B = `http://127.0.0.1:${srv.address().port}`;
const r = await fetch(B + '/ead/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: 'Ana Souza', email: 'ana@exemplo.test', senha: 'segredo1' }) });
const ck = r.headers.get('set-cookie').split(';')[0];
const uid = (await r.json()).user.id;
const compra = async (slug, dias) => {
  const c = ids[slug];
  const [o] = await sql`INSERT INTO ead_orders (user_id, course_id, valor, status, paid_at, asaas_payment_id, metodo) VALUES (${uid}, ${c.id}, 197, 'aprovado', ${new Date(Date.now() - dias * 86400000).toISOString()}, 'pay_x', 'PIX') RETURNING id`;
  await sql`INSERT INTO ead_enrollments (user_id, course_id, order_id) VALUES (${uid}, ${c.id}, ${o.id})`;
};
await compra('iso-9001-2015-interpretacao', 1);
await compra('auditor-interno-iso-9001', 40);
for (const l of ids['auditor-interno-iso-9001'].aulas) await sql`INSERT INTO ead_progress (user_id, lesson_id, completed, completed_at) VALUES (${uid}, ${l}, true, NOW())`;
await sql`INSERT INTO ead_certificates (user_id, course_id, code) VALUES (${uid}, ${ids['auditor-interno-iso-9001'].id}, 'AT-EXEMPLO-1')`;
await sql`INSERT INTO ead_progress (user_id, lesson_id, completed, completed_at) VALUES (${uid}, ${ids['iso-9001-2015-interpretacao'].aulas[0]}, true, NOW())`;
const { chromium } = await import('playwright');
let browser;
try { browser = await chromium.launch(); } catch { browser = await chromium.launch({ channel: 'msedge' }); }
const saida = join(raiz, 'growth', 'screenshots');
mkdirSync(saida, { recursive: true });
for (const largura of [1440, 375]) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: largura > 500 ? 900 : 800 }, deviceScaleFactor: 1 });
  await ctx.addCookies([{ name: ck.split('=')[0], value: ck.split('=').slice(1).join('='), url: B }]);
  const p = await ctx.newPage();
  await p.goto(B + '/ead/meus-cursos', { waitUntil: 'networkidle' });
  // Aviso de cookies respondido ("não"): a captura mostra a tela, não o aviso.
  if (await p.locator('#ckNo').isVisible().catch(() => false)) await p.click('#ckNo');
  await p.waitForSelector('#indicacaoBox', { state: 'visible' });
  await p.locator('#consultoriaBox').scrollIntoViewIfNeeded();
  await p.screenshot({ path: join(saida, `dg-indicacao-${largura}.png`), fullPage: true });
  await p.click('[data-reembolso]');
  await p.waitForSelector('#rmTroca', { state: 'visible' });
  await p.screenshot({ path: join(saida, `dg-cancelamento-${largura}.png`) });
  console.log('capturas em', largura);
  await ctx.close();
}
await browser.close(); srv.close(); process.exit(0);
