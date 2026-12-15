// ── Links internos e redirecionamentos (13/12/2026) ──────────────────────────
// Dois achados da auditoria de 13/12/2026: (1) nenhum post, landing, página local,
// glossário ou PBQP-H linkava /contratar, então quem chegava pela busca não via
// preço; (2) as 10 variações de preço do motor faziam 301 para uma página que
// respondia 404. Este teste roda sem servidor, sobre o HTML que o servidor entrega
// (injectShared), e barra:
//   - href interno para rota que não existe (rotas estáticas, glossário, PBQP-H);
//   - href para uma origem de 301 (o link tem de ir direto ao destino);
//   - 301 cujo destino não existe ou é outro 301;
//   - /contratar?servico=<slug> com serviço que não está em consultoria/preco.js;
//   - post, landing de segmento, página local ou /quanto-custa-* sem caminho para o
//     preço, e landing de segmento sem nenhum post do blog.
// O rastreio com servidor e banco (cursos, motor, 301 de verdade) está em
// test/integracao/links-seo.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { injectShared } from '../inject.js';
import { TERMOS } from '../glossario/terms.js';
import { urlsIndexaveis } from '../pbqph/dados.js';
import { CONSOLIDADAS } from '../organico/consolidacao.js';
import { SERVICOS } from '../consultoria/preco.js';
import { blocoPrecoERelacionados, relacionadosDaRota, POSTS } from '../organico/relacionados.js';

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));

const PAGINAS = [['/', 'index.html'], ['/blog', 'blog/index.html']];
for (const f of readdirSync(join(RAIZ, 'pages'))) if (f.endsWith('.html') && f !== '404.html') PAGINAS.push(['/' + f.slice(0, -5), 'pages/' + f]);
for (const f of readdirSync(join(RAIZ, 'blog'))) if (f.endsWith('.html') && f !== 'index.html' && !f.startsWith('_')) PAGINAS.push(['/blog/' + f.slice(0, -5), 'blog/' + f]);
const HTML = new Map(PAGINAS.map(([rota, arq]) => [rota, injectShared(readFileSync(join(RAIZ, arq), 'utf8'), rota === '/' ? undefined : rota)]));

// ROTAS_RENOMEADAS vive no server.js (que sobe o app ao ser importado): lida do texto.
const fonte = readFileSync(join(RAIZ, 'server' + '.js'), 'utf8');
const RENOMEADAS = new Map([.../const ROTAS_RENOMEADAS = new Map\(\[([\s\S]*?)\]\);/.exec(fonte)[1]
  .matchAll(/\['(\/[^']+)',\s*'(\/[^']*)'\]/g)].map(m => [m[1], m[2]]));
const REDIRECIONA = new Map([...RENOMEADAS, ...[...CONSOLIDADAS].map(([de, para]) => ['/' + de, '/' + para])]);

// Rotas que este teste sabe conferir sem banco.
const ROTAS = new Set([...HTML.keys(), '/glossario', ...TERMOS.map(t => '/glossario/' + t.slug), ...urlsIndexaveis().map(u => u[0])]);
// Rotas que dependem do banco ou do código das rotas: conferidas no rastreio com servidor.
const DINAMICAS = /^\/(ead|modelo|guia|comparativo|norma-iso-9001|iscas|guias|dados|autor|sobre|politica-editorial|cases|pbqp-h|og|embed|sitemap|healthz|contrato-consultoria)(\/|$|\.)/;
const ARQUIVO = /^\/(assets|treinamentos)\/|^\/[a-z0-9._-]+\.(css|js|png|ico|txt|xml|webmanifest)$/i;

