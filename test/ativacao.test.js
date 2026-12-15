// Ativação do EAD (13/12/2026): travas estáticas do que o teste de integração
// (test/integracao/ativacao.mjs) não enxerga sozinho.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { EVENTOS, EVENTOS_SERVIDOR, eventosAceitos, registrarDoServidor } from '../telemetry.js';
import { PROXIMO, candidatosProximo } from '../ead/proximo.js';
import { CURSOS } from '../ead/catalogo.js';
import { eadBoasVindas, eadLinkAcesso } from '../emails.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const ler = (p) => readFileSync(join(RAIZ, p), 'utf8');

test('cadastro do EAD: no máximo 2 campos visíveis, sem senha', () => {
  const html = ler('ead/pages/registro.html');
  const form = html.slice(html.indexOf('<form id="regForm">'), html.indexOf('</form>'));
  const visiveis = [...form.matchAll(/<input[^>]*>/g)].map(m => m[0]).filter(i => !/name="website"/.test(i));
  assert.deepEqual(visiveis.map(i => i.match(/name="([^"]+)"/)[1]), ['nome', 'email']);
  assert.doesNotMatch(form, /type="password"/);
  // Modo compra (?compra=<slug>) e aula grátis continuam; destino padrão é Meus cursos.
  assert.match(html, /get\('compra'\)/);
  assert.match(html, /get\('aula'\)/);
  assert.match(html, /'\/ead\/meus-cursos'/);
  assert.doesNotMatch(html, /window\.location\.href=redirect\?destino\(redirect\):'\/ead\/cursos'/);
});

test('funil: eventos do servidor estão no Set e o navegador não os grava', () => {
  for (const e of ['signup', 'activation', 'paywall_view', 'checkout_started', 'purchase', 'cancel']) {
    assert.ok(EVENTOS.has(e), e);
    assert.ok(EVENTOS_SERVIDOR.has(e), e);
  }
  assert.ok(!EVENTOS.has('subscription_renewed'), 'sem assinatura, sem renovação');
  const brutos = [{ event: 'signup' }, { event: 'cta_view' }, { event: 'purchase' }];
  assert.deepEqual(eventosAceitos(brutos).map(e => e.event), ['cta_view']);
  assert.deepEqual(eventosAceitos(brutos, { servidor: true }).map(e => e.event), ['signup', 'cta_view', 'purchase']);
});

test('purchase nunca é gravado pela telemetria (é payment_succeeded em conversoes)', async () => {
  let chamou = false;
  const sql = () => { chamou = true; return Promise.resolve([]); };
  assert.deepEqual(await registrarDoServidor(sql, 'purchase', { valor: 197 }), { gravados: 0 });
  assert.deepEqual(await registrarDoServidor(sql, 'page_view', {}), { gravados: 0 });
  assert.equal(chamou, false);
});

test('próximo curso: todo curso do catálogo tem trilha, sem apontar para si mesmo', () => {
  for (const slug of Object.keys(CURSOS)) {
    const c = candidatosProximo(slug);
    assert.ok(c.length >= 1, slug);
    assert.ok(!c.includes(slug), slug);
    for (const s of c) assert.ok(CURSOS[s], `${slug} → ${s} fora do catálogo`);
  }
  assert.deepEqual(candidatosProximo('nao-existe'), []);
  assert.equal(Object.keys(PROXIMO).length, Object.keys(CURSOS).length);
});

test('e-mails do aluno: UTM, WhatsApp com origem e link de acesso escapado', () => {
  const b = eadBoasVindas({ nome: 'Ana Souza', aula: '5s-pratica-industrial', semSenha: true });
  assert.match(b, /\/ead\/curso\/5s-pratica-industrial\/comecar\?utm_source=anderstech&utm_medium=email&utm_campaign=ead-boas-vindas/);
  assert.match(b, /wa\.me\/\d+\?text=/);
  assert.match(b, /link de acesso/);
  assert.doesNotMatch(b, /casos reais/i);
  assert.match(eadBoasVindas({ nome: 'Ana' }), /\/ead\/meus-cursos\?utm_source=anderstech/);
  assert.match(eadBoasVindas({ nome: 'Ana', aula: '"><script>' }), /\/ead\/meus-cursos\?/, 'slug inválido não entra no link');
  const l = eadLinkAcesso({ nome: 'Ana', link: 'https://anderstech.net/ead/entrar?token=ab&redirect=%2Fx' });
  assert.match(l, /token=ab&amp;redirect=/);
  assert.match(l, /30 minutos/);
});

test('player: oferta avisa o servidor (paywall_view) e a sessão vencida volta ao curso', () => {
  const p = ler('ead/pages/player.html');
  assert.match(p, /\/oferta-vista'/);
  for (const m of ['fim-aula', 'aula-bloqueada', 'sem-aula-livre']) assert.match(p, new RegExp(`showOffer\\('${m}'\\)`));
  assert.doesNotMatch(p, /showOffer\(\)/);
  assert.match(p, /\/ead\/login\?redirect='\+encodeURIComponent/);
  assert.doesNotMatch(p, /window\.location\.href='\/ead\/login';/);
});
