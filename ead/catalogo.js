// ── Cursos EAD: nome de busca e links internos (08/12/2026) ─────────────────
// Ação "páginas dos cursos" do ciclo de crescimento: quase nenhum visitante em
// 90 dias, e as quatro páginas de produto (/ead/curso/<slug>) tinham título
// genérico ("<curso> — Curso online") e nenhum link vindo das páginas de serviço
// e de cidade. Aqui ficam só o termo de busca de cada curso e a chamada dos
// links internos. Preço, carga horária, aulas e conteúdo vêm SEMPRE do banco
// (ead_courses), nunca daqui: o banco é a fonte única do que se vende.

export const CURSOS = {
  'iso-9001-2015-interpretacao': {
    // <title> da página do curso: a busca de quem procura a formação.
    tituloBusca: 'Curso de ISO 9001 online com certificado | Anders Tech',
    tema: 'ISO 9001',
    ancora: 'Curso de ISO 9001 online: interpretação dos requisitos',
    resumo: 'Cada requisito da norma explicado com exemplos da indústria, para aplicar na sua empresa.',
    // Está na descrição do curso no banco ("Inclui módulo sobre a ISO 9001:2026"), mas
    // escondido no meio do texto, e quem chega pelo Google procura justamente a 2026.
    destaque: 'Inclui o módulo da ISO 9001:2026 e da transição até 30/09/2029.',
  },
  'auditor-interno-iso-9001': {
    tituloBusca: 'Curso de Auditor Interno ISO 9001 online com certificado',
    tema: 'auditor interno ISO 9001',
    ancora: 'Curso de auditor interno ISO 9001 online',
    resumo: 'Planejar, conduzir e relatar auditorias internas com base na ISO 19011:2018.',
  },
  'gestao-processos-indicadores': {
    tituloBusca: 'Curso de gestão de processos e indicadores com certificado',
    tema: 'gestão de processos e indicadores',
    ancora: 'Curso de gestão de processos e indicadores online',
    resumo: 'Mapear processos, definir indicadores e montar o ciclo de melhoria contínua.',
  },
  '5s-pratica-industrial': {
    tituloBusca: 'Curso de 5S online com certificado | Anders Tech',
    tema: '5S',
    ancora: 'Curso de 5S na prática industrial, online',
    resumo: 'Implantar e sustentar o programa 5S na fábrica, com método e auditorias de manutenção.',
  },
};

/** Título da página do curso: o termo de busca, ou um padrão para curso novo. */
export function tituloDeBusca(c) {
  const k = CURSOS[c.slug];
  return k ? k.tituloBusca : `${c.titulo}: curso online com certificado | Anders Tech`;
}

/**
 * Nome legível da página de venda do curso, para a mensagem do WhatsApp
 * ("Olá! Vim pela página Curso de 5S (/ead/curso/5s-pratica-industrial)") e para
 * as props da telemetria. Antes saía o slug com espaços ("5s pratica industrial").
 */
export function origemCurso(slug, prefixo = 'Curso de') {
  const k = CURSOS[slug];
  return `${prefixo} ${k ? k.tema : String(slug || '').replace(/-/g, ' ')}`;
}

// ── Preço "de" (13/12/2026) ──────────────────────────────────────────────────
// O banco guarda preco_original (R$ 597, 797, 497, 347) e a página mostrava esse
// valor riscado ao lado do preço. Nenhum curso foi vendido por ele: os pedidos
// aprovados até hoje são todos de R$ 0 (promoção de lançamento) e não houve venda
// paga. Preço "de" que nunca foi praticado é afirmação falsa (regra 3) e risco no
// CDC (art. 37). O valor só volta à tela para o curso listado aqui, quando o dono
// confirmar que vendeu por ele.
export const PRECO_ANTERIOR_PRATICADO = Object.freeze({});

/** Preço "de" que pode aparecer na tela, ou null. */
export function precoAnterior(c) {
  if (!c || !PRECO_ANTERIOR_PRATICADO[c.slug]) return null;
  const de = Number(c.preco_original), por = Number(c.preco);
  return de > por ? de : null;
}

/** Cópia do curso com preco_original só quando é real (para APIs e e-mails). */
export function comPrecoReal(c) {
  return c ? { ...c, preco_original: precoAnterior(c) } : c;
}

// Contagem de alunos na página do curso: só aparece a partir deste número. Com
// 2 ou 3 matrículas, "3 alunos" depõe contra o curso e parece inventado; abaixo
// do mínimo a página simplesmente não fala de quantidade.
export const MIN_ALUNOS_PROVA = 20;