function links(html) {
  const out = [];
  for (const m of html.matchAll(/<a\s[^>]*href="([^"]+)"/gi)) {
    const h = m[1].replace(/&amp;/g, '&');
    if (/['+{}]/.test(h) || /^(mailto:|tel:|#|javascript:)/i.test(h)) continue;
    let u;
    try { u = new URL(h, 'https://anderstech.net/'); } catch { continue; }
    if (u.origin !== 'https://anderstech.net') continue;
    out.push({ caminho: u.pathname.replace(/\/$/, '') || '/', busca: u.searchParams });
  }
  return out;
}

test('o teste enxerga as páginas e as listas de 301', () => {
  assert.ok(HTML.size >= 45, `só ${HTML.size} páginas`);
  assert.ok(RENOMEADAS.size >= 3, 'ROTAS_RENOMEADAS não lida do server.js');
  assert.ok(CONSOLIDADAS.size >= 10);
});

test('todo link interno das páginas estáticas aponta para rota que existe', () => {
  const quebrados = [];
  for (const [rota, html] of HTML) {
    for (const { caminho } of links(html)) {
      if (ROTAS.has(caminho) || REDIRECIONA.has(caminho) || DINAMICAS.test(caminho)) continue;
      if (ARQUIVO.test(caminho)) {
        if (caminho.startsWith('/assets/') && !existsSync(join(RAIZ, caminho))) quebrados.push(`${rota} → ${caminho} (arquivo)`);
        continue;
      }
      // Rotas do Express fora de pages/ (contratar, seja-parceiro…) vivem em pages/ ou
      // em routers: as do servidor que não são páginas estáticas ficam nesta lista.
      if (['/contratar', '/portal', '/ead', '/r', '/p', '/admin', '/sitemap.xml'].some(p => caminho === p || caminho.startsWith(p + '/'))) continue;
      quebrados.push(`${rota} → ${caminho}`);
    }
  }
  assert.equal(quebrados.length, 0, 'links para rota inexistente:\n  ' + quebrados.join('\n  '));
});

test('nenhum link interno aponta para uma origem de 301', () => {
  const achados = [];
  for (const [rota, html] of HTML) {
    for (const { caminho } of links(html)) if (REDIRECIONA.has(caminho)) achados.push(`${rota} → ${caminho} (vai para ${REDIRECIONA.get(caminho)})`);
  }
  assert.equal(achados.length, 0, achados.join('\n  '));
});

test('todo 301 cai direto numa página: destino existe e não redireciona de novo', () => {
  const problemas = [];
  for (const [de, para] of REDIRECIONA) {
    if (REDIRECIONA.has(para)) problemas.push(`${de} → ${para} → ${REDIRECIONA.get(para)} (cadeia)`);
    else if (!ROTAS.has(para)) problemas.push(`${de} → ${para} (destino não existe)`);
  }
  assert.equal(problemas.length, 0, problemas.join('\n  '));
});

test('todo /contratar?servico= usa um serviço que existe', () => {
  const slugs = new Set(SERVICOS.map(s => s.slug));
  const ruins = [];
  for (const [rota, html] of HTML) {
    for (const { caminho, busca } of links(html)) {
      if (caminho === '/contratar' && busca.has('servico') && !slugs.has(busca.get('servico'))) ruins.push(`${rota} → ${busca.get('servico')}`);
    }
  }
  assert.equal(ruins.length, 0, ruins.join('\n  '));
});

test('posts, landings, páginas locais e de preço levam ao preço; landings levam a um post', () => {
  const precisaPreco = [...HTML.keys()].filter(r => /^\/blog\/./.test(r)
    || /^\/(iso-9001-(metalurgica|construtora|cooperativa-agricola)|pbqp-h-construtora-[a-z-]+|consultoria-iso-9001-[a-z-]+|quanto-custa-[a-z-]+|curso-iso-9001-ou-consultoria|fazer-iso-9001-sozinho-ou-com-consultoria|auditoria-interna-propria-ou-terceirizada)$/.test(r));
  assert.ok(precisaPreco.length >= 25, `só ${precisaPreco.length} páginas no critério`);
  const semPreco = precisaPreco.filter(r => !links(HTML.get(r)).some(l => l.caminho === '/contratar'));
  assert.equal(semPreco.length, 0, 'sem link para /contratar: ' + semPreco.join(', '));
  const landings = [...HTML.keys()].filter(r => /^\/(iso-9001-(metalurgica|construtora|cooperativa-agricola)|pbqp-h-construtora-[a-z-]+)$/.test(r));
  const semPost = landings.filter(r => !links(HTML.get(r)).some(l => /^\/blog\/./.test(l.caminho)));
  assert.equal(semPost.length, 0, 'landing sem post do blog: ' + semPost.join(', '));
});

test('bloco "Próximo passo": idempotente, sem botão novo e só com post que existe', () => {
  for (const p of POSTS) assert.ok(existsSync(join(RAIZ, 'blog', p.slug + '.html')), 'post listado não existe: ' + p.slug);
  const html = '<main><a href="/blog/o-que-e-iso-9001">x</a></main>';
  const bloco = blocoPrecoERelacionados('/iso-9001-metalurgica', html);
  assert.match(bloco, /href="\/contratar\?servico=iso-9001"/);
  assert.match(bloco, /href="\/blog\/iso-9001-vale-a-pena-para-metalurgica"/);
  assert.doesNotMatch(bloco, /href="\/blog\/o-que-e-iso-9001"/, 'repetiu post que a página já linka');
  assert.doesNotMatch(bloco, /class="btn|data-cta=/, 'o WhatsApp é o único botão');
  assert.equal(blocoPrecoERelacionados('/iso-9001-metalurgica', html + bloco), '', 'entrou duas vezes');
  // A página do próprio post não se lista.
  const r = relacionadosDaRota('/blog/auditoria-interna-iso-9001-passo-a-passo');
  assert.equal(r.servico, 'auditoria-interna');
  assert.doesNotMatch(blocoPrecoERelacionados('/blog/auditoria-interna-iso-9001-passo-a-passo', ''), /href="\/blog\/auditoria-interna-iso-9001-passo-a-passo"/);
  // Página de glossário e de PBQP-H por município também recebem o caminho até o preço.
  assert.match(blocoPrecoERelacionados('/glossario/nao-conformidade', ''), /\/contratar\?servico=iso-9001/);
  assert.match(blocoPrecoERelacionados('/pbqp-h/construtoras/rs/passo-fundo', ''), /\/contratar\?servico=pbqp-h/);
  // Página fora do mapa não recebe nada.
  assert.equal(blocoPrecoERelacionados('/politica-de-privacidade', ''), '');
});
