// Compra de consultoria e de curso EAD ponta a ponta, sem dinheiro de verdade (npm run test:integracao).
// Sobe o servidor real (Neon → PGlite) com o Asaas e o Resend trocados por servidores
// locais: a única chave do Asaas que existe é a de produção, e ela nunca entra em teste.
// Cobre: pedido → cobrança → webhook conferido na API → aprovado → contrato por e-mail →
// venda gravada uma vez; webhook forjado, cartão recusado, webhook repetido, boleto
// vencido pago depois, parcelado no cartão e estorno. Desde 13/12/2026 também:
// parcelas da consultoria (vencida não cancela o contrato, apagada também não), curso
// EAD no Pix/cartão parcelado/boleto, entrega duplicada e simultânea, recusa, estorno
// do parcelamento, webhook que falha (500 e reprocesso), liberação sem webhook em
// menos de 10 s (conferência de reserva) e o painel de pagamentos.
import { spawn } from 'node:child_process';
import http from 'node:http';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aqui = fileURLToPath(new URL('.', import.meta.url));
const raiz = join(aqui, '..', '..');
// Portas sorteadas: outra sessão de teste na mesma máquina pode estar usando as fixas.
const PORTA = 5200 + Math.floor(Math.random() * 300) * 3, P_ASAAS = PORTA + 1, P_RESEND = PORTA + 2;
const B = `http://127.0.0.1:${PORTA}`, K = 'chave-admin-teste', TOKEN_WH = 'token-webhook-teste';
const CHAVE_SANDBOX = '$aact_hmlg_000teste_local';
const ok = (m) => console.log('ok  ' + m);

// ── Asaas simulado: guarda clientes e cobranças, devolve o que a API real devolveria ──
const asaas = { clientes: [], cobrancas: new Map(), chamadas: [], seq: 0, falharGet: false,
  webhooks: [{ id: 'wh_1', url: 'https://anderstech.net/ead/api/webhook/asaas', enabled: true, interrupted: false, apiVersion: 3, hasAuthToken: true, events: [] }] };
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
    // Parcelado: uma cobrança por parcela, mesma referência, e devolve a 1ª (como a API real).
    const n = Number(b.installmentCount) || 1, ins = n > 1 ? 'ins_' + (++asaas.seq) : null;
    const valorParc = n > 1 ? (b.installmentValue ? Number(b.installmentValue) : Math.round(Number(b.totalValue) / n * 100) / 100) : Number(b.value);
    let primeira = null;
    for (let i = 1; i <= n; i++) {
      const id = 'pay_' + (++asaas.seq);
      const c = { id, status: 'PENDING', billingType: b.billingType, externalReference: b.externalReference, value: valorParc,
        installment: ins, installmentCount: n, installmentNumber: n > 1 ? i : null, dueDate: `2027-0${i}-10`, callback: b.callback || null,
        description: b.description, invoiceUrl: `http://127.0.0.1:${P_ASAAS}/i/${id}`, transactionReceiptUrl: `http://127.0.0.1:${P_ASAAS}/r/${id}` };
      asaas.cobrancas.set(id, c); primeira = primeira || c;
    }
    return json(res, 200, primeira);
  }
  if (req.method === 'GET' && req.url === '/webhooks') return json(res, 200, { data: asaas.webhooks });
  if ((m = req.url.match(/^\/installments\/([^/]+)\/refund$/)) && req.method === 'POST') {
    for (const c of asaas.cobrancas.values()) if (c.installment === m[1]) c.status = 'REFUNDED';
    return json(res, 200, { id: m[1] });
  }
  if (asaas.falharGet && req.method === 'GET' && /^\/payments\/[^/]+$/.test(req.url)) return json(res, 500, { errors: [{ description: 'instabilidade simulada' }] });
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
  ADMIN_KEY: K, REGUA_ATIVA: 'true', EMAIL_RECUPERACAO_PAGAMENTO: 'true', ASAAS_CONFERIR_APOS_S: '2', APP_URL: 'https://anderstech.net', MAPA_AUTOCOMPLETE: 'false', TELEMETRY_ENABLED: 'true',
  ASAAS_API_URL: `http://127.0.0.1:${P_ASAAS}`, ASAAS_API_KEY: CHAVE_SANDBOX, ASAAS_WEBHOOK_TOKEN: TOKEN_WH,
  CONTRATADA_CPF: '52998224725', RESEND_API_KEY: 're_teste_local', RESEND_BASE_URL: `http://127.0.0.1:${P_RESEND}` };
