// Compra pela TELA, com navegador de verdade (Playwright) e Asaas simulado (13/12/2026).
// O compra-sandbox.mjs prova a API; este prova o caminho que a pessoa faz: checkout do
// curso → fatura do Asaas → volta ao site → acesso liberado, e o mesmo no /contratar.
// Nenhum webhook é mandado nos fluxos de pagamento aprovado: quem libera é a conferência
// de reserva que a tela de retorno dispara (o pior caso: webhook que não chega).
// Também confere o purchase do GA4 (valor e transaction_id, uma vez só por pedido)
// e salva as capturas em growth/screenshots/a-pagamento-<tela>-<largura>.png.
//
// Uso: node test/integracao/compra-tela.mjs   (npm run test:e2e-compra; no CI, job "e2e")
// Usa o Chromium do Playwright; sem ele baixado, tenta o Edge instalado (channel msedge).
import { spawn } from 'node:child_process';
import http from 'node:http';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const aqui = fileURLToPath(new URL('.', import.meta.url));
const raiz = join(aqui, '..', '..');
// Portas sorteadas: outra sessão de teste na mesma máquina pode estar usando as fixas.
const PORTA = 4200 + Math.floor(Math.random() * 300) * 3, P_ASAAS = PORTA + 1, P_RESEND = PORTA + 2;
const B = `http://127.0.0.1:${PORTA}`, K = 'chave-admin-teste', TOKEN_WH = 'token-webhook-teste';
const CHAVE_SANDBOX = '$aact_hmlg_000teste_local';
const CAPTURAS = join(raiz, 'growth', 'screenshots');
mkdirSync(CAPTURAS, { recursive: true });
const ok = (m) => console.log('ok  ' + m);

