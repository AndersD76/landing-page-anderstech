// node --import ./test/integracao/registra.mjs --import ./test/integracao/semeia-cursos.mjs server.js
// Aplica as migrações e grava os 4 cursos reais (ead/seed-course*.js) no PGlite ANTES
// de o servidor subir: sem curso no banco, /ead/curso/<slug> responde 404 e o rastreio
// de links (links-seo.mjs) não teria como conferir as páginas de produto do EAD.
// O runMigrations do servidor vê tudo aplicado e segue.
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const imp = (p) => import(pathToFileURL(join(raiz, p)).href);

const { neon } = await import('@neondatabase/serverless');
const sql = neon('x');
const { runMigrations } = await imp('db/migrate.js');
await runMigrations(sql);
for (const n of [1, 2, 3, 4]) {
  const mod = await imp(`ead/seed-course${n}.js`);
  await mod[`seedCourse${n}`](sql);
}
