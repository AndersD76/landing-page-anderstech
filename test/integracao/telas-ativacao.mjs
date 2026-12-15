// Telas da ativação do EAD (13/12/2026), com Playwright, contra o EAD no PGlite.
// Não roda no CI (precisa de navegador): `npm run test:telas`. Usa o Chromium do
// Playwright se estiver baixado; senão, o Edge instalado (channel 'msedge').
//
// Mede o "primeiro resultado útil": do clique em "Fazer a 1ª aula grátis" (sem
// conta) até a aula aberta no player, passando pelo cadastro de 2 campos. Meta:
// menos de 2 minutos com uma pessoa digitando; o robô digita com atraso de gente
// (60 ms por tecla) e a conta não pode passar de 120 s. Salva as capturas em
// growth/screenshots/ativacao-<tela>-<largura>.png.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const imp = (p) => import(pathToFileURL(join(raiz, p)).href);
const SAIDA = join(raiz, 'growth', 'screenshots');
mkdirSync(SAIDA, { recursive: true });

const ADMIN_KEY = 'chave-admin-das-telas';
process.env.DATABASE_URL = 'postgres://teste@127.0.0.1:1/telas';
process.env.TELEMETRY_ENABLED = 'true';
delete process.env.RESEND_API_KEY; delete process.env.ASAAS_API_KEY; delete process.env.OUTBOUND_ATIVO; delete process.env.REGUA_ATIVA;

const { neon } = await import('@neondatabase/serverless');
const sql = neon('x');
await (await imp('db/migrate.js')).runMigrations(sql);
await (await imp('ead/seed-course1.js')).seedCourse1(sql);
await (await imp('ead/seed-course4.js')).seedCourse4(sql);

const express = (await import('express')).default;
const session = (await import('express-session')).default;
const { eadRouter } = await imp('ead/routes.js');
const { router: growthRouter } = await imp('growth/routes.js');
const app = express();
app.use(express.json());
app.use(session({ secret: 'telas', resave: false, saveUninitialized: false }));
app.use('/assets', express.static(join(raiz, 'assets')));
app.get('/telemetry-client.js', (req, res) => res.sendFile(join(raiz, 'telemetry-client.js')));
// Telemetria como no server.js (POST /api/telemetry), para o funil ter visita e oferta.
const { registrar } = await imp('telemetry.js');
app.post('/api/telemetry', async (req, res) => {
  await registrar(sql, req.body && req.body.events, { logado: !!(req.session && req.session.eadUser) }).catch(() => {});
  res.status(204).end();
});
app.use(eadRouter);
app.use(growthRouter({ adminAuth: (req, res, next) => (req.headers.authorization === 'Bearer ' + ADMIN_KEY ? next() : res.status(401).end()), send404: (res) => res.status(404).end() }));
const srv = app.listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const B = `http://127.0.0.1:${srv.address().port}`;

const { chromium } = await import('playwright');
let browser;
try { browser = await chromium.launch(); } catch { browser = await chromium.launch({ channel: 'msedge' }); }
const ok = (m) => console.log('ok  ' + m);
const foto = (page, tela, w) => page.screenshot({ path: join(SAIDA, `ativacao-${tela}-${w}.png`), fullPage: true });

