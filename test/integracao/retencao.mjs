// Teste de integração da frente D (15/12/2026), no PGlite e por HTTP dentro do
// processo (mesmo desenho do aula-gratis.mjs): oferta antes do reembolso (troca de
// curso de mesmo preço e reembolso a um clique, Asaas simulado), link de indicação
// do aluno com crédito pelo programa de parceiros, ativação automática do parceiro,
// envio de teste de sequência e as sequências com flag própria na fila de verdade.
import assert from 'node:assert/strict';
import http from 'node:http';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const imp = (p) => import(pathToFileURL(join(raiz, p)).href);
const ok = (m) => console.log('ok  ' + m);
const DIA = 86400_000;

// Asaas simulado: só o estorno. A chave é falsa e a URL é local; nunca a de produção.
const estornos = [];
const asaasFalso = http.createServer((req, res) => {
  const m = req.url.match(/^\/payments\/([^/]+)\/refund$/);
  if (req.method === 'POST' && m) { estornos.push(m[1]); res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ id: m[1], status: 'REFUNDED' })); }
  res.writeHead(404); res.end('{}');
});
await new Promise(r => asaasFalso.listen(0, '127.0.0.1', r));

process.env.DATABASE_URL = 'postgres://teste@127.0.0.1:1/retencao';
process.env.ASAAS_API_URL = `http://127.0.0.1:${asaasFalso.address().port}`;
process.env.ASAAS_API_KEY = 'chave-falsa-de-teste';
process.env.ADMIN_API_KEY = 'chave-de-servico-do-teste-com-32-caracteres-ou-mais';
for (const k of ['RESEND_API_KEY', 'REGUA_ATIVA', 'OUTBOUND_ATIVO', 'EAD_EMAIL_AULA_GRATIS', 'EAD_EMAIL_ONBOARDING', 'EAD_EMAIL_AULA_GRATIS_SEQ', 'EMAIL_RECONQUISTA']) delete process.env[k];

const { neon } = await import('@neondatabase/serverless');
const sql = neon('x');
await (await imp('db/migrate.js')).runMigrations(sql);

async function curso(slug, titulo, preco) {
  const [c] = await sql`INSERT INTO ead_courses (slug, titulo, carga_horaria, preco, ativo, ordem) VALUES (${slug}, ${titulo}, '8 horas', ${preco}, true, 1) RETURNING id`;
  const [mo] = await sql`INSERT INTO ead_modules (course_id, titulo, ordem) VALUES (${c.id}, 'Módulo 1', 1) RETURNING id`;
  const aulas = [];
  for (let i = 1; i <= 3; i++) aulas.push((await sql`INSERT INTO ead_lessons (module_id, slug, titulo, conteudo, ordem) VALUES (${mo.id}, ${slug + '-a' + i}, ${'Aula ' + i}, '<p>x</p>', ${i}) RETURNING id`)[0].id);
  return { id: c.id, aulas };
}
const A = await curso('curso-a', 'Curso A', 197);
const B = await curso('curso-b', 'Curso B', 197);
const C = await curso('curso-c', 'Curso C', 297);

const express = (await import('express')).default;
const session = (await import('express-session')).default;
const { eadRouter } = await imp('ead/routes.js');
const { router: growthRouter } = await imp('growth/routes.js');
const app = express();
app.use(express.json());
app.use(session({ secret: 'teste', resave: false, saveUninitialized: false }));
app.use(eadRouter);
app.use(growthRouter({ adminAuth: (q, s, n) => n(), send404: (res) => res.sendStatus(404) }));
const srv = app.listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const B_URL = `http://127.0.0.1:${srv.address().port}`;

