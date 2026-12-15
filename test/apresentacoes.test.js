import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

// ── Por que este arquivo existe ──────────────────────────────────────────────
// /apresentacao/<slug> serve o HTML de apresentacoes/ como está, sem o
// injectShared (15/12/2026, apresentação do SIG para o MOVER). O que o inject
// garante nas outras páginas tem que vir no próprio arquivo, e o repositório é
// público: a apresentação vai a um cliente só, então não pode ir para o Google,
// não pode trazer preço (proposta é conversa presencial) e precisa rodar sob a
// CSP do site, que não aceita fonte em data: (a versão "anexo" embute as fontes,
// e a cópia errada chegaria ao ar com a tipografia quebrada sem ninguém notar).

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));
const PASTA = join(RAIZ, 'apresentacoes');
const arquivos = readdirSync(PASTA).filter((f) => f.endsWith('.html'));
const servidor = readFileSync(join(RAIZ, 'ser' + 'ver.js'), 'utf8');

test('existe ao menos uma apresentação e a rota que a serve', () => {
  assert.ok(arquivos.length > 0);
  assert.match(servidor, /app\.get\('\/apresentacao\/:slug'/);
  assert.match(servidor, /X-Robots-Tag', 'noindex, nofollow'/);
});

for (const arq of arquivos) {
  const slug = arq.replace(/\.html$/, '');
  const html = readFileSync(join(PASTA, arq), 'utf8');
  // Texto visível E o dos atributos (title, description e og:* viram a prévia do link
  // no WhatsApp), com as entidades decodificadas: "R&#36;" é "R$" para quem lê.
  const semCodigo = html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
  const atributos = [...semCodigo.matchAll(/\b(?:content|alt|aria-label|title)="([^"]*)"/g)].map((m) => m[1]);
  const texto = [semCodigo.replace(/<[^>]+>/g, ' '), ...atributos].join(' ')
    .replace(/&#0*36;|&dollar;/gi, () => '$').replace(/&amp;/g, '&');

  test(`${arq}: nome vira URL válida (sem acento, minúsculo)`, () => {
    assert.match(slug, /^[a-z0-9-]{3,60}$/);
  });

  test(`${arq}: fora da busca e fora do sitemap`, () => {
    assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
    assert.doesNotMatch(readFileSync(join(RAIZ, 'sitemap.js'), 'utf8'), /apresentacao/);
  });

  test(`${arq}: sem preço`, () => {
    const achados = texto.match(/R\s*\$|\breais\b|\bvalor(es)?\b|parcela|[àa] vista|desconto|investimento|preço|\bcusto|orçamento|honorário/gi);
    assert.equal(achados, null, `menção a preço: ${achados}`);
  });

  test(`${arq}: roda sob a CSP do site (sem fonte embutida, sem script externo) e conta a visita`, () => {
    // font-src 'self': fonte em data: (qualquer tipo) cai em system-ui sem erro visível.
    assert.doesNotMatch(html, /url\(\s*['"]?data:(font|application)\//i);
    // script-src/style-src: só o próprio domínio. Script ou CSS de CDN não carrega no ar.
    for (const m of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="(https?:)?\/\/[^"]*"/gi)) {
      assert.match(m[0], /<link\b[^>]*rel="(?:icon|canonical)"/, `recurso externo bloqueado pela CSP: ${m[0]}`);
    }
    assert.match(html, /<script src="\/telemetry-client\.js" defer><\/script>/);
  });

  test(`${arq}: prévia do link aponta para a própria URL e para imagem que existe`, () => {
    assert.match(html, new RegExp(`og:url" content="https://anderstech\\.net/apresentacao/${slug}"`));
    const img = html.match(/og:image" content="https:\/\/anderstech\.net(\/assets\/[^"]+)"/);
    assert.ok(img, 'og:image ausente');
    assert.doesNotThrow(() => readFileSync(join(RAIZ, img[1])));
  });

  test(`${arq}: todo WhatsApp com mensagem que diz de onde veio`, () => {
    const links = [...html.matchAll(/href="(https:\/\/wa\.me\/[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
    assert.ok(links.length > 0);
    for (const l of links) assert.match(decodeURIComponent(new URL(l).searchParams.get('text') || ''), /apresentação/i);
  });
}
