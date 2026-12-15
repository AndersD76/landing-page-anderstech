// Compra de consultoria ponta a ponta, sem dinheiro de verdade (npm run test:integracao).
// Sobe o servidor real (Neon → PGlite) com o Asaas e o Resend trocados por servidores
// locais: a única chave do Asaas que existe é a de produção, e ela nunca entra em teste.
// Cobre: pedido → cobrança → webhook conferido na API → aprovado → contrato por e-mail →
// venda gravada uma vez; webhook forjado, cartão recusado, webhook repetido, boleto
// vencido pago depois, parcelado no cartão e estorno.
import { spawn } from 'node:child_process';
import http from 'node:http';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aqui = fileURLToPath(new URL('.', import.meta.url));
const raiz = join(aqui, '..', '..');
const PORTA = 3993, P_ASAAS = 3991, P_RESEND = 3992;
const B = `http://127.0.0.1:${PORTA}`, K = 'chave-admin-teste', TOKEN_WH = 'token-webhook-teste';
const CHAVE_SANDBOX = '$aact_hmlg_000teste_local';
const ok = (m) => console.log('ok  ' + m);

// ── Asaas simulado: guarda clientes e cobranças, devolve o que a API real devolveria ──
const asaas = { clientes: [], cobrancas: new Map(), chamadas: [], seq: 0 };
const json = (res, st, obj) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const corpo = (req) => new Promise(r => { let s = ''; req.on('data', d => s += d).on('end', () => r(s ? JSON.parse(s) : {})); });
const srvAsaas = http.createServer(async (req, res) => {
  const b = await corpo(req);
  asaas.chamadas.push({ metodo: req.method, url: req.url, chave: req.headers.access_token, idem: req.headers['access-token-idempotency'] });
  if (req.headers.access_token !== CHAVE_SANDBOX) return json(res, 401, { errors: [{ description: 'chave inválida' }] });
  let m;
  if (req.method === 'POST' && req.url === '/customers') {
    const c = { id: 'cus_' + (++asaas.seq), ...b }; asaas.clientes.push(c); return json(res, 200, c);
  }
  if (req.method === 'POST' && req.url === '/payments') {
    const id = 'pay_' + (++asaas.seq);
    const parcelado = Number(b.installmentCount) > 1;
    const c = { id, status: 'PENDING', billingType: b.billingType, externalReference: b.externalReference,
      value: parcelado ? Number(b.installmentValue) : Number(b.value), installment: parcelado ? 'ins_' + asaas.seq : null,
      installmentCount: b.installmentCount || 1, invoiceUrl: `http://127.0.0.1:${P_ASAAS}/i/${id}` };
    asaas.cobrancas.set(id, c); return json(res, 200, c);
  }
  if ((m = req.url.match(/^\/payments\/([^/]+)\/pixQrCode$/))) return json(res, 200, { payload: '00020101PIXTESTE' + m[1], encodedImage: 'iVBORw0KGgo=' });
  if ((m = req.url.match(/^\/payments\/([^/]+)\/refund$/)) && req.method === 'POST') {
    const c = asaas.cobrancas.get(m[1]); c.status = 'REFUNDED'; return json(res, 200, c);
  }
  if ((m = req.url.match(/^\/payments\/([^/]+)$/))) {
    const c = asaas.cobrancas.get(m[1]); return c ? json(res, 200, c) : json(res, 404, { errors: [{ description: 'não encontrada' }] });
  }
  json(res, 404, { errors: [{ description: 'rota não simulada: ' + req.url }] });
});

// ── Resend simulado: registra cada e-mail ──
const emails = [];
const srvResend = http.createServer(async (req, res) => {
  const b = await corpo(req);
  if (req.method === 'POST' && req.url === '/emails') { emails.push(b); return json(res, 200, { id: 'em_' + emails.length }); }
  json(res, 404, { message: 'rota não simulada' });
});

await new Promise(r => srvAsaas.listen(P_ASAAS, '127.0.0.1', r));
await new Promise(r => srvResend.listen(P_RESEND, '127.0.0.1', r));