// Quais cursos cada página de serviço e de cidade indica. Só curso com relação
// direta com o assunto da página: link interno irrelevante não ajuda ninguém.
const ISO = ['iso-9001-2015-interpretacao', 'auditor-interno-iso-9001'];
const ROTAS = [
  [/^\/consultoria-iso-9001-[a-z-]+$/, ISO],
  [/^\/iso-9001$/, ISO],
  // Guia da 2026 (página fixa, fora do motor): o curso tem o módulo da transição.
  [/^\/iso-9001-2026$/, ['iso-9001-2015-interpretacao']],
  [/^\/iso-9001-metalurgica$/, ['iso-9001-2015-interpretacao', '5s-pratica-industrial']],
  [/^\/iso-9001-construtora$/, ISO],
  [/^\/iso-9001-cooperativa-agricola$/, ['iso-9001-2015-interpretacao', 'gestao-processos-indicadores']],
  [/^\/servicos$/, Object.keys(CURSOS)],
  [/^\/(pbqp-h|pbqp-h-construtora-residencial|pbqp-h-construtora-grande-porte)$/, ['auditor-interno-iso-9001']],
  [/^\/pbqp-h\/construtoras\/[a-z]{2}\/[a-z0-9-]+$/, ['auditor-interno-iso-9001']],
];

export function cursosDaRota(urlPath) {
  if (!urlPath) return [];
  for (const [re, slugs] of ROTAS) if (re.test(urlPath)) return slugs.filter(s => CURSOS[s]);
  return [];
}

const esc = (t) => String(t == null ? '' : t)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Oferta principal das páginas do motor orgânico e das iscas (12/12/2026): o curso
 * do assunto, com a 1ª aula grátis como único botão; a consultoria vira um link
 * secundário. Sem preço aqui pelo mesmo motivo do bloco abaixo: o preço mora no
 * banco e aparece na página do curso.
 */
export function blocoOfertaCurso(slug, { comercial = '/contratar', origem = '' } = {}) {
  const k = CURSOS[slug];
  if (!k) return '';
  const o = esc(origem);
  return '<div class="oferta-curso" style="border:2px solid #0b1730;border-radius:8px;background:#fff;color:#0b1730;padding:20px 22px;margin:28px 0">'
    + '<b style="display:block;font-size:19px;color:#0b1730;margin-bottom:6px">Aprenda a aplicar isso na sua empresa, no seu ritmo</b>'
    + `<p style="margin:0 0 6px;line-height:1.55"><a href="/ead/curso/${slug}" data-cta-produto="oferta-curso-ver-${o}" style="color:#0b1730;font-weight:700">${esc(k.ancora)}</a>. ${esc(k.resumo)}${k.destaque ? ' ' + esc(k.destaque) : ''}</p>`
    + '<p style="margin:0 0 14px;font-size:14px;color:#46577a">Online, com certificado de conclusão. Pix, cartão ou boleto, com garantia de 7 dias. A 1ª aula abre assim que você cria a conta, sem pagar nada.</p>'
    + `<a href="/ead/curso/${slug}/comecar" data-cta-produto="oferta-curso-aula-gratis-${o}" style="display:inline-block;background:#d80a0a;color:#fff;font-weight:700;padding:13px 22px;text-decoration:none;border-radius:6px">Fazer a 1ª aula grátis</a>`
    + `<p style="margin:14px 0 0;font-size:14px;color:#46577a">Prefere um consultor dentro da empresa? <a href="${esc(comercial)}" data-cta-produto="${o}" style="color:#0b1730;font-weight:700">Veja o preço da consultoria</a> (presencial, a até 300 km de Passo Fundo).</p>`
    + '</div>';
}

/**
 * Bloco "Cursos online" das páginas de serviço e de cidade (inject.js). Sem preço
 * nem carga horária: a página é estática e o preço mora no banco; quem clica vê
 * os dois na página do curso.
 */
export function blocoCursos(urlPath) {
  const slugs = cursosDaRota(urlPath);
  if (!slugs.length) return '';
  const itens = slugs.map(s => {
    const k = CURSOS[s];
    return '<li style="border:1px solid #d9e0ec;background:#fff;padding:16px 18px;list-style:none">'
      + `<a href="/ead/curso/${s}" data-cta-produto="curso-${s}" style="font-weight:700;color:#0b1730;text-decoration:underline;font-size:16px">${esc(k.ancora)}</a>`
      + `<p style="margin:6px 0 0;font-size:14px;line-height:1.55;color:#46577a">${esc(k.resumo)} Certificado de conclusão e 1ª aula grátis ao criar a conta de aluno.</p></li>`;
  }).join('');
  return '<section aria-labelledby="cursos-ead-tit" style="max-width:880px;margin:0 auto;padding:8px 16px 32px">'
    + '<h2 id="cursos-ead-tit" style="font-size:20px;margin:0 0 6px;color:#0b1730">Prefere aprender por conta própria? Cursos online</h2>'
    + '<p style="margin:0 0 14px;font-size:15px;color:#46577a">Para formar a equipe ou começar antes da consultoria, no seu ritmo.</p>'
    + `<ul style="display:grid;gap:12px;padding:0;margin:0">${itens}</ul></section>`;
}
