// Sequências de e-mail com flag própria (15/12/2026): onboarding do aluno, fim da
// aula grátis e reconquista. Todas nascem desligadas, todo modelo tem descadastro,
// UTM de e-mail e WhatsApp com origem, e o envio de teste nunca vai para cliente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const m = await import('../growth/mensageria.js');
const ps = await import('../growth/painel-sequencias.js');

const FLAGS = ['EAD_EMAIL_ONBOARDING', 'EAD_EMAIL_AULA_GRATIS_SEQ', 'EMAIL_RECONQUISTA'];
const semFlags = (fn) => async () => {
  const antes = Object.fromEntries(FLAGS.map(f => [f, process.env[f]]));
  for (const f of FLAGS) delete process.env[f];
  try { await fn(); } finally { for (const f of FLAGS) { if (antes[f] === undefined) delete process.env[f]; else process.env[f] = antes[f]; } }
};

test('as três sequências novas existem, com a quantidade pedida de e-mails e flag própria', () => {
  const s = m.SEQUENCIAS;
  assert.equal(s['onboarding-ead'].passos.length, 7);
  assert.equal(s['aula-gratis-seq'].passos.length, 2, 'mais 2 além do ead-aula1-24h: 3 no total');
  assert.equal(s.reconquista.passos.length, 3);
  assert.deepEqual(Object.values(s).map(x => x.flag).sort(), [...FLAGS].sort());
  for (const x of Object.values(s)) for (const [c] of x.passos) assert.ok(m.MODELOS[c], 'modelo ' + c);
  const env = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  for (const f of FLAGS) assert.match(env, new RegExp(`^${f}=false$`, 'm'), f + ' no .env.example');
});

test('desligadas por padrão: sem a variável nada agenda e as chaves ficam congeladas', semFlags(async () => {
  for (const k of Object.keys(m.SEQUENCIAS)) assert.equal(m.seqAtiva(k), false, k);
  assert.equal(m.algumaSeqAluno(), false);
  let consultas = 0;
  const sqlFalso = () => { consultas++; return Promise.resolve([]); };
  assert.equal(await m.agendarOnboarding(sqlFalso), 0);
  assert.equal(await m.agendarReconquista(sqlFalso), 0);
  assert.equal(consultas, 0, 'desligada nem consulta o banco');
  const cong = m.chavesCongeladas();
  for (const x of Object.values(m.SEQUENCIAS)) for (const [c] of x.passos) assert.ok(cong.includes(c), c);
  process.env.EMAIL_RECONQUISTA = 'true';
  assert.ok(!m.chavesCongeladas().includes('reconq-1'));
  process.env.EMAIL_RECONQUISTA = '1';
  assert.equal(m.seqAtiva('reconquista'), false, 'só "true" liga');
}));

test('todo modelo novo: descadastro, UTM de e-mail, sem texto proibido e sem marcador', () => {
  const chaves = Object.values(m.SEQUENCIAS).flatMap(x => x.passos.map(([c]) => c));
  const variantes = [m.AMOSTRA_ALUNO, { ...m.AMOSTRA_ALUNO, concluidas: 12, faltam: 0, proxima: null }, { ...m.AMOSTRA_ALUNO, titulo: null, concluidos: 2 }, { ...m.AMOSTRA_ALUNO, modelos: 0 }];
  for (const c of chaves) for (const p of variantes) {
    if (!c.startsWith('reconq') && p.titulo === null) continue;
    const r = m.renderizar(c, 'a'.repeat(36), p);
    const html = decodeURIComponent(r.html);
    assert.match(r.html, /\/sair\/a{36}/, c + ' sem descadastro');
    assert.match(html, /utm_source=anderstech&utm_medium=email&utm_campaign=/, c + ' sem UTM');
    assert.doesNotMatch(r.assunto + html, /\[PREENCHER\]|\[REVISAR\]|undefined|NaN|null|Sebraetec|70%|14001|45001|HACCP/, c);
    for (const [, u] of r.html.matchAll(/href="(https:\/\/wa\.me\/[^"]+)"/g)) assert.match(u, /\?text=Ol%C3%A1!%20Vim%20pelo%20e-mail/, c);
  }
});

test('rodapé do e-mail de 24 h acompanha a flag: "o único" desligada, "no máximo 3" ligada', () => {
  assert.match(m.renderizar('ead-aula1-24h', 't', { ...m.AMOSTRA_ALUNO, seq: false }).html, /É o único sobre este curso/);
  const lig = m.renderizar('ead-aula1-24h', 't', { ...m.AMOSTRA_ALUNO, seq: true }).html;
  assert.match(lig, /no máximo 3 sobre este curso/);
  assert.doesNotMatch(lig, /É o único/);
});

