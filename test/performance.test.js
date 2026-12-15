// ── Performance: o que dá para travar sem navegador (13/12/2026) ─────────────
// Medição de LCP/CLS/INP em growth/performance.md (scripts/medir-performance.mjs).
// Aqui ficam as três mudanças que um descuido desfaz sem ninguém ver:
//   1. o vídeo da HeyGen só carrega no clique (era 0,6 a 1,2 MB no load do celular);
//   2. todo HTML pede styles.css, app.js e telemetry-client.js com ?v=<hash>;
//   3. o servidor responde ?v= como imutável e, sem ?v=, mantém 7 dias.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderDetalhe, VIDEOS } from '../ead/render.js';
import { injectShared, VERSAO_ESTATICOS } from '../inject.js';

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));

test('página do curso: vídeo atrás de uma fachada, sem iframe no HTML', () => {
  const slug = Object.keys(VIDEOS)[0];
  const h = renderDetalhe({ slug, titulo: 'Curso', preco: 397, carga_horaria: '12h' }, [{ titulo: 'M1', aulas: [{ titulo: 'A1' }] }], false);
  assert.doesNotMatch(h, /<iframe/i, 'o iframe voltou a carregar no load');
  assert.ok(h.includes(`data-video-src="${VIDEOS[slug]}"`));
  assert.match(h, /<button type="button" class="video-facade"/);
  assert.match(h, /addEventListener\('click'/, 'sem onclick: a CSP barra script-src-attr');
  assert.doesNotMatch(h, /\sonclick=/i);
});

test('todo HTML servido pede os estáticos com ?v= igual ao hash do arquivo', () => {
  for (const [f, v] of Object.entries(VERSAO_ESTATICOS)) {
    assert.equal(v, createHash('sha1').update(readFileSync(join(RAIZ, f))).digest('hex').slice(0, 8), f);
  }
  const paginas = ['index.html', 'blog/index.html', ...readdirSync(join(RAIZ, 'pages')).filter(f => f.endsWith('.html')).map(f => 'pages/' + f)];
  const semVersao = [];
  for (const arq of paginas) {
    const h = injectShared(readFileSync(join(RAIZ, arq), 'utf8'), arq === 'index.html' ? undefined : '/' + arq.replace(/^pages\//, '').replace(/\.html$/, ''));
    for (const m of h.matchAll(/(?:href|src)="\/?(styles\.css|app\.js|telemetry-client\.js)(\?v=[^"]*)?"/g)) {
      if (m[2] !== '?v=' + VERSAO_ESTATICOS[m[1]]) semVersao.push(`${arq}: ${m[0]}`);
    }
  }
  assert.equal(semVersao.length, 0, semVersao.join('\n  '));
});

// Servidor sem banco, como em test/seguranca.test.js: só arquivos estáticos.
const PORTA = 3800 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORTA}`;
let srv;
before(async () => {
  const env = { ...process.env, PORT: String(PORTA), NODE_ENV: 'development' };
  delete env.DATABASE_URL; delete env.RESEND_API_KEY; delete env.ASAAS_API_KEY;
  srv = spawn(process.execPath, ['server' + '.js'], { cwd: RAIZ, env, stdio: 'ignore' });
  for (let i = 0; i < 600; i++) {
    try { if ((await fetch(BASE + '/robots.txt')).ok) return; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('servidor não subiu');
});
after(() => { if (srv) srv.kill(); });

test('estático com ?v= é imutável; sem ?v= fica 7 dias', async () => {
  for (const caminho of ['/styles.css', '/app.js', '/telemetry-client.js', '/assets/artigo.css']) {
    const com = await fetch(`${BASE}${caminho}?v=abc12345`);
    assert.equal(com.status, 200, caminho);
    assert.match(com.headers.get('cache-control') || '', /max-age=31536000.*immutable/, caminho + '?v=');
    const sem = await fetch(BASE + caminho);
    assert.match(sem.headers.get('cache-control') || '', /max-age=604800/, caminho);
    assert.doesNotMatch(sem.headers.get('cache-control') || '', /immutable/, caminho);
  }
});
