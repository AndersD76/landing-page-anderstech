// ── SEO técnico das páginas estáticas (13/12/2026) ───────────────────────────
// A auditoria de 13/12/2026 rastreou o site no ar e achou tudo em ordem nas
// páginas que existiam; este teste trava o estado para a página que vier depois.
// Monta cada página como o servidor entrega (injectShared) e barra: title ou
// description ausente ou repetido, H1 diferente de 1, canonical ausente, og:image
// ausente, lang/viewport ausentes, JSON-LD que não é JSON, post curto, página
// indexável fora do sitemap e robots.txt que bloqueia página pública.
// As páginas que dependem do banco (cursos, motor orgânico, PBQP-H) passam pelas
// mesmas regras no rastreio de test/integracao/links-seo.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { injectShared } from '../inject.js';
import { buildSitemap } from '../sitemap.js';

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));

// [rota, arquivo] de toda página estática servida (o mesmo mapa do server.js).
function paginas() {
  const lista = [['/', 'index.html'], ['/blog', 'blog/index.html']];
  for (const f of readdirSync(join(RAIZ, 'pages'))) {
    if (f.endsWith('.html') && f !== '404.html') lista.push(['/' + f.slice(0, -5), 'pages/' + f]);
  }
  for (const f of readdirSync(join(RAIZ, 'blog'))) {
    if (f.endsWith('.html') && f !== 'index.html' && !f.startsWith('_')) lista.push(['/blog/' + f.slice(0, -5), 'blog/' + f]);
  }
  return lista.map(([rota, arq]) => ({ rota, arq, html: injectShared(readFileSync(join(RAIZ, arq), 'utf8'), rota === '/' ? undefined : rota) }));
}
const PAGINAS = paginas();

test('o teste enxerga as páginas (home, blog, pages/)', () => {
  assert.ok(PAGINAS.length >= 45, `só ${PAGINAS.length} páginas lidas`);
  assert.ok(PAGINAS.filter(p => p.rota.startsWith('/blog/')).length >= 11);
});
const noindex = (h) => /<meta\s+name="robots"\s+content="[^"]*noindex/i.test(h);
const pega = (re, h) => (re.exec(h) || [])[1]?.trim() || '';

test('toda página estática tem title, description, canonical, og:image, lang, viewport e um H1', () => {
  const erros = [];
  for (const { rota, html } of PAGINAS) {
    const falta = [];
    if (!pega(/<title>([^<]*)<\/title>/i, html)) falta.push('title');
    if (!pega(/<meta\s+name="description"\s+content="([^"]*)"/i, html)) falta.push('description');
    if (!/<link\s+rel="canonical"\s+href="https:\/\/anderstech\.net[^"]*"/i.test(html)) falta.push('canonical');
    if (!/<meta\s+property="og:image"\s+content="https:\/\/[^"]+"/i.test(html)) falta.push('og:image');
    if (!/<html[^>]*\slang="pt-BR"/i.test(html)) falta.push('lang');
    if (!/<meta\s+name="viewport"/i.test(html)) falta.push('viewport');
    const h1 = (html.match(/<h1[\s>]/gi) || []).length;
    if (h1 !== 1) falta.push(`${h1} H1`);
    if (falta.length) erros.push(`${rota}: ${falta.join(', ')}`);
  }
  assert.equal(erros.length, 0, erros.join('\n  '));
});

test('title e description não se repetem entre páginas indexáveis', () => {
  const por = (re) => {
    const m = new Map();
    for (const { rota, html } of PAGINAS) {
      if (noindex(html)) continue;
      const v = pega(re, html);
      if (v) m.set(v, [...(m.get(v) || []), rota]);
    }
    return [...m].filter(([, r]) => r.length > 1).map(([v, r]) => `"${v.slice(0, 70)}": ${r.join(', ')}`);
  };
  const t = por(/<title>([^<]*)<\/title>/i), d = por(/<meta\s+name="description"\s+content="([^"]*)"/i);
  assert.equal(t.length, 0, 'title repetido:\n  ' + t.join('\n  '));
  assert.equal(d.length, 0, 'description repetida:\n  ' + d.join('\n  '));
});

