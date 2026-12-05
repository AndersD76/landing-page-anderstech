import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar, normalizarLote, personId, EVENTOS, ehRobo, eventosAceitos } from '../telemetry.js';

test('só os nomes literais passam', () => {
  for (const nome of ['page_view', 'cta_whatsapp_click', 'form_submit', 'case_view', 'artifact_scan', 'identify']) {
    assert.ok(EVENTOS.has(nome), `${nome} deveria ser evento válido`);
    assert.ok(normalizar({ event: nome }), `${nome} deveria normalizar`);
  }
  for (const lixo of ['pageview', 'PAGE_VIEW', 'whatsapp_click', 'contact', '', null]) {
    assert.equal(normalizar({ event: lixo }), null, `${lixo} não deveria passar`);
  }
});

test('props nunca carregam PII — o contato vive em leads, não aqui', () => {
  const e = normalizar({
    event: 'identify',
    props: { email: 'a@b.com', telefone: '54999999999', nome: 'Anders', cpf: '000', tem_email: true, path: '/' },
  });
  assert.deepEqual(e.props, { tem_email: true, path: '/' });
});

test('person_id é derivado, estável e insensível a formatação', () => {
  const a = personId('Anders@Exemplo.com.BR');
  const b = personId('  anders@exemplo.com.br ');
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(a, personId('outro@exemplo.com'));
  assert.equal(personId('(54) 99964-8368'), personId('5499964 8368'));
  assert.equal(personId(''), null);
});

test('e-mail/telefone viram person_id e não sobrevivem no evento', () => {
  const e = normalizar({ event: 'identify', email: 'a@b.com' });
  assert.equal(e.person_id, personId('a@b.com'));
  assert.equal(e.email, undefined);
  assert.equal(e.telefone, undefined);
});

test('relógio do cliente não polui a série: futuro e passado remoto são descartados', () => {
  const futuro = normalizar({ event: 'page_view', ts: '2099-01-01T00:00:00.000Z' });
  assert.ok(Date.parse(futuro.ts) <= Date.now() + 1000);

  const antigo = normalizar({ event: 'page_view', ts: '2001-01-01T00:00:00.000Z' });
  assert.ok(Date.parse(antigo.ts) > Date.now() - 60_000);

  // Dentro da janela o ts do cliente é preservado — é o que mantém a ORDEM de
  // uma fila que só foi despachada depois do consentimento. (page_view não usa
  // mais a fila: sai na hora e leva o relógio do servidor, teste abaixo.)
  const recente = new Date(Date.now() - 30_000).toISOString();
  assert.equal(normalizar({ event: 'cta_view', ts: recente }).ts, recente);
});

// ── Contagem de visitas sem cookie (05/12/2026) ──────────────────────────────
test('page_view leva o relógio do servidor: celular com hora errada não muda o dia da visita', () => {
  const ontem = new Date(Date.now() - 20 * 3600_000).toISOString();
  const e = normalizar({ event: 'page_view', ts: ontem, session_id: 'a1b2c3d4e5f6a7b8' });
  assert.ok(Math.abs(Date.parse(e.ts) - Date.now()) < 5000, e.ts);
});

test('robô fica fora da contagem, gente não', () => {
  const robos = [
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) BingPreview/1.0b',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ChatGPT-User/1.0; +https://openai.com/bot',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)',
    'Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)',
    'Mozilla/5.0 (compatible; Yahoo! Slurp; http://help.yahoo.com/help/us/ysearch/slurp)',
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.204 Mobile Safari/537.36 (compatible; Google-InspectionTool/1.0;)',
    'curl/8.4.0', 'python-requests/2.31.0', 'Go-http-client/2.0', 'node', '', null, undefined,
  ];
  for (const ua of robos) assert.equal(ehRobo(ua), true, `deveria ser robô: ${ua}`);

  const gente = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0.0 (iPhone14,5; iOS 17_0; pt_BR; pt-BR; scale=3.00; 1170x2532)',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/440.0.0.0;FBBV/1;FBDV/iPhone14,5;FBMD/iPhone;FBSN/iOS;FBSV/17.0;FBSS/3;FBLC/pt_BR;FBOP/5]',
    'Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 13; LinkedInApp) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  ];
  for (const ua of gente) assert.equal(ehRobo(ua), false, `é gente: ${ua}`);
});

