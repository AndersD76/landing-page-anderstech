// Teste de integração (npm run test:integracao). Sobe o servidor de verdade com o Neon trocado por PGlite e exercita, por HTTP,
// os fluxos novos: lead com atribuição, conversões, feed, custos, relatório,
// parceiro, isca, WhatsApp, régua, outbound e os painéis.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { fileURLToPath } from 'node:url';
const aqui = fileURLToPath(new URL('.', import.meta.url));
const raiz = join(aqui, '..', '..');
const PORTA = 3990, B = `http://127.0.0.1:${PORTA}`, K = 'chave-admin-teste', SEG = 'segredo-app-whatsapp';
const KS = 'chave-de-servico-do-prospecta-com-32-caracteres-ou-mais';
const env = { ...process.env, PORT: String(PORTA), NODE_ENV: 'development', DATABASE_URL: 'postgres://u:p@127.0.0.1:1/nada',
  ADMIN_KEY: K, ADMIN_API_KEY: KS, CONVERSOES_FEED_USUARIO: 'feed', CONVERSOES_FEED_SENHA: 'senha', WHATSAPP_VERIFY_TOKEN: 'verifica', WHATSAPP_APP_SECRET: SEG,
  REGUA_ATIVA: 'true', MAPA_AUTOCOMPLETE: 'false', TELEMETRY_ENABLED: 'true' };