// ── Asaas simulado, com a página da fatura ──
const cobrancas = new Map();
let seq = 0;
const json = (res, st, obj) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const corpo = (req) => new Promise(r => { let s = ''; req.on('data', d => s += d).on('end', () => { try { r(s ? JSON.parse(s) : {}); } catch { r({}); } }); });
const fatura = (c) => `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fatura (Asaas simulado)</title></head>
<body style="font-family:sans-serif;padding:24px"><h1>Fatura ${c.id}</h1><p>${c.description || ''}</p><p>${c.installmentCount > 1 ? c.installmentCount + 'x de ' : ''}R$ ${c.value}</p>
<form method="post" action="/i/${c.id}/pagar"><button id="pagar">Pagar</button></form>
<form method="post" action="/i/${c.id}/recusar"><button id="recusar">Simular cartão recusado</button></form></body></html>`;
const srvAsaas = http.createServer(async (req, res) => {
  const b = await corpo(req);
  let m;
  if ((m = req.url.match(/^\/i\/([^/]+)$/))) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(fatura(cobrancas.get(m[1]))); }
  if ((m = req.url.match(/^\/i\/([^/]+)\/pagar$/))) {
    // Paga TODAS as parcelas do cartão de uma vez (como o Asaas confirma o cartão parcelado).
    const c = cobrancas.get(m[1]);
    for (const x of cobrancas.values()) if (x === c || (c.installment && x.installment === c.installment)) x.status = c.billingType === 'CREDIT_CARD' ? 'CONFIRMED' : 'RECEIVED';
    // autoRedirect: o Asaas manda a pessoa de volta ao site depois de pagar.
    if (c.callback?.successUrl) { res.writeHead(303, { Location: c.callback.successUrl }); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<p>Pago.</p>');
  }
  if ((m = req.url.match(/^\/i\/([^/]+)\/recusar$/))) {
    const c = cobrancas.get(m[1]);
    await fetch(B + '/ead/api/webhook/asaas', { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': TOKEN_WH },
      body: JSON.stringify({ id: 'evt_recusa_' + c.id, event: 'PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', payment: c }) });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<p>Cartão recusado.</p>');
  }
  if (req.headers.access_token !== CHAVE_SANDBOX) return json(res, 401, { errors: [{ description: 'chave inválida' }] });
  if (req.method === 'POST' && req.url === '/customers') return json(res, 200, { id: 'cus_' + (++seq), ...b });
  if (req.method === 'POST' && req.url === '/payments') {
    const n = Number(b.installmentCount) || 1, ins = n > 1 ? 'ins_' + (++seq) : null;
    const v = n > 1 ? (b.installmentValue ? Number(b.installmentValue) : Math.round(Number(b.totalValue) / n * 100) / 100) : Number(b.value);
    let primeira = null;
    for (let i = 1; i <= n; i++) {
      const id = 'pay_' + (++seq);
      const c = { id, status: 'PENDING', billingType: b.billingType, externalReference: b.externalReference, value: v, installment: ins,
        installmentCount: n, installmentNumber: n > 1 ? i : null, callback: b.callback || null, description: b.description,
        invoiceUrl: `http://127.0.0.1:${P_ASAAS}/i/${id}`, transactionReceiptUrl: `http://127.0.0.1:${P_ASAAS}/r/${id}` };
      cobrancas.set(id, c); primeira = primeira || c;
    }
    return json(res, 200, primeira);
  }
  if ((m = req.url.match(/^\/payments\/([^/]+)\/pixQrCode$/))) return json(res, 200, { payload: '00020101PIXTELA' + m[1], encodedImage: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' });
  if ((m = req.url.match(/^\/payments\/([^/]+)$/))) { const c = cobrancas.get(m[1]); return c ? json(res, 200, c) : json(res, 404, { errors: [{ description: 'não encontrada' }] }); }
  if (req.url === '/webhooks') return json(res, 200, { data: [] });
  json(res, 404, { errors: [{ description: 'rota não simulada: ' + req.url }] });
});
await new Promise(r => srvAsaas.listen(P_ASAAS, '127.0.0.1', r));

// Resend simulado (e-mails de boas-vindas e recibo).
const emails = [];
const srvResend = http.createServer(async (req, res) => { const b = await corpo(req); emails.push(b); json(res, 200, { id: 'em_' + emails.length }); });
await new Promise(r => srvResend.listen(P_RESEND, '127.0.0.1', r));

const env = { ...process.env, PORT: String(PORTA), NODE_ENV: 'development', DATABASE_URL: 'postgres://u:p@127.0.0.1:1/nada',
  ADMIN_KEY: K, REGUA_ATIVA: 'true', EMAIL_RECUPERACAO_PAGAMENTO: 'true', MAPA_AUTOCOMPLETE: 'false', TELEMETRY_ENABLED: 'false', ASAAS_CONFERIR_APOS_S: '1',
  APP_URL: B, ASAAS_API_URL: `http://127.0.0.1:${P_ASAAS}`, ASAAS_API_KEY: CHAVE_SANDBOX, ASAAS_WEBHOOK_TOKEN: TOKEN_WH,
  CONTRATADA_CPF: '52998224725', RESEND_API_KEY: 're_teste_local', RESEND_BASE_URL: `http://127.0.0.1:${P_RESEND}` };
delete env.CONSULTORIA_VENDA_ATIVA; delete env.AVISOS_DONO_EMAIL; delete env.OUTBOUND_ATIVO;
const srv = spawn(process.execPath, ['--import', pathToFileURL(join(aqui, 'registra.mjs')).href, '--import', pathToFileURL(join(aqui, 'semente-ead.mjs')).href, 'server' + '.js'],
  { cwd: raiz, env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);

async function abrirNavegador() {
  try { return await chromium.launch(); } catch { return chromium.launch({ channel: 'msedge' }); }
}

// gtag falso: em dev o GA4 não é injetado; aqui ele só registra os purchase.
const GTAG = () => { window.__compras = window.__compras || []; window.gtag = function (t, nome, p) { if (t === 'event' && nome === 'purchase') window.__compras.push(p); }; };
const comprasNaPagina = (p) => p.evaluate(() => window.__compras || []);
// Captura sem o aviso de cookies por cima: "Recusar" (não carrega GA nem marketing).
const capturar = async (p, nome, cheia = true) => {
  if (await p.isVisible('#ckNo').catch(() => false)) await p.click('#ckNo');
  await p.screenshot({ path: join(CAPTURAS, nome), fullPage: cheia });
};

let navegador;
try {
  for (let i = 0; i < 900; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await new Promise(r => setTimeout(r, 200)); }
  for (let i = 0; i < 100; i++) { if ((await fetch(B + '/ead/api/courses/curso-tela')).ok) break; await new Promise(r => setTimeout(r, 200)); }
  navegador = await abrirNavegador();

  const contexto = async (largura, n) => {
    const ctx = await navegador.newContext({ viewport: { width: largura, height: largura > 500 ? 900 : 812 }, deviceScaleFactor: 1 });
    await ctx.addInitScript(GTAG);
    const r = await ctx.request.post(B + '/ead/api/register', { data: { nome: `Aluno Tela ${n}`, email: `tela${n}@compra.test`, senha: 'senha-teste-123' } });
    assert.equal(r.status(), 200, await r.text());
    const p = await ctx.newPage();
    const erros = [];
    p.on('pageerror', e => erros.push(e.message));
    p.on('dialog', d => d.accept('52998224725'));    // CPF pedido pelo checkout
    return { ctx, p, erros };
  };

  // 1. Desktop, cartão em 3x: checkout → fatura → volta → aprovado sem webhook
  {
    const { ctx, p, erros } = await contexto(1440, 1);
    await p.goto(B + '/ead/checkout/curso-tela');
    await p.waitForSelector('#btnPix');
    await p.click('.method-tab[data-method="card"]');
    const opcoes = await p.$$eval('#parcelasCartao option', os => os.map(o => o.textContent));
    assert.deepEqual(opcoes, ['À vista: R$ 197,00', '2x de R$ 98,50 sem juros', '3x de R$ 65,66 sem juros']);
    await p.selectOption('#parcelasCartao', '3');
    await capturar(p, 'a-pagamento-checkout-1440.png');
    await Promise.all([p.waitForURL(u => u.port === String(P_ASAAS) && u.pathname.startsWith('/i/')), p.click('#btnCard')]);
    const cob = [...cobrancas.values()].find(c => c.installmentCount === 3 && c.billingType === 'CREDIT_CARD');
    assert.ok(cob, 'cobrança parcelada não criada');
    const t0 = Date.now();
    await Promise.all([p.waitForURL(/\/ead\/checkout\/sucesso\?pedido=\d+/), p.click('#pagar')]);
    await p.waitForSelector('text=Pagamento aprovado!', { timeout: 10_000 });
    const t = Date.now() - t0;
    assert.ok(t < 10_000, `acesso em ${t} ms`);
    assert.match(await p.textContent('#resumo'), /3x no cartão/);
    let compras = await comprasNaPagina(p);
    assert.equal(compras.length, 1);
    assert.equal(compras[0].value, 197); assert.equal(compras[0].currency, 'BRL'); assert.match(compras[0].transaction_id, /^ead-order-\d+$/);
    await capturar(p, 'a-pagamento-sucesso-1440.png');
    await p.reload();
    await p.waitForSelector('text=Pagamento aprovado!');
    assert.equal((await comprasNaPagina(p)).length, 0, 'purchase repetido no reload');
    await Promise.all([p.waitForURL(/\/ead\/player\/curso-tela/), p.click('text=Começar o curso')]);
    assert.deepEqual(erros, []);
    ok(`desktop, cartão em 3x de R$ 65,66: fatura → volta ao site → "Pagamento aprovado!" em ${t} ms sem webhook; purchase 1x (R$ 197, ${compras[0].transaction_id}); player abre`);
    await ctx.close();
  }

  // 2. Celular, Pix: QR na tela → pago → player em menos de 10 s; página de retorno aprovada
  {
    const { ctx, p, erros } = await contexto(375, 2);
    await p.goto(B + '/ead/checkout/curso-tela');
    await p.waitForSelector('#btnPix');
    await capturar(p, 'a-pagamento-checkout-375.png');
    await p.click('#btnPix');
    await p.waitForSelector('#pixStatus');
    const cob = [...cobrancas.values()].filter(c => c.billingType === 'PIX').pop();
    await p.waitForTimeout(1100);                      // ASAAS_CONFERIR_APOS_S=1 no teste
    cob.status = 'RECEIVED';
    const t0 = Date.now();
    await p.waitForURL(/\/ead\/player\/curso-tela/, { timeout: 10_000 });
    const t = Date.now() - t0;
    const pedido = cob.externalReference.replace('ead-order-', '');
    await p.goto(B + '/ead/checkout/sucesso?pedido=' + pedido);
    await p.waitForSelector('text=Pagamento aprovado!');
    assert.equal((await comprasNaPagina(p)).length, 0, 'purchase do Pix contado de novo na página de retorno');
    await capturar(p, 'a-pagamento-sucesso-375.png');
    assert.deepEqual(erros, []);
    ok(`celular, Pix: pago → player em ${t} ms sem webhook; a página de retorno mostra aprovado e não repete o purchase`);
    await ctx.close();
  }

  // 3. Celular, cartão recusado: a volta mostra a recusa com "Tentar de novo"; boleto mostra "Boleto gerado"
  {
    const { ctx, p, erros } = await contexto(375, 3);
    await p.goto(B + '/ead/checkout/curso-tela');
    await p.click('.method-tab[data-method="card"]');
    await Promise.all([p.waitForURL(u => u.port === String(P_ASAAS) && u.pathname.startsWith('/i/')), p.click('#btnCard')]);
    const cob = [...cobrancas.values()].filter(c => c.billingType === 'CREDIT_CARD').pop();
    await p.click('#recusar');
    await p.waitForSelector('text=Cartão recusado.');
    await p.goto(B + '/ead/checkout/sucesso?pedido=' + cob.externalReference.replace('ead-order-', ''));
    await p.waitForSelector('text=O cartão não foi aprovado');
    assert.equal(await p.getAttribute('a:has-text("Tentar de novo com outro cartão")', 'href'), cob.invoiceUrl);
    await capturar(p, 'a-pagamento-sucesso-recusado-375.png');
    await p.goto(B + '/ead/checkout/curso-tela');
    await p.click('.method-tab[data-method="boleto"]');
    await Promise.all([p.waitForURL(u => u.port === String(P_ASAAS) && u.pathname.startsWith('/i/')), p.click('#btnBoleto')]);
    const bol = [...cobrancas.values()].filter(c => c.billingType === 'BOLETO').pop();
    await p.goto(B + '/ead/checkout/sucesso?pedido=' + bol.externalReference.replace('ead-order-', ''));
    await p.waitForSelector('text=Boleto gerado');
    await capturar(p, 'a-pagamento-sucesso-boleto-375.png');
    assert.equal((await comprasNaPagina(p)).length, 0);
    assert.deepEqual(erros, []);
    ok('celular: cartão recusado volta com "Tentar de novo" (mesma fatura); boleto em aberto mostra "Boleto gerado", sem purchase');
    await ctx.close();
  }

  // 4. Consultoria pelo /contratar (desktop e celular): cartão → fatura → volta → confirmado
  const dist = JSON.parse(readFileSync(join(raiz, 'data', 'distancias-passo-fundo.json'), 'utf8')).municipios;
  const cidade = dist.find(m => m.km > 150 && m.km <= 250 && m.uf === 'RS');
  for (const largura of [1440, 375]) {
    const ctx = await navegador.newContext({ viewport: { width: largura, height: largura > 500 ? 900 : 812 } });
    await ctx.addInitScript(GTAG);
    const p = await ctx.newPage();
    const erros = [];
    p.on('pageerror', e => erros.push(e.message));
    await p.goto(B + '/contratar?servico=auditoria-interna');
    await p.waitForSelector('#servico option[value="auditoria-interna"]', { state: 'attached' });
    await p.selectOption('#servico', 'auditoria-interna');
    await p.fill('#cidade', `${cidade.nome}/${cidade.uf}`);
    await p.fill('#funcionarios', '15');
    await p.waitForSelector('#cardPagamento:not(.ct-oculto)');
    await p.fill('#razao', 'Construtora Tela Ltda'); await p.fill('#cnpj', '11.222.333/0001-81');
    await p.fill('#endereco', 'Rua das Obras, 100, Centro'); await p.fill('#cep', '99010-000');
    await p.fill('#repNome', 'Maria Tela Silva'); await p.fill('#repCargo', 'Diretora'); await p.fill('#repCpf', '529.982.247-25');
    await p.fill('#email', `obra${largura}@construtora.test`); await p.fill('#telefone', '54999990000');
    await p.click('.ct-metodos button[data-metodo="cartao"]');
    await p.check('#aceite');
    await Promise.all([p.waitForURL(u => u.port === String(P_ASAAS) && u.pathname.startsWith('/i/')), p.click('#btnContratar')]);
    const t0 = Date.now();
    await Promise.all([p.waitForURL(/\/contratar\?pedido=\d+&t=/), p.click('#pagar')]);
    await p.waitForSelector('#retorno.ok >> text=Pagamento confirmado!', { timeout: 10_000 });
    const t = Date.now() - t0;
    const compras = await comprasNaPagina(p);
    assert.equal(compras.length, 1); assert.match(compras[0].transaction_id, /^cons-pedido-\d+$/); assert.ok(compras[0].value > 0);
    await capturar(p, `a-pagamento-contratar-retorno-${largura}.png`, false);
    assert.deepEqual(erros, []);
    ok(`consultoria ${largura}px: cartão → fatura → volta ao /contratar → "Pagamento confirmado!" em ${t} ms sem webhook; purchase 1x (R$ ${compras[0].value})`);
    await ctx.close();
  }

  assert.ok(emails.some(e => /Matrícula confirmada/.test(e.subject) && /Recibo · pedido nº/.test(e.html)), 'recibo do curso não saiu');
  assert.ok(emails.some(e => /Pagamento confirmado — Auditoria Interna/.test(e.subject)), 'contrato da consultoria não saiu');
  ok(`e-mails: recibo do curso e contrato da consultoria enviados (${emails.length} no total, nenhum ao dono)`);
  assert.ok(!emails.some(e => e.to === 'danielanders76@gmail.com'));
  console.log('\nCOMPRA PELA TELA: TODOS OS FLUXOS PASSARAM');
} catch (err) {
  console.error('\nFALHOU:', err.message);
  console.error(log.split('\n').filter(l => /erro|error|falh|\[consultoria\]|\[asaas\]|\[ead\]/i.test(l)).slice(-25).join('\n'));
  process.exitCode = 1;
} finally {
  if (navegador) await navegador.close();
  srv.kill(); srvAsaas.close(); srvResend.close();
}