const env = { ...process.env, PORT: String(PORTA), NODE_ENV: 'development', DATABASE_URL: 'postgres://u:p@127.0.0.1:1/nada',
  ADMIN_KEY: K, REGUA_ATIVA: 'true', MAPA_AUTOCOMPLETE: 'false', TELEMETRY_ENABLED: 'true',
  ASAAS_API_URL: `http://127.0.0.1:${P_ASAAS}`, ASAAS_API_KEY: CHAVE_SANDBOX, ASAAS_WEBHOOK_TOKEN: TOKEN_WH,
  CONTRATADA_CPF: '52998224725', RESEND_API_KEY: 're_teste_local', RESEND_BASE_URL: `http://127.0.0.1:${P_RESEND}` };
delete env.CONSULTORIA_VENDA_ATIVA; delete env.AVISOS_DONO_EMAIL; delete env.OUTBOUND_ATIVO;
const srv = spawn(process.execPath, ['--import', pathToFileURL(join(aqui, 'registra.mjs')).href, 'server' + '.js'], { cwd: raiz, env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);

const H = { Authorization: 'Bearer ' + K, 'Content-Type': 'application/json' };
const get = (p, h = H) => fetch(B + p, { headers: h });
const post = (p, b, h = H) => fetch(B + p, { method: 'POST', headers: h, body: JSON.stringify(b) });
const webhook = (event, payment, token = TOKEN_WH) => post('/ead/api/webhook/asaas', { event, payment }, { 'Content-Type': 'application/json', 'asaas-access-token': token });
const statusPedido = async (p) => (await (await get(`/api/consultoria/pedido/${p.pedidoId}?t=${p.token}`, {})).json()).status;
const vendas = async () => (await (await get('/api/admin/canais?dias=1')).json()).canais
  .reduce((s, c) => ({ checkouts: s.checkouts + (c.checkouts || 0), vendas: s.vendas + (c.vendas || 0), receita: s.receita + (c.receita || 0) }), { checkouts: 0, vendas: 0, receita: 0 });

// Visitante que chegou pelo e-mail de prospecção (cookie de atribuição com consentimento).
const attr = encodeURIComponent(JSON.stringify({ ft: { ts: new Date().toISOString(), landing: '/contratar', utm_source: 'anderstech', utm_medium: 'email', utm_campaign: 'outbound-pbqph-a', utm_content: 'e1' }, mkt: 1, sid: 'sessaocompra12345' }));
const HC = { 'Content-Type': 'application/json', Cookie: 'at_attr=' + attr };

try {
  for (let i = 0; i < 900; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await new Promise(r => setTimeout(r, 200)); }
  assert.deepEqual(await (await fetch(B + '/healthz')).json(), { status: 'ok', db: true });

  // 1. Catálogo e preço da auditoria interna, numa cidade a 101–300 km (faixa da maior parte da base)
  const cat = await (await get('/api/consultoria/catalogo', {})).json();
  assert.equal(cat.ativa, true, 'venda online desligada no teste');
  const dist = JSON.parse(readFileSync(join(raiz, 'data', 'distancias-passo-fundo.json'), 'utf8')).municipios;
  const cidade = dist.find(m => m.km > 150 && m.km <= 250 && m.uf === 'RS');
  let r = await post('/api/consultoria/simular', { servico: 'auditoria-interna', funcionarios: 15, cidade: String(cidade.ibge) }, { 'Content-Type': 'application/json' });
  const sim = await r.json();
  assert.equal(r.status, 200, JSON.stringify(sim));
  assert.equal(sim.preco.horas, 16);
  assert.ok(sim.opcoes.some(o => o.metodo === 'pix') && sim.opcoes.some(o => o.metodo === 'boleto') && sim.opcoes.some(o => o.metodo === 'cartao' && o.parcelas === 12));
  ok(`catálogo ativo; auditoria interna em ${cidade.nome} (${cidade.km} km): 16 h, R$ ${sim.preco.total}, Pix/boleto/cartão até 12x`);

  const pedido = (metodo, parcelas = 1, extra = {}) => post('/api/consultoria/pedido', {
    servico: 'auditoria-interna', funcionarios: 15, cidade: String(cidade.ibge), metodo, parcelas, aceite: true, contratoVersao: cat.contratoVersao,
    empresa: { razaoSocial: 'Construtora Teste Ltda', cnpj: '11.222.333/0001-81', endereco: 'Rua das Obras, 100, Centro', cep: '99010-000' },
    representante: { nome: 'Maria Teste Silva', cargo: 'Diretora', cpf: '529.982.247-25' },
    email: 'compras@construtora.test', telefone: '54999990000', ...extra,
  }, HC);

  // 2. Sem aceite do contrato não há pedido
  r = await pedido('pix', 1, { aceite: false });
  assert.equal(r.status, 400);
  ok('sem aceite do contrato: pedido recusado (400)');

  // 3. Pedido no Pix
  r = await pedido('pix');
  const pix = await r.json();
  assert.equal(r.status, 200, JSON.stringify(pix));
  assert.equal(pix.status, 'pix_pending'); assert.match(pix.qr_code, /^00020101PIXTESTE/);
  const cob = [...asaas.cobrancas.values()].find(c => c.externalReference === `cons-pedido-${pix.pedidoId}`);
  assert.ok(cob, 'cobrança não criada no Asaas');
  assert.equal(cob.billingType, 'PIX'); assert.equal(cob.value, sim.preco.total);
  assert.ok(asaas.chamadas.every(c => c.chave === CHAVE_SANDBOX), 'chamada ao Asaas sem a chave de sandbox');
  assert.equal(asaas.chamadas.find(c => c.url === '/payments').idem, `cons-pedido-${pix.pedidoId}`, 'cobrança sem chave de idempotência');
  assert.equal(await statusPedido(pix), 'pendente');
  let v = await vendas();
  assert.equal(v.checkouts, 1); assert.equal(v.vendas, 0);
  const canal = (await (await get('/api/admin/canais?dias=1')).json()).canais.find(c => c.checkouts);
  assert.equal(canal.canal, 'outbound', 'checkout não atribuído à prospecção');
  const regua = (await (await get('/api/admin/operacao/mensagens?tipo=regua')).json()).filter(m => m.ref_id === String(pix.pedidoId));
  assert.deepEqual(regua.map(m => m.chave).sort(), ['checkout-1h', 'checkout-24h', 'checkout-72h']);
  ok(`pedido nº ${pix.pedidoId} no Pix: cobrança R$ ${cob.value} no Asaas (chave sandbox, idempotência), checkout no canal "outbound", recuperação em 1 h, 24 h e 72 h agendada`);

  // 4. Webhook com token errado → 401; webhook forjado (API ainda diz PENDING) → nada liberado
  assert.equal((await webhook('PAYMENT_RECEIVED', { id: cob.id, externalReference: cob.externalReference }, 'token-errado')).status, 401);
  assert.equal((await webhook('PAYMENT_RECEIVED', { id: cob.id, externalReference: cob.externalReference })).status, 200);
  assert.equal(await statusPedido(pix), 'pendente');
  assert.equal((await vendas()).vendas, 0);
  assert.equal(emails.length, 0);
  ok('webhook com token errado: 401; webhook "pago" sem pagamento na API: pedido segue pendente, nenhuma venda, nenhum e-mail');

  // 5. Cartão recusado (evento sem tradução) → pedido segue pendente
  assert.equal((await webhook('PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', { id: cob.id, externalReference: cob.externalReference })).status, 200);
  assert.equal(await statusPedido(pix), 'pendente');
  ok('cartão recusado: pedido segue pendente (a recuperação de checkout continua valendo)');

  // 6. Pagamento real no Asaas → webhook → aprovado, venda gravada, contrato enviado
  asaas.cobrancas.get(cob.id).status = 'RECEIVED';
  assert.equal((await webhook('PAYMENT_RECEIVED', { id: cob.id, externalReference: cob.externalReference })).status, 200);
  assert.equal(await statusPedido(pix), 'aprovado');
  v = await vendas();
  assert.equal(v.vendas, 1); assert.equal(v.receita, sim.preco.total);
  assert.equal(emails.length, 1, 'e-mails: ' + emails.map(e => e.subject).join(' | '));
  assert.equal(emails[0].to, 'compras@construtora.test');
  assert.match(emails[0].subject, /Pagamento confirmado — Auditoria Interna/);
  assert.equal(emails[0].attachments.length, 1); assert.match(emails[0].attachments[0].filename, /^contrato-anders-tech-\d+\.pdf$/);
  const pdf = await get(`/contrato-consultoria/${pix.pedidoId}.pdf?t=${pix.token}`, {});
  assert.equal(pdf.status, 200); assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  const leads = await (await get('/api/admin/leads')).json();
  assert.equal(leads.find(l => l.email === 'compras@construtora.test' && l.source === 'contratar_pedido').status, 'ganho');
  ok(`pago: pedido aprovado, 1 venda de R$ ${v.receita} no livro, contrato em PDF por e-mail só para o cliente e no link, lead marcado "ganho"`);

  // 7. Webhook repetido (mesmo evento e o CONFIRMED depois) → nada duplica
  await webhook('PAYMENT_RECEIVED', { id: cob.id, externalReference: cob.externalReference });
  await webhook('PAYMENT_CONFIRMED', { id: cob.id, externalReference: cob.externalReference });
  v = await vendas();
  assert.equal(v.vendas, 1); assert.equal(v.receita, sim.preco.total); assert.equal(emails.length, 1);
  ok('webhook repetido 2x: continua 1 venda e 1 e-mail');

  // 8. Boleto: vence sem pagar → cobrança vencida na régua; pago depois → aprovado
  r = await pedido('boleto', 1);
  const bol = await r.json();
  assert.equal(bol.status, 'redirect'); assert.match(bol.url, /\/i\/pay_/);
  const cobB = [...asaas.cobrancas.values()].find(c => c.externalReference === `cons-pedido-${bol.pedidoId}`);
  await webhook('PAYMENT_OVERDUE', { id: cobB.id, externalReference: cobB.externalReference });
  assert.equal(await statusPedido(bol), 'vencido');
  assert.ok((await (await get('/api/admin/operacao/mensagens?tipo=regua')).json()).some(m => m.ref_id === String(bol.pedidoId) && m.chave === 'cobranca-vencida'));
  cobB.status = 'RECEIVED';
  await webhook('PAYMENT_RECEIVED', { id: cobB.id, externalReference: cobB.externalReference });
  assert.equal(await statusPedido(bol), 'aprovado');
  assert.equal((await vendas()).vendas, 2);
  ok('boleto vencido: aviso de cobrança vencida agendado; pago com atraso: aprovado e 2ª venda gravada');

  // 9. Cartão em 3x: o Asaas devolve a 1ª parcela; o webhook dela aprova o pedido
  r = await pedido('cartao', 3);
  const car = await r.json();
  assert.equal(car.status, 'redirect');
  const cobC = [...asaas.cobrancas.values()].find(c => c.externalReference === `cons-pedido-${car.pedidoId}`);
  assert.equal(cobC.installmentCount, 3); assert.ok(cobC.installment);
  cobC.status = 'CONFIRMED';
  await webhook('PAYMENT_CONFIRMED', { id: cobC.id, installment: cobC.installment, externalReference: cobC.externalReference });
  assert.equal(await statusPedido(car), 'aprovado');
  v = await vendas();
  assert.equal(v.vendas, 3);
  ok(`cartão em 3x de R$ ${cobC.value}: 1ª parcela confirmada aprova o pedido; venda gravada pelo total`);

  // 10. Estorno do pedido no Pix → status estornado e a venda sai do livro (estornada_em),
  // uma vez só: o webhook repetido não mexe em mais nada.
  const antes = await vendas();
  asaas.cobrancas.get(cob.id).status = 'REFUNDED';
  await webhook('PAYMENT_REFUNDED', { id: cob.id, externalReference: cob.externalReference });
  assert.equal(await statusPedido(pix), 'estornado');
  v = await vendas();
  assert.equal(v.vendas, antes.vendas - 1);
  assert.equal(Math.round((antes.receita - v.receita) * 100), Math.round(sim.preco.total * 100));
  await webhook('PAYMENT_REFUNDED', { id: cob.id, externalReference: cob.externalReference });
  assert.deepEqual(await vendas(), v);
  ok(`estorno: pedido "estornado", a venda sai do livro (${antes.vendas} → ${v.vendas}) e o webhook repetido não muda nada`);

  assert.ok(!emails.some(e => e.to !== 'compras@construtora.test'), 'algum e-mail saiu para outro destinatário (aviso ao dono deveria estar desligado)');
  ok(`e-mails no total: ${emails.length}, todos para o cliente (aviso ao dono desligado)`);
  console.log('\nCOMPRA EM SANDBOX: TODOS OS FLUXOS PASSARAM');
} catch (err) {
  console.error('\nFALHOU:', err.message);
  console.error(log.split('\n').filter(l => /erro|error|falh|\[consultoria\]|\[regua\]/i.test(l)).slice(-25).join('\n'));
  process.exitCode = 1;
} finally {
  srv.kill(); srvAsaas.close(); srvResend.close();
}