test('todo JSON-LD é JSON válido e tem @context e @type', () => {
  const erros = [];
  for (const { rota, html } of PAGINAS) {
    for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      try {
        const j = JSON.parse(m[1]);
        for (const item of Array.isArray(j) ? j : (j['@graph'] || [j])) {
          if (!item['@type']) erros.push(`${rota}: bloco sem @type`);
        }
        if (!(Array.isArray(j) ? j[0] : j)['@context']) erros.push(`${rota}: sem @context`);
      } catch (e) { erros.push(`${rota}: ${e.message}`); }
    }
  }
  assert.equal(erros.length, 0, erros.join('\n  '));
});

test('todo post do blog tem 1.200 palavras ou mais', () => {
  const curtos = [];
  for (const { rota, arq } of PAGINAS) {
    if (!rota.startsWith('/blog/')) continue;
    const corpo = readFileSync(join(RAIZ, arq), 'utf8')
      .replace(/<head[\s\S]*?<\/head>/i, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ');
    const n = corpo.split(/\s+/).filter(w => /[\p{L}\d]/u.test(w)).length;
    if (n < 1200) curtos.push(`${rota}: ${n}`);
  }
  assert.equal(curtos.length, 0, 'posts com menos de 1.200 palavras:\n  ' + curtos.join('\n  '));
});

test('toda página estática indexável está no sitemap', () => {
  const xml = buildSitemap([], []);
  const locs = new Set([...xml.matchAll(/<loc>https:\/\/anderstech\.net([^<]*)<\/loc>/g)].map(m => m[1] || '/'));
  const fora = PAGINAS.filter(({ rota, html }) => {
    if (noindex(html)) return false;
    const can = pega(/<link\s+rel="canonical"\s+href="https:\/\/anderstech\.net([^"]*)"/i, html) || '/';
    return can === rota && !locs.has(rota);
  }).map(p => p.rota);
  assert.equal(fora.length, 0, 'indexáveis fora do sitemap: ' + fora.join(', '));
});

test('robots.txt libera as páginas públicas e aponta o sitemap', () => {
  const robots = readFileSync(join(RAIZ, 'robots.txt'), 'utf8');
  assert.match(robots, /^Sitemap: https:\/\/anderstech\.net\/sitemap\.xml$/m);
  assert.doesNotMatch(robots, /^Disallow:\s*\/\s*$/m, 'Disallow: / bloquearia o site inteiro');
  const regras = [...robots.matchAll(/^Disallow:\s*(\S+)/gm)].map(m => m[1]);
  const bloqueadas = PAGINAS.filter(({ rota, html }) => !noindex(html)
    && regras.some(r => rota.startsWith(r.replace(/\*.*$/, '').replace(/\?.*$/, '')) && !r.includes('?'))).map(p => p.rota);
  assert.equal(bloqueadas.length, 0, 'páginas indexáveis bloqueadas no robots.txt: ' + bloqueadas.join(', '));
});

// As fotos da home passaram a WebP em 13/12/2026 (scripts/optimize-images.mjs):
// trocar a extensão sem gerar o arquivo deixaria a imagem quebrada sem erro nenhum.
test('toda imagem de /assets referenciada nas páginas existe e tem width/height', () => {
  const erros = [];
  for (const { rota, html } of PAGINAS) {
    for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
      const src = (/\ssrc="(\/assets\/[^"?]+)/.exec(m[0]) || [])[1];
      if (!src) continue;
      if (!existsSync(join(RAIZ, src))) erros.push(`${rota}: ${src} não existe`);
      if (!/\swidth="\d+"/.test(m[0]) || !/\sheight="\d+"/.test(m[0])) erros.push(`${rota}: ${src} sem width/height (CLS)`);
    }
  }
  assert.equal(erros.length, 0, erros.join('\n  '));
});
