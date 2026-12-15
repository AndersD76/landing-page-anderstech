// Rastreio do site inteiro sobre PGlite (npm run test:integracao), 13/12/2026.
// Sobe o servidor de verdade com os 4 cursos no banco e segue, a partir da home, do
// sitemap e de toda página estática, TODO link interno e TODO redirecionamento.
// Barra:
//   - link interno que termina em 404 ou 5xx (direto ou depois de 301/302);
//   - 301 que cai em outro 301 ou em 404 (a consolidação de preço caía em 404 até 13/12);
//   - página indexável sem title, description, canonical, og:image, lang ou viewport;
//   - página indexável com H1 diferente de 1;
//   - title ou description repetidos entre páginas indexáveis.
// Página "indexável" = 200, HTML, sem noindex e com canonical para ela mesma.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aqui = fileURLToPath(new URL('.', import.meta.url));
const raiz = join(aqui, '..', '..');
const PORTA = 3994, B = `http://127.0.0.1:${PORTA}`;
const ok = (m) => console.log('ok  ' + m);

const env = { ...process.env, PORT: String(PORTA), NODE_ENV: 'development', DATABASE_URL: 'postgres://u:p@127.0.0.1:1/links',
  ADMIN_KEY: 'chave-admin-teste', MAPA_AUTOCOMPLETE: 'false', TELEMETRY_ENABLED: 'false' };
