// ── Próximo curso depois do certificado (13/12/2026) ────────────────────────
// A tela "Aprovado!" terminava no certificado: quem acabava de provar que gosta do
// formato não via nenhum passo seguinte. O mapa segue a trilha natural da
// qualidade (interpretar a norma → auditar → gerir processos → 5S na fábrica) e
// fecha em volta. Preço, título e se o curso está ativo vêm SEMPRE do banco; aqui
// fica só a ordem. Curso que a pessoa já tem é pulado.

export const PROXIMO = {
  'iso-9001-2015-interpretacao': ['auditor-interno-iso-9001', 'gestao-processos-indicadores', '5s-pratica-industrial'],
  'auditor-interno-iso-9001': ['gestao-processos-indicadores', 'iso-9001-2015-interpretacao', '5s-pratica-industrial'],
  'gestao-processos-indicadores': ['5s-pratica-industrial', 'iso-9001-2015-interpretacao', 'auditor-interno-iso-9001'],
  '5s-pratica-industrial': ['gestao-processos-indicadores', 'iso-9001-2015-interpretacao', 'auditor-interno-iso-9001'],
};

/** Ordem de preferência dos próximos cursos para quem concluiu `slug`. */
export function candidatosProximo(slug) {
  return PROXIMO[slug] || [];
}

/**
 * Próximo curso para o aluno: o primeiro candidato ativo que ele ainda não tem.
 * `{ slug, titulo, preco, carga_horaria }` ou null. Nunca lança.
 */
export async function proximoCurso(sql, userId, slug) {
  const candidatos = candidatosProximo(slug);
  if (!sql || !candidatos.length) return null;
  try {
    const linhas = await sql`
      SELECT c.slug, c.titulo, c.preco, c.carga_horaria
        FROM ead_courses c
       WHERE c.slug = ANY(${candidatos}) AND c.ativo = TRUE
         AND NOT EXISTS (SELECT 1 FROM ead_enrollments e
                          WHERE e.user_id = ${userId} AND e.course_id = c.id AND e.revogada_em IS NULL)`;
    const porSlug = new Map(linhas.map(l => [l.slug, l]));
    for (const s of candidatos) if (porSlug.has(s)) return porSlug.get(s);
    return null;
  } catch (err) {
    console.error('[ead] próximo curso:', err.message);
    return null;
  }
}
