// Testes do que mais dói se quebrar: validação de documento e tradução de
// evento de pagamento. Runner nativo (node --test), sem dependência nova.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { docValido, normalizaDoc, traduzEvento, criarCobranca } from '../ead/asaas.js';

// Captura o que seria enviado ao Asaas, sem rede.
async function corpoEnviado(args) {
  const original = globalThis.fetch;
  const antes = process.env.ASAAS_API_KEY;
  process.env.ASAAS_API_KEY = 'chave-de-teste';
  let req;
  globalThis.fetch = async (url, opts) => { req = { url, opts, body: JSON.parse(opts.body) }; return { ok: true, json: async () => ({ id: 'pay_1' }) }; };
  try { await criarCobranca(args); } finally {
    globalThis.fetch = original;
    if (antes === undefined) delete process.env.ASAAS_API_KEY; else process.env.ASAAS_API_KEY = antes;
  }
  return req;
}

test('cobrança à vista manda value; referência padrão do EAD continua igual', async () => {
  const r = await corpoEnviado({ customerId: 'cus_1', valor: 197, descricao: 'Curso', orderId: 9, billingType: 'BOLETO' });
  assert.equal(r.body.value, 197);
  assert.equal(r.body.installmentCount, undefined);
  assert.equal(r.body.externalReference, 'ead-order-9');
  assert.equal(r.opts.headers['access-token-idempotency'], 'ead-order-9');
});

test('cobrança parcelada manda quantidade e valor da parcela, sem value', async () => {
  const r = await corpoEnviado({ customerId: 'cus_1', valor: 35539.32, parcelas: 12, valorParcela: 2961.61, descricao: 'Consultoria', billingType: 'CREDIT_CARD', referencia: 'cons-pedido-5' });
  assert.equal(r.body.installmentCount, 12);
  assert.equal(r.body.installmentValue, 2961.61);
  assert.equal(r.body.value, undefined);
  assert.equal(r.body.externalReference, 'cons-pedido-5');
  assert.equal(r.opts.headers['access-token-idempotency'], 'cons-pedido-5');
});

test('CPF: aceita válido, rejeita inválido e repetido', () => {
  assert.equal(docValido('52998224725'), true);
  assert.equal(docValido('529.982.247-25'), true, 'deve aceitar com máscara');
  assert.equal(docValido('12345678901'), false);
  assert.equal(docValido('11111111111'), false, 'dígitos repetidos não valem');
});

test('CNPJ: aceita válido, rejeita inválido', () => {
  assert.equal(docValido('11222333000181'), true);
  assert.equal(docValido('11222333000180'), false);
});

test('documento: comprimento fora de 11/14 é rejeitado', () => {
  for (const d of ['', '123', '1234567890123456']) assert.equal(docValido(d), false);
});

test('normalizaDoc remove máscara e trata nulo', () => {
  assert.equal(normalizaDoc('529.982.247-25'), '52998224725');
  assert.equal(normalizaDoc(null), '');
});

test('pagamento aprovado libera acesso', () => {
  for (const e of ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED']) {
    const r = traduzEvento(e);
    assert.equal(r.status, 'aprovado');
    assert.equal(r.libera, true);
    assert.equal(r.revoga, false);
  }
});

test('estorno e chargeback revogam acesso', () => {
  for (const e of ['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_DELETED']) {
    const r = traduzEvento(e);
    assert.equal(r.revoga, true, `${e} deveria revogar`);
    assert.equal(r.libera, false);
  }
});

test('evento desconhecido não vira estado', () => {
  const r = traduzEvento('EVENTO_QUE_NAO_EXISTE');
  assert.equal(r.status, null);
  assert.equal(r.libera, false);
  assert.equal(r.revoga, false);
});

// ── Pagamento à prova de falha (13/12/2026) ─────────────────────────────────
import { parcelasCartaoEad, conferirWebhookAsaas, EVENTOS_WEBHOOK, modoChave, retornoRecusado } from '../ead/asaas.js';
import { statusDoResultado, produtoDaReferencia, MAX_TENTATIVAS } from '../ead/asaas-eventos.js';

// fetch falso que responde por rota; devolve a lista de chamadas.
async function comAsaasFalso(rotas, fn) {
  const original = globalThis.fetch, antes = process.env.ASAAS_API_KEY;
  process.env.ASAAS_API_KEY = '$aact_hmlg_teste';
  const chamadas = [];
  globalThis.fetch = async (url, opts = {}) => {
    const corpo = opts.body ? JSON.parse(opts.body) : null;
    chamadas.push({ url: String(url), metodo: opts.method || 'GET', corpo, idem: opts.headers?.['access-token-idempotency'] });
    const r = rotas(String(url), opts.method || 'GET', corpo, chamadas.length);
    return { ok: r.status < 400, status: r.status, json: async () => r.body };
  };
  try { return { r: await fn(), chamadas }; } finally {
    globalThis.fetch = original;
    if (antes === undefined) delete process.env.ASAAS_API_KEY; else process.env.ASAAS_API_KEY = antes;
  }
}

