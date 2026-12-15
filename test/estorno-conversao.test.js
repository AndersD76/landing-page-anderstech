// Venda estornada deixa de contar (08/12/2026). O webhook do Asaas gravava a
// venda (payment_succeeded) em `conversoes` e o estorno/chargeback só mudava o
// status do pedido: o painel de crescimento seguia contando a venda. Aqui os
// webhooks de verdade (EAD e consultoria) rodam sobre Postgres em memória
// (PGlite), com a API do Asaas simulada, e a venda é conferida no painel que o
// Prospecta mostra (growth/painel.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { once } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { neon } from './integracao/neon-pglite.mjs';
import { runMigrations } from '../db/migrate.js';
import { registrarConversao, estornarConversao } from '../growth/conversoes.js';
import { dadosPainel } from '../growth/painel.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOKEN = 'token-do-webhook-de-teste';
const sql = neon();
const COBRANCAS = new Map();          // o que a API do Asaas devolveria por id de cobrança
const fetchReal = globalThis.fetch;
let srv, base;

before(async () => {
  const log = console.log; console.log = () => {};
  try { await runMigrations(sql); } finally { console.log = log; }

  // A partir daqui, '@neondatabase/serverless' vira o PGlite acima nos módulos importados.
  register(new URL('./integracao/gancho.mjs', import.meta.url).href);
  Object.assign(process.env, { DATABASE_URL: 'postgres://teste@127.0.0.1:1/nada', ASAAS_WEBHOOK_TOKEN: TOKEN, ASAAS_API_KEY: 'chave-de-teste' });
  for (const k of ['RESEND_API_KEY', 'ASAAS_WEBHOOK_IPS', 'ASAAS_API_URL']) delete process.env[k];
  globalThis.fetch = async (url, opts) => {
    const m = String(url).match(/^https:\/\/api\.asaas\.com\/v3\/payments\/([^/?]+)$/);
    if (!m) return fetchReal(url, opts);
    const c = COBRANCAS.get(decodeURIComponent(m[1]));
    return { ok: !!c, status: c ? 200 : 404, json: async () => c || {} };
  };

  const { eadRouter } = await import('../ead/routes.js');
  const app = express();
  app.use(express.json());
  app.use(eadRouter);
  srv = app.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  base = `http://127.0.0.1:${srv.address().port}`;
});

after(() => {
  globalThis.fetch = fetchReal;
  if (srv) srv.close();
});

const webhook = async (event, payment) => {
  const r = await fetchReal(base + '/ead/api/webhook/asaas', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': TOKEN },
    body: JSON.stringify({ event, payment }),
  });
  assert.equal(r.status, 200, `${event} respondeu ${r.status}`);
};
const venda = async (refTipo, refId) => (await sql`
  SELECT estornada_em, estorno_status FROM conversoes WHERE event_id = ${`payment_succeeded:${refTipo}:${refId}`}`)[0];
const vendasNoPainel = async (canal) => {
  const c = (await dadosPainel(sql, 30)).conv.find(x => x.canal === canal) || { vendas: 0, receita: 0 };
  return { vendas: c.vendas, receita: c.receita };
};

test('curso EAD: estorno pelo webhook tira a venda do painel; reenvio do webhook não muda nada', async () => {
  const [u] = await sql`INSERT INTO ead_users (email, senha_hash, nome) VALUES ('aluno@estorno.test', 'x', 'Aluno') RETURNING id`;
  const [c] = await sql`INSERT INTO ead_courses (slug, titulo, preco) VALUES ('curso-estorno', 'Curso Estorno', 197) RETURNING id`;
  const [o] = await sql`INSERT INTO ead_orders (user_id, course_id, valor, metodo, canal, consent_marketing)
                        VALUES (${u.id}, ${c.id}, 197, 'PIX', 'organico', true) RETURNING id`;
  const payment = { id: 'pay_ead_1', externalReference: `ead-order-${o.id}` };
  COBRANCAS.set(payment.id, { ...payment, status: 'RECEIVED', value: 197 });

  await webhook('PAYMENT_RECEIVED', payment);
  assert.equal((await venda('ead_order', o.id)).estornada_em, null);
  assert.deepEqual(await vendasNoPainel('organico'), { vendas: 1, receita: 197 });

  // Estorno só tira o acesso se a API do Asaas confirmar (ead/liberacao.js, 13/12/2026).
  COBRANCAS.get(payment.id).status = 'REFUNDED';
  await webhook('PAYMENT_REFUNDED', payment);
  const v1 = await venda('ead_order', o.id);
  assert.ok(v1.estornada_em, 'venda marcada como estornada');
  assert.equal(v1.estorno_status, 'estornado');
  assert.equal((await sql`SELECT status FROM ead_orders WHERE id = ${o.id}`)[0].status, 'estornado');
  assert.deepEqual(await vendasNoPainel('organico'), { vendas: 0, receita: 0 });

  await webhook('PAYMENT_REFUNDED', payment);          // o Asaas reenvia
  const v2 = await venda('ead_order', o.id);
  assert.equal(v2.estornada_em.getTime(), v1.estornada_em.getTime());
  assert.equal((await sql`SELECT COUNT(*)::int AS n FROM conversoes WHERE ref_tipo = 'ead_order' AND ref_id = ${o.id}`)[0].n, 1);
  assert.deepEqual(await vendasNoPainel('organico'), { vendas: 0, receita: 0 });
});

