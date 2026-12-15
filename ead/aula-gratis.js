// ── 1ª aula grátis com conta de aluno (08/12/2026) ──────────────────────────
// Desde 01/12/2026 a 1ª aula de cada curso abria sem cadastro, numa página
// pública: em 28 dias, nenhuma conta de aluno e nenhuma venda. Quem lia a aula
// ali não deixava contato nem progresso, então não havia como medir quem usou
// nem como voltar a falar com a pessoa. Agora a aula 1 abre no ambiente do curso
// para quem cria a conta: o progresso fica em ead_progress (o "usou" do
// Prospecta), a oferta do curso completo aparece no fim da aula e, 24 h depois,
// sai um e-mail para quem não comprou (growth/mensageria.js, 'ead-aula1-24h').
//
// Freemium (decisão de 13/12/2026): a 1ª aula grátis de cada curso É o freemium; não há trial por tempo nem assinatura (curso avulso, acesso vitalício), então não existe renovação a medir.
//
// Regra de acesso, num lugar só: matrícula ativa abre tudo; sem matrícula, só a
// 1ª aula de curso ativo. Quiz e certificado continuam exigindo matrícula.

/** 'completo' | 'aula-gratis' | null (sem acesso). */
export function nivelDeAcesso({ matriculado, ehPrimeira, cursoAtivo }) {
  if (matriculado) return 'completo';
  if (ehPrimeira && cursoAtivo) return 'aula-gratis';
  return null;
}

// Ordem das aulas do curso: módulo, aula e id como desempate. A página pública
// da aula, o player e esta checagem usam a mesma ordem; sem o desempate, dois
// módulos com a mesma `ordem` podiam eleger aulas diferentes como "a 1ª".
export async function acessoAula(sql, userId, lessonId) {
  if (!Number.isInteger(lessonId) || lessonId <= 0) return { existe: false, nivel: null };
  const r = await sql`
    SELECT l.id, m.course_id, c.slug, c.ativo,
      (SELECT l2.id FROM ead_lessons l2 JOIN ead_modules m2 ON m2.id = l2.module_id
        WHERE m2.course_id = m.course_id
        ORDER BY m2.ordem, m2.id, l2.ordem, l2.id LIMIT 1) AS primeira,
      EXISTS (SELECT 1 FROM ead_enrollments e
               WHERE e.user_id = ${userId} AND e.course_id = m.course_id AND e.revogada_em IS NULL) AS matriculado
      FROM ead_lessons l
      JOIN ead_modules m ON m.id = l.module_id
      JOIN ead_courses c ON c.id = m.course_id
     WHERE l.id = ${lessonId}`;
  if (!r.length) return { existe: false, nivel: null };
  const a = r[0];
  const ehPrimeira = Number(a.primeira) === Number(a.id);
  return {
    existe: true,
    courseId: a.course_id,
    slug: a.slug,
    ehPrimeira,
    matriculado: !!a.matriculado,
    nivel: nivelDeAcesso({ matriculado: !!a.matriculado, ehPrimeira, cursoAtivo: !!a.ativo }),
  };
}

/** 1ª aula do curso (mesma ordem de acessoAula), ou null. */
export async function primeiraAula(sql, courseId) {
  const r = await sql`
    SELECT l.id, l.slug, l.titulo, l.duracao, l.conteudo, l.entregavel_titulo
      FROM ead_lessons l JOIN ead_modules m ON m.id = l.module_id
     WHERE m.course_id = ${courseId}
     ORDER BY m.ordem, m.id, l.ordem, l.id LIMIT 1`;
  return r[0] || null;
}

/**
 * Módulos do player no modo aula grátis: a 1ª aula fica aberta e as outras
 * marcadas como bloqueadas (só título e duração, nunca conteúdo). `modulos` já
 * vem na ordem do curso. Não altera o array recebido.
 */
export function bloquearAlemDaPrimeira(modulos) {
  let achou = false;
  return (modulos || []).map(m => ({
    ...m,
    aulas: (m.aulas || []).map(a => {
      if (!achou) { achou = true; return { ...a, bloqueada: false }; }
      return { ...a, bloqueada: true, completed: false };
    }),
  }));
}

/** Números da oferta do curso completo, contados dos módulos do player. */
export function resumoDoCurso(modulos) {
  const aulas = (modulos || []).flatMap(m => m.aulas || []);
  return {
    total_modulos: (modulos || []).length,
    total_aulas: aulas.length,
    modelos: aulas.filter(a => a.entregavel_titulo).length,
  };
}

// Só caminho interno vira destino depois do login/cadastro: "//x.com" e
// "https://x.com" fariam do ?redirect= um redirecionamento aberto.
export function destinoInterno(v, padrao = '/ead/meus-cursos') {
  const s = String(v || '');
  return /^\/(?![\/\\])[^\s]*$/.test(s) ? s : padrao;
}

/** Converte a carga horária livre do banco ("12h", "16 horas", "1h30") em duração ISO 8601. */
export function duracaoIso(texto) {
  const t = String(texto || '').toLowerCase();
  const h = t.match(/(\d+)\s*(?:h|horas?)/);
  const min = t.match(/(?:h|horas?)\s*(\d{1,2})\b|(\d+)\s*min/);
  const horas = h ? parseInt(h[1], 10) : 0;
  const minutos = min ? parseInt(min[1] || min[2], 10) : 0;
  if (!horas && !minutos) return undefined;
  return 'PT' + (horas ? horas + 'H' : '') + (minutos ? minutos + 'M' : '');
}