test('aula grátis com a sequência ligada agenda dias 3 e 7 a partir da conclusão', semFlags(async () => {
  const insercoes = [];
  const sqlFalso = (s, ...v) => {
    const q = s.join('?');
    if (/INSERT INTO mensagens/.test(q)) insercoes.push(/SELECT 'aluno', 'ead-aula1-24h'/.test(q) ? ['ead-aula1-24h', v[3]] : [v[1], v[7]]);
    return Promise.resolve([{ id: 1 }]);
  };
  const concluiu = Date.UTC(2026, 11, 1, 12);
  await m.aoConcluirAulaGratis(sqlFalso, { userId: 1, courseId: 2, email: 'a@b.test', quando: concluiu + 86400_000 });
  assert.deepEqual(insercoes.map(i => i[0]), ['ead-aula1-24h'], 'desligada: só o de 24 h');
  insercoes.length = 0;
  process.env.EAD_EMAIL_AULA_GRATIS_SEQ = 'true';
  await m.aoConcluirAulaGratis(sqlFalso, { userId: 1, courseId: 2, email: 'a@b.test', quando: concluiu + 86400_000 });
  assert.deepEqual(insercoes.map(i => i[0]), ['ead-aula1-24h', 'ead-aula1-d3', 'ead-aula1-d7']);
  assert.equal(new Date(insercoes[1][1]).getTime(), concluiu + 3 * 86400_000);
  assert.equal(new Date(insercoes[2][1]).getTime(), concluiu + 7 * 86400_000);
}));

test('envio de teste: sequência inteira para o endereço dado, com [TESTE]; recusa cliente e endereço inválido', async () => {
  const mandados = [];
  const resend = { emails: { send: async (x) => { mandados.push(x); return { data: { id: 'x' } }; } } };
  const limpo = () => Promise.resolve([{ cliente: false }]);
  const r = await ps.enviarTesteSequencia({ resend, sql: limpo, id: 'onboarding-ead', para: 'Teste@Resend.dev' });
  assert.equal(r.ok, true);
  assert.equal(mandados.length, 7);
  assert.ok(mandados.every(x => x.to === 'teste@resend.dev' && x.subject.startsWith('[TESTE] ')));
  assert.equal((await ps.enviarTesteSequencia({ resend, sql: () => Promise.resolve([{ cliente: true }]), id: 'reconquista', para: 'aluno@empresa.test' })).status, 400);
  assert.equal((await ps.enviarTesteSequencia({ resend, sql: limpo, id: 'reconquista', para: 'sem-arroba' })).status, 400);
  assert.equal((await ps.enviarTesteSequencia({ resend, sql: limpo, id: 'nao-existe', para: 'a@b.test' })).status, 404);
  assert.equal((await ps.enviarTesteSequencia({ resend: null, sql: limpo, id: 'reconquista', para: 'a@b.test' })).status, 503);
  assert.equal(mandados.length, 7, 'nada sai nas recusas');
});

test('painel: cada sequência com estado, fila e enviadas; nenhum e-mail de pessoa', semFlags(async () => {
  const sqlFalso = () => Promise.resolve([
    { chave: 'onb-1', status: 'agendada', n: 4 }, { chave: 'onb-2', status: 'enviada', n: 2 }, { chave: 'checkout-1h', status: 'enviada', n: 5 },
  ]);
  process.env.EAD_EMAIL_ONBOARDING = 'true';
  const d = await ps.dadosSequencias(sqlFalso, { dnsEmail: async () => ({ dominio: 'x.test', itens: [{ id: 'dkim', nome: 'DKIM do Resend', host: 'resend._domainkey.x.test', ok: false, erro: 'ENOTFOUND' }] }) });
  const onb = d.lista.find(s => s.id === 'onboarding-ead');
  assert.deepEqual([onb.ligada, onb.na_fila, onb.enviadas], [true, 4, 2]);
  assert.equal(d.lista.find(s => s.id === 'reconquista').ligada, false);
  assert.equal(d.lista.find(s => s.id === 'checkout').enviadas, 5);
  const html = ps.secaoSequencias(d);
  assert.match(html, /Sequências de e-mail/);
  assert.match(html, /EMAIL_RECONQUISTA/);
  assert.match(html, /action="\/admin\/crescimento\/teste-sequencia"/);
  assert.match(html, /<b>Alerta:<\/b> falta DKIM do Resend/);
  assert.doesNotMatch(html, /@(?!anderstech)[a-z0-9-]+\.[a-z]/i, 'nenhum endereço de pessoa no painel');
}));

test('checador de DNS do e-mail: lê SPF, DKIM e DMARC e aponta o que falta', async () => {
  const { conferirDnsEmail } = await import('../organico/jobs.js');
  const zona = {
    'resend._domainkey.ex.test': [['p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC9']],
    'send.ex.test': [['v=spf1 include:amazonses.com ~all']],
    'ex.test': [['google-site-verification=x'], ['v=spf1 include:_spf.mail.hostinger.com ~all']],
  };
  const resolver = async (h) => { if (zona[h]) return zona[h]; const e = new Error('nada'); e.code = 'ENOTFOUND'; throw e; };
  const r = await conferirDnsEmail({ dominio: 'ex.test', resolver, forcar: true });
  assert.deepEqual(r.itens.map(i => [i.id, i.ok]), [['dkim', true], ['spf_envio', true], ['spf_raiz', true], ['dmarc', false]]);
  assert.deepEqual(r.faltando, ['TXT _dmarc com v=DMARC1']);
  zona['_dmarc.ex.test'] = [['v=DMARC1; p=none']];
  delete zona['resend._domainkey.ex.test'];
  const r2 = await conferirDnsEmail({ dominio: 'ex.test', resolver, forcar: true });
  assert.equal(r2.itens.find(i => i.id === 'dmarc').politica, 'none');
  assert.deepEqual(r2.faltando, ['TXT resend._domainkey (chave DKIM do Resend)']);
});
