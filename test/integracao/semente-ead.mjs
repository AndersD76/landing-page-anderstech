// ── Curso pago no PGlite do servidor (só para teste de integração) ───────────
// A compra do curso (compra-sandbox.mjs e compra-tela.mjs) sobe o servidor em
// outro processo, com o Postgres em memória: o teste não alcança esse banco.
// Carregado com --import junto do registra.mjs, este módulo espera as migrações
// terminarem (a 026 é a última que a compra usa) e cria um curso pago com um
// módulo e duas aulas. Idempotente.
import { neon } from './neon-pglite.mjs';

const sql = neon();
const CURSOS = [
  { slug: 'curso-pago', titulo: 'Curso Pago de Teste', preco: 297 },
  { slug: 'curso-tela', titulo: 'Curso da Tela de Teste', preco: 197 },
];

async function semear() {
  for (const c of CURSOS) {
    const [ja] = await sql`SELECT id FROM ead_courses WHERE slug = ${c.slug}`;
    if (ja) continue;
    const [curso] = await sql`INSERT INTO ead_courses (slug, titulo, subtitulo, carga_horaria, preco, publico, prerequisito, objetivo, ativo, ordem)
      VALUES (${c.slug}, ${c.titulo}, 'Teste', '6 horas', ${c.preco}, 'Quem testa', 'Nenhum', 'Testar a compra.', true, 1) RETURNING id`;
    const [m] = await sql`INSERT INTO ead_modules (course_id, titulo, ordem) VALUES (${curso.id}, 'Módulo 1', 1) RETURNING id`;
    await sql`INSERT INTO ead_lessons (module_id, slug, titulo, duracao, conteudo, ordem) VALUES (${m.id}, 'a1', 'Aula 1', '10 min', '<p>Aula 1</p>', 1)`;
    await sql`INSERT INTO ead_lessons (module_id, slug, titulo, duracao, conteudo, ordem) VALUES (${m.id}, 'a2', 'Aula 2', '10 min', '<p>Aula 2</p>', 2)`;
  }
}

const t = setInterval(async () => {
  try {
    const [r] = await sql`SELECT to_regclass('public.consultoria_parcelas') IS NOT NULL AS pronto,
                                 EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ead_orders' AND column_name = 'parcelas') AS colunas`;
    if (!r.pronto || !r.colunas) return;
    clearInterval(t);
    await semear();
    globalThis.__sementeEad = true;
  } catch { /* banco ainda subindo */ }
}, 200);
t.unref();
