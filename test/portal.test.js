// Portal do cliente: situação de evento e pagamento (migração 023, 03/12/2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { situacao, SITUACAO_EVENTO, SITUACAO_PAGAMENTO } from '../portal/situacao.js';

test('situação aceita só os valores da lista; o resto vira null (mantém o que estava)', () => {
  assert.equal(situacao('Previsto', SITUACAO_EVENTO), 'previsto');
  assert.equal(situacao(' realizado ', SITUACAO_EVENTO), 'realizado');
  assert.equal(situacao('pago', SITUACAO_EVENTO), null);
  assert.equal(situacao('pago', SITUACAO_PAGAMENTO), 'pago');
  assert.equal(situacao(undefined, SITUACAO_PAGAMENTO), null);
});

test('somas do portal contam só realizado e pago', () => {
  const rotas = readFileSync(new URL('../portal/routes.js', import.meta.url), 'utf8');
  assert.match(rotas, /SUM\(horas\), 0\)::numeric AS total FROM events WHERE status = 'realizado'/);
  assert.match(rotas, /SUM\(valor\), 0\)::numeric AS total FROM payments WHERE status = 'pago'/);
  const cli = readFileSync(new URL('../portal/cliente.html', import.meta.url), 'utf8');
  assert.match(cli, /var feitos = allEventos\.filter/);
  assert.match(cli, /c\.valor_total != null \? c\.valor_total : c\.valor/);
  assert.doesNotMatch(cli, /onerror="this\.outerHTML='<span style=\'font-family:Space Grotesk;font-weight:700;font-size:1\.1rem\' src=/, 'logo quebrada voltou');
  assert.match(cli, /<img alt="Anders Tech" style="height:36px;width:auto" src="\/assets\/logo-horizontal-white-1x\.png"/);
});
