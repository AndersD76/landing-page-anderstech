// Rotina de reconciliação dos pagamentos (13/12/2026), no PGlite e dentro do processo.
// O webhook do Asaas nunca rodou com dinheiro de verdade antes desta data: se ele não
// chegar (URL errada, fila pausada), a rotina de 10 min (ead/liberacao.js, agendada no
// organico/jobs.js) consulta na API os pedidos pendentes das últimas 72 h e libera o
// que foi pago, pelo mesmo caminho do webhook. Asaas simulado num servidor local.
import assert from 'node:assert/strict';
import http from 'node:http';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const imp = (p) => import(pathToFileURL(join(raiz, p)).href);
const ok = (m) => console.log('ok  ' + m);

// ── Asaas simulado: só a consulta da cobrança ──
const COBRANCAS = new Map();
const consultas = [];
const srvAsaas = http.createServer((req, res) => {
  const m = req.url.match(/^\/payments\/([^/]+)$/);
  consultas.push(req.url);
  const c = m && COBRANCAS.get(decodeURIComponent(m[1]));
  res.writeHead(c ? 200 : 404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(c || { errors: [{ description: 'não encontrada' }] }));
});
await new Promise(r => srvAsaas.listen(0, '127.0.0.1', r));

process.env.DATABASE_URL = 'postgres://teste@127.0.0.1:1/reconciliacao';
process.env.ASAAS_API_KEY = '$aact_hmlg_teste_local';
process.env.ASAAS_API_URL = `http://127.0.0.1:${srvAsaas.address().port}`;
delete process.env.RESEND_API_KEY; delete process.env.REGUA_ATIVA; delete process.env.OUTBOUND_ATIVO; delete process.env.AVISOS_DONO_EMAIL;

