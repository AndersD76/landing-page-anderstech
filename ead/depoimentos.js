// ── Depoimentos de aluno certificado (13/12/2026) ───────────────────────────
// A página do curso não tinha prova nenhuma, e prova inventada é proibida
// (regra 3). O momento de maior satisfação do aluno é o certificado: depois dele,
// /ead/curso/<slug>/depoimento pede um texto curto, o nome como ele quer aparecer
// e a autorização explícita de publicação (LGPD, data gravada).
//
// Nada é publicado sozinho: o texto livre de terceiro iria para um site público
// sem ninguém ler. Ele nasce 'pendente' e só aparece na página do curso depois de
// aprovado no painel de crescimento (POST /admin/crescimento/depoimento, em
// growth/routes.js). Mesmo aprovado, sai sempre escapado, e o filtro abaixo barra
// link, e-mail e telefone (propaganda e dado pessoal de outra pessoa).

import express, { Router } from 'express';
import { injectShared } from '../inject.js';
import { esc } from './render.js';

export const LIMITE = { min: 20, max: 400, nomeMin: 2, nomeMax: 60 };
export const MAX_NA_PAGINA = 6;

const RE_URL = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|br|io|app|me|info|biz|xyz|co|link|site|online|store)\b)/i;
const RE_EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
// Telefone: 10 ou mais dígitos seguidos, aceitando espaço, ponto, hífen e
// parênteses entre eles. "ISO 9001:2015" e "desde 2004" não chegam a 10.
const temTelefone = (t) => /\d{10,}/.test(String(t).replace(/(?<=\d)[\s().-]+(?=[\d(])/g, '').replace(/[()]/g, ''));
const RE_NOME = /^[\p{L}][\p{L} .'-]*$/u;

/** Texto livre → texto limpo de uma linha só, sem caractere de controle. */
function limpar(t) {
  return String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Por que o texto não pode ser publicado, ou null. */
export function motivoBloqueio(t) {
  if (RE_EMAIL.test(t)) return 'Tire o e-mail do texto: o depoimento é público.';
  if (RE_URL.test(t)) return 'Tire o endereço de site do texto: o depoimento é público.';
  if (temTelefone(t)) return 'Tire o telefone do texto: o depoimento é público.';
  return null;
}

/**
 * Valida o que o aluno mandou. Devolve { erro } ou { texto, nome }.
 * `consentimento` só vale marcado de propósito (checkbox "sim" ou true).
 */
export function validarDepoimento({ texto, nome, consentimento } = {}) {
  const t = limpar(texto);
  const n = limpar(nome);
  if (t.length < LIMITE.min) return { erro: `Escreva pelo menos ${LIMITE.min} caracteres.` };
  if (t.length > LIMITE.max) return { erro: `Use no máximo ${LIMITE.max} caracteres.` };
  const bloqueio = motivoBloqueio(t);
  if (bloqueio) return { erro: bloqueio };
  if (n.length < LIMITE.nomeMin || n.length > LIMITE.nomeMax || !RE_NOME.test(n)) {
    return { erro: 'Informe o nome como quer que apareça (só letras, até 60 caracteres).' };
  }
  if (!(consentimento === true || consentimento === 'sim' || consentimento === 'on')) {
    return { erro: 'Marque a autorização de publicação para enviar.' };
  }
  return { texto: t, nome: n };
}

// ── Banco ────────────────────────────────────────────────────────────────────

/** Curso e certificado do aluno, ou null (sem certificado não há depoimento). */
export async function certificadoDoAluno(sql, userId, slug) {
  const r = await sql`
    SELECT c.id AS course_id, c.slug, c.titulo, cert.created_at
      FROM ead_certificates cert JOIN ead_courses c ON c.id = cert.course_id
     WHERE cert.user_id = ${userId} AND c.slug = ${slug}
     LIMIT 1`;
  return r[0] || null;
}

export async function depoimentoDoAluno(sql, userId, courseId) {
  const r = await sql`SELECT texto, nome_exibicao, status FROM ead_depoimentos WHERE user_id = ${userId} AND course_id = ${courseId}`;
  return r[0] || null;
}

/** Grava (ou substitui) e volta a pendente: texto novo precisa de nova aprovação. */
export async function gravarDepoimento(sql, { userId, courseId, texto, nome }) {
  const r = await sql`
    INSERT INTO ead_depoimentos (user_id, course_id, texto, nome_exibicao, consentimento_em)
    VALUES (${userId}, ${courseId}, ${texto}, ${nome}, NOW())
    ON CONFLICT (user_id, course_id) DO UPDATE
       SET texto = EXCLUDED.texto, nome_exibicao = EXCLUDED.nome_exibicao,
           consentimento_em = NOW(), status = 'pendente', moderado_em = NULL
    RETURNING id, status`;
  return r[0];
}

/** Retirar a autorização apaga o depoimento (LGPD, art. 8º, § 5º). */
export async function retirarDepoimento(sql, userId, courseId) {
  await sql`DELETE FROM ead_depoimentos WHERE user_id = ${userId} AND course_id = ${courseId}`;
}

/** O que a página do curso pode mostrar: matrículas ativas e depoimentos aprovados. */
export async function provaDoCurso(sql, courseId) {
  const [alunos, deps] = await Promise.all([
    sql`SELECT COUNT(DISTINCT user_id)::int AS n FROM ead_enrollments WHERE course_id = ${courseId} AND revogada_em IS NULL`,
    // O mês da legenda é o do certificado (1º emitido para o aluno no curso), não
    // o da aprovação do texto: "certificado em 06/2027" para quem se certificou
    // em 03/2027 seria informação falsa ao lado de prova social (QA, 15/12/2026).
    sql`SELECT d.texto, d.nome_exibicao,
              (SELECT MIN(c.created_at) FROM ead_certificates c
                WHERE c.user_id = d.user_id AND c.course_id = d.course_id) AS certificado_em
         FROM ead_depoimentos d
         WHERE d.course_id = ${courseId} AND d.status = 'aprovado'
         ORDER BY d.moderado_em DESC NULLS LAST, d.id DESC LIMIT ${MAX_NA_PAGINA}`,
  ]);
  return {
    alunos: alunos[0]?.n || 0,
    depoimentos: deps.map(d => ({
      texto: d.texto, nome: d.nome_exibicao,
      mes: d.certificado_em ? new Date(d.certificado_em).toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' }) : '',
    })),
  };
}

/** Para o painel: os que esperam decisão e os já publicados (para poder tirar). */
export async function depoimentosParaModerar(sql) {
  return sql`
    SELECT d.id, d.texto, d.nome_exibicao, d.status, d.criado_em, c.titulo AS curso
      FROM ead_depoimentos d JOIN ead_courses c ON c.id = d.course_id
     WHERE d.status IN ('pendente', 'aprovado')
     ORDER BY (d.status = 'pendente') DESC, d.criado_em DESC LIMIT 50`;
}

/** Aprovar ou rejeitar (rejeitar também tira do ar um já aprovado). */
export async function moderarDepoimento(sql, id, acao) {
  const status = { aprovar: 'aprovado', rejeitar: 'rejeitado' }[acao];
  const n = Number(id);
  if (!status || !Number.isInteger(n) || n < 1) return { ok: false, error: 'pedido inválido' };
  const r = await sql`UPDATE ead_depoimentos SET status = ${status}, moderado_em = NOW() WHERE id = ${n} RETURNING id`;
  return r.length ? { ok: true, status } : { ok: false, error: 'depoimento não existe' };
}

// ── Página do aluno ──────────────────────────────────────────────────────────

const STATUS_TXT = {
  pendente: 'Recebido. Ele aparece na página do curso depois de uma leitura rápida da Anders Tech.',
  aprovado: 'Publicado na página do curso.',
  rejeitado: 'Não publicado. Você pode escrever de novo.',
};

function pagina(titulo, corpo) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(titulo)} | Anders Tech</title><meta name="robots" content="noindex, nofollow">
<link rel="stylesheet" href="/styles.css"><link rel="icon" href="/assets/favicon.png" type="image/png">
<style>.dp{max-width:680px;margin:0 auto;padding:36px 16px 64px}.dp h1{font-size:clamp(1.4rem,4vw,1.9rem);color:#0b1730;margin-bottom:10px}
.dp p{line-height:1.6;color:#2d3748}.dp label{display:block;font-weight:600;margin:16px 0 6px;color:#0b1730}
.dp textarea,.dp input[type=text]{width:100%;padding:10px 12px;border:1px solid #c9d2e0;font:inherit;font-size:1rem}
.dp textarea{min-height:130px}.dp .ck{display:flex;gap:10px;align-items:flex-start;font-weight:400;margin-top:16px}
.dp .ck input{margin-top:5px;width:18px;height:18px;flex:none}.dp .erro{color:#b91c1c;font-weight:600}.dp .ok{color:#15803d;font-weight:600}
.dp button{margin-top:18px;background:#c5383c;color:#fff;border:0;padding:13px 26px;font:inherit;font-weight:700;cursor:pointer}
.dp .sec{background:none;border:1px solid #c9d2e0;color:#46577a;padding:8px 14px;font-weight:400;margin-top:10px}.dp .dica{font-size:.85rem;color:#6b7280}</style>
</head><body><div id="shared-nav"></div><main class="dp" id="main-content">${corpo}</main><div id="shared-footer"></div></body></html>`;
}

function formulario(curso, atual, erro, valores = {}) {
  const texto = valores.texto ?? atual?.texto ?? '';
  const nome = valores.nome ?? atual?.nome_exibicao ?? '';
  const acao = `/ead/curso/${esc(curso.slug)}/depoimento`;
  return pagina(`Depoimento sobre ${curso.titulo}`, `<h1>Como foi o curso ${esc(curso.titulo)}?</h1>
<p>Parabéns pelo certificado. Se quiser, conte em poucas palavras o que o curso mudou no seu trabalho. Com a sua autorização, o texto aparece na página do curso, com o nome que você escolher.</p>
${atual ? `<p class="ok">${esc(STATUS_TXT[atual.status] || '')}</p>` : ''}
${erro ? `<p class="erro" role="alert">${esc(erro)}</p>` : ''}
<form method="post" action="${acao}">
<label for="texto">Seu depoimento (${LIMITE.min} a ${LIMITE.max} caracteres)</label>
<textarea id="texto" name="texto" minlength="${LIMITE.min}" maxlength="${LIMITE.max}" required>${esc(texto)}</textarea>
<p class="dica">Sem link, e-mail ou telefone: o texto é público.</p>
<label for="nome">Nome como quer que apareça</label>
<input type="text" id="nome" name="nome" maxlength="${LIMITE.nomeMax}" required value="${esc(nome)}" placeholder="Ex.: Ana S., ou Ana Souza">
<label class="ck"><input type="checkbox" name="consentimento" value="sim" required> Autorizo a Anders Tech a publicar este texto, com o nome acima, na página do curso. Posso retirar a autorização quando quiser, nesta mesma página.</label>
<button type="submit">Enviar depoimento</button>
</form>
${atual ? `<form method="post" action="${acao}"><input type="hidden" name="acao" value="retirar"><button type="submit" class="sec">Retirar meu depoimento e a autorização</button></form>` : ''}
<p class="dica">Tratamos os dados conforme a <a href="/politica-de-privacidade">Política de Privacidade</a>.</p>`);
}

export function depoimentosRouter(sql) {
  const r = Router();
  const corpoForm = express.urlencoded({ extended: false, limit: '8kb' });
  const SLUG = /^[a-z0-9-]{2,80}$/;

  async function contexto(req, res) {
    if (!SLUG.test(req.params.slug)) { res.redirect('/ead/cursos'); return null; }
    if (!req.session?.eadUser) {
      res.redirect('/ead/login?redirect=' + encodeURIComponent(`/ead/curso/${req.params.slug}/depoimento`));
      return null;
    }
    if (!sql) { res.status(503).type('text').send('Serviço temporariamente indisponível'); return null; }
    const curso = await certificadoDoAluno(sql, req.session.eadUser.id, req.params.slug);
    if (!curso) {
      const rota = `/ead/curso/${req.params.slug}/depoimento`;
      res.status(403).type('html').send(injectShared(pagina('Depoimento', `<h1>O depoimento abre depois do certificado</h1>
<p>Conclua as aulas e passe na avaliação final deste curso: o certificado sai na hora e este espaço abre para você.</p>
<p><a href="/ead/player/${esc(req.params.slug)}">Voltar ao curso</a></p>`), rota));
      return null;
    }
    res.set('Cache-Control', 'private, no-store');
    return curso;
  }

  r.get('/ead/curso/:slug/depoimento', async (req, res) => {
    try {
      const curso = await contexto(req, res);
      if (!curso) return;
      const atual = await depoimentoDoAluno(sql, req.session.eadUser.id, curso.course_id);
      res.type('html').send(injectShared(formulario(curso, atual), req.path));
    } catch (err) {
      console.error('[depoimento] página:', err.message);
      res.redirect('/ead/meus-cursos');
    }
  });

  r.post('/ead/curso/:slug/depoimento', corpoForm, async (req, res) => {
    try {
      const curso = await contexto(req, res);
      if (!curso) return;
      const b = req.body || {};
      const userId = req.session.eadUser.id;
      if (b.acao === 'retirar') {
        await retirarDepoimento(sql, userId, curso.course_id);
        return res.type('html').send(injectShared(pagina('Depoimento retirado', `<h1>Depoimento retirado</h1>
<p class="ok">O texto e a autorização foram apagados e não aparecem mais na página do curso.</p>
<p><a href="/ead/meus-cursos">Voltar para Meus cursos</a></p>`), req.path));
      }
      const v = validarDepoimento(b);
      if (v.erro) {
        const atual = await depoimentoDoAluno(sql, userId, curso.course_id);
        return res.status(400).type('html').send(injectShared(formulario(curso, atual, v.erro, { texto: b.texto, nome: b.nome }), req.path));
      }
      await gravarDepoimento(sql, { userId, courseId: curso.course_id, texto: v.texto, nome: v.nome });
      res.type('html').send(injectShared(pagina('Depoimento recebido', `<h1>Obrigado!</h1>
<p class="ok">${esc(STATUS_TXT.pendente)}</p>
<p>Você pode mudar o texto ou retirar a autorização quando quiser, em <a href="/ead/curso/${esc(curso.slug)}/depoimento">/ead/curso/${esc(curso.slug)}/depoimento</a>.</p>
<p><a href="/ead/meus-cursos">Voltar para Meus cursos</a></p>`), req.path));
    } catch (err) {
      console.error('[depoimento] gravar:', err.message);
      res.status(500).type('text').send('Não foi possível gravar agora. Tente de novo em instantes.');
    }
  });

  return r;
}
