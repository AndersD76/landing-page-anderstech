// Páginas do motor consolidadas (canibalização de "quanto custa ISO 9001", 01/12/2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { existsSync } from 'node:fs';
import { CONSOLIDADAS, destinoConsolidado, semConsolidadas } from '../organico/consolidacao.js';

test('cada consolidada aponta para uma página que fica (sem cadeia de redirecionamento)', () => {
  assert.ok(CONSOLIDADAS.size >= 10);
  for (const [de, para] of CONSOLIDADAS) {
    assert.match(de, /^guia\/[a-z0-9-]+$/, de);
    // 13/12/2026: destino em guia/ dependia do banco e respondia 404 (a página ficou
    // em revisão). O destino tem de ser página estática que existe no repositório.
    assert.match(para, /^(blog\/)?[a-z0-9-]+$/, para);
    const arquivo = para.startsWith('blog/') ? para + '.html' : 'pages/' + para + '.html';
    assert.ok(existsSync(new URL('../' + arquivo, import.meta.url)), `${de} → ${para}: ${arquivo} não existe (301 para 404)`);
    assert.notEqual(de, para);
    assert.equal(CONSOLIDADAS.has(para), false, `${para} também está consolidada`);
  }
});

test('consolidada sai da carga; a que fica continua', () => {
  const base = [{ slug: 'guia/iso-9001-2026-preco' }, { slug: 'guia/quanto-custa-iso-9001-2026' }, { slug: 'norma-iso-9001/4-1' }];
  assert.deepEqual(semConsolidadas(base).map(p => p.slug), ['norma-iso-9001/4-1']);
  assert.equal(destinoConsolidado('blog/quanto-custa-certificacao-iso-9001'), null);
});

test('rota da consolidada responde 301 para a página que ficou', async () => {
  const { router } = await import('../organico/routes.js');
  const app = express();
  app.use(router({ adminAuth: (req, res) => res.status(401).end(), send404: (res) => res.status(404).end() }));
  const srv = app.listen(0);
  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const r = await fetch(base + '/guia/iso-9001-2026-preco', { redirect: 'manual' });
    assert.equal(r.status, 301);
    assert.equal(r.headers.get('location'), '/blog/quanto-custa-certificacao-iso-9001');
    const outra = await fetch(base + '/guia/pagina-que-nao-existe', { redirect: 'manual' });
    assert.equal(outra.status, 404);
  } finally {
    srv.close();
  }
});