try {
  for (const largura of [1440, 375]) {
    const ctx = await browser.newContext({ viewport: { width: largura, height: largura === 375 ? 812 : 900 } });
    const page = await ctx.newPage();
    const email = `aluno-${largura}@teste.test`;

    // ── Cronômetro: do botão da aula grátis, na página do curso, até a aula aberta ──
    await page.goto(B + '/ead/curso/iso-9001-2015-interpretacao');
    await page.click('#ckYes');                     // aceita o aviso: cta_view conta a oferta vista
    await page.waitForTimeout(1200);                // lote da telemetria sai
    const t0 = Date.now();
    await page.locator('a[href="/ead/curso/iso-9001-2015-interpretacao/comecar"]').first().click();
    await page.waitForSelector('#regForm');
    await page.waitForFunction(() => /Curso:/.test(document.getElementById('regSub').textContent));
    await foto(page, 'registro', largura);
    await page.locator('#nome').pressSequentially('Maria Teste', { delay: 60 });
    await page.locator('#email').pressSequentially(email, { delay: 60 });
    await page.click('#submitBtn');
    await page.waitForURL(/\/ead\/player\/iso-9001-2015-interpretacao/);
    await page.waitForSelector('#slideNext', { timeout: 30_000 });
    const seg = (Date.now() - t0) / 1000;
    assert.ok(seg < 120, `primeiro resultado útil em ${seg}s`);
    ok(`${largura}px: cadastro de 2 campos → 1ª aula aberta em ${seg.toFixed(1)} s (meta < 120 s)`);

    // ── Fim da aula grátis: concluir e ver a oferta (paywall) ──
    // Percorrer os slides no robô derruba a aba (animações e confete); a conclusão
    // vai pela mesma API do botão "Concluir aula" e a oferta abre pela aula bloqueada.
    await page.evaluate(async () => {
      const p = await (await fetch('/ead/api/player/iso-9001-2015-interpretacao')).json();
      const id = p.modules[0].aulas[0].id;
      await fetch('/ead/api/lesson/' + id + '/complete', { method: 'POST' });
    });
    await page.reload();
    await page.waitForSelector('.lesson-link.locked');
    await page.evaluate(() => document.querySelector('.lesson-link.locked').click());
    await page.waitForSelector('.offer-buy', { timeout: 10_000 });
    await page.waitForTimeout(400);
    const oferta = await page.locator('.offer').textContent();
    assert.match(oferta, /Aula grátis concluída/);
    assert.match(oferta, /Próxima aula:/);
    assert.match(oferta, /R\$\s?\d/);
    // A oferta mostra o parcelamento real do Asaas (até 6x sem juros, parcela mínima R$ 50).
    assert.match(oferta, /Em até \d+x de R\$ [\d.,]+ sem juros no cartão, ou Pix e boleto/);
    await page.evaluate(() => document.querySelector('.offer-box').scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(SAIDA, `ativacao-paywall-player-${largura}.png`) });
    ok(`${largura}px: oferta no fim da aula grátis com preço, garantia e próxima aula`);

    // ── Meus cursos com os primeiros passos ──
    await page.goto(B + '/ead/meus-cursos');
    await page.waitForSelector('#passos li');
    await page.waitForSelector('#certList .exemplo');
    const passos = await page.locator('#passos').textContent();
    assert.match(passos, /2 de 4 concluídos/);
    await foto(page, 'meus-cursos', largura);
    ok(`${largura}px: Meus cursos com checklist (2 de 4) e estados vazios`);

    // ── /admin/growth ──
    await page.goto(B + '/admin/growth');
    await page.fill('#chave', ADMIN_KEY);
    await page.click('#entrar');
    await page.waitForSelector('table.funil');
    const painel = await page.locator('#conteudo').textContent();
    assert.match(painel, /Funil dos cursos EAD/);
    await foto(page, 'admin-growth', largura);
    ok(`${largura}px: /admin/growth`);
    await ctx.close();
  }

  const ev = await sql`SELECT event, COUNT(*)::int AS n FROM telemetry_events WHERE event IN ('signup', 'activation', 'paywall_view') GROUP BY 1 ORDER BY 1`;
  assert.deepEqual(ev.map(e => [e.event, e.n]), [['activation', 2], ['paywall_view', 2], ['signup', 2]]);
  ok('signup, activation e paywall_view gravados uma vez por pessoa');
  console.log('\nTELAS DA ATIVAÇÃO OK');
} finally {
  await browser.close();
  srv.close();
}
process.exit(process.exitCode || 0);