test('consultoria: estorno em andamento já tira a venda (pedido segue aprovado); estorno final guarda a 1a data', async () => {
  const [p] = await sql`
    INSERT INTO consultoria_pedidos (token, servico, servico_nome, tipo, horas, horas_totais, funcionarios, cidade_ibge, km,
      base, pct_total, total, metodo, parcelas, valor_parcela, total_pago, razao_social, cnpj, endereco, cidade, uf, cep,
      representante, cargo, cpf, email, telefone, contrato_versao, aceite_em, canal, consent_marketing)
    VALUES ('tok-estorno', 'iso-9001', 'Implantação da ISO 9001', 'projeto', 120, 120, 10, '4314100', 0,
      5000, 0, 5000, 'PIX', 1, 5000, 5000, 'Empresa Teste Ltda', '11222333000181', 'Rua A, 1', 'Passo Fundo', 'RS', '99010000',
      'Fulano', 'Diretor', '52998224725', 'compras@estorno.test', '54999990000', 'v-teste', NOW(), 'google_ads', true)
    RETURNING id`;
  const payment = { id: 'pay_cons_1', externalReference: `cons-pedido-${p.id}` };
  COBRANCAS.set(payment.id, { ...payment, status: 'CONFIRMED', value: 5000 });

  await webhook('PAYMENT_CONFIRMED', payment);
  assert.deepEqual(await vendasNoPainel('google_ads'), { vendas: 1, receita: 5000 });

  await webhook('PAYMENT_REFUND_IN_PROGRESS', payment);
  const v1 = await venda('consultoria_pedido', p.id);
  assert.equal(v1.estorno_status, 'estorno_em_andamento');
  assert.equal((await sql`SELECT status FROM consultoria_pedidos WHERE id = ${p.id}`)[0].status, 'aprovado');
  assert.deepEqual(await vendasNoPainel('google_ads'), { vendas: 0, receita: 0 });

  await webhook('PAYMENT_REFUNDED', payment);
  await webhook('PAYMENT_REFUNDED', payment);          // reenvio
  const v2 = await venda('consultoria_pedido', p.id);
  assert.equal(v2.estorno_status, 'estornado');
  assert.equal(v2.estornada_em.getTime(), v1.estornada_em.getTime());
  assert.equal((await sql`SELECT status FROM consultoria_pedidos WHERE id = ${p.id}`)[0].status, 'estornado');
  assert.deepEqual(await vendasNoPainel('google_ads'), { vendas: 0, receita: 0 });
});

test('estorno parcial e cancelamento não desfazem venda; nova aprovação conferida devolve a venda', async () => {
  const ref = { refTipo: 'ead_order', refId: 990001 };
  assert.equal(await registrarConversao(sql, { evento: 'payment_succeeded', ...ref, valor: 300, origem: { canal: 'canal_teste' } }), true);
  assert.equal(await estornarConversao(sql, { ...ref, status: 'estornado_parcial' }), false);
  assert.equal(await estornarConversao(sql, { ...ref, status: 'cancelado' }), false);
  assert.equal(await estornarConversao(sql, { ...ref, status: 'vencido' }), false);
  assert.deepEqual(await vendasNoPainel('canal_teste'), { vendas: 1, receita: 300 });

  assert.equal(await estornarConversao(sql, { ...ref, status: 'chargeback' }), true);
  assert.equal(await estornarConversao(sql, { ...ref, status: 'chargeback' }), false);
  assert.deepEqual(await vendasNoPainel('canal_teste'), { vendas: 0, receita: 0 });

  // Chargeback revertido: o webhook só chama registrarConversao ao voltar para "aprovado".
  assert.equal(await registrarConversao(sql, { evento: 'payment_succeeded', ...ref, valor: 300, origem: { canal: 'canal_teste' } }), true);
  assert.equal(await registrarConversao(sql, { evento: 'payment_succeeded', ...ref, valor: 300, origem: { canal: 'canal_teste' } }), false);
  assert.equal((await venda(ref.refTipo, ref.refId)).estornada_em, null);
  assert.deepEqual(await vendasNoPainel('canal_teste'), { vendas: 1, receita: 300 });

  // Pedido sem venda registrada (nunca pago): nada a marcar.
  assert.equal(await estornarConversao(sql, { refTipo: 'consultoria_pedido', refId: 990002, status: 'estornado' }), false);
});

test('toda leitura de conversoes no código ignora venda estornada', () => {
  const pastas = ['growth', 'organico', 'ead', 'consultoria', 'portal', 'admin'];
  const arquivos = ['server.js', ...pastas.flatMap(d => {
    try { return readdirSync(join(RAIZ, d), { recursive: true }).map(f => join(d, String(f))); } catch { return []; }
  })].filter(f => f.endsWith('.js'));
  const leituras = [];
  for (const f of arquivos) {
    const texto = readFileSync(join(RAIZ, f), 'utf8');
    // Cada consulta vai até o fim do template ou até a próxima leitura de conversoes.
    for (const m of texto.matchAll(/FROM conversoes\b(?:(?!FROM conversoes)[^`])*/g)) leituras.push({ f, trecho: m[0] });
  }
  assert.ok(leituras.length >= 12, `leituras achadas: ${leituras.length}`);
  for (const { f, trecho } of leituras) {
    assert.match(trecho, /estornada_em IS NULL/, `${f}: ${trecho.slice(0, 100)}`);
  }
});