function cliente() {
  let ck = '';
  const req = async (p, o = {}) => {
    const r = await fetch(B_URL + p, { redirect: 'manual', ...o, headers: { ...(o.headers || {}), ...(ck ? { Cookie: ck } : {}) } });
    const s = r.headers.get('set-cookie'); if (s) ck = s.split(';')[0];
    return r;
  };
  return { get: (p) => req(p), post: (p, b, h = {}) => req(p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b || {}) }), cookie: () => ck };
}
async function comprar(userId, c, dias = 1) {
  const [o] = await sql`INSERT INTO ead_orders (user_id, course_id, valor, status, paid_at, asaas_payment_id)
    VALUES (${userId}, ${c.id}, 197, 'aprovado', ${new Date(Date.now() - dias * DIA).toISOString()}, ${'pay_' + userId + '_' + c.id}) RETURNING id`;
  await sql`INSERT INTO ead_enrollments (user_id, course_id, order_id) VALUES (${userId}, ${c.id}, ${o.id})`;
  return o.id;
}

try {
  // ── Oferta antes do reembolso ──
  const ana = cliente();
  let r = await ana.post('/ead/api/register', { nome: 'Ana Souza', email: 'ana@teste.test', senha: 'segredo1' });
  assert.equal(r.status, 200);
  const anaId = (await r.json()).user.id;
  const pedido = await comprar(anaId, A);
  r = await ana.get(`/ead/api/order/${pedido}/troca`);
  let tr = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(tr.opcoes.map(o => o.slug), ['curso-b'], 'só curso de mesmo preço que ela não tem');
  assert.match(tr.whatsapp, /^https:\/\/wa\.me\/\d+\?text=Ol%C3%A1!%20Vim%20pela%20p%C3%A1gina%20Meus%20cursos/);
  assert.ok(new Date(tr.garantia_ate) > new Date());
  const bia = cliente();
  await bia.post('/ead/api/register', { nome: 'Bia', email: 'bia@teste.test', senha: 'segredo1' });
  assert.equal((await bia.get(`/ead/api/order/${pedido}/troca`)).status, 404, 'pedido de outra pessoa');
  assert.equal((await bia.post(`/ead/api/order/${pedido}/troca`, { curso: 'curso-b' })).status, 404);
  assert.equal((await ana.post(`/ead/api/order/${pedido}/troca`, { curso: 'curso-c' })).status, 400, 'preço diferente não troca');
  r = await ana.post(`/ead/api/order/${pedido}/troca`, { curso: 'curso-b' });
  assert.equal(r.status, 200, await r.clone().text());
  assert.match((await r.json()).mensagem, /curso Curso B.*garantia de 7 dias continua/);
  const meus = await (await ana.get('/ead/api/my-courses')).json();
  assert.deepEqual(meus.map(c => c.slug), ['curso-b']);
  const [o1] = await sql`SELECT course_id, trocado_de_course_id, trocado_em FROM ead_orders WHERE id = ${pedido}`;
  assert.deepEqual([o1.course_id, o1.trocado_de_course_id, !!o1.trocado_em], [B.id, A.id, true]);
  assert.equal((await ana.post(`/ead/api/order/${pedido}/troca`, { curso: 'curso-a' })).status, 400, 'uma troca por pedido');
  tr = await (await ana.get(`/ead/api/order/${pedido}/troca`)).json();
  assert.deepEqual(tr.opcoes, [], 'depois da troca não oferece outra');
  ok('troca: só mesmo preço, só o dono do pedido, uma vez, pedido e matrículas mudam juntos');

  // O reembolso continua a um clique, mesmo depois da troca (garantia contada do pagamento).
  const pedidos = await (await ana.get('/ead/api/my-orders')).json();
  assert.equal(pedidos[0].reembolsavel, true);
  r = await ana.post(`/ead/api/order/${pedido}/reembolso`, {});
  assert.equal(r.status, 200, await r.clone().text());
  assert.deepEqual(estornos, ['pay_' + anaId + '_' + A.id]);
  // Curso concluído com certificado não oferece troca.
  const pedidoCert = await comprar(anaId, C);
  await sql`INSERT INTO ead_certificates (user_id, course_id, code) VALUES (${anaId}, ${C.id}, 'CERT-RET-1')`;
  assert.deepEqual((await (await ana.get(`/ead/api/order/${pedidoCert}/troca`)).json()).opcoes, []);
  ok('reembolso a um clique no Asaas simulado; curso com certificado não tem troca');

  // ── Link de indicação do aluno ──
  r = await ana.get('/ead/api/indicacao');
  const ind = await r.json();
  assert.equal(r.status, 200);
  assert.match(ind.link, /^https:\/\/anderstech\.net\/p\/ana-\d{3}\?para=\/ead\/cursos$/);
  assert.deepEqual([ind.cliques, ind.contatos, ind.compras, ind.recompensa], [0, 0, 0, null]);
  assert.match(ind.whatsapp, /^https:\/\/wa\.me\/\d+\?text=Ol%C3%A1!%20Vim%20pela%20p%C3%A1gina%20Meus%20cursos/);
  assert.equal((await (await ana.get('/ead/api/indicacao')).json()).link, ind.link, 'mesmo link sempre');
  assert.equal((await cliente().get('/ead/api/indicacao')).status, 401);
  const [pa] = await sql`SELECT codigo, tipo, status FROM parceiros WHERE ead_user_id = ${anaId}`;
  assert.deepEqual([pa.tipo, pa.status], ['aluno', 'ativo']);
  const visitante = cliente();
  r = await visitante.get(`/p/${pa.codigo}?para=/ead/cursos`);
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /^\/ead\/cursos\?utm_source=ana-\d{3}&utm_medium=parceiro/);
  assert.match(visitante.cookie(), new RegExp('at_parceiro=' + pa.codigo));
  // Compra indicada (gravada como o checkout grava: parceiro_codigo no pedido e na conversão).
  const [cris] = await sql`INSERT INTO ead_users (email, senha_hash, nome) VALUES ('cris@teste.test', 'x', 'Cris') RETURNING id`;
  const pc = await comprar(cris.id, B);
  await sql`UPDATE ead_orders SET parceiro_codigo = ${pa.codigo} WHERE id = ${pc}`;
  await sql`INSERT INTO conversoes (event_id, evento, ref_tipo, ref_id, valor, canal, parceiro_codigo) VALUES ('t-ind-1', 'payment_succeeded', 'ead_order', ${pc}, 197, 'parceiro', ${pa.codigo})`;
  // Compra da própria Ana pelo próprio link não conta.
  await sql`INSERT INTO conversoes (event_id, evento, ref_tipo, ref_id, valor, canal, parceiro_codigo) VALUES ('t-ind-2', 'payment_succeeded', 'ead_order', ${pedidoCert}, 297, 'parceiro', ${pa.codigo})`;
  const ind2 = await (await ana.get('/ead/api/indicacao')).json();
  assert.deepEqual([ind2.cliques, ind2.compras], [1, 1]);
  await sql`UPDATE conversoes SET estornada_em = NOW() WHERE event_id = 't-ind-1'`;
  assert.equal((await (await ana.get('/ead/api/indicacao')).json()).compras, 0, 'venda estornada não conta');
  ok('indicação: link pessoal ativo na hora, clique com cookie, compra creditada; própria e estornada fora');

  // ── Parceiro externo: ativo na hora, sem aprovação manual ──
  r = await cliente().post('/api/parceiros', { nome: 'Contábil Exemplo', email: 'contabil@teste.test', tipo: 'contabilidade', aceite: true });
  const cad = await r.json();
  assert.equal(r.status, 200);
  assert.match(cad.link, /^https:\/\/anderstech\.net\/p\/[a-z0-9-]+$/);
  assert.match(cad.painel, /\/parceiro\/[a-f0-9]{48}$/);
  const [pe] = await sql`SELECT status FROM parceiros WHERE email = 'contabil@teste.test'`;
  assert.equal(pe.status, 'ativo');
  const painelParc = await (await cliente().get(cad.painel.replace('https://anderstech.net', ''))).text();
  assert.match(painelParc, /https:\/\/wa\.me\/\d+\?text=/);
  assert.doesNotMatch(painelParc, /quando o Daniel aprovar/);
  ok('parceiro externo: cadastro devolve link e painel, status ativo, painel com WhatsApp de origem');

  // ── Envio de teste de sequência (rota do painel) ──
  const KS = { 'X-Admin-Key': process.env.ADMIN_API_KEY };
  const form = (b, h) => fetch(B_URL + '/admin/crescimento/teste-sequencia', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...h }, body: new URLSearchParams(b) });
  assert.equal((await form({ sequencia: 'onboarding-ead', para: 'qa@resend.dev' }, {})).status, 401);
  assert.equal((await form({ sequencia: 'onboarding-ead', para: 'ana@teste.test' }, KS)).status, 400, 'aluno nunca recebe teste');
  assert.equal((await form({ sequencia: 'onboarding-ead', para: 'qa@resend.dev' }, KS)).status, 503, 'sem Resend não envia');
  ok('envio de teste: exige a chave de serviço e recusa endereço de aluno');

  // ── Sequências com flag própria, na fila de verdade ──
  const men = await imp('growth/mensageria.js');
  const mandados = [];
  const resendFalso = { emails: { send: async (x) => { mandados.push(x); return { data: { id: 'x' } }; } } };
  const [dan] = await sql`INSERT INTO ead_users (email, senha_hash, nome) VALUES ('dan@teste.test', 'x', 'Dan Lima') RETURNING id`;
  await comprar(dan.id, A, 0);
  assert.deepEqual(await men.agendarSequencias(sql), { onboarding: 0, reconquista: 0 }, 'desligadas: nada agenda');
  process.env.EAD_EMAIL_ONBOARDING = 'true';
  const ag = await men.agendarSequencias(sql);
  // Matrículas pagas dos últimos 2 dias: Dan (A), Cris (B) e Ana (B, da troca, e C).
  assert.equal(ag.onboarding, 4);
  await men.agendarSequencias(sql);
  const onbDan = await sql`SELECT chave FROM mensagens WHERE ref_tipo = 'ead_onboard' AND ref_id = ${dan.id + ':' + A.id} ORDER BY agendada_para`;
  assert.deepEqual(onbDan.map(m => m.chave), ['onb-1', 'onb-2', 'onb-3', 'onb-4', 'onb-5', 'onb-6', 'onb-7'], 'sem duplicar na 2ª varredura');
  await sql`INSERT INTO ead_progress (user_id, lesson_id, completed, completed_at) VALUES (${dan.id}, ${A.aulas[0]}, true, NOW())`;
  let res = await men.processarFila(sql, resendFalso, { agora: Date.now() + 1.1 * DIA });
  const e1 = mandados.find(x => x.to === 'dan@teste.test');
  assert.ok(e1, 'onb-1 saiu');
  assert.equal(e1.subject, 'Comece por aqui: Curso A');
  assert.match(e1.from, /^Anders Tech Cursos </);
  assert.match(decodeURIComponent(e1.html), /\/ead\/player\/curso-a\?utm_source=anderstech&utm_medium=email&utm_campaign=onboarding-ead/);
  assert.match(e1.headers['List-Unsubscribe'], /\/sair\/[a-f0-9]{36}>/);
  // Desligar congela: o onb-2 vence e continua agendado.
  process.env.EAD_EMAIL_ONBOARDING = 'false';
  res = await men.processarFila(sql, resendFalso, { agora: Date.now() + 3.1 * DIA });
  const [onb2] = await sql`SELECT status FROM mensagens WHERE chave = 'onb-2' AND ref_id = ${dan.id + ':' + A.id}`;
  assert.equal(onb2.status, 'agendada');
  // Religada: sai com o progresso real; certificado encerra a série.
  process.env.EAD_EMAIL_ONBOARDING = 'true';
  await men.processarFila(sql, resendFalso, { agora: Date.now() + 3.1 * DIA });
  const e2 = mandados.filter(x => x.to === 'dan@teste.test').pop();
  assert.match(e2.html, /Você está em 1 de 3 aulas\. Próxima: <b>Aula 2<\/b>/);
  await sql`INSERT INTO ead_certificates (user_id, course_id, code) VALUES (${dan.id}, ${A.id}, 'CERT-RET-2')`;
  await men.processarFila(sql, resendFalso, { agora: Date.now() + 6.1 * DIA });
  const [onb3] = await sql`SELECT status FROM mensagens WHERE chave = 'onb-3' AND ref_id = ${dan.id + ':' + A.id}`;
  assert.equal(onb3.status, 'sem_sentido');
  ok('onboarding: desligado não agenda, ligado agenda 7 sem duplicar, desligar congela, certificado encerra');

  // Reconquista: aluno sem atividade há 70 dias.
  const [eva] = await sql`INSERT INTO ead_users (email, senha_hash, nome, created_at) VALUES ('eva@teste.test', 'x', 'Eva', NOW() - INTERVAL '90 days') RETURNING id`;
  await comprar(eva.id, C, 80);
  await sql`UPDATE ead_enrollments SET created_at = NOW() - INTERVAL '80 days' WHERE user_id = ${eva.id}`;
  await sql`INSERT INTO ead_progress (user_id, lesson_id, completed, completed_at) VALUES (${eva.id}, ${C.aulas[0]}, true, NOW() - INTERVAL '70 days')`;
  assert.equal((await men.agendarSequencias(sql)).reconquista, 0, 'flag desligada');
  process.env.EMAIL_RECONQUISTA = 'true';
  assert.equal((await men.agendarSequencias(sql)).reconquista, 1, 'só a Eva está parada há 60+ dias');
  assert.equal((await men.agendarSequencias(sql)).reconquista, 0, 'um ciclo por ano');
  await men.processarFila(sql, resendFalso, { agora: Date.now() + 60_000 });
  const r1 = mandados.find(x => x.to === 'eva@teste.test');
  assert.equal(r1.subject, 'Seu curso Curso C continua aqui');
  assert.match(r1.html, /em 1 de 3 aulas/);
  // Voltou a estudar: o resto da série perde o sentido.
  await sql`INSERT INTO ead_progress (user_id, lesson_id, completed, completed_at) VALUES (${eva.id}, ${C.aulas[1]}, true, NOW() + INTERVAL '1 day')`;
  await men.processarFila(sql, resendFalso, { agora: Date.now() + 7.1 * DIA });
  const [rq2] = await sql`SELECT status FROM mensagens WHERE chave = 'reconq-2' AND ref_id = ${String(eva.id)}`;
  assert.equal(rq2.status, 'sem_sentido');
  ok('reconquista: só quem parou há 60+ dias, um ciclo, para quando a pessoa volta');

  // Fim da aula grátis: 3 e-mails com a sequência ligada, rodapé honesto.
  process.env.EAD_EMAIL_AULA_GRATIS_SEQ = 'true';
  const [gil] = await sql`INSERT INTO ead_users (email, senha_hash, nome) VALUES ('gil@teste.test', 'x', 'Gil') RETURNING id`;
  assert.equal(await men.aoConcluirAulaGratis(sql, { userId: gil.id, courseId: B.id, email: 'gil@teste.test' }), true);
  assert.equal((await sql`SELECT COUNT(*)::int AS n FROM mensagens WHERE ref_tipo = 'ead_aula1' AND email = 'gil@teste.test'`)[0].n, 3);
  await men.processarFila(sql, resendFalso, { agora: Date.now() + 1.1 * DIA });
  const g1 = mandados.find(x => x.to === 'gil@teste.test');
  assert.match(g1.html, /São no máximo 3 sobre este curso/);
  await men.processarFila(sql, resendFalso, { agora: Date.now() + 3.1 * DIA });
  const g2 = mandados.filter(x => x.to === 'gil@teste.test');
  assert.equal(g2.length, 2);
  assert.equal(g2[1].subject, 'O que vem depois da 1ª aula de Curso B');
  assert.match(g2[1].html, /<li>Módulo 1<\/li>/);
  ok('fim da aula grátis: 24 h, dia 3 e dia 7 agendados; cada passo sai uma vez');

  console.log('\nRETENÇÃO E INDICAÇÃO OK NO POSTGRES (PGlite)');
} finally {
  srv.close(); asaasFalso.close();
}
process.exit(process.exitCode || 0);
