// Cliente do Resend que não falha calado (config/email.js). Em 20/11/2026 o
// domínio estava "Failed" no Resend e todo envio era recusado sem deixar rastro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { blindar, criarResend } from '../config/email.js';

const calado = async (fn) => { const o = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = o; } };

test('recusa do Resend vira erro com o motivo', async () => {
  const c = blindar({ emails: { send: async () => ({ data: null, error: { name: 'validation_error', message: 'The anderstech.net domain is not verified.' } }) } });
  await calado(() => assert.rejects(
    c.emails.send({ from: 'Anders Tech <noreply@anderstech.net>', to: 'x@teste.test', subject: 's', html: 'h' }),
    /Resend recusou o envio.*domain is not verified/,
  ));
});

test('envio aceito devolve o retorno do Resend', async () => {
  const c = blindar({ emails: { send: async () => ({ data: { id: 'abc' }, error: null }) } });
  assert.deepEqual(await c.emails.send({ from: 'a', to: 'b', subject: 'c', html: 'd' }), { data: { id: 'abc' }, error: null });
});

test('sem chave não há cliente', () => {
  assert.equal(criarResend(''), null);
});

test('nenhum arquivo cria cliente do Resend sem a blindagem', () => {
  let saida = '';
  try {
    // O próprio teste contém o texto procurado: sem excluí-lo, ele se acha e falha.
    saida = execSync('git grep -n -F "new Resend(" -- "*.js" "*.mjs" ":!config/email.js" ":!test/email.test.js"', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) {
    if (e.status !== 1) throw e; // git grep sai com 1 quando não acha nada: é o esperado
  }
  const achados = saida.trim().split('\n').filter(Boolean);
  assert.deepEqual(achados, []);
});

test('aviso ao dono por e-mail fica desligado sem AVISOS_DONO_EMAIL=true', async () => {
  const { avisoDonoAtivo } = await import('../config/email.js');
  const antes = process.env.AVISOS_DONO_EMAIL;
  try {
    delete process.env.AVISOS_DONO_EMAIL;
    assert.equal(avisoDonoAtivo(), false);
    process.env.AVISOS_DONO_EMAIL = 'false';
    assert.equal(avisoDonoAtivo(), false);
    process.env.AVISOS_DONO_EMAIL = 'true';
    assert.equal(avisoDonoAtivo(), true);
  } finally {
    if (antes === undefined) delete process.env.AVISOS_DONO_EMAIL; else process.env.AVISOS_DONO_EMAIL = antes;
  }
});

test('todo arquivo que manda e-mail ao dono passa pelo avisoDonoAtivo', () => {
  // 01/12/2026: nada chega no e-mail do Daniel; aviso novo tem que nascer desligado.
  let saida = '';
  try {
    saida = execSync('git grep -l -E "to: (process\\.env\\.NOTIFY_EMAIL|EMPRESA\\.email)" -- "*.js" ":!test/*"', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) {
    if (e.status !== 1) throw e;
  }
  const arquivos = saida.trim().split('\n').filter(Boolean);
  assert.ok(arquivos.length >= 4, `achou ${arquivos.length}`);
  for (const f of arquivos) assert.match(readFileSync(f, 'utf8'), /avisoDonoAtivo\(\)/, f);
});

test('todo link para o WhatsApp da empresa nos e-mails leva a origem (?text=)', async () => {
  // Crítico de 13/12/2026: 6 links wa.me crus em emails.js (regra 2 do CLAUDE.md).
  const e = await import('../emails.js');
  const { EMPRESA } = await import('../config/empresa.js');
  const p = { id: 1, representante: 'Ana Lima', servico_nome: 'Auditoria Interna', razao_social: 'X Ltda', cnpj: '1', email: 'a@b.test', telefone: '54 99999-0000', funcionarios: 10 };
  const htmls = [
    e.autoReplyContact({ nome: 'Ana', interesse: 'ISO 9001' }),
    e.portalWelcome({ nome: 'Ana Lima', email: 'a@b.test', senhaTemporaria: 'x' }),
    e.checklistDelivery({ nome: 'Ana' }),
    e.diagnosticoTransicaoDelivery({ nome: 'Ana', url: 'https://anderstech.net/transicao-iso-9001-2026?r=1', pct: 40, lacunas: 3 }),
    e.eadBoasVindas({ nome: 'Ana Lima' }),
    e.consultoriaPagoCliente(p, 'https://anderstech.net/x'),
  ];
  let total = 0;
  for (const h of htmls) {
    for (const [, url] of h.matchAll(/href="(https:\/\/wa\.me\/[^"]+)"/g)) {
      if (!url.includes(EMPRESA.whatsapp)) continue;
      total++;
      assert.match(url, /\?text=Ol%C3%A1!%20Vim%20pel/, url);
    }
    assert.doesNotMatch(h, /diagnóstico gratuito de 30 minutos|Agendar diagnóstico gratuito/);
  }
  assert.ok(total >= 6, 'links conferidos: ' + total);
  assert.doesNotMatch(readFileSync(new URL('../emails.js', import.meta.url), 'utf8'), /wa\.me\/5554999648368/);
});
