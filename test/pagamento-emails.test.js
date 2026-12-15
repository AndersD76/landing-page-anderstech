// E-mails transacionais do pagamento (13/12/2026): recibo do curso, cartão recusado,
// 3º toque do checkout e parcela vencida da consultoria. Texto só factual (regra 3):
// nada de número inventado, e o link que a pessoa precisa (fatura) sempre presente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderizar, MODELOS } from '../growth/mensageria.js';
import { eadMatriculaConfirmada } from '../emails.js';
import { EMPRESA } from '../config/empresa.js';
import { valorMinimoEad } from '../ead/liberacao.js';

const FATURA = 'https://www.asaas.com/i/pay_teste';

test('modelos novos existem e levam o link da fatura', () => {
  for (const chave of ['checkout-72h', 'cartao-recusado', 'parcela-vencida', 'parcela-vencida-d5']) {
    assert.ok(MODELOS[chave], chave);
    const r = renderizar(chave, 'tok123', { produto: 'Curso Teste', fatura: FATURA, voltar: '/ead/checkout/curso-teste', numero: 2, total: 6, valor: 480, vencimento: '2027-02-10' });
    assert.ok(r.assunto.length > 5 && r.assunto.length < 90, chave + ': assunto');
    assert.ok(r.html.includes(FATURA), chave + ': sem o link da fatura');
    assert.doesNotMatch(r.html, /\[PREENCHER\]|Sebraetec|70%/);
  }
});

test('parcela vencida: diz qual parcela, o valor e o vencimento', () => {
  const r = renderizar('parcela-vencida', 't', { produto: 'Consultoria Auditoria Interna', numero: 2, total: 3, valor: 1104, vencimento: '2027-02-10', fatura: FATURA });
  assert.match(r.assunto, /Parcela 2 de 3/);
  assert.match(r.html, /R\$\s?1\.104,00/);
  assert.match(r.html, /10\/02\/2027/);
});

test('cartão recusado: diz que nada foi cobrado e oferece outra forma de pagamento', () => {
  const r = renderizar('cartao-recusado', 't', { produto: 'Curso Teste', fatura: FATURA, voltar: '/ead/checkout/curso-teste' });
  assert.match(r.html, /Nenhum valor foi cobrado/);
  assert.match(r.html, /Pix ou boleto/);
});

test('recibo do curso: pedido, valor, parcelas sem juros, CNPJ de config/empresa.js e comprovante', () => {
  const html = eadMatriculaConfirmada({ nome: 'Maria Silva', curso: 'ISO 9001', pedido: 42, valor: 297, metodo: 'cartao', parcelas: 3,
    pagoEm: '2026-12-13T15:00:00Z', comprovante: 'https://www.asaas.com/comprovantes/abc' });
  assert.match(html, /Recibo · pedido nº 42/);
  assert.match(html, /R\$ 297,00/);
  assert.match(html, /3x de R\$ 99,00 sem juros/);
  assert.ok(html.includes(EMPRESA.cnpj));
  assert.ok(html.includes('https://www.asaas.com/comprovantes/abc'));
  assert.match(html, /Garantia de 7 dias/);
  const cupom = eadMatriculaConfirmada({ nome: 'Ana', curso: 'ISO 9001', pedido: 7, valor: 0, metodo: 'cupom' });
  assert.match(cupom, /nenhum valor cobrado/);
  assert.doesNotMatch(cupom, /Garantia de 7 dias/);
});

test('valor mínimo que libera o curso: total à vista, 1ª parcela no cartão parcelado', () => {
  assert.equal(valorMinimoEad({ valor: '297.00', parcelas: 1 }), 297);
  assert.equal(valorMinimoEad({ valor: '197.00', parcelas: 3 }), 65.65);   // 65,66 menos 1 centavo de folga do arredondamento
});

// Em produção a REGUA_ATIVA já está ligada: os e-mails novos de recuperação de
// pagamento só podem sair com a flag própria (aprovação do dono, 15/12/2026).
test('e-mails novos de recuperação de pagamento ficam desligados sem EMAIL_RECUPERACAO_PAGAMENTO', async () => {
  const { aoCheckout, aoCartaoRecusado, aoParcelaVencida, recuperacaoPagamentoAtiva } = await import('../growth/mensageria.js');
  const chaves = [];
  const sql = (strings, ...vals) => {
    const q = strings.join('?');
    if (/INSERT INTO mensagens/.test(q)) chaves.push(vals.find(v => typeof v === 'string' && /^(checkout|cartao|parcela)-/.test(v)));
    return Promise.resolve([]);
  };
  const antes = { r: process.env.REGUA_ATIVA, e: process.env.EMAIL_RECUPERACAO_PAGAMENTO };
  try {
    process.env.REGUA_ATIVA = 'true'; delete process.env.EMAIL_RECUPERACAO_PAGAMENTO;
    assert.equal(recuperacaoPagamentoAtiva(), false);
    await aoCheckout(sql, { refTipo: 'ead_order', refId: 1, email: 'a@exemplo.com', produto: 'Curso', fatura: 'x', voltar: '/' });
    assert.equal(await aoCartaoRecusado(sql, { refTipo: 'ead_order', refId: 1, email: 'a@exemplo.com' }), false);
    assert.equal(await aoParcelaVencida(sql, { paymentId: 'pay_1', email: 'a@exemplo.com' }), 0);
    assert.ok(chaves.includes('checkout-1h') && chaves.includes('checkout-24h'), 'o mock não viu o agendamento: ' + chaves);
    assert.ok(!chaves.includes('checkout-72h'), 'checkout-72h agendado sem a flag');
    assert.ok(chaves.every(c => !/^(cartao|parcela)-/.test(c || '')), 'recusa/parcela agendada sem a flag');
    process.env.EMAIL_RECUPERACAO_PAGAMENTO = 'true';
    assert.equal(recuperacaoPagamentoAtiva(), true);
  } finally {
    if (antes.r === undefined) delete process.env.REGUA_ATIVA; else process.env.REGUA_ATIVA = antes.r;
    if (antes.e === undefined) delete process.env.EMAIL_RECUPERACAO_PAGAMENTO; else process.env.EMAIL_RECUPERACAO_PAGAMENTO = antes.e;
  }
});
