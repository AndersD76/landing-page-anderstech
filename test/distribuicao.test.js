// Material de distribuição (growth/distribution/, 15/12/2026): nada publicado nem
// ativado, as quantidades pedidas, links com UTM e o CSV do Google Ads dentro dos
// limites do Google e todo pausado. O CSV commitado tem que ser o que o gerador
// produz hoje: texto editado à mão no CSV se perderia na próxima geração.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dir = new URL('../growth/distribution/', import.meta.url);
const ler = (f) => readFileSync(new URL(f, dir), 'utf8');
const PROIBIDO = /Sebraetec|70\s?%|\[PREENCHER\]/i;

test('todo arquivo de distribuição diz que não foi publicado/ativado e não tem texto proibido', () => {
  for (const f of ['posts.md', 'roteiros.md', 'lugares.md', 'parceiros.md', 'anuncios-google.md', 'anuncios-meta.md', 'dns.md']) {
    const t = ler(f);
    if (f !== 'dns.md') assert.match(t, /Status: não (publicado|ativado|enviado)/, f);
    assert.doesNotMatch(t, PROIBIDO, f);
    // URL nunca leva acento (CLAUDE.md): só nos links do próprio site.
    for (const [u] of t.matchAll(/https:\/\/anderstech\.net\/[^\s)`|>]*/g)) assert.doesNotMatch(u, /[^\x00-\x7F]/, f + ': ' + u);
  }
});

test('quantidades pedidas: 15 posts, 5 roteiros, 30 lugares, 20 parceiros', () => {
  assert.equal((ler('posts.md').match(/^## \d+\. /gm) || []).length, 15);
  assert.equal((ler('roteiros.md').match(/^## \d+\. /gm) || []).length, 5);
  assert.equal((ler('lugares.md').match(/^\| \d+ \|/gm) || []).length, 30);
  assert.equal((ler('parceiros.md').match(/^### \d+\. /gm) || []).length, 20);
});

test('posts: cada um com link UTM da rede e utm_medium=social', () => {
  const blocos = ler('posts.md').split(/^## \d+\. /m).slice(1);
  for (const b of blocos) {
    const rede = { Instagram: 'instagram', LinkedIn: 'linkedin', X: 'x' }[b.split(' ')[0]];
    assert.ok(rede, 'rede do post: ' + b.slice(0, 30));
    assert.match(b, new RegExp(`utm_source=${rede}&utm_medium=social&utm_campaign=[a-z0-9-]+`), b.slice(0, 40));
    assert.match(b, /\*\*Imagem sugerida:\*\*/);
  }
});

test('parceiros: nenhuma mensagem promete comissão ou pagamento', () => {
  const msgs = ler('parceiros.md').split('\n').filter(l => l.startsWith('>') && !l.includes('Certificadoras ficam de fora'));
  assert.ok(msgs.length >= 20);
  for (const l of msgs) {
    assert.doesNotMatch(l, /comiss[aã]o de|ganhe|R\$\s?\d|% de|pagamos/i, l);
  }
});

test('CSV do Google Ads: igual ao gerador, tudo pausado, dentro dos limites do Google', async () => {
  const { gerarCsv, linhas } = await import('../scripts/anuncios-google.mjs');
  const csv = ler('anuncios-google.csv');
  // BOM e fim de linha normalizados: o git pode trocar CRLF por LF no checkout do CI.
  const nl = (t) => t.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  assert.equal(nl(csv), nl(gerarCsv()), 'rode node scripts/anuncios-google.mjs');
  const ls = linhas();
  const campanhas = ls.filter(l => l['Campaign Type']);
  assert.equal(campanhas.length, 2);
  for (const c of campanhas) assert.equal(c['Campaign Status'], 'Paused');
  const anuncios = ls.filter(l => l['Ad type']);
  assert.equal(anuncios.length, 7);
  for (const a of anuncios) {
    assert.equal(a.Status, 'Paused');
    assert.match(a['Final URL'], /^https:\/\/anderstech\.net\/[a-z0-9/?=&-]+utm_source=google&utm_medium=cpc&utm_campaign=[a-z-]+$/);
    for (let i = 1; i <= 15; i++) if (a[`Headline ${i}`]) assert.ok(a[`Headline ${i}`].length <= 30, a[`Headline ${i}`]);
    for (let i = 1; i <= 4; i++) if (a[`Description ${i}`]) assert.ok(a[`Description ${i}`].length <= 90, a[`Description ${i}`]);
    assert.doesNotMatch(Object.values(a).join(' '), PROIBIDO);
  }
  for (const k of ls.filter(l => l.Keyword && !/Negative/.test(l['Criterion Type'] || ''))) assert.equal(k.Status, 'Paused');
  // Fora do portfólio desde 18/11/2026: só pode aparecer como palavra negativa.
  const positivos = ls.filter(l => !/Negative/.test(l['Criterion Type'] || '')).map(l => Object.values(l).join(' ')).join(' ');
  assert.doesNotMatch(positivos, /14001|45001|HACCP|APPCC|\bBPF\b/i);
});