test('parcelas do curso: sem juros, parcela mínima de R$ 50, até 6x', () => {
  const p = parcelasCartaoEad(297);
  assert.equal(p.length, 5);                           // 297 / 50 = 5,9 → 5x
  assert.deepEqual(p[0], { parcelas: 1, valorParcela: 297, total: 297 });
  assert.equal(p[2].valorParcela, 99);
  assert.ok(p.every(o => o.total === 297), 'total sempre igual ao preço (sem juros, sem preço novo)');
  assert.equal(parcelasCartaoEad(997).length, 6);
  assert.equal(parcelasCartaoEad(49).length, 1);
  assert.equal(parcelasCartaoEad(997, 1).length, 1);    // EAD_PARCELAS_MAX=1 desliga
  assert.deepEqual(parcelasCartaoEad(0), []);
});

test('cobrança do curso parcelada manda totalValue (o Asaas acerta os centavos)', async () => {
  const req = await corpoEnviado({ customerId: 'cus_1', valor: 297, descricao: 'Curso', orderId: 9, billingType: 'CREDIT_CARD', parcelas: 3 });
  assert.equal(req.body.installmentCount, 3);
  assert.equal(req.body.totalValue, 297);
  assert.equal(req.body.installmentValue, undefined);
  assert.equal(req.body.value, undefined);
});

test('volta ao site: cartão e boleto levam callback.successUrl; Pix não', async () => {
  const card = await corpoEnviado({ customerId: 'c', valor: 100, orderId: 1, billingType: 'CREDIT_CARD', retorno: 'https://anderstech.net/ead/checkout/sucesso?pedido=1' });
  assert.deepEqual(card.body.callback, { successUrl: 'https://anderstech.net/ead/checkout/sucesso?pedido=1', autoRedirect: true });
  const pix = await corpoEnviado({ customerId: 'c', valor: 100, orderId: 1, billingType: 'PIX', retorno: 'https://anderstech.net/x' });
  assert.equal(pix.body.callback, undefined);
});

test('volta ao site recusada pelo Asaas (domínio não cadastrado): a cobrança sai sem callback', async () => {
  const { r, chamadas } = await comAsaasFalso((url, m, corpo) => corpo?.callback
    ? { status: 400, body: { errors: [{ description: 'O domínio da URL de sucesso não está cadastrado' }] } }
    : { status: 200, body: { id: 'pay_9', invoiceUrl: 'https://x/i/pay_9' } },
  () => criarCobranca({ customerId: 'c', valor: 100, orderId: 7, billingType: 'BOLETO', retorno: 'https://anderstech.net/x' }));
  assert.equal(r.id, 'pay_9');
  assert.equal(chamadas.length, 2);
  assert.equal(chamadas[1].corpo.callback, undefined);
  assert.notEqual(chamadas[0].idem, chamadas[1].idem, 'a 2ª tentativa precisa de outra chave de idempotência');
  assert.ok(retornoRecusado.em && /domínio/.test(retornoRecusado.motivo));
});

test('conferência do webhook: aponta URL, fila interrompida e eventos faltando; só lê sem a flag', async () => {
  const url = 'https://anderstech.net/ead/api/webhook/asaas';
  const { r, chamadas } = await comAsaasFalso(() => ({ status: 200, body: { data: [
    { id: 'wh_1', url, enabled: true, interrupted: true, apiVersion: 3, hasAuthToken: true, events: ['PAYMENT_RECEIVED'] },
  ] } }), () => conferirWebhookAsaas({ appUrl: 'https://anderstech.net', token: 'tok', autoconfig: false }));
  assert.equal(r.ok, false);
  assert.ok(r.problemas.some(p => /INTERROMPIDA/.test(p)));
  assert.ok(r.problemas.some(p => /PAYMENT_CONFIRMED/.test(p)));
  assert.equal(r.acao, null);
  assert.ok(chamadas.every(c => c.metodo === 'GET'), 'sem a flag, nada é alterado no Asaas');
  assert.equal(r.modo, 'sandbox');
});

test('conferência do webhook: com ASAAS_AUTOCONFIG_WEBHOOK cria o webhook que falta', async () => {
  const { r, chamadas } = await comAsaasFalso((u, m) => m === 'GET' ? { status: 200, body: { data: [] } } : { status: 200, body: { id: 'wh_novo' } },
    () => conferirWebhookAsaas({ appUrl: 'https://anderstech.net', token: 'tok', autoconfig: true }));
  assert.equal(r.acao, 'criado');
  const post = chamadas.find(c => c.metodo === 'POST');
  assert.equal(post.corpo.url, 'https://anderstech.net/ead/api/webhook/asaas');
  assert.deepEqual([...post.corpo.events].sort(), [...EVENTOS_WEBHOOK].sort());
  assert.equal(post.corpo.authToken, 'tok');
});

test('modo da chave e livro de eventos', () => {
  assert.equal(modoChave('$aact_prod_x'), 'producao');
  assert.equal(modoChave(''), 'ausente');
  assert.equal(produtoDaReferencia('ead-order-3'), 'ead');
  assert.equal(produtoDaReferencia('cons-pedido-3'), 'consultoria');
  assert.equal(produtoDaReferencia('outra'), null);
  assert.equal(statusDoResultado('liberado'), 'processado');
  assert.equal(statusDoResultado('ja_aprovado'), 'ignorado');
  assert.equal(statusDoResultado('nao_conferiu'), 'nao_conferiu');
  assert.ok(MAX_TENTATIVAS >= 3);
});
