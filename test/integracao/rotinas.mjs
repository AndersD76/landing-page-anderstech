// Teste de integração (npm run test:integracao). Rotinas sem HTTP, no PGlite: onda, oportunidades, linha de base, alertas,
// resumo, fila de envio e integrações (APIs externas simuladas).
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const imp = (p) => import(pathToFileURL(join(raiz, p)).href);
const { neon } = await import('@neondatabase/serverless');   // → adaptador PGlite (gancho)
const sql = neon('x');
const { runMigrations } = await imp('db/migrate.js');
await runMigrations(sql);
const ok = (m) => console.log('ok  ' + m);

const jobs = await imp('organico/jobs.js');
const pag = await imp('organico/paginas.js');
await jobs.semear(sql);
await pag.recarregar(sql);
ok('semear + recarregar');

// Onda: uma página "llm" aprovada vira publicada, com distribuição.
const s = pag.sementes()[0];
await sql`INSERT INTO seo_paginas (slug, tipo, cluster, consulta, titulo, descricao, h1, resposta, corpo, faq, fontes, valor_proprio, origem, status)
  VALUES ('guia/teste-onda', 'satelite', ${s.cluster}, ${s.consulta + ' exemplo'}, ${'Teste de onda: ' + s.titulo.slice(0, 40)}, ${s.descricao}, ${s.h1 + ' (teste)'}, ${s.resposta},
          ${JSON.stringify({ secoes: [...s.corpo.secoes, { titulo: 'Passo a passo', texto: 'x '.repeat(300) }] })}::jsonb, ${JSON.stringify(s.faq)}::jsonb, ${JSON.stringify(s.fontes)}::jsonb, ${s.valor_proprio}, 'llm', 'aprovada')`;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => ({}), text: async () => '' });
const onda = await jobs.publicarOnda(sql);
const dist = await sql`SELECT canal FROM distribuicao WHERE pagina_slug = 'guia/teste-onda'`;
const st = (await sql`SELECT status, onda FROM seo_paginas WHERE slug = 'guia/teste-onda'`)[0];
console.log('    onda:', JSON.stringify(onda), 'status:', st.status, 'distribuição:', dist.map(d => d.canal).join(','));
assert.ok(st.onda, 'página ganhou número de onda');
ok('onda semanal publicou/avaliou a página produzida e ' + (dist.length ? 'gerou post + roteiro' : 'a página caiu no portão (revisão)'));

// Avaliação de onda velha: menos de 50% indexada pausa o tipo.
await sql`UPDATE seo_ondas SET publicada_em = NOW() - INTERVAL '30 days'`;
await jobs.avaliarOndas(sql);
assert.equal((await sql`SELECT COUNT(*)::int n FROM seo_fila WHERE tipo = 'pausa_tipo' AND status = 'aberta'`)[0].n, 1);
ok('onda abaixo de 50% indexada em 21 dias pausa o tipo');

// Oportunidades e frescor a partir do Search Console.
for (let d = 1; d <= 50; d++) {
  const dia = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
  await sql`INSERT INTO seo_gsc (dia, pagina, consulta, dispositivo, cliques, impressoes, ctr, posicao) VALUES (${dia}, '/norma-iso-9001/6-1', 'requisito 6.1 iso 9001', 'MOBILE', ${d > 28 ? 3 : 0}, 20, 0, 8)`;
}
const op = await jobs.oportunidades(sql);
const fila = await sql`SELECT tipo FROM seo_fila WHERE alvo = '/norma-iso-9001/6-1'`;
assert.ok(fila.some(f => f.tipo === 'reforcar')); assert.ok(fila.some(f => f.tipo === 'reescrever_title')); assert.ok(fila.some(f => f.tipo === 'atualizar'));
ok(`oportunidades: reforçar, reescrever title, atualizar (+${op.novas_do_gsc} consulta nova do GSC)`);

const base = await jobs.linhaDeBase(sql);
assert.ok(base.consultas_no_mapa >= 5000);
ok('linha de base gravada: ' + Object.keys(base).length + ' métricas');

let enviados = [];
const enviar = async (assunto, html) => enviados.push(assunto);
await sql`INSERT INTO telemetry_events (event, props, ts) SELECT 'isca_vista', '{"isca_id":"checklist-auditoria-interna"}'::jsonb, NOW() FROM generate_series(1, 25)`;
const al = await jobs.alertas(sql, enviar);
assert.ok(al.some(a => /checklist-auditoria-interna/.test(a)));
assert.equal(enviados.length, 1);
const al2 = await jobs.alertas(sql, enviar);
assert.equal(al2.length, 0, 'alerta não repete');
ok('alertas: isca com zero conversão, e-mail enviado uma vez');
await jobs.resumoSemanal(sql, enviar);
assert.equal(enviados.length, 2);
ok('resumo semanal montado e enviado');