delete env.RESEND_API_KEY; delete env.ASAAS_API_KEY;
const srv = spawn(process.execPath, ['--import', pathToFileURL(join(aqui, 'registra.mjs')).href, 'server' + '.js'], { cwd: raiz, env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
const H = { Authorization: 'Bearer ' + K, 'Content-Type': 'application/json' };
const get = (p, h = H) => fetch(B + p, { headers: h, redirect: 'manual' });
const post = (p, b, h = H) => fetch(B + p, { method: 'POST', headers: h, body: typeof b === 'string' ? b : JSON.stringify(b), redirect: 'manual' });
const ok = (m) => console.log('ok  ' + m);

try {
  for (let i = 0; i < 900; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await new Promise(r => setTimeout(r, 200)); }
  assert.deepEqual(await (await fetch(B + '/healthz')).json(), { status: 'ok', db: true });
  ok('servidor no PGlite, migrações 001–020 aplicadas');

  // espera a semeadura do motor orgânico
  let visao;
  for (let i = 0; i < 60; i++) {
    const r = await get('/api/admin/organico/visao');
    if (r.ok) { visao = await r.json(); const n = visao.consultas.reduce((s, x) => s + x.n, 0); if (n >= 5000 && visao.porTipo.some(t => t.tipo === 'norma' && t.publicadas >= 28)) break; }
    await new Promise(r => setTimeout(r, 1000));
  }
  const nConsultas = visao.consultas.reduce((s, x) => s + x.n, 0);
  assert.ok(nConsultas >= 5000, 'consultas no mapa: ' + nConsultas);
  ok(`mapa de buscas: ${nConsultas} consultas; normas publicadas: ${visao.porTipo.find(t => t.tipo === 'norma').publicadas}`);
  for (const p of ['/api/admin/organico/consultas', '/api/admin/organico/paginas', '/api/admin/organico/distribuicao']) assert.equal((await get(p)).status, 200, p);
  assert.equal((await (await get('/api/admin/organico/alvos')).json()).length, 104);
  assert.equal((await (await get('/api/admin/organico/artigos')).json()).length, 10);
  ok('painel orgânico: consultas, páginas, 104 alvos, 10 artigos, distribuição');

  // lead com atribuição de anúncio (consentimento de marketing)
  const attr = encodeURIComponent(JSON.stringify({ ft: { ts: new Date().toISOString(), landing: '/iso-9001-2026', utm_source: 'google', utm_medium: 'cpc', utm_campaign: '123', gclid: 'CjTesteGclid' }, mkt: 1, sid: 'sessaoteste12345' }));
  let r = await post('/api/contact', { email: 'qualidade@metal.test', nome: 'Ana', cargo: 'gerente da qualidade', prazo: 'agora', source: 'isca_transicao_2026', interesse: 'Transição', optin_marketing: true, isca_id: 'diagnostico-transicao-2026', diagnostico: { pct: 35, lacunas: 7, url: 'http://x/transicao-iso-9001-2026?r=SPNNPNSNNP2' } }, { 'Content-Type': 'application/json', Cookie: 'at_attr=' + attr });
  assert.equal(r.status, 200, await r.text());
  const leads = await (await get('/api/admin/leads')).json();
  const l = leads.find(x => x.email === 'qualidade@metal.test');
  assert.equal(l.canal, 'google_ads'); assert.ok(l.score >= 40); assert.equal(l.optin_marketing, true); assert.equal(l.atribuicao.ft.gclid, 'CjTesteGclid');
  ok(`lead gravado: canal ${l.canal}, score ${l.score}, opt-in ${l.optin_marketing}`);
  const csv = await (await get('/conversoes/google.csv', { Authorization: 'Basic ' + Buffer.from('feed:senha').toString('base64') })).text();
  assert.match(csv, /CjTesteGclid,,,Lead site,/);
  ok('feed do Google traz o gclid do lead');
  const regua = (await (await get('/api/admin/operacao/mensagens?tipo=regua')).json()).filter(m => m.ref_id === String(l.id));
  assert.equal(regua.length, 4);
  ok('régua da isca agendou 4 mensagens (opt-in marcado, REGUA_ATIVA)');

  r = await post('/api/admin/custos', { csv: 'dia,canal,campanha,custo,impressoes,cliques\n' + new Date().toISOString().slice(0, 10) + ',google_ads,123,250.00,900,30' });
  assert.equal(r.status, 200);
  const canais = await (await get('/api/admin/canais?dias=30')).json();
  const g = canais.canais.find(c => c.canal === 'google_ads');
  assert.equal(g.leads, 1); assert.equal(g.custo, 250); assert.equal(g.cpl, 250);
  const rel = await (await get('/api/admin/relatorio?dia=7')).text();
  assert.match(rel, /# Relatório de mídia — D7/);
  ok(`painel de canais (CPL R$ ${g.cpl}) e relatório D7`);

  // parceiro
  r = await post('/api/parceiros', { nome: 'Contabilidade Teste', email: 'contab@teste.test', tipo: 'contabilidade', aceite: true }, { 'Content-Type': 'application/json' });
  assert.equal(r.status, 200);
  const parc = (await (await get('/api/admin/parceiros')).json())[0];
  assert.equal((await fetch(B + '/api/admin/parceiros/' + parc.id, { method: 'PATCH', headers: H, body: JSON.stringify({ status: 'ativo' }) })).status, 200);
  r = await get('/p/' + parc.codigo + '?para=/iso-9001', {});
  assert.equal(r.status, 302);
  const ck = (r.headers.get('set-cookie') || '').match(/at_parceiro=[^;]+/)[0];
  r = await post('/api/contact', { email: 'indicado@empresa.test', source: 'site_form' }, { 'Content-Type': 'application/json', Cookie: ck });
  assert.equal(r.status, 200);
  const ind = (await (await get('/api/admin/leads')).json()).find(x => x.email === 'indicado@empresa.test');
  assert.equal(ind.canal, 'parceiro');
  const painel = await (await get('/parceiro/' + parc.token, {})).text();
  assert.match(painel, /<b>1<\/b>cliques no link/);
  ok('parceiro: cadastro, ativação, link /p/, cookie, lead atribuído e painel');

  // isca em PDF
  r = await post('/api/iscas/checklist-auditoria-interna', { email: 'aud@teste.test', optin_marketing: false }, { 'Content-Type': 'application/json' });
  assert.equal(r.status, 200);
  assert.ok((await (await get('/api/admin/leads')).json()).some(x => x.email === 'aud@teste.test' && x.source === 'isca_checklist-auditoria-interna'));
  ok('isca em PDF grava o lead');

  // Checklist ISO 9001 (source antigo lead_magnet_checklist) com opt-in entra na régua do cluster.
  r = await post('/api/contact', { email: 'check@teste.test', nome: 'Rui', source: 'lead_magnet_checklist', interesse: 'ISO 9001', isca_id: 'checklist-iso-9001', optin_marketing: true }, { 'Content-Type': 'application/json' });
  assert.equal(r.status, 200);
  const lc = (await (await get('/api/admin/leads')).json()).find(x => x.email === 'check@teste.test');
  const reguaCheck = (await (await get('/api/admin/operacao/mensagens?tipo=regua')).json()).filter(m => m.ref_id === String(lc.id));
  assert.deepEqual(reguaCheck.map(m => m.chave).sort(), ['org-1', 'org-2', 'org-3', 'org-4', 'org-5']);
  ok('checklist ISO 9001 com opt-in: régua do cluster agendada (5 e-mails)');

  // WhatsApp
  assert.equal(await (await get('/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verifica&hub.challenge=42', {})).text(), '42');
  const corpo = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { contacts: [{ wa_id: '5554988887777', profile: { name: 'Carlos' } }], messages: [{ from: '5554988887777', id: 'wamid.1', timestamp: '1763500000', type: 'text', text: { body: 'Olá! Vim pela página ISO 9001:2026 (/iso-9001-2026)' } }] } }] }] });
  assert.equal((await post('/api/whatsapp/webhook', corpo, { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=errada' })).status, 401);
  const sig = 'sha256=' + crypto.createHmac('sha256', SEG).update(corpo).digest('hex');
  assert.equal((await post('/api/whatsapp/webhook', corpo, { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig })).status, 200);
  const wa = (await (await get('/api/admin/leads')).json()).find(x => x.source === 'whatsapp_inbound');
  assert.equal(wa.landing_page, '/iso-9001-2026'); assert.equal(wa.nome, 'Carlos');
  ok('WhatsApp: verificação, assinatura recusada/aceita, lead com página de origem');

  // operação
  const est = await (await get('/api/admin/operacao/estado')).json();
  assert.equal(est.regua, true); assert.equal(est.outbound, false);
  assert.equal((await (await get('/api/admin/operacao/posts')).json()).length, 30);
  assert.equal((await (await get('/api/admin/operacao/parceiros-alvo')).json()).length, 50);
  assert.match(await (await get('/api/admin/midia/3-palavras.csv')).text(), /consultoria iso 9001,Exact/);
  ok('operação: estado, 30 posts, 50 parceiros-alvo, CSV de palavras');
  r = await post('/api/admin/operacao/contas/sincronizar', {});
  const sinc = await r.json();
  assert.equal(r.status, 200, JSON.stringify(sinc));
  assert.equal(sinc.contas, 143);
  ok(`outbound: ${sinc.contas} contas sincronizadas (${sinc.comEmail ?? 'sem'} com e-mail do SiAC)`);
  const contas = await (await get('/api/admin/operacao/contas')).json();
  const alvo = contas.find(c => c.email);
  if (alvo) {
    r = await post('/api/admin/operacao/contas/' + encodeURIComponent(alvo.cnpj) + '/iniciar', {});
    assert.equal(r.status, 200, await r.text());
    const tarefas = await (await get('/api/admin/operacao/mensagens?tipo=tarefa')).json();
    assert.equal(tarefas.filter(t => t.ref_id === alvo.cnpj).length, 0, 'sequência ainda cria tarefa manual');
    const seqAlvo = (await (await get('/api/admin/operacao/mensagens?tipo=outbound')).json()).filter(m => m.ref_id === alvo.cnpj);
    assert.equal(seqAlvo.length, alvo.segmento === 'C' ? 2 : 3);
    assert.equal((await fetch(B + '/api/admin/operacao/contas/' + encodeURIComponent(alvo.cnpj), { method: 'PATCH', headers: H, body: JSON.stringify({ status: 'sair' }) })).status, 200);
    const depois = (await (await get('/api/admin/operacao/mensagens')).json()).filter(m => m.ref_id === alvo.cnpj && m.tipo === 'outbound');
    assert.ok(depois.every(m => m.status !== 'agendada'));
    ok(`outbound: sequência de ${seqAlvo.length} e-mails, sem tarefa manual, cancelada ao marcar "sair"`);
  } else ok('outbound: SiAC sem contatos nesta rodada — iniciar não testado');

  assert.equal((await post('/sair/' + 'f'.repeat(36), '', {})).status, 200);

  // Contagem de visitas sem cookie: page_view de gente entra sem consentimento,
  // de robô (mesmo executando JS) não; o painel de tráfego enxerga a visita.
  const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const HEADLESS = CHROME.replace('Chrome/', 'HeadlessChrome/');
  const visita = (ua, sid) => post('/api/telemetry', { events: [{ event: 'page_view', anonymous_id: null, session_id: sid, props: { path: '/visita-teste', origem: 'Teste', contagem: 'sem_cookie' } }] }, { 'Content-Type': 'application/json', 'User-Agent': ua });
  assert.equal((await visita(CHROME, 'abahumana00000000000000000000001')).status, 204);
  assert.equal((await visita(CHROME, 'abahumana00000000000000000000001')).status, 204);   // 2a página, mesma aba
  assert.equal((await visita(CHROME, 'abahumana00000000000000000000002')).status, 204);
  assert.equal((await visita(HEADLESS, 'abarobo0000000000000000000000001')).status, 204);
  assert.equal((await visita('', 'abarobo0000000000000000000000002')).status, 204);
  const trafego = await (await get('/api/admin/trafego?dias=1')).json();
  const pag = trafego.por_pagina.find(p => p.pagina === '/visita-teste');
  assert.deepEqual([pag.pageviews, pag.sessoes], [3, 2], JSON.stringify(pag));
  ok('contagem de visitas: 2 abas humanas e 3 páginas gravadas sem consentimento; robô e UA vazio fora');

  // Painel do Prospecta (growth/painel.js): só com a chave de serviço; ação = status de tarefa.
  const semChave = await (await fetch(B + '/admin/crescimento')).text();
  assert.doesNotMatch(semChave, /Decisões e tarefas/);
  const SK = { 'X-Admin-Key': KS };
  let pn = await fetch(B + '/admin/crescimento', { headers: SK });
  const htmlPn = await pn.text();
  assert.equal(pn.status, 200, htmlPn.slice(0, 300));
  assert.match(htmlPn, /Decisões e tarefas \(0 abertas\)/);
  assert.match(htmlPn, /Prospecção: Auditoria interna do PBQP-H/);
  assert.match(htmlPn, /Desligada<\/b> · falta no Railway: OUTBOUND_ATIVO=true, OUTBOUND_REMETENTE, OUTBOUND_AUTO_LOTE=10/);
  assert.match(htmlPn, /Construtora Exemplo/); assert.doesNotMatch(htmlPn, /Ligações agendadas/);
  assert.match(htmlPn, /Nada pendente/);
  assert.match(htmlPn, /Funil \(30 dias\)/);
  assert.match(htmlPn, /Sequências de e-mail/);
  assert.match(htmlPn, /EAD_EMAIL_ONBOARDING/);
  assert.match(htmlPn, /action="\/admin\/crescimento\/teste-sequencia"/);
  assert.doesNotMatch(htmlPn, /aud@teste\.test|Carlos/, 'dado pessoal no painel');
  const form = (b, h) => fetch(B + '/admin/crescimento/tarefa', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...h }, body: new URLSearchParams(b) });
  assert.equal((await form({ chave: 'perfil-google', status: 'feita' }, {})).status, 401);
  assert.equal((await form({ chave: 'perfil-google', status: 'feita' }, SK)).status, 400, 'tarefa que não está na lista');
  ok('painel do Prospecta: chave de serviço, funil, filas e lista de tarefas vazia');
  console.log('\nTODOS OS FLUXOS PASSARAM NO POSTGRES (PGlite)');
} catch (e) {
  console.error('FALHOU:', e.message);
  console.error(log.split('\n').filter(x => !/^\s*at /.test(x)).slice(-40).join('\n'));
  process.exitCode = 1;
} finally { srv.kill(); }