try {
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon('x');
  const { runMigrations } = await imp('db/migrate.js');
  const log = console.log; console.log = () => {};
  try { await runMigrations(sql); } finally { console.log = log; }

  const [u] = await sql`INSERT INTO ead_users (email, senha_hash, nome) VALUES ('aluno@reconcilia.test', 'x', 'Aluno Teste') RETURNING id`;
  const [c] = await sql`INSERT INTO ead_courses (slug, titulo, preco, ativo) VALUES ('curso-rec', 'Curso Rec', 297, true) RETURNING id`;
  const [u2] = await sql`INSERT INTO ead_users (email, senha_hash, nome) VALUES ('antigo@reconcilia.test', 'x', 'Antigo') RETURNING id`;
  const [u3] = await sql`INSERT INTO ead_users (email, senha_hash, nome) VALUES ('pendente@reconcilia.test', 'x', 'Pendente') RETURNING id`;
  // Pago há 1 h sem webhook; pago há 80 h (fora da janela); ainda não pago.
  const [o1] = await sql`INSERT INTO ead_orders (user_id, course_id, valor, metodo, status, asaas_payment_id, created_at)
                         VALUES (${u.id}, ${c.id}, 297, 'pix', 'pendente', 'pay_r1', NOW() - INTERVAL '1 hour') RETURNING id`;
  const [o2] = await sql`INSERT INTO ead_orders (user_id, course_id, valor, metodo, status, asaas_payment_id, created_at)
                         VALUES (${u2.id}, ${c.id}, 297, 'pix', 'pendente', 'pay_r2', NOW() - INTERVAL '80 hours') RETURNING id`;
  const [o3] = await sql`INSERT INTO ead_orders (user_id, course_id, valor, metodo, status, asaas_payment_id, created_at)
                         VALUES (${u3.id}, ${c.id}, 297, 'boleto', 'pendente', 'pay_r3', NOW() - INTERVAL '2 hours') RETURNING id`;
  COBRANCAS.set('pay_r1', { id: 'pay_r1', status: 'RECEIVED', value: 297, externalReference: `ead-order-${o1.id}` });
  COBRANCAS.set('pay_r2', { id: 'pay_r2', status: 'RECEIVED', value: 297, externalReference: `ead-order-${o2.id}` });
  COBRANCAS.set('pay_r3', { id: 'pay_r3', status: 'PENDING', value: 297, externalReference: `ead-order-${o3.id}` });
  // Consultoria paga no Pix há 30 min, webhook perdido.
  const [p] = await sql`
    INSERT INTO consultoria_pedidos (token, servico, servico_nome, tipo, horas, horas_totais, funcionarios, cidade_ibge, km,
      base, pct_total, total, metodo, parcelas, valor_parcela, total_pago, razao_social, cnpj, endereco, cidade, uf, cep,
      representante, cargo, cpf, email, telefone, contrato_versao, aceite_em, canal, consent_marketing, asaas_payment_id, created_at)
    VALUES ('tok-rec', 'auditoria-interna', 'Auditoria Interna', 'projeto', 16, 16, 15, '4314100', 0,
      2880, 0, 2880, 'pix', 1, 2880, 2880, 'Construtora Rec Ltda', '11.222.333/0001-81', 'Rua A, 1', 'Passo Fundo', 'RS', '99010-000',
      'Fulano de Tal', 'Diretor', '529.982.247-25', 'compras@reconcilia.test', '(54) 99999-0000', 'v-teste', NOW(), 'organico', true, 'pay_c1', NOW() - INTERVAL '30 minutes')
    RETURNING id`;
  COBRANCAS.set('pay_c1', { id: 'pay_c1', status: 'CONFIRMED', value: 2880, externalReference: `cons-pedido-${p.id}` });

  const { reconciliarPendentes } = await imp('ead/liberacao.js');
  const r1 = await reconciliarPendentes();
  assert.deepEqual(r1, { conferidos: 3, liberados: 2 });
  const st = async (id) => (await sql`SELECT status FROM ead_orders WHERE id = ${id}`)[0].status;
  assert.equal(await st(o1.id), 'aprovado');
  assert.equal(await st(o2.id), 'pendente', 'pedido de mais de 72 h não entra na rotina');
  assert.equal(await st(o3.id), 'pendente');
  assert.ok(!consultas.includes('/payments/pay_r2'), 'consultou pedido fora da janela');
  const [mat] = await sql`SELECT order_id, revogada_em FROM ead_enrollments WHERE user_id = ${u.id} AND course_id = ${c.id}`;
  assert.equal(mat.order_id, o1.id); assert.equal(mat.revogada_em, null);
  assert.equal((await sql`SELECT status FROM consultoria_pedidos WHERE id = ${p.id}`)[0].status, 'aprovado');
  const ev = await sql`SELECT referencia, origem, status FROM asaas_eventos WHERE evento = 'CONFERENCIA_API' ORDER BY id`;
  assert.deepEqual(ev.map(e => e.referencia).sort(), [`cons-pedido-${p.id}`, `ead-order-${o1.id}`].sort());
  assert.ok(ev.every(e => e.origem === 'conferencia' && e.status === 'processado'));
  const vendas = await sql`SELECT ref_tipo FROM conversoes WHERE evento = 'payment_succeeded' ORDER BY ref_tipo`;
  assert.deepEqual(vendas.map(v => v.ref_tipo), ['consultoria_pedido', 'ead_order']);
  ok('rotina: pedido pago sem webhook (EAD e consultoria) liberado pela consulta à API; fora de 72 h e não pago ficam como estão; venda e livro de eventos gravados');

  // Rodar de novo (próxima rodada de 10 min) não libera nem grava nada em dobro.
  const r2 = await reconciliarPendentes();
  assert.equal(r2.liberados, 0);
  assert.equal((await sql`SELECT COUNT(*)::int AS n FROM conversoes WHERE evento = 'payment_succeeded'`)[0].n, 2);
  assert.equal((await sql`SELECT COUNT(*)::int AS n FROM asaas_eventos`)[0].n, 2);
  ok('rotina repetida: nada liberado de novo, nenhuma venda nem evento em dobro');

  // Pago depois: a próxima rodada pega (a espera de 5 s entre consultas do mesmo pedido vale também aqui).
  await sql`UPDATE ead_orders SET ultima_consulta_asaas = NOW() - INTERVAL '1 minute' WHERE id = ${o3.id}`;
  COBRANCAS.get('pay_r3').status = 'RECEIVED';
  assert.equal((await reconciliarPendentes()).liberados, 1);
  assert.equal(await st(o3.id), 'aprovado');
  ok('boleto compensado depois: liberado na rodada seguinte');
  console.log('\nRECONCILIAÇÃO DE PAGAMENTOS: OK');
} catch (err) {
  console.error('\nFALHOU:', err);
  process.exitCode = 1;
} finally {
  srvAsaas.close();
}