// Fila de envio com Resend falso e régua ligada.
const men = await imp('growth/mensageria.js');
process.env.REGUA_ATIVA = 'true';
const [lead] = await sql`INSERT INTO leads (email, status, optin_marketing) VALUES ('fila@teste.test', 'novo', TRUE) RETURNING id`;
await men.agendar(sql, { tipo: 'regua', chave: 'isca-2026-2', refTipo: 'lead', refId: lead.id, email: 'fila@teste.test', params: { nome: 'Ana' }, quando: Date.now() - 1000 });
await men.agendar(sql, { tipo: 'regua', chave: 'isca-2026-3', refTipo: 'lead', refId: lead.id, email: 'sup@teste.test', quando: Date.now() - 1000 });
await men.suprimir(sql, 'sup@teste.test', 'teste');
const mandados = [];
const resendFalso = { emails: { send: async (m) => { mandados.push(m); return { id: 'x' }; } } };
await men.processarFila(sql, resendFalso);
assert.equal(mandados.length, 1);
assert.match(mandados[0].headers['List-Unsubscribe'], /\/sair\/[a-f0-9]{36}>/);
assert.equal(mandados[0].headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
assert.match(decodeURIComponent(mandados[0].html), /utm_campaign=regua-isca-2026/);
assert.ok(mandados[0].replyTo && mandados[0].replyTo.includes('@') && !/noreply/.test(mandados[0].replyTo), 'resposta da régua iria para o noreply');
// Resend recusando (domínio não verificado): a mensagem fica como erro, não como enviada.
const { blindar } = await imp('config/email.js');
const recusa = blindar({ emails: { send: async () => ({ data: null, error: { name: 'validation_error', message: 'The anderstech.net domain is not verified.' } }) } });
await men.agendar(sql, { tipo: 'regua', chave: 'isca-2026-4', refTipo: 'lead', refId: lead.id, email: 'fila@teste.test', quando: Date.now() - 1000 });
const errOriginal = console.error; console.error = () => {};
try { await men.processarFila(sql, recusa); } finally { console.error = errOriginal; }
const [recusada] = await sql`SELECT status, erro FROM mensagens WHERE chave = 'isca-2026-4' AND email = 'fila@teste.test'`;
assert.equal(recusada.status, 'erro', 'recusa do Resend marcada como enviada');
assert.match(recusada.erro, /not verified/);
ok('fila: envia com descadastro em 1 clique e UTM; suprimido não recebe');

// Prospecção: lote automático (OUTBOUND_AUTO_LOTE), e-mail com a oferta única e parada quando vira pedido.
Object.assign(process.env, { OUTBOUND_ATIVO: 'true', OUTBOUND_REMETENTE: 'Daniel <daniel@remetente.test>', OUTBOUND_AUTO_LOTE: '2' });
for (const [i, cnpj] of ['11222333000181', '45723174000110', '04252011000110'].entries()) {
  await sql`INSERT INTO outbound_contas (cnpj, empresa, municipio, uf, km, nivel, validade, segmento, score, motivos, email, status)
            VALUES (${cnpj}, ${'Construtora Lote ' + i}, 'Ajuricaba', 'RS', 161, 'A', '2027-02-28', 'A', ${80 - i}, 'teste', ${'obra' + i + '@lote.test'}, 'novo')`;
}
const terca10h = Date.parse('2026-12-15T13:00:00Z'); // 10h em Brasília, dia útil
assert.equal((await men.outboundAutomatico(sql, { agora: Date.parse('2026-12-13T13:00:00Z') })).motivo, 'fora do horário comercial');
const lote1 = await men.outboundAutomatico(sql, { agora: terca10h });
assert.equal(lote1.iniciadas, 2);
assert.equal((await men.outboundAutomatico(sql, { agora: terca10h })).motivo, 'lote do dia completo');
const seqLote = await sql`SELECT chave, tipo FROM mensagens WHERE ref_tipo = 'outbound' ORDER BY agendada_para`;
assert.equal(seqLote.length, 6); assert.ok(seqLote.every(x => x.tipo === 'outbound'), 'sequência criou tarefa manual');
const [naoIniciada] = await sql`SELECT status FROM outbound_contas WHERE cnpj = '04252011000110'`;
assert.equal(naoIniciada.status, 'novo', 'iniciou fora da ordem de pontuação');
const out1 = men.renderizar('out-a-1', 'a'.repeat(36), { empresa: 'Construtora Lote 0', validade: '2027-02-28', km: 161, segmento: 'a' });
assert.match(out1.assunto, /PBQP-H da Construtora Lote 0 vence em fevereiro de 2027/);
assert.match(decodeURIComponent(out1.html), /\/contratar\?servico=auditoria-interna&utm_source=anderstech&utm_medium=email&utm_campaign=outbound-pbqph-a&utm_content=e1/);
assert.match(out1.html, /a partir de <b>R\$\s?3\.312,00<\/b>/);
assert.match(out1.html, /Não quero mais receber/);
assert.equal(await men.contaVirouPedido(sql, '11.222.333/0001-81', 'respondeu'), true);
const pendentes = await sql`SELECT status FROM mensagens WHERE ref_tipo = 'outbound' AND ref_id = '11222333000181'`;
assert.ok(pendentes.every(x => x.status !== 'agendada'), 'sequência não parou com o pedido');
for (const k of ['OUTBOUND_ATIVO', 'OUTBOUND_REMETENTE', 'OUTBOUND_AUTO_LOTE']) delete process.env[k];
ok('prospecção: lote automático de 2/dia por pontuação, só em dia útil, 3 e-mails sem tarefa, oferta com preço e UTM, para quando vira pedido');

// Integrações com APIs simuladas.
const integ = await imp('growth/integracoes.js');
const conv = await imp('growth/conversoes.js');
Object.assign(process.env, { GOOGLE_OAUTH_CLIENT_ID: 'c', GOOGLE_OAUTH_CLIENT_SECRET: 's', GOOGLE_OAUTH_REFRESH_TOKEN: 'r', GOOGLE_ADS_CUSTOMER_ID: '123-456-7890', GOOGLE_CONVERSAO_LEAD: '999', MS_UET_TAG_ID: 't', MS_UET_TOKEN: 'k', GOOGLE_ADS_DEVELOPER_TOKEN: 'd' });
await conv.registrarConversao(sql, { evento: 'lead_captured', refTipo: 'lead', refId: lead.id, origem: { canal: 'google_ads', consent_marketing: true, atribuicao: { ft: { gclid: 'G1', msclkid: 'M-1' }, lt: { gclid: 'G1', msclkid: 'M-1' } } } });
const chamadas = [];
const fetchFalso = async (url, o = {}) => { chamadas.push({ url, corpo: o.body }); if (String(url).includes('oauth2')) return { ok: true, json: async () => ({ access_token: 'T', expires_in: 3600 }) };
  if (String(url).includes('searchStream')) return { ok: true, json: async () => [{ results: [{ segments: { date: '2026-11-17' }, campaign: { id: '123' }, metrics: { costMicros: '45670000', impressions: '800', clicks: '20' } }] }] };
  return { ok: true, status: 200, text: async () => '{}', json: async () => ({}) }; };
const contatoDe = conv.contatoDaConversao(sql);
await integ.despacharGoogle(sql, contatoDe, { fetchImpl: fetchFalso });
const dm = JSON.parse(chamadas.find(c => c.url.includes('datamanager')).corpo);
assert.equal(dm.destinations[0].operatingAccount.accountId, '1234567890');
assert.equal(dm.events[0].adIdentifiers.gclid, 'G1');
assert.equal(dm.events[0].userData.userIdentifiers[0].emailAddress.length, 64);
await integ.despacharMicrosoft(sql, contatoDe, { fetchImpl: fetchFalso });
const uet = JSON.parse(chamadas.find(c => c.url.includes('capi.uet')).corpo);
assert.equal(uet.data[0].userData.msclkid, 'M1');
const envios = (await sql`SELECT envios FROM conversoes WHERE ref_id = ${lead.id}`)[0].envios;
assert.ok(envios.google.ok && envios.microsoft.ok);
const custo = await integ.importarCustoGoogleAds(sql, { fetchImpl: fetchFalso });
assert.equal(custo.linhas, 1);
assert.equal(Number((await sql`SELECT custo FROM custos_midia WHERE campanha = '123' AND dia = '2026-11-17'`)[0].custo), 45.67);
ok('Google Data Manager, Microsoft UET e custo do Google Ads (simulados) gravam no banco');
globalThis.fetch = realFetch;
console.log('\nROTINAS OK NO POSTGRES (PGlite)');
