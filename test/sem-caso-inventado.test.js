// "Caso real" inventado não volta (13/12/2026). O player injetava 30 cartões e as
// aulas traziam 65 blocos "Caso real" com empresa e número sem fonte, no meio da
// aula grátis, logo antes da oferta (regra 3 do CLAUDE.md: nada inventado). A
// migração 028 troca no banco; este teste barra o rótulo no que é versionado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listMigrations } from '../db/migrate.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

// Só o que vira página ou aula (código, HTML, SQL e JSON), com o rótulo como ele
// aparece na tela. Exceções com motivo: a 028 precisa do texto antigo para achá-lo
// no banco, e o post do blog é case da própria Anders Tech (não inventado aqui),
// cujo número quem confirma é o dono, numa página de outra frente.
const PERMITIDOS = new Set([
  'migrations/028_ead_sem_caso_inventado.sql',
  'test/sem-caso-inventado.test.js',
  'blog/como-reduzir-retrabalho-na-producao.html',
]);

test('nenhum arquivo versionado traz o rótulo "Caso real"', () => {
  const arquivos = execFileSync('git', ['ls-files'], { cwd: RAIZ, encoding: 'utf8' })
    .split('\n').filter(f => /\.(js|mjs|html|sql|json)$/.test(f) && !PERMITIDOS.has(f));
  const achados = arquivos.filter(f => {
    try { return /Caso real/.test(readFileSync(join(RAIZ, f), 'utf8')); } catch { return false; }
  });
  assert.deepEqual(achados, []);
});

test('player e seeds do EAD não têm mais os cartões nem os blocos inventados', () => {
  const player = readFileSync(join(RAIZ, 'ead/pages/player.html'), 'utf8');
  assert.doesNotMatch(player, /var CASES\s*=/);
  for (const n of [1, 2, 3, 4]) {
    const s = readFileSync(join(RAIZ, `ead/seed-course${n}.js`), 'utf8');
    for (const nome of ['Tramontina', 'WEG', 'Gerdau', 'Marcopolo', 'Tupy', 'Randon', 'Tigre S.A.', 'MetalForte, usinagem', 'Torneio 5S']) {
      assert.ok(!s.includes(nome), `seed-course${n}.js ainda cita ${nome}`);
    }
  }
});

test('migração 028: só UPDATE de texto e nenhum ponto e vírgula partindo um texto', () => {
  const m = listMigrations().find(x => x.version === '028_ead_sem_caso_inventado');
  assert.ok(m, 'migração 028 existe');
  assert.ok(m.statements.length >= 60);
  for (const st of m.statements) {
    assert.match(st, /^UPDATE ead_lessons SET conteudo = /, 'só UPDATE em ead_lessons');
    assert.doesNotMatch(st, /\b(DROP|DELETE|TRUNCATE)\b/i);
    // Aspas fechadas: um ";" dentro do texto partiria a instrução no meio.
    assert.equal((st.match(/'/g) || []).length % 2, 0, 'aspas desbalanceadas: ' + st.slice(0, 80));
  }
});
