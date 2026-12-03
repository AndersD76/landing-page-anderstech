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

test('tipo e forma de pagamento saem com a primeira maiúscula no portal do cliente', () => {
  const cli = readFileSync(new URL('../portal/cliente.html', import.meta.url), 'utf8');
  assert.doesNotMatch(cli, /esc\(e\.tipo \|\| '-'\)|esc\(p\.metodo \|\| '-'\)/);
  const corpo = cli.match(/var ROTULOS = [\s\S]*?\n  function rotulo\(v\) \{[\s\S]*?\n  \}/)[0];
  const rotulo = new Function(corpo + '\nreturn rotulo;')();
  assert.equal(rotulo('consultoria'), 'Consultoria');
  assert.equal(rotulo('reuniao'), 'Reunião');
  assert.equal(rotulo('boleto'), 'Boleto');
  assert.equal(rotulo('visita técnica'), 'Visita técnica');
  assert.equal(rotulo(null), '-');
});