test('logado (EAD ou portal) não conta como visita, mas os outros eventos seguem', () => {
  const lote = [
    { event: 'page_view', session_id: 'a1b2c3d4e5f6a7b8', props: { path: '/', contagem: 'sem_cookie' } },
    { event: 'cta_view', session_id: 'a1b2c3d4e5f6a7b8', props: { path: '/' } },
  ];
  assert.deepEqual(eventosAceitos(lote).map(e => e.event), ['page_view', 'cta_view']);
  assert.deepEqual(eventosAceitos(lote, { logado: true }).map(e => e.event), ['cta_view']);
});

test('page_view sem consentimento: a marca da contagem passa, PII não', () => {
  const e = normalizar({ event: 'page_view', anonymous_id: null, session_id: '0123456789abcdef0123456789abcdef',
    props: { path: '/iso-9001', origem: 'ISO 9001', contagem: 'sem_cookie', email: 'a@b.com' } });
  assert.deepEqual(e.props, { path: '/iso-9001', origem: 'ISO 9001', contagem: 'sem_cookie' });
  assert.equal(e.anonymous_id, null);
  assert.equal(e.session_id, '0123456789abcdef0123456789abcdef');
});

test('certificado do aluno: o código (que leva ao nome dele) não é gravado', () => {
  const e = normalizar({ event: 'page_view', session_id: '0123456789abcdef', props: { path: '/ead/certificado/AT-9F3K2', origem: 'AT 9F3K2', contagem: 'sem_cookie' } });
  assert.deepEqual(e.props, { path: '/ead/certificado', origem: 'Certificado', contagem: 'sem_cookie' });
  assert.equal(normalizar({ event: 'page_view', props: { path: '/iso-9001' } }).props.path, '/iso-9001');
});

test('anonymous_id fora do formato é descartado, não confiado', () => {
  assert.equal(normalizar({ event: 'page_view', anonymous_id: 'curto' }).anonymous_id, null);
  assert.equal(normalizar({ event: 'page_view', anonymous_id: "'; DROP TABLE--" }).anonymous_id, null);
  const ok = '11111111-2222-3333-4444-555555555555';
  assert.equal(normalizar({ event: 'page_view', anonymous_id: ok }).anonymous_id, ok);
});

test('lote preserva a ordem do funil e corta o excesso', () => {
  const funil = ['page_view', 'cta_whatsapp_click', 'form_submit', 'identify'];
  assert.deepEqual(normalizarLote(funil.map(event => ({ event }))).map(e => e.event), funil);

  const gigante = Array.from({ length: 50 }, () => ({ event: 'page_view' }));
  assert.equal(normalizarLote(gigante).length, 20);

  assert.deepEqual(normalizarLote('não é lista'), []);
  assert.deepEqual(normalizarLote(null), []);
});

test('UTM é truncada, nunca rejeitada em silêncio pelo banco', () => {
  const e = normalizar({ event: 'page_view', utm_campaign: 'x'.repeat(500) });
  assert.equal(e.utm_campaign.length, 120);
});

// ── Sessão e impressão de CTA (lote de medição) ──────────────────────────────
test('cta_view é nome literal aceito — sem ele não há denominador', () => {
  assert.equal(normalizar({ event: 'cta_view', props: { path: '/', local: 'hero' } })?.event, 'cta_view');
  assert.equal(normalizar({ event: 'cta_impression' }), null, 'variação de nome é descartada');
  assert.equal(normalizar({ event: 'cta_visto' }), null);
});

test('session_id é validado como o anonymous_id, não confiado', () => {
  const bom = 'a1b2c3d4e5f6a7b8c9d0e1f2';
  assert.equal(normalizar({ event: 'page_view', session_id: bom })?.session_id, bom);
  assert.equal(normalizar({ event: 'page_view', session_id: 'curto' })?.session_id, null);
  assert.equal(normalizar({ event: 'page_view', session_id: 'tem espaço e acento çã' })?.session_id, null);
  assert.equal(normalizar({ event: 'page_view' })?.session_id, null, 'ausente vira null');
});

test('session_id não é PII e convive com person_id', () => {
  const e = normalizar({ event: 'identify', session_id: 'a1b2c3d4e5f6a7b8', email: 'x@y.com' });
  assert.ok(e.session_id);
  assert.ok(e.person_id);
  assert.equal(JSON.stringify(e.props).includes('x@y.com'), false);
});