delete env.CONSULTORIA_VENDA_ATIVA; delete env.AVISOS_DONO_EMAIL; delete env.OUTBOUND_ATIVO;
const srv = spawn(process.execPath, ['--import', pathToFileURL(join(aqui, 'registra.mjs')).href, '--import', pathToFileURL(join(aqui, 'semente-ead.mjs')).href, 'server' + '.js'], { cwd: raiz, env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);

const H = { Authorization: 'Bearer ' + K, 'Content-Type': 'application/json' };
const get = (p, h = H) => fetch(B + p, { headers: h });
const post = (p, b, h = H) => fetch(B + p, { method: 'POST', headers: h, body: JSON.stringify(b) });
const webhook = (event, payment, token = TOKEN_WH, id) => post('/ead/api/webhook/asaas', { ...(id ? { id } : {}), event, payment }, { 'Content-Type': 'application/json', 'asaas-access-token': token });
let nEvt = 0;
const evento = (event, payment) => webhook(event, payment, TOKEN_WH, 'evt_teste_' + (++nEvt));   // como o Asaas manda: com id
const filaRegua = async () => (await (await get('/api/admin/operacao/mensagens?tipo=regua')).json());
const pagamentos = async (q = '') => (await (await get('/api/admin/operacao/pagamentos' + q)).json());
const espera = (ms) => new Promise(r => setTimeout(r, ms));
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
  assert.ok((await filaRegua()).some(m => m.ref_id === String(pix.pedidoId) && m.chave === 'cartao-recusado'), 'e-mail de cartão recusado não agendado');
  r = await (await get(`/api/consultoria/pedido/${pix.pedidoId}?t=${pix.token}`, {})).json();
  assert.equal(r.recusado, true);
  ok('cartão recusado: pedido segue pendente, a tela mostra a recusa e 1 e-mail com o link para tentar de novo fica agendado');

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

  // 11. Consultoria em 3 boletos: parcela 1 paga aprova; parcela 2 vence e o pedido
  // continua aprovado (aviso D0 e D5 com a fatura); parcela 3 apagada não cancela nada.
  r = await pedido('boleto', 3);
  const bol3 = await r.json();
  assert.equal(r.status, 200, JSON.stringify(bol3));
  const parc = [...asaas.cobrancas.values()].filter(c => c.externalReference === `cons-pedido-${bol3.pedidoId}`);
  assert.equal(parc.length, 3);
  assert.ok(asaas.cobrancas.get(parc[0].id).callback?.successUrl.includes(`/contratar?pedido=${bol3.pedidoId}&t=`), 'boleto sem a volta ao site');
  parc[0].status = 'RECEIVED';
  assert.equal((await evento('PAYMENT_RECEIVED', parc[0])).status, 200);
  assert.equal(await statusPedido(bol3), 'aprovado');
  const vendasAntesParc = (await vendas()).vendas;
  assert.equal((await evento('PAYMENT_OVERDUE', parc[1])).status, 200);
  assert.equal(await statusPedido(bol3), 'aprovado', 'parcela vencida não pode mudar o pedido aprovado');
  const avisos = (await filaRegua()).filter(m => m.ref_tipo === 'consultoria_parcela' && m.ref_id === parc[1].id);
  assert.deepEqual(avisos.map(m => m.chave).sort(), ['parcela-vencida', 'parcela-vencida-d5']);
  assert.equal(avisos.find(m => m.chave === 'parcela-vencida').params.fatura, parc[1].invoiceUrl);
  const d5 = avisos.find(m => m.chave === 'parcela-vencida-d5');
  assert.ok(new Date(d5.agendada_para) - Date.now() > 4.9 * 86400_000, 'D5 agendado para 5 dias depois');
  await evento('PAYMENT_OVERDUE', parc[1]);              // o Asaas avisa de novo: não duplica
  assert.equal((await filaRegua()).filter(m => m.ref_tipo === 'consultoria_parcela' && m.ref_id === parc[1].id).length, 2);
  assert.equal((await evento('PAYMENT_DELETED', parc[2])).status, 200);
  assert.equal(await statusPedido(bol3), 'aprovado', 'parcela apagada não cancela o contrato');
  assert.equal((await vendas()).vendas, vendasAntesParc, 'parcela vencida/apagada não mexe na venda');
  let pg = await pagamentos();
  assert.ok(pg.parcelas.some(x => x.pedido_id === bol3.pedidoId && x.numero === 2), 'parcela vencida fora do painel');
  ok('consultoria em 3 boletos: parcela 2 vencida mantém o pedido aprovado e agenda D0 e D5 com a fatura (sem duplicar); parcela 3 apagada não cancela o contrato');

  // 12. Consultoria no Pix sem webhook: a tela consulta e o pedido aprova em menos de 10 s
  r = await pedido('pix');
  const pixSem = await r.json();
  const cobSem = [...asaas.cobrancas.values()].find(c => c.externalReference === `cons-pedido-${pixSem.pedidoId}`);
  await espera(2100);                                    // ASAAS_CONFERIR_APOS_S=2 no teste (15 s em produção)
  cobSem.status = 'RECEIVED';
  let t0 = Date.now(), st;
  while ((st = await statusPedido(pixSem)) !== 'aprovado' && Date.now() - t0 < 10_000) await espera(3000);
  assert.equal(st, 'aprovado');
  const tCons = Date.now() - t0;
  assert.ok(tCons < 10_000, `liberou em ${tCons} ms`);
  pg = await pagamentos();
  assert.ok(pg.eventos.some(e => e.evento === 'CONFERENCIA_API' && e.referencia === `cons-pedido-${pixSem.pedidoId}`), 'conferência sem registro no livro');
  ok(`consultoria no Pix sem webhook: aprovada pela consulta à API em ${tCons} ms (meta < 10 s), com registro no livro de eventos`);

  // ── EAD ──
  for (let i = 0; i < 100; i++) { if ((await get('/ead/api/courses/curso-pago', {})).ok) break; await espera(200); }
  const curso = await (await get('/ead/api/courses/curso-pago', {})).json();
  assert.equal(Number(curso.preco), 297);
  assert.deepEqual(curso.parcelas_cartao.map(p => p.parcelas), [1, 2, 3, 4, 5]);
  assert.equal(curso.parcelas_cartao[2].valorParcela, 99);
  const aluno = async (n) => {
    const rr = await post('/ead/api/register', { nome: `Aluno ${n} Teste`, email: `aluno${n}@compra.test`, senha: 'senha-teste-123' }, { 'Content-Type': 'application/json' });
    assert.equal(rr.status, 200, await rr.text());
    const ck = rr.headers.get('set-cookie').split(';')[0];
    return { ck, h: { 'Content-Type': 'application/json', Cookie: ck } };
  };
  const compra = (a, corpo) => post('/ead/api/checkout', { courseSlug: 'curso-pago', cpfCnpj: '52998224725', ...corpo }, a.h);
  const statusEad = async (a, id) => (await (await get(`/ead/api/order/${id}/status`, a.h)).json());
  const temCurso = async (a) => (await (await get('/ead/api/my-courses', a.h)).json()).some(c => c.slug === 'curso-pago');
  const recibos = (to) => emails.filter(e => e.to === to && /Matrícula confirmada/.test(e.subject));
  ok('curso pago semeado: R$ 297, cartão em até 5x sem juros (parcela mínima R$ 50)');

  // 13. EAD no Pix sem webhook: pago no Asaas → a tela libera o acesso em menos de 10 s;
  // o webhook que chega depois e o mesmo evento repetido não duplicam nada.
  const a1 = await aluno(1);
  r = await compra(a1, { metodo: 'pix' });
  const pe = await r.json();
  assert.equal(pe.status, 'pix_pending', JSON.stringify(pe));
  const cobE = [...asaas.cobrancas.values()].find(c => c.externalReference === `ead-order-${pe.orderId}`);
  assert.equal(cobE.billingType, 'PIX'); assert.equal(cobE.value, 297); assert.equal(cobE.callback, null);
  assert.deepEqual((await filaRegua()).filter(m => m.ref_tipo === 'ead_order' && m.ref_id === String(pe.orderId)).map(m => m.chave).sort(), ['checkout-1h', 'checkout-24h', 'checkout-72h']);
  const vAntesEad = await vendas();
  await espera(2100);
  cobE.status = 'RECEIVED';
  t0 = Date.now();
  let se;
  while ((se = await statusEad(a1, pe.orderId)).status !== 'aprovado' && Date.now() - t0 < 10_000) await espera(3000);
  const tEad = Date.now() - t0;
  assert.equal(se.status, 'aprovado'); assert.ok(tEad < 10_000, `liberou em ${tEad} ms`);
  assert.equal(se.valor, 297); assert.equal(se.slug, 'curso-pago');
  assert.ok(await temCurso(a1), 'sem matrícula depois de aprovado');
  assert.equal(recibos('aluno1@compra.test').length, 1);
  assert.match(recibos('aluno1@compra.test')[0].html, /Recibo · pedido nº/);
  assert.match(recibos('aluno1@compra.test')[0].html, /R\$ 297,00/);
  assert.match(recibos('aluno1@compra.test')[0].html, /\/r\/pay_/, 'recibo sem o comprovante do Asaas');
  assert.equal((await vendas()).vendas, vAntesEad.vendas + 1);
  const atrasado = await webhook('PAYMENT_RECEIVED', cobE, TOKEN_WH, 'evt_ead_pix_1');
  assert.equal(atrasado.status, 200);
  assert.equal((await webhook('PAYMENT_RECEIVED', cobE, TOKEN_WH, 'evt_ead_pix_1')).status, 200);   // mesmo id: duplicado
  assert.equal(recibos('aluno1@compra.test').length, 1); assert.equal((await vendas()).vendas, vAntesEad.vendas + 1);
  pg = await pagamentos();
  const evPix = pg.eventos.find(e => e.evento_id === 'evt_ead_pix_1');
  assert.equal(evPix.duplicados, 1); assert.equal(evPix.status, 'ignorado');
  ok(`EAD no Pix sem webhook: acesso liberado em ${tEad} ms (meta < 10 s), recibo com valor e comprovante; webhook atrasado e repetido: 1 venda, 1 e-mail, duplicado contado no painel`);

  // 14. EAD no cartão em 3x: parcelas erradas → 400; volta ao site no callback; recusa;
  // duas confirmações SIMULTÂNEAS com ids diferentes → libera uma vez só.
  const a2 = await aluno(2);
  assert.equal((await compra(a2, { metodo: 'card', parcelas: 9 })).status, 400);
  r = await compra(a2, { metodo: 'card', parcelas: 3 });
  const ce = await r.json();
  assert.equal(ce.status, 'redirect', JSON.stringify(ce));
  const parcE = [...asaas.cobrancas.values()].filter(c => c.externalReference === `ead-order-${ce.orderId}`);
  assert.equal(parcE.length, 3); assert.equal(parcE[0].value, 99); assert.equal(parcE[0].billingType, 'CREDIT_CARD');
  assert.deepEqual(parcE[0].callback, { successUrl: `https://anderstech.net/ead/checkout/sucesso?pedido=${ce.orderId}`, autoRedirect: true });
  assert.equal(ce.init_point, parcE[0].invoiceUrl);
  assert.equal((await evento('PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', parcE[0])).status, 200);
  se = await statusEad(a2, ce.orderId);
  assert.equal(se.status, 'pendente'); assert.equal(se.recusado, true); assert.equal(se.invoice_url, parcE[0].invoiceUrl);
  const recusa = (await filaRegua()).filter(m => m.ref_tipo === 'ead_order' && m.ref_id === String(ce.orderId) && m.chave === 'cartao-recusado');
  assert.equal(recusa.length, 1); assert.equal(recusa[0].params.fatura, parcE[0].invoiceUrl);
  await evento('PAYMENT_REPROVED_BY_RISK_ANALYSIS', parcE[0]);
  assert.equal((await filaRegua()).filter(m => m.ref_id === String(ce.orderId) && m.chave === 'cartao-recusado').length, 1, 'recusa repetida duplicou o e-mail');
  const vAntesCard = await vendas();
  parcE[0].status = 'CONFIRMED';
  const [w1, w2] = await Promise.all([evento('PAYMENT_CONFIRMED', parcE[0]), evento('PAYMENT_CONFIRMED', parcE[0])]);
  assert.equal(w1.status, 200); assert.equal(w2.status, 200);
  se = await statusEad(a2, ce.orderId);
  assert.equal(se.status, 'aprovado'); assert.equal(se.recusado, false); assert.equal(se.parcelas, 3);
  assert.equal(recibos('aluno2@compra.test').length, 1, 'entrega simultânea mandou o recibo em dobro');
  assert.match(recibos('aluno2@compra.test')[0].html, /3x de R\$ 99,00 sem juros/);
  assert.equal((await vendas()).vendas, vAntesCard.vendas + 1);
  ok('EAD no cartão em 3x de R$ 99: callback de volta ao site, recusa na tela e 1 e-mail; duas confirmações simultâneas liberam uma vez (1 venda, 1 recibo)');

  // 15. Garantia de 7 dias no cartão parcelado: estorna o PARCELAMENTO; o webhook revoga
  // só a matrícula deste pedido.
  r = await post(`/ead/api/order/${ce.orderId}/reembolso`, {}, a2.h);
  assert.equal(r.status, 200, await r.text());
  assert.ok(asaas.chamadas.some(c => c.metodo === 'POST' && c.url === `/installments/${parcE[0].installment}/refund`), 'não estornou o parcelamento');
  assert.equal((await evento('PAYMENT_REFUNDED', parcE[0])).status, 200);
  assert.equal((await statusEad(a2, ce.orderId)).status, 'estornado');
  assert.equal(await temCurso(a2), false);
  assert.equal((await vendas()).vendas, vAntesCard.vendas);
  assert.ok(await temCurso(a1), 'estorno de um aluno mexeu na matrícula de outro');
  ok('garantia no cartão parcelado: estorno do parcelamento inteiro, matrícula revogada e a venda sai do livro');

  // 16. Boleto: callback de volta, vencido → aviso; o aluno paga outro pedido (cartão) e
  // depois o boleto abandonado é apagado: a matrícula paga NÃO cai (revogação por pedido).
  const a3 = await aluno(3);
  r = await compra(a3, { metodo: 'boleto' });
  const be = await r.json();
  assert.equal(be.status, 'redirect');
  const cobBE = [...asaas.cobrancas.values()].find(c => c.externalReference === `ead-order-${be.orderId}`);
  assert.equal(cobBE.billingType, 'BOLETO'); assert.ok(cobBE.callback?.successUrl.endsWith(`?pedido=${be.orderId}`));
  se = await statusEad(a3, be.orderId);
  assert.equal(se.status, 'pendente'); assert.equal(se.metodo, 'boleto'); assert.equal(se.invoice_url, cobBE.invoiceUrl);
  await evento('PAYMENT_OVERDUE', cobBE);
  assert.equal((await statusEad(a3, be.orderId)).status, 'vencido');
  assert.ok((await filaRegua()).some(m => m.ref_id === String(be.orderId) && m.chave === 'cobranca-vencida'));
  r = await compra(a3, { metodo: 'card', parcelas: 1 });
  const c3 = await r.json();
  const cobC3 = [...asaas.cobrancas.values()].find(c => c.externalReference === `ead-order-${c3.orderId}`);
  cobC3.status = 'CONFIRMED';
  await evento('PAYMENT_CONFIRMED', cobC3);
  assert.ok(await temCurso(a3));
  assert.equal((await evento('PAYMENT_DELETED', cobBE)).status, 200);
  assert.equal((await statusEad(a3, be.orderId)).status, 'cancelado');
  assert.ok(await temCurso(a3), 'boleto abandonado apagado tirou o curso de quem pagou no cartão');
  ok('EAD no boleto: volta ao site, vencido com aviso; apagado depois do aluno pagar no cartão: só o pedido do boleto é cancelado, o acesso fica');

  // 17. Webhook que falha (API do Asaas fora): 500 para o Asaas reenviar; o reenvio
  // do MESMO evento processa; a falha fica no painel até lá.
  const a4 = await aluno(4);
  r = await compra(a4, { metodo: 'pix' });
  const p4 = await r.json();
  const cob4 = [...asaas.cobrancas.values()].find(c => c.externalReference === `ead-order-${p4.orderId}`);
  cob4.status = 'RECEIVED';
  asaas.falharGet = true;
  assert.equal((await webhook('PAYMENT_RECEIVED', cob4, TOKEN_WH, 'evt_falha_1')).status, 500);
  pg = await pagamentos();
  assert.ok(pg.falhas.some(e => e.status === 'erro' && /instabilidade simulada/.test(e.erro)), 'falha fora do painel');
  asaas.falharGet = false;
  assert.equal((await webhook('PAYMENT_RECEIVED', cob4, TOKEN_WH, 'evt_falha_1')).status, 200);
  assert.equal((await statusEad(a4, p4.orderId)).status, 'aprovado');
  pg = await pagamentos();
  const evF = pg.eventos.find(e => e.evento_id === 'evt_falha_1');
  assert.equal(evF.status, 'processado'); assert.equal(evF.tentativas, 2);
  ok('webhook com a API do Asaas fora: 500 (o Asaas reenvia), falha no painel; reenvio do mesmo evento processa e libera');

  // 18. Configuração do webhook no Asaas conferida pela API (só leitura, sem a flag).
  pg = await pagamentos('?conferir=1');
  assert.equal(pg.webhook.resultado.ok, false, 'webhook sem os eventos assinados deveria acusar problema');
  assert.ok(pg.webhook.resultado.problemas.some(p => /eventos não assinados/.test(p)));
  asaas.webhooks[0].events = ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE', 'PAYMENT_DELETED', 'PAYMENT_REFUND_IN_PROGRESS', 'PAYMENT_REFUNDED',
    'PAYMENT_PARTIALLY_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE', 'PAYMENT_AWAITING_CHARGEBACK_REVERSAL',
    'PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', 'PAYMENT_REPROVED_BY_RISK_ANALYSIS'];
  pg = await pagamentos('?conferir=1');
  assert.equal(pg.webhook.resultado.ok, true, JSON.stringify(pg.webhook.resultado.problemas));
  assert.equal(pg.modo, 'sandbox');
  assert.ok(asaas.chamadas.filter(c => c.url === '/webhooks').every(c => c.metodo === 'GET'), 'conferência alterou o webhook sem a flag');
  ok('painel de pagamentos: conferência do webhook acusa eventos faltando e fica "certo" com eles assinados (só leitura)');

  assert.ok(!emails.some(e => e.to === 'danielanders76@gmail.com'), 'saiu e-mail para o dono (o aviso deveria estar desligado)');
  assert.ok(emails.every(e => /@(construtora|compra)\.test$/.test(e.to)), 'e-mail para destinatário inesperado');
  ok(`e-mails no total: ${emails.length}, todos para clientes e alunos (aviso ao dono desligado)`);

  console.log('\nCOMPRA EM SANDBOX: TODOS OS FLUXOS PASSARAM');
} catch (err) {
  console.error('\nFALHOU:', err.message);
  console.error(log.split('\n').filter(l => /erro|error|falh|\[consultoria\]|\[regua\]/i.test(l)).slice(-25).join('\n'));
  process.exitCode = 1;
} finally {
  srv.kill(); srvAsaas.close(); srvResend.close();
}
