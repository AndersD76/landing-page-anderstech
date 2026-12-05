// Contagem de visitas sem cookie (05/12/2026): grava pelo mesmo caminho da rota
// (registrar) num Postgres de verdade (PGlite) e roda a consulta EXATA que o
// Prospecta usa, com %s trocado pelo placeholder do driver.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neon } from './integracao/neon-pglite.mjs';
import { runMigrations } from '../db/migrate.js';
import { registrar } from '../telemetry.js';

const CONSULTA_PROSPECTA = `SELECT (ts AT TIME ZONE 'America/Sao_Paulo')::date AS dia, count(DISTINCT session_id) AS n
FROM telemetry_events
WHERE app = 'anderstech' AND event = 'page_view' AND props->>'contagem' = 'sem_cookie' AND session_id IS NOT NULL
  AND ts >= %s AND ts < %s
GROUP BY 1`;

const pv = (sid, path, extra = {}) => ({ event: 'page_view', session_id: sid, props: { path, origem: 'x', contagem: 'sem_cookie', ...extra } });

test('visita humana entra uma vez por aba; logado e cliente antigo ficam fora da contagem', async () => {
  const sql = neon();
  const log = console.log; console.log = () => {};
  try { await runMigrations(sql); } finally { console.log = log; }

  const A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  await registrar(sql, [pv(A, '/')]);
  await registrar(sql, [pv(A, '/iso-9001')]);                        // mesma aba, 2a página
  await registrar(sql, [pv(B, '/pbqp-h'), { event: 'cta_view', session_id: B, props: { path: '/pbqp-h' } }]);
  await registrar(sql, [pv('cccccccccccccccccccccccccccccccc', '/')], { logado: true });   // aluno/cliente logado
  // Cliente antigo (cache de 7 dias): page_view sem a marca não entra na série nova.
  await registrar(sql, [{ event: 'page_view', session_id: 'dddddddddddddddddddddddddddddddd', props: { path: '/' } }]);
  // Dia pelo fuso de São Paulo: 02:30 UTC de 05/12 é 23:30 de 04/12 lá.
  await sql`INSERT INTO telemetry_events (ts, event, session_id, props)
            VALUES ('2026-12-05T02:30:00Z', 'page_view', 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', '{"path":"/","contagem":"sem_cookie"}'::jsonb)`;

  const texto = CONSULTA_PROSPECTA.replace('%s', '$1').replace('%s', '$2');
  const fim = new Date(Date.now() + 86400_000);
  const linhas = await sql.query(texto, [new Date('2026-11-01T00:00:00Z').toISOString(), fim.toISOString()]);
  const porDia = Object.fromEntries(linhas.map(r => [new Date(r.dia).toISOString().slice(0, 10), Number(r.n)]));

  const hojeSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  assert.equal(porDia[hojeSP], 2, JSON.stringify(porDia));       // A e B; C logado e D antigo fora
  assert.equal(porDia['2026-12-04'], 1, JSON.stringify(porDia)); // a linha de 02:30 UTC cai no dia anterior

  // Duas páginas da mesma aba são duas linhas de page_view, uma visita.
  const [pa] = await sql`SELECT count(*)::int AS n FROM telemetry_events WHERE session_id = ${A} AND event = 'page_view'`;
  assert.equal(pa.n, 2);
  // Nenhum IP nem identificador de aparelho nas linhas sem consentimento.
  const [anon] = await sql`SELECT count(*)::int AS n FROM telemetry_events WHERE anonymous_id IS NOT NULL`;
  assert.equal(anon.n, 0);
});