delete env.RESEND_API_KEY; delete env.ASAAS_API_KEY; delete env.REGUA_ATIVA; delete env.OUTBOUND_ATIVO;
const srv = spawn(process.execPath, [
  '--import', pathToFileURL(join(aqui, 'registra.mjs')).href,
  '--import', pathToFileURL(join(aqui, 'semeia-cursos.mjs')).href,
  'server' + '.js'], { cwd: raiz, env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);

// Áreas fora do rastreio: API, painéis e áreas logadas (não são páginas públicas).
const FORA = /^\/(api|admin|portal|ead\/api|ead\/aluno|ead\/meus-cursos|ead\/player|ead\/certificado|ead\/checkout|ead\/pedido|r|p|uploads|cdn-cgi)(\/|$)/;
const ehArquivo = (p) => /\.[a-z0-9]{2,5}$/i.test(p);

const status = new Map();   // caminho → { st, destino?, html? }
const origem = new Map();   // caminho → primeira página que o linkou
const fila = [];
const enfileira = (p, de) => {
  if (status.has(p) || origem.has(p)) return;
  origem.set(p, de);
  fila.push(p);
};

function caminhoDe(href, base) {
  // href montado em JavaScript ('/ead/curso/'+c.slug+'') não é link do HTML.
  if (!href || /^(mailto:|tel:|javascript:|data:|#)/i.test(href) || /['+{}]/.test(href)) return null;
  let u;
  try { u = new URL(href.replace(/&amp;/g, '&'), B + base); } catch { return null; }
  if (u.origin !== B && u.origin !== 'https://anderstech.net') return null;
  return decodeURIComponent(u.pathname);
}

async function busca(p) {
  const r = await fetch(B + encodeURI(p), { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 rastreio-teste' } });
  const st = r.status;
  if (st >= 300 && st < 400) {
    const loc = r.headers.get('location') || '';
    return { st, destino: new URL(loc, B + p).pathname, externo: !loc.startsWith('/') && !loc.startsWith(B) && !loc.startsWith('https://anderstech.net') };
  }
  const tipo = r.headers.get('content-type') || '';
  return { st, html: tipo.includes('text/html') ? await r.text() : null };
}

try {
  for (let i = 0; i < 900; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await new Promise(r => setTimeout(r, 200)); }
  assert.equal((await fetch(B + '/healthz')).status, 200, 'servidor não subiu:\n' + log.slice(-2000));
  // A semeadura do motor orgânico (páginas da norma) roda depois do boot.
  for (let i = 0; i < 90; i++) { if ((await fetch(B + '/norma-iso-9001/4-1')).status === 200) break; await new Promise(r => setTimeout(r, 1000)); }
  ok('servidor no PGlite com os 4 cursos');

  // Sementes: home, todas as partes do sitemap, toda página estática e os cursos.
  enfileira('/', 'semente');
  enfileira('/blog', 'semente');
  const indice = await (await fetch(B + '/sitemap.xml')).text();
  const partes = [...indice.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  let noSitemap = 0;
  for (const parte of partes) {
    const xml = await (await fetch(B + new URL(parte).pathname)).text();
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) { enfileira(new URL(m[1]).pathname, 'sitemap'); noSitemap++; }
  }
  for (const f of readdirSync(join(raiz, 'pages'))) if (f.endsWith('.html')) enfileira('/' + f.slice(0, -5), 'pages/');
  for (const f of readdirSync(join(raiz, 'blog'))) if (f.endsWith('.html') && !f.startsWith('_') && f !== 'index.html') enfileira('/blog/' + f.slice(0, -5), 'blog/');
  for (const s of ['iso-9001-2015-interpretacao', 'auditor-interno-iso-9001', 'gestao-processos-indicadores', '5s-pratica-industrial']) enfileira('/ead/curso/' + s, 'cursos');
  // Toda origem de 301 conhecida: as rotas renomeadas (server.js) e as páginas do
  // motor consolidadas (organico/consolidacao.js). Ninguém linka para elas, mas o
  // Google e quem tem favorito chegam por elas.
  const fonte = readFileSync(join(raiz, 'server' + '.js'), 'utf8');
  const bloco = /const ROTAS_RENOMEADAS = new Map\(\[([\s\S]*?)\]\);/.exec(fonte)[1];
  const renomeadas = [...bloco.matchAll(/\['(\/[^']+)',/g)].map(m => m[1]);
  const { CONSOLIDADAS } = await import(pathToFileURL(join(raiz, 'organico', 'consolidacao.js')).href);
  const origens301 = [...renomeadas, ...[...CONSOLIDADAS.keys()].map(k => '/' + k)];
  assert.ok(renomeadas.length >= 3 && CONSOLIDADAS.size >= 10, 'lista de 301 não lida');
  for (const o of origens301) enfileira(o, '301 conhecido');
  ok(`sementes: ${partes.length} partes do sitemap com ${noSitemap} URLs, mais pages/ e blog/`);

  // Rastreio em largura, 8 de cada vez.
  while (fila.length) {
    const lote = fila.splice(0, 8);
    await Promise.all(lote.map(async (p) => {
      const r = await busca(p);
      status.set(p, r);
      if (r.destino && !r.externo && !FORA.test(r.destino)) enfileira(r.destino, p + ' (redireciona)');
      if (!r.html) return;
      for (const m of r.html.matchAll(/<a\s[^>]*href="([^"]+)"/gi)) {
        const c = caminhoDe(m[1], p);
        if (c && !FORA.test(c)) enfileira(c, p);
      }
      for (const m of r.html.matchAll(/(?:src|href)="(\/(?:assets|treinamentos)\/[^"?#]+|\/[a-z0-9._-]+\.(?:css|js|png|ico|txt))(?:\?[^"]*)?"/gi)) {
        if (!status.has(m[1])) enfileira(m[1], p);
      }
    }));
  }
  ok(`${status.size} URLs internas visitadas`);

  // 1) Nada quebrado: todo link interno chega a 2xx; 301 chega direto numa página.
  const quebrados = [], cadeias = [];
  for (const [p, r] of status) {
    if (r.st >= 400) quebrados.push(`${r.st} ${p}  ← ${origem.get(p)}`);
    if (r.st === 301 && !r.externo) {
      const d = status.get(r.destino);
      if (d && d.st >= 300 && d.st < 400 && !FORA.test(d.destino || '')) cadeias.push(`${p} → ${r.destino} → ${d.destino}`);
    }
  }
  assert.equal(quebrados.length, 0, `links internos quebrados:\n  ${quebrados.join('\n  ')}`);
  assert.equal(cadeias.length, 0, `redirecionamento em cadeia:\n  ${cadeias.join('\n  ')}`);
  const nao301 = origens301.filter(o => status.get(o)?.st !== 301);
  assert.equal(nao301.length, 0, `deveriam responder 301: ${nao301.join(', ')}`);
  const n301 = [...status.values()].filter(r => r.st === 301).length;
  ok(`nenhum link interno em 404/5xx; ${n301} redirecionamentos 301 (${origens301.length} conhecidos) caem direto numa página 200`);

  // 2) SEO técnico em toda página indexável.
  const problemas = [], titulos = new Map(), descricoes = new Map();
  let indexaveis = 0;
  for (const [p, r] of status) {
    if (r.st !== 200 || !r.html || ehArquivo(p)) continue;
    const h = r.html;
    if (/<meta\s+name="robots"\s+content="[^"]*noindex/i.test(h)) continue;
    const can = /<link\s+rel="canonical"\s+href="https:\/\/anderstech\.net([^"]*)"/i.exec(h);
    if (can && (can[1].replace(/\/$/, '') || '/') !== (p.replace(/\/$/, '') || '/')) continue; // aponta para outra: duplicata declarada
    indexaveis++;
    const titulo = (/<title>([^<]*)<\/title>/i.exec(h) || [])[1]?.trim();
    const desc = (/<meta\s+name="description"\s+content="([^"]*)"/i.exec(h) || [])[1]?.trim();
    const h1 = (h.match(/<h1[\s>]/gi) || []).length;
    const falta = [];
    if (!titulo) falta.push('title');
    if (!desc) falta.push('description');
    if (!can) falta.push('canonical');
    if (!/<meta\s+property="og:image"\s+content="[^"]+"/i.test(h)) falta.push('og:image');
    if (!/<html[^>]*\slang="pt-BR"/i.test(h)) falta.push('lang');
    if (!/<meta\s+name="viewport"/i.test(h)) falta.push('viewport');
    if (h1 !== 1) falta.push(`${h1} h1`);
    if (falta.length) problemas.push(`${p}: ${falta.join(', ')}`);
    if (titulo) titulos.set(titulo, [...(titulos.get(titulo) || []), p]);
    if (desc) descricoes.set(desc, [...(descricoes.get(desc) || []), p]);
  }
  assert.equal(problemas.length, 0, `páginas indexáveis com problema de SEO:\n  ${problemas.join('\n  ')}`);
  const dupT = [...titulos].filter(([, ps]) => ps.length > 1).map(([t, ps]) => `"${t}": ${ps.join(', ')}`);
  const dupD = [...descricoes].filter(([, ps]) => ps.length > 1).map(([t, ps]) => `"${t.slice(0, 60)}…": ${ps.join(', ')}`);
  assert.equal(dupT.length, 0, `title repetido:\n  ${dupT.join('\n  ')}`);
  assert.equal(dupD.length, 0, `description repetida:\n  ${dupD.join('\n  ')}`);
  ok(`${indexaveis} páginas indexáveis: title e description únicos, 1 H1, canonical, og:image, lang e viewport`);
} catch (e) {
  console.error(e.message);
  console.error('--- log do servidor (fim) ---\n' + log.slice(-1500));
  process.exitCode = 1;
} finally {
  srv.kill();
}
