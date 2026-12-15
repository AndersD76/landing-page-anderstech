import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import { neon } from '@neondatabase/serverless';
import { criarResend } from '../config/email.js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync, existsSync } from 'fs';
import { injectShared } from '../inject.js';
import { eadBoasVindas, eadLinkAcesso } from '../emails.js';
import * as asaas from './asaas.js';
import { normalizaCodigo, aplicaDesconto, avaliaCupom, VALOR_MINIMO_COBRANCA } from './cupons.js';
import { receberWebhook, conferirPedidoEad, avisaMatricula } from './liberacao.js';
import { registrarConversao } from '../growth/conversoes.js';
import { registrarDoServidor } from '../telemetry.js';
import { registrarLeadDeOrigem } from '../growth/leads.js';
import { aoCheckout, aoConcluirAulaGratis, aoCadastroParaCompra } from '../growth/mensageria.js';
import { acessoAula, primeiraAula, bloquearAlemDaPrimeira, resumoDoCurso, nivelDeAcesso, destinoInterno } from './aula-gratis.js';
import { criarToken, consumirToken, emailReset, consumirTokenAcesso, ESCOPO_LINK_EAD } from '../db/senha.js';
import { origemDoCadastro, origemDoPedido } from './origem.js';
import { proximoCurso } from './proximo.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// #49: dominio por ambiente. Sem isso, so era possivel exercitar pagamento em producao.
const APP_URL = process.env.APP_URL || 'https://anderstech.net';

const sql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;
const resend = criarResend(); // recusa do Resend vira erro (config/email.js)

const router = Router();

// ═══════════════════════════════════════════════════════════════════
// Launch promotion — data parametrizada em promo.js (env EAD_PROMO_FIM)
// ═══════════════════════════════════════════════════════════════════
import { PROMO, promoAtiva } from '../promo.js';
import { renderGrade, renderDetalhe, injetar, schemaCursos, renderAulaGratis, cssDaAula, headDoCurso, TEXTO_GARANTIA, precosCursosHtml, ofertasCursos } from './render.js';
import { servicosJsonLd } from '../consultoria/preco.js';
// Preço "de" só quando foi praticado (ead/catalogo.js); depoimentos e alunos da página do curso.
import { comPrecoReal, precoAnterior } from './catalogo.js';
import { provaDoCurso, depoimentosRouter } from './depoimentos.js';
import { podeReembolsar, podeTrocar, opcoesDeTroca } from './garantia.js';
import { waLink } from '../config/empresa.js';

// ═══════════════════════════════════════════════════════════════════
// Database initialization
// ═══════════════════════════════════════════════════════════════════


// ═══════════════════════════════════════════════════════════════════
// Auth middleware
// ═══════════════════════════════════════════════════════════════════

function requireEadAuth(req, res, next) {
  if (!req.session?.eadUser) {
    if (req.path.startsWith('/ead/api/')) {
      return res.status(401).json({ error: 'Não autenticado' });
    }
    return res.redirect('/ead/login?redirect=' + encodeURIComponent(req.originalUrl));
  }
  next();
}


// Rate limiting for registration
const regAttempts = new Map();
// #40: os Maps cresciam sem limite. Varredura periodica das janelas vencidas.
setInterval(() => {
  const agora = Date.now();
  for (const [m, janela] of [[regAttempts, 60 * 60_000], [loginAttempts, 15 * 60_000], [cupomAttempts, 15 * 60_000]]) {
    for (const [k, v] of m) if (agora - v.start > janela) m.delete(k);
  }
}, 10 * 60_000).unref();
function regRateLimit(req, res, next) {
  const key = req.ip;
  const now = Date.now();
  const window = 60 * 60 * 1000;
  const max = 5;
  const entry = regAttempts.get(key);
  if (entry && now - entry.start < window) {
    if (entry.count >= max) return res.status(429).json({ error: 'Muitas tentativas. Aguarde 1 hora.' });
    entry.count++;
  } else {
    regAttempts.set(key, { start: now, count: 1 });
  }
  next();
}

const loginAttempts = new Map();
function loginRateLimit(req, res, next) {
  const key = req.ip;
  const now = Date.now();
  const window = 15 * 60 * 1000;
  const max = 10;
  const entry = loginAttempts.get(key);
  if (entry && now - entry.start < window) {
    if (entry.count >= max) return res.status(429).json({ error: 'Muitas tentativas. Aguarde 15 minutos.' });
    entry.count++;
  } else {
    loginAttempts.set(key, { start: now, count: 1 });
  }
  next();
}

// Cupom é segredo curto: sem limite, dava para testar códigos em sequência.
// Só conta quando há cupom na requisição, para não frear o checkout normal.
const cupomAttempts = new Map();
function cupomRateLimit(req, res, next) {
  if (!req.body?.cupom && !req.body?.codigo) return next();
  const key = req.ip;
  const now = Date.now();
  const entry = cupomAttempts.get(key);
  if (entry && now - entry.start < 15 * 60 * 1000) {
    if (entry.count >= 20) return res.status(429).json({ error: 'Muitas tentativas de cupom. Aguarde 15 minutos.' });
    entry.count++;
  } else {
    cupomAttempts.set(key, { start: now, count: 1 });
  }
  next();
}

// ═══════════════════════════════════════════════════════════════════
// Public: Course listing & detail
// ═══════════════════════════════════════════════════════════════════

router.get('/ead/api/promo', (req, res) => {
  if (promoAtiva()) {
    return res.json({ ativa: true, fim: PROMO.fim.toISOString(), label: PROMO.label, desc: PROMO.desc });
  }
  res.json({ ativa: false });
});

router.get('/ead/api/courses', async (req, res) => {
  if (!sql) return res.json([]);
  try {
    const courses = await sql`
      SELECT c.*,
        (SELECT COUNT(*)::int FROM ead_modules m WHERE m.course_id = c.id) AS total_modulos,
        (SELECT COUNT(*)::int FROM ead_lessons l JOIN ead_modules m ON l.module_id = m.id WHERE m.course_id = c.id) AS total_aulas
      FROM ead_courses c WHERE c.ativo = true ORDER BY c.ordem
    `;
    const promo = promoAtiva();
    let enrolledSlugs = [];
    if (req.session?.eadUser) {
      const enr = await sql`SELECT c.slug FROM ead_enrollments e JOIN ead_courses c ON c.id = e.course_id WHERE e.user_id = ${req.session.eadUser.id} AND e.revogada_em IS NULL`;
      enrolledSlugs = enr.map(r => r.slug);
    }
    const result = courses.map(c => ({ ...comPrecoReal(c), promo_gratuito: promo, enrolled: enrolledSlugs.includes(c.slug) }));
    // #62: a pagina fazia uma chamada separada a /ead/api/promo so pela data.
    res.json({ courses: result, promo: promo ? { ativa: true, fim: PROMO.fim.toISOString(), label: PROMO.label } : { ativa: false } });
  } catch (err) {
    console.error('EAD courses error:', err);
    res.status(500).json({ error: 'Erro ao buscar cursos' });
  }
});

router.get('/ead/api/courses/:slug', async (req, res) => {
  if (!sql) return res.status(404).json({ error: 'Curso não encontrado' });
  try {
    const slug = req.params.slug;
    const courses = await sql`SELECT * FROM ead_courses WHERE slug = ${slug} AND ativo = true`;
    if (!courses.length) return res.status(404).json({ error: 'Curso não encontrado' });
    const course = courses[0];

    const modules = await sql`
      SELECT m.*,
        (SELECT json_agg(json_build_object(
          'id', l.id, 'slug', l.slug, 'titulo', l.titulo, 'duracao', l.duracao, 'ordem', l.ordem,
          'entregavel_titulo', l.entregavel_titulo
        ) ORDER BY l.ordem) FROM ead_lessons l WHERE l.module_id = m.id) AS aulas
      FROM ead_modules m WHERE m.course_id = ${course.id} ORDER BY m.ordem
    `;

    let enrolled = false;
    if (req.session?.eadUser) {
      const enr = await sql`SELECT id FROM ead_enrollments WHERE user_id = ${req.session.eadUser.id} AND course_id = ${course.id} AND revogada_em IS NULL`;
      enrolled = enr.length > 0;
    }

    // Parcelas do cartão calculadas aqui (mesma regra que o checkout confere).
    res.json({ ...comPrecoReal(course), modules, enrolled, promo_gratuito: promoAtiva(), parcelas_cartao: asaas.parcelasCartaoEad(course.preco) });
  } catch (err) {
    console.error('EAD course detail error:', err);
    res.status(500).json({ error: 'Erro ao buscar curso' });
  }
});

// ═══════════════════════════════════════════════════════════════════
// Auth: Register & Login
// ═══════════════════════════════════════════════════════════════════

// ── Cadastro com 2 campos e link de acesso (13/12/2026) ─────────────────────
// O cadastro pedia nome, e-mail e senha: 0 cadastros de aluno em 90 dias, com a
// aula grátis presa à conta. Agora bastam nome (vai no certificado) e e-mail; a
// senha é opcional e a pessoa entra de novo pelo link de acesso no e-mail (token
// de uso único, 30 min, só o hash no banco: db/senha.js). Nada de confirmação de
// e-mail bloqueando: a sessão nasce no cadastro e a aula abre na hora.
// E-mail que já tem conta não recebe mais 409 ("E-mail já cadastrado", que
// revelava quem é aluno): recebe o link de acesso, e a resposta não diz se a
// conta existia. Não abre sessão: só quem tem a caixa de e-mail entra.
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

// Pedido de link: além do limite por IP, no máximo 3 links por e-mail a cada 15
// minutos, para a rota não virar canhão de e-mail contra a caixa de alguém.
const linkPorEmail = new Map();
setInterval(() => { const lim = Date.now() - 15 * 60_000; for (const [k, v] of linkPorEmail) if (v.start < lim) linkPorEmail.delete(k); }, 10 * 60_000).unref();
function linkLiberado(email) {
  const agora = Date.now();
  const e = linkPorEmail.get(email);
  if (e && agora - e.start < 15 * 60_000) {
    if (e.count >= 3) return false;
    e.count++;
    return true;
  }
  linkPorEmail.set(email, { start: agora, count: 1 });
  return true;
}

// Limite próprio por IP (10 pedidos a cada 15 min), separado do login: pedir link
// e entrar por ele não podem gastar as tentativas um do outro.
const linkAttempts = new Map();
setInterval(() => { const lim = Date.now() - 15 * 60_000; for (const [k, v] of linkAttempts) if (v.start < lim) linkAttempts.delete(k); }, 10 * 60_000).unref();
function linkRateLimit(req, res, next) {
  const agora = Date.now();
  const e = linkAttempts.get(req.ip);
  if (e && agora - e.start < 15 * 60_000) {
    if (e.count >= 10) return res.status(429).json({ error: 'Muitos pedidos de link. Aguarde 15 minutos.' });
    e.count++;
  } else linkAttempts.set(req.ip, { start: agora, count: 1 });
  next();
}

async function enviarLinkAcesso(user, destino) {
  if (!resend || !linkLiberado(user.email)) return false;
  const token = await criarToken(sql, ESCOPO_LINK_EAD, user.id);
  const link = `${APP_URL}/ead/entrar?token=${token}&redirect=${encodeURIComponent(destinoInterno(destino))}`;
  try {
    await resend.emails.send({
      from: 'Anders Tech Cursos <noreply@anderstech.net>',
      to: user.email,
      subject: 'Seu link de acesso aos Cursos Anders Tech',
      html: eadLinkAcesso({ nome: user.nome, link }),
    });
    return true;
  } catch (e) {
    console.error('[ead] link de acesso:', e.message);
    return false;
  }
}

const RESPOSTA_LINK = 'Enviamos um link de acesso para o seu e-mail. Ele vale por 30 minutos.';

router.post('/ead/api/register', regRateLimit, async (req, res) => {
  const { senha, telefone, empresa } = req.body || {};
  const nome = String(req.body?.nome || '').trim().slice(0, 120);
  const email = String(req.body?.email || '').toLowerCase().trim();
  if (!nome || !email) return res.status(400).json({ error: 'Nome e e-mail são obrigatórios' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Confira o e-mail digitado' });
  if (senha && String(senha).length < 6) return res.status(400).json({ error: 'Senha deve ter pelo menos 6 caracteres' });
  if (!sql) return res.status(500).json({ error: 'Banco de dados não configurado' });
  const destino = destinoInterno(req.body?.redirect);

  try {
    const existing = await sql`SELECT id, email, nome FROM ead_users WHERE email = ${email}`;
    if (existing.length) {
      await enviarLinkAcesso(existing[0], destino);
      return res.json({ ok: true, linkEnviado: true, message: RESPOSTA_LINK });
    }

    // Sem senha escolhida, senha_hash (NOT NULL) recebe um valor que ninguém conhece.
    const hash = await bcrypt.hash(senha ? String(senha) : crypto.randomBytes(32).toString('hex'), 10);
    const { origem, colunas: o } = origemDoCadastro(req);
    const result = await sql`
      INSERT INTO ead_users (email, senha_hash, nome, telefone, empresa, senha_definida,
                             utm_source, utm_medium, utm_campaign, referrer, landing_page, gclid,
                             atribuicao, canal, parceiro_codigo, consent_marketing)
      VALUES (${email}, ${hash}, ${nome}, ${telefone || null}, ${empresa || null}, ${!!senha},
              ${o.utm_source}, ${o.utm_medium}, ${o.utm_campaign}, ${o.referrer}, ${o.landing_page}, ${o.gclid},
              ${o.atribuicao ? JSON.stringify(o.atribuicao) : null}::jsonb, ${o.canal}, ${o.parceiro_codigo}, ${o.consent_marketing})
      ON CONFLICT (email) DO NOTHING
      RETURNING id, email, nome
    `;
    // Dois envios do mesmo formulário ao mesmo tempo: o segundo cai aqui e vira link.
    if (!result.length) return res.json({ ok: true, linkEnviado: true, message: RESPOSTA_LINK });

    const user = result[0];
    // #37: sem regenerate, o id de sessao anterior ao login seguia valido.
    await new Promise((ok, no) => req.session.regenerate(e => (e ? no(e) : ok())));
    req.session.eadUser = { id: user.id, email: user.email, nome: user.nome };

    const aula = String(req.body?.aula || '');
    const compra = String(req.body?.compra || '');
    await registrarDoServidor(sql, 'signup', {
      canal: origem.canal, utm_source: o.utm_source, landing: o.landing_page,
      modo: /^[a-z0-9-]{2,80}$/.test(compra) ? 'compra' : /^[a-z0-9-]{2,80}$/.test(aula) ? 'aula-gratis' : 'direto',
      curso: /^[a-z0-9-]{2,80}$/.test(aula) ? aula : /^[a-z0-9-]{2,80}$/.test(compra) ? compra : undefined,
      com_senha: !!senha,
    }, { email: user.email });

    if (resend) {
      try {
        await resend.emails.send({
          from: 'Anders Tech Cursos <noreply@anderstech.net>',
          to: user.email,
          subject: `${user.nome.split(' ')[0]}, bem-vindo aos Cursos Anders Tech`,
          html: eadBoasVindas({ nome: user.nome, aula: /^[a-z0-9-]{2,80}$/.test(aula) ? aula : null, semSenha: !senha }),
        });
      } catch (_) {}
    }

    // Veio do "Comprar agora": lembretes se não chegar a gerar o pedido (régua, REGUA_ATIVA).
    if (/^[a-z0-9-]{2,80}$/.test(compra)) {
      try {
        const [c] = await sql`SELECT id, slug, titulo FROM ead_courses WHERE slug = ${compra} AND ativo = TRUE`;
        if (c) await aoCadastroParaCompra(sql, { userId: user.id, courseId: c.id, slug: c.slug, produto: 'Curso ' + c.titulo, email: user.email });
      } catch (e) { console.error('[regua] cadastro para compra:', e.message); }
    }

    res.json({ ok: true, user: req.session.eadUser, redirect: destino });
  } catch (err) {
    console.error('EAD register error:', err);
    res.status(500).json({ error: 'Erro ao criar conta' });
  }
});

router.post('/ead/api/login', loginRateLimit, async (req, res) => {
  const { email, senha } = req.body;
  if (!email || !senha) return res.status(400).json({ error: 'Email e senha são obrigatórios' });
  if (!sql) return res.status(500).json({ error: 'Banco de dados não configurado' });

  try {
    const users = await sql`SELECT id, email, senha_hash, nome, ativo FROM ead_users WHERE email = ${email.toLowerCase().trim()}`;
    if (!users.length) return res.status(401).json({ error: 'Email ou senha incorretos', sugerirLink: true });
    const user = users[0];
    if (!user.ativo) return res.status(403).json({ error: 'Conta desativada.' });

    const valid = await bcrypt.compare(senha, user.senha_hash);
    if (!valid) return res.status(401).json({ error: 'Email ou senha incorretos', sugerirLink: true });

    await new Promise((ok, no) => req.session.regenerate(e => (e ? no(e) : ok())));
    req.session.eadUser = { id: user.id, email: user.email, nome: user.nome };
    res.json({ ok: true, user: req.session.eadUser });
  } catch (err) {
    console.error('EAD login error:', err);
    res.status(500).json({ error: 'Erro ao autenticar' });
  }
});

// Pedido do link de acesso: resposta idêntica com ou sem conta (sem oráculo de
// e-mail cadastrado), como o esqueci-senha.
router.post('/ead/api/link-acesso', linkRateLimit, async (req, res) => {
  const generico = { ok: true, message: 'Se houver uma conta com este e-mail, o link de acesso chega em instantes. Ele vale por 30 minutos.' };
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!sql || !EMAIL_RE.test(email)) return res.json(generico);
    const users = await sql`SELECT id, email, nome FROM ead_users WHERE email = ${email} AND ativo = TRUE`;
    if (users.length) await enviarLinkAcesso(users[0], req.body?.redirect);
    res.json(generico);
  } catch (err) {
    console.error('EAD link-acesso error:', err.message);
    res.json(generico);
  }
});

// Entrada pelo link: o GET só mostra a página com o botão; quem consome o token é
// o POST. Leitor de e-mail que abre links sozinho (antivírus, prévia) faz GET e
// gastaria o link de uso único antes da pessoa clicar.
router.post('/ead/api/entrar', loginRateLimit, async (req, res) => {
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  try {
    const userId = await consumirTokenAcesso(sql, ESCOPO_LINK_EAD, req.body?.token);
    if (!userId) return res.status(400).json({ error: 'Este link expirou ou já foi usado. Peça um novo na tela de entrada.' });
    const [user] = await sql`SELECT id, email, nome, ativo FROM ead_users WHERE id = ${userId}`;
    if (!user || !user.ativo) return res.status(403).json({ error: 'Conta desativada.' });
    await new Promise((ok, no) => req.session.regenerate(e => (e ? no(e) : ok())));
    req.session.eadUser = { id: user.id, email: user.email, nome: user.nome };
    res.json({ ok: true, redirect: destinoInterno(req.body?.redirect) });
  } catch (err) {
    console.error('EAD entrar error:', err.message);
    res.status(500).json({ error: 'Erro ao entrar. Tente de novo.' });
  }
});

router.post('/ead/api/logout', (req, res) => {
  // #45: antes so apagava a propriedade; o id de sessao seguia valido 24h.
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/ead/api/me', requireEadAuth, (req, res) => {
  res.json(req.session.eadUser);
});

// Senha opcional (13/12/2026): quem criou a conta só com nome e e-mail pode criar
// uma senha em "Meus cursos" e deixar de depender do link de acesso.
router.post('/ead/api/minha-senha', requireEadAuth, loginRateLimit, async (req, res) => {
  const senha = String(req.body?.senha || '');
  if (senha.length < 8) return res.status(400).json({ error: 'A senha precisa de pelo menos 8 caracteres' });
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  try {
    const hash = await bcrypt.hash(senha, 10);
    await sql`UPDATE ead_users SET senha_hash = ${hash}, senha_definida = TRUE WHERE id = ${req.session.eadUser.id}`;
    res.json({ ok: true });
  } catch (err) {
    console.error('EAD minha-senha error:', err.message);
    res.status(500).json({ error: 'Não foi possível salvar a senha' });
  }
});

// Primeiros passos de "Meus cursos" (13/12/2026): conta criada → 1ª aula →
// avaliação → certificado, marcados só pelo que está no banco. O próximo curso
// sai do último certificado (ead/proximo.js).
router.get('/ead/api/onboarding', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  try {
    const u = req.session.eadUser.id;
    const [p] = await sql`
      SELECT
        (SELECT senha_definida FROM ead_users WHERE id = ${u}) AS senha_definida,
        EXISTS (SELECT 1 FROM ead_progress WHERE user_id = ${u} AND completed) AS aula1,
        EXISTS (SELECT 1 FROM ead_quiz_attempts WHERE user_id = ${u}) AS quiz,
        EXISTS (SELECT 1 FROM ead_enrollments WHERE user_id = ${u} AND revogada_em IS NULL) AS matriculado,
        (SELECT c.slug FROM ead_certificates cert JOIN ead_courses c ON c.id = cert.course_id
          WHERE cert.user_id = ${u} ORDER BY cert.created_at DESC LIMIT 1) AS ultimo_certificado`;
    res.json({
      conta: true,
      aula1: !!p.aula1,
      quiz: !!p.quiz,
      certificado: !!p.ultimo_certificado,
      matriculado: !!p.matriculado,
      senha_definida: p.senha_definida !== false,
      proximo: p.ultimo_certificado ? await proximoCurso(sql, u, p.ultimo_certificado) : null,
    });
  } catch (err) {
    console.error('EAD onboarding error:', err.message);
    res.status(500).json({ error: 'Erro ao carregar' });
  }
});

// ═══════════════════════════════════════════════════════════════════
// Student: My courses, progress, player
// ═══════════════════════════════════════════════════════════════════

router.get('/ead/api/my-courses', requireEadAuth, async (req, res) => {
  if (!sql) return res.json([]);
  try {
    const userId = req.session.eadUser.id;
    const courses = await sql`
      SELECT c.*, e.created_at AS enrolled_at,
        (SELECT COUNT(*)::int FROM ead_lessons l JOIN ead_modules m ON l.module_id = m.id WHERE m.course_id = c.id) AS total_aulas,
        (SELECT COUNT(*)::int FROM ead_progress p JOIN ead_lessons l ON p.lesson_id = l.id JOIN ead_modules m ON l.module_id = m.id WHERE m.course_id = c.id AND p.user_id = ${userId} AND p.completed = true) AS aulas_completas,
        (SELECT code FROM ead_certificates cert WHERE cert.user_id = ${userId} AND cert.course_id = c.id LIMIT 1) AS certificate_code
      FROM ead_courses c
      JOIN ead_enrollments e ON e.course_id = c.id AND e.user_id = ${userId} AND e.revogada_em IS NULL
      ORDER BY e.created_at DESC
    `;
    res.json(courses);
  } catch (err) {
    console.error('EAD my-courses error:', err);
    res.status(500).json({ error: 'Erro ao buscar cursos' });
  }
});

// Cursos que o aluno ainda não comprou, com a aula grátis feita ou por fazer
// ("Meus cursos"): sem isto, quem criou a conta pela aula grátis e voltou outro
// dia via a lista vazia e não achava a aula.
router.get('/ead/api/aulas-gratis', requireEadAuth, async (req, res) => {
  if (!sql) return res.json([]);
  try {
    const userId = req.session.eadUser.id;
    const cursos = await sql`
      SELECT c.slug, c.titulo, c.carga_horaria, c.preco, c.preco_original,
        (SELECT COUNT(*)::int FROM ead_lessons l JOIN ead_modules m ON l.module_id = m.id WHERE m.course_id = c.id) AS total_aulas,
        COALESCE((SELECT p.completed FROM ead_progress p WHERE p.user_id = ${userId} AND p.lesson_id = (
          SELECT l2.id FROM ead_lessons l2 JOIN ead_modules m2 ON m2.id = l2.module_id
           WHERE m2.course_id = c.id ORDER BY m2.ordem, m2.id, l2.ordem, l2.id LIMIT 1)), false) AS aula1_concluida
      FROM ead_courses c
      WHERE c.ativo = true
        AND NOT EXISTS (SELECT 1 FROM ead_enrollments e WHERE e.user_id = ${userId} AND e.course_id = c.id AND e.revogada_em IS NULL)
      ORDER BY c.ordem
    `;
    res.json(cursos.filter(c => c.total_aulas > 0).map(comPrecoReal));
  } catch (err) {
    console.error('EAD aulas-gratis error:', err.message);
    res.status(500).json({ error: 'Erro ao buscar cursos' });
  }
});

router.get('/ead/api/player/:courseSlug', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(404).json({ error: 'Curso não encontrado' });
  try {
    const userId = req.session.eadUser.id;
    const slug = req.params.courseSlug;

    const courses = await sql`SELECT * FROM ead_courses WHERE slug = ${slug}`;
    if (!courses.length) return res.status(404).json({ error: 'Curso não encontrado' });
    const course = courses[0];

    const enrolled = await sql`SELECT id FROM ead_enrollments WHERE user_id = ${userId} AND course_id = ${course.id} AND revogada_em IS NULL`;
    // Sem matrícula, curso ativo abre só a 1ª aula (ead/aula-gratis.js).
    const acesso = nivelDeAcesso({ matriculado: enrolled.length > 0, ehPrimeira: true, cursoAtivo: course.ativo });
    if (!acesso) return res.status(403).json({ error: 'Você não está matriculado neste curso' });

    // Ordem com desempate por id: a mesma de acessoAula, que decide qual é a 1ª aula.
    const modules = await sql`
      SELECT m.*,
        (SELECT json_agg(json_build_object(
          'id', l.id, 'slug', l.slug, 'titulo', l.titulo, 'duracao', l.duracao, 'ordem', l.ordem,
          'entregavel_titulo', l.entregavel_titulo,
          'completed', COALESCE((SELECT p.completed FROM ead_progress p WHERE p.user_id = ${userId} AND p.lesson_id = l.id), false)
        ) ORDER BY l.ordem, l.id) FROM ead_lessons l WHERE l.module_id = m.id) AS aulas
      FROM ead_modules m WHERE m.course_id = ${course.id} ORDER BY m.ordem, m.id
    `;

    if (acesso === 'aula-gratis') {
      // Títulos e durações das aulas bloqueadas já são públicos (ementa da página
      // do curso); conteúdo, só pela rota da aula, que confere o acesso de novo.
      const modulos = bloquearAlemDaPrimeira(modules);
      return res.json({
        course: comPrecoReal(course), modules: modulos, acesso,
        oferta: { ...resumoDoCurso(modulos), preco: course.preco, preco_original: precoAnterior(course),
          carga_horaria: course.carga_horaria, garantia: TEXTO_GARANTIA,
          // Maior parcelamento sem juros (mesma regra do checkout, ead/asaas.js).
          parcelas_max: asaas.parcelasCartaoEad(course.preco).at(-1) || null },
      });
    }
    res.json({ course: comPrecoReal(course), modules, acesso });
  } catch (err) {
    console.error('EAD player error:', err);
    res.status(500).json({ error: 'Erro ao carregar curso' });
  }
});

router.get('/ead/api/lesson/:lessonId', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(404).json({ error: 'Aula não encontrada' });
  try {
    const userId = req.session.eadUser.id;
    const lessonId = parseInt(req.params.lessonId, 10);

    // Matrícula abre todas; sem ela, só a 1ª aula de curso ativo (ead/aula-gratis.js).
    const acesso = await acessoAula(sql, userId, lessonId);
    if (!acesso.existe) return res.status(404).json({ error: 'Aula não encontrada' });
    if (!acesso.nivel) return res.status(403).json({ error: 'Você não está matriculado neste curso' });

    const lessons = await sql`
      SELECT l.*, m.course_id, m.titulo AS module_titulo
      FROM ead_lessons l JOIN ead_modules m ON l.module_id = m.id
      WHERE l.id = ${lessonId}
    `;
    if (!lessons.length) return res.status(404).json({ error: 'Aula não encontrada' });
    const lesson = lessons[0];

    const progress = await sql`SELECT completed FROM ead_progress WHERE user_id = ${userId} AND lesson_id = ${lessonId}`;

    const nav = await sql`
      SELECT l.id, l.titulo, l.ordem, m.ordem AS module_ordem
      FROM ead_lessons l JOIN ead_modules m ON l.module_id = m.id
      WHERE m.course_id = ${lesson.course_id}
      ORDER BY m.ordem, m.id, l.ordem, l.id
    `;
    const idx = nav.findIndex(n => n.id === lessonId);
    const gratis = acesso.nivel === 'aula-gratis';
    const prev = idx > 0 ? nav[idx - 1] : null;
    // Na aula grátis não há "próxima aula": o player mostra a oferta do curso.
    const next = !gratis && idx < nav.length - 1 ? nav[idx + 1] : null;

    res.json({
      ...lesson,
      completed: progress[0]?.completed || false,
      aula_gratis: gratis,
      prev: prev ? { id: prev.id, titulo: prev.titulo } : null,
      next: next ? { id: next.id, titulo: next.titulo } : null,
    });
  } catch (err) {
    console.error('EAD lesson error:', err);
    res.status(500).json({ error: 'Erro ao carregar aula' });
  }
});

router.post('/ead/api/lesson/:lessonId/complete', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(500).json({ error: 'DB não configurado' });
  try {
    const userId = req.session.eadUser.id;
    const lessonId = parseInt(req.params.lessonId, 10);

    // #36: era a unica rota da familia sem checagem de matricula. Mesmo padrao
    // de GET /ead/api/lesson/:lessonId e /ead/api/template/:lessonId.
    const acesso = await acessoAula(sql, userId, lessonId);
    if (!acesso.existe) return res.status(404).json({ error: 'Aula não encontrada' });
    if (!acesso.nivel) return res.status(403).json({ error: 'Você não está matriculado neste curso' });

    // activation (telemetria): a 1ª aula concluída pelo aluno, em qualquer curso.
    const [antes] = await sql`SELECT EXISTS (SELECT 1 FROM ead_progress WHERE user_id = ${userId} AND completed_at IS NOT NULL) AS ja`;
    await sql`
      INSERT INTO ead_progress (user_id, lesson_id, completed, completed_at)
      VALUES (${userId}, ${lessonId}, true, NOW())
      ON CONFLICT (user_id, lesson_id) DO UPDATE SET completed = true, completed_at = COALESCE(ead_progress.completed_at, NOW())
    `;
    // A data da 1ª conclusão fica: é o "usou" do Prospecta (menor completed_at do
    // aluno), e reconcluir a mesma aula empurrava essa data para frente.
    // Concluiu a aula grátis sem ter comprado: e-mail com o curso completo em 24 h
    // (growth/mensageria.js). Um por pessoa e curso; a compra antes disso cancela.
    if (!antes.ja) {
      await registrarDoServidor(sql, 'activation', { curso: acesso.slug, modo: acesso.nivel }, { email: req.session.eadUser.email });
    }
    if (acesso.nivel === 'aula-gratis') {
      await aoConcluirAulaGratis(sql, { userId, courseId: acesso.courseId, email: req.session.eadUser.email })
        .catch(e => console.error('[aula-gratis] agendar e-mail:', e.message));
    }
    res.json({ ok: true, aula_gratis: acesso.nivel === 'aula-gratis' });
  } catch (err) {
    console.error('EAD complete error:', err);
    res.status(500).json({ error: 'Erro ao salvar progresso' });
  }
});

// paywall_view: a oferta do curso completo apareceu no player (fim da aula grátis,
// aula bloqueada ou curso sem aula livre). Quem está logado no EAD fica fora da
// telemetria do navegador (regra 7), então o player avisa o servidor, que grava
// uma vez por sessão e curso, e só para quem ainda não comprou.
const MOMENTOS_OFERTA = new Set(['fim-aula', 'aula-bloqueada', 'sem-aula-livre']);
router.post('/ead/api/player/:courseSlug/oferta-vista', requireEadAuth, async (req, res) => {
  if (!sql || !/^[a-z0-9-]{2,80}$/.test(req.params.courseSlug)) return res.status(204).end();
  try {
    const slug = req.params.courseSlug;
    const vistas = req.session.ofertasVistas || {};
    if (vistas[slug]) return res.status(204).end();
    const [c] = await sql`
      SELECT c.id, c.preco,
        EXISTS (SELECT 1 FROM ead_enrollments e WHERE e.user_id = ${req.session.eadUser.id} AND e.course_id = c.id AND e.revogada_em IS NULL) AS matriculado
        FROM ead_courses c WHERE c.slug = ${slug} AND c.ativo = TRUE`;
    if (!c || c.matriculado) return res.status(204).end();
    req.session.ofertasVistas = { ...vistas, [slug]: 1 };
    const momento = MOMENTOS_OFERTA.has(req.body?.momento) ? req.body.momento : 'fim-aula';
    await registrarDoServidor(sql, 'paywall_view', { curso: slug, momento, preco: Number(c.preco) }, { email: req.session.eadUser.email });
    res.status(204).end();
  } catch (err) {
    console.error('EAD oferta-vista error:', err.message);
    res.status(204).end();
  }
});

// ═══════════════════════════════════════════════════════════════════
// Quizzes
// ═══════════════════════════════════════════════════════════════════

router.get('/ead/api/quiz/:courseSlug', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(404).json({ error: 'Quiz não encontrado' });
  try {
    const userId = req.session.eadUser.id;
    const slug = req.params.courseSlug;
    const isFinal = req.query.final === '1';
    const moduleId = req.query.module ? parseInt(req.query.module, 10) : null;

    const courses = await sql`SELECT id, titulo FROM ead_courses WHERE slug = ${slug}`;
    if (!courses.length) return res.status(404).json({ error: 'Curso não encontrado' });
    const course = courses[0];

    const enrolled = await sql`SELECT id FROM ead_enrollments WHERE user_id = ${userId} AND course_id = ${course.id} AND revogada_em IS NULL`;
    if (!enrolled.length) return res.status(403).json({ error: 'Não matriculado' });

    let questions;
    if (isFinal) {
      questions = await sql`SELECT id, pergunta, alternativas FROM ead_quiz_questions WHERE course_id = ${course.id} AND is_final = true ORDER BY id`;
    } else if (moduleId) {
      questions = await sql`SELECT id, pergunta, alternativas FROM ead_quiz_questions WHERE module_id = ${moduleId} AND is_final = false ORDER BY id`;
    } else {
      return res.status(400).json({ error: 'Especifique module ou final' });
    }

    res.json({ course: course.titulo, questions });
  } catch (err) {
    console.error('EAD quiz error:', err);
    res.status(500).json({ error: 'Erro ao carregar quiz' });
  }
});

router.post('/ead/api/quiz/:courseSlug/submit', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(500).json({ error: 'DB não configurado' });
  try {
    const userId = req.session.eadUser.id;
    const slug = req.params.courseSlug;
    const { answers, isFinal, moduleId } = req.body;

    const courses = await sql`SELECT id FROM ead_courses WHERE slug = ${slug}`;
    if (!courses.length) return res.status(404).json({ error: 'Curso não encontrado' });
    const courseId = courses[0].id;

    // C4: checagem de matricula antes de processar quiz
    const enrolled = await sql`SELECT id FROM ead_enrollments WHERE user_id = ${userId} AND course_id = ${courseId} AND revogada_em IS NULL`;
    if (!enrolled.length) return res.status(403).json({ error: 'Você não está matriculado neste curso' });

    let questions;
    if (isFinal) {
      questions = await sql`SELECT id, resposta_correta, explicacao FROM ead_quiz_questions WHERE course_id = ${courseId} AND is_final = true ORDER BY id`;
    } else {
      const mod = await sql`SELECT id FROM ead_modules WHERE id = ${moduleId} AND course_id = ${courseId}`;
      if (!mod.length) return res.status(400).json({ error: 'Módulo não pertence a este curso' });
      questions = await sql`SELECT id, resposta_correta, explicacao FROM ead_quiz_questions WHERE module_id = ${moduleId} AND is_final = false ORDER BY id`;
    }

    // #32: sem isso, corpo sem `answers` derrubava a rota com 500.
    if (!answers || typeof answers !== 'object') {
      return res.status(400).json({ error: 'Respostas não enviadas' });
    }

    let correct = 0;
    const parciais = questions.map(q => ({
      questionId: q.id,
      correct: answers[String(q.id)] === q.resposta_correta,
      correctAnswer: q.resposta_correta,
      explicacao: q.explicacao,
    }));
    correct = parciais.filter(r => r.correct).length;

    const score = questions.length > 0 ? (correct / questions.length) * 100 : 0;
    const passed = score >= 70;

    // #8: o gabarito foi removido para não permitir farm por tentativa, mas o
    // player continuou lendo `correctAnswer` e nenhuma alternativa era destacada.
    // Revela só a quem já passou — mantém o valor pedagógico sem abrir o farm.
    const results = parciais.map(r => passed
      ? r
      : { questionId: r.questionId, correct: r.correct, explicacao: r.explicacao });

    await sql`
      INSERT INTO ead_quiz_attempts (user_id, course_id, module_id, is_final, score, total_questions, correct_answers, passed)
      VALUES (${userId}, ${courseId}, ${moduleId || null}, ${!!isFinal}, ${score}, ${questions.length}, ${correct}, ${passed})
    `;

    let certificateCode = null;
    if (isFinal && passed) {
      const existing = await sql`SELECT code FROM ead_certificates WHERE user_id = ${userId} AND course_id = ${courseId}`;
      if (existing.length) {
        certificateCode = existing[0].code;
      } else {
        // #46: 4 bytes davam 2^32. 12 bytes tiram a enumeracao do horizonte.
        certificateCode = 'AT-' + crypto.randomBytes(12).toString('hex').toUpperCase();
        await sql`INSERT INTO ead_certificates (user_id, course_id, code) VALUES (${userId}, ${courseId}, ${certificateCode})`;
      }
    }

    // Upsell (ead/proximo.js): quem passou na prova final vê o próximo curso da trilha.
    const proximo = isFinal && passed ? await proximoCurso(sql, userId, slug) : null;
    res.json({ score, total: questions.length, correct, passed, results, certificateCode, proximo });
  } catch (err) {
    console.error('EAD quiz submit error:', err);
    res.status(500).json({ error: 'Erro ao processar quiz' });
  }
});

// ═══════════════════════════════════════════════════════════════════
// Template PDF download
// ═══════════════════════════════════════════════════════════════════

router.get('/ead/api/template/:lessonId', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(500).json({ error: 'DB não configurado' });
  try {
    const userId = req.session.eadUser.id;
    const lessonId = parseInt(req.params.lessonId);

    // C5: checagem de matricula (mesmo padrao de GET /ead/api/lesson/:lessonId).
    // O modelo da aula grátis vem junto com ela.
    const acesso = await acessoAula(sql, userId, lessonId);
    if (!acesso.existe) return res.status(404).json({ error: 'Aula não encontrada' });
    if (!acesso.nivel) return res.status(403).json({ error: 'Você não está matriculado neste curso' });

    const rows = await sql`
      SELECT l.titulo AS lesson_titulo, l.conteudo,
             m.titulo AS module_titulo, c.titulo AS course_titulo
      FROM ead_lessons l
      JOIN ead_modules m ON m.id = l.module_id
      JOIN ead_courses c ON c.id = m.course_id
      WHERE l.id = ${lessonId}
    `;
    if (!rows.length) return res.status(404).json({ error: 'Aula não encontrada' });
    const row = rows[0];

    const templateTitle = String(req.query.t || 'Template').substring(0, 120);
    const cleanTitle = templateTitle
      .replace(/^(download|baixar)[:\s]+/i, '')
      .replace(/^template:\s*/i, '')
      .trim() || 'Template';

    const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true });
    const safeFilename = cleanTitle.normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9 -]/g, '').replace(/\s+/g, '-').substring(0, 60) || 'template';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="template-${safeFilename}.pdf"`);
    doc.pipe(res);

    desenharTemplate(doc, cleanTitle, row);

    doc.end();
  } catch (err) {
    console.error('EAD template error:', err);
    res.status(500).json({ error: 'Erro ao gerar template' });
  }
});

// Template de aula em PDF. Revisão do PR #4 (19/11/2026) achou dois defeitos
// antigos: sem bufferPages no documento, switchToPage(0) estourava quando o
// conteúdo passava de uma página e o aluno recebia o PDF cortado; e o rodapé
// em height - 35 caía dentro da margem de 50, então o pdfkit abria uma página
// só para ele (todo template saía com uma 2ª página vazia de rodapé).
export function desenharTemplate(doc, cleanTitle, row) {
  const NAVY = '#0b1730';
  const RED = '#c5383c';
  const GRAY = '#666666';
  const LIGHT = '#f4f5f7';
  const pw = doc.page.width - 100;

  doc.rect(0, 0, doc.page.width, 80).fill(NAVY);
  doc.fontSize(16).font('Helvetica-Bold').fillColor('#ffffff').text('ANDERS TECH', 50, 25);
  // pdfkit ignora rgba() (só hex e nome de cor). #b9c8e4 é o texto
  // secundário sobre navy da identidade (CLAUDE.md §5).
  doc.fontSize(9).font('Helvetica').fillColor('#b9c8e4').text('Gestão com Tecnologia', 50, 45);
  doc.fillColor(RED).rect(50, 65, 60, 3).fill(RED);

  doc.moveDown(4);
  doc.fontSize(18).font('Helvetica-Bold').fillColor(NAVY).text(cleanTitle, 50, 100, { width: pw });
  doc.moveDown(0.5);
  doc.fontSize(10).font('Helvetica').fillColor(GRAY).text(`Curso: ${row.course_titulo}  |  Módulo: ${row.module_titulo}  |  Aula: ${row.lesson_titulo}`, 50, doc.y, { width: pw });
  doc.moveDown(0.3);
  doc.moveTo(50, doc.y).lineTo(50 + pw, doc.y).lineWidth(0.5).stroke('#e5e7eb');
  doc.moveDown(1);

  // matching sem acentos: titulos vem acentuados do conteudo ("Comparação", "Padronização")
  const t = cleanTitle.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const startY = doc.y;

  if (t.includes('checklist') || t.includes('check-list')) {
    const items = extractListItems(row.conteudo, cleanTitle);
    doc.fontSize(11).font('Helvetica').fillColor('#333');
    items.forEach((item, i) => {
      if (doc.y > 720) { doc.addPage(); }
      const y = doc.y;
      doc.rect(50, y, 14, 14).lineWidth(1).stroke(NAVY);
      doc.text(item, 72, y + 1, { width: pw - 22 });
      doc.moveDown(0.6);
    });
  } else if (t.includes('tabela comparativa') || t.includes('comparativo') || t.includes('comparacao')) {
    const cols = ['Aspecto', 'Antes / Versao anterior', 'Depois / Versao atual', 'Impacto'];
    drawTable(doc, cols, 8, pw, NAVY);
  } else if (t.includes('matriz') || t.includes('planilha')) {
    const cols = detectColumns(cleanTitle);
    drawTable(doc, cols, 10, pw, NAVY);
  } else if (t.includes('mapa') || t.includes('quadro')) {
    const items = extractListItems(row.conteudo, cleanTitle);
    doc.fontSize(11).font('Helvetica').fillColor('#333');
    items.forEach((item, i) => {
      if (doc.y > 720) { doc.addPage(); }
      doc.font('Helvetica-Bold').fillColor(NAVY).text(`${i + 1}. ${item}`, 50, doc.y, { width: pw });
      doc.moveDown(0.2);
      doc.font('Helvetica').fillColor(GRAY).text('Observações: ________________________________________________________', 66, doc.y, { width: pw - 16 });
      doc.moveDown(0.8);
    });
  } else if (t.includes('modelo') || t.includes('template') || t.includes('ficha')) {
    const fields = detectFields(cleanTitle);
    doc.fontSize(11).font('Helvetica');
    fields.forEach(f => {
      if (doc.y > 700) { doc.addPage(); }
      doc.font('Helvetica-Bold').fillColor(NAVY).text(f, 50, doc.y, { width: pw });
      doc.moveDown(0.3);
      doc.moveTo(50, doc.y).lineTo(50 + pw, doc.y).lineWidth(0.3).stroke('#ccc');
      doc.moveDown(0.2);
      doc.moveTo(50, doc.y).lineTo(50 + pw, doc.y).lineWidth(0.3).stroke('#ccc');
      doc.moveDown(0.8);
    });
  } else {
    const cols = detectColumns(cleanTitle);
    drawTable(doc, cols, 10, pw, NAVY);
  }

  // Rodapé na margem inferior: zera a margem durante a escrita para o pdfkit
  // não abrir página nova, e devolve depois.
  const pageCount = doc.bufferedPageRange().count;
  for (let i = 0; i < pageCount; i++) {
    doc.switchToPage(i);
    const margemInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.fontSize(8).fillColor('#999').text(
      `Anders Tech  ·  ${cleanTitle}  ·  Página ${i + 1}/${pageCount}`,
      50, doc.page.height - 35, { width: pw, align: 'center', lineBreak: false }
    );
    doc.page.margins.bottom = margemInferior;
  }
}
function extractListItems(conteudo, title) {
  if (!conteudo) return defaultItems();
  const items = [];
  const liMatches = conteudo.match(/<li[^>]*>([\s\S]*?)<\/li>/gi) || [];
  liMatches.forEach(li => {
    const text = li.replace(/<[^>]+>/g, '').trim();
    if (text.length > 5 && text.length < 200) items.push(text);
  });
  const strongMatches = conteudo.match(/<strong>([\s\S]*?)<\/strong>/gi) || [];
  strongMatches.forEach(s => {
    const text = s.replace(/<[^>]+>/g, '').trim();
    if (text.length > 3 && text.length < 120 && !text.toLowerCase().includes('exemplo') && !text.toLowerCase().includes('importante')) {
      if (!items.includes(text)) items.push(text);
    }
  });
  if (items.length < 5) return defaultItems().concat(items).slice(0, 15);
  return items.slice(0, 20);
}

function defaultItems() {
  return [
    'Item 1: _______________________________________',
    'Item 2: _______________________________________',
    'Item 3: _______________________________________',
    'Item 4: _______________________________________',
    'Item 5: _______________________________________',
    'Item 6: _______________________________________',
    'Item 7: _______________________________________',
    'Item 8: _______________________________________',
  ];
}

function normalizeTitle(title) {
  return title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function detectColumns(title) {
  const t = normalizeTitle(title);
  if (t.includes('risco')) return ['Risco / Oportunidade', 'Probabilidade', 'Impacto', 'Ação preventiva', 'Responsável', 'Prazo'];
  if (t.includes('objetivo') || t.includes('5w2h')) return ['Objetivo', 'O que', 'Por que', 'Quem', 'Quando', 'Como', 'Indicador'];
  if (t.includes('processo')) return ['Processo', 'Entrada', 'Atividades', 'Saída', 'Indicador', 'Responsável'];
  if (t.includes('parte') && t.includes('interessada')) return ['Parte interessada', 'Tipo', 'Requisitos', 'Prioridade', 'Ação'];
  if (t.includes('contexto') || t.includes('swot')) return ['Fator', 'Interno/Externo', 'Descrição', 'Impacto no SGQ', 'Ação'];
  if (t.includes('auditoria') || t.includes('audit')) return ['Requisito', 'Evidência esperada', 'Conformidade', 'Observação'];
  if (t.includes('competencia') || t.includes('treinamento')) return ['Cargo/Função', 'Competência necessária', 'Atual', 'Gap', 'Ação'];
  if (t.includes('indicador')) return ['Indicador', 'Fórmula', 'Meta', 'Frequência', 'Responsável', 'Resultado'];
  if (t.includes('acao') || t.includes('corretiva') || t.includes('nao conformidade')) return ['NC #', 'Descrição', 'Causa raiz', 'Ação corretiva', 'Responsável', 'Prazo', 'Status'];
  if (t.includes('fornecedor')) return ['Fornecedor', 'Material/Serviço', 'Critério', 'Avaliação', 'Status'];
  if (t.includes('documento') || t.includes('registro')) return ['Documento', 'Código', 'Versão', 'Responsável', 'Local', 'Retenção'];
  if (t.includes('clausula') || t.includes('pdca')) return ['Cláusula', 'Requisito-chave', 'Fase PDCA', 'Aplicação na empresa'];
  if (t.includes('politica')) return ['Componente', 'Descrição', 'Alinhamento estratégico', 'Responsável'];
  if (t.includes('5s') || t.includes('senso')) return ['Senso', 'Ação', 'Local', 'Responsável', 'Prazo', 'Status'];
  if (t.includes('desperdicio') || t.includes('muda')) return ['Desperdício', 'Descrição', 'Onde ocorre', 'Impacto', 'Ação'];
  return ['Item', 'Descrição', 'Responsável', 'Prazo', 'Status'];
}

function detectFields(title) {
  const t = normalizeTitle(title);
  if (t.includes('politica')) return ['Empresa:', 'Missão:', 'Visão:', 'Política da Qualidade:', 'Objetivos:', 'Aprovação:', 'Data:'];
  if (t.includes('contexto') || t.includes('swot')) return ['Empresa:', 'Forças (Strengths):', 'Fraquezas (Weaknesses):', 'Oportunidades (Opportunities):', 'Ameaças (Threats):', 'Fatores internos relevantes:', 'Fatores externos relevantes:', 'Implicações para o SGQ:'];
  if (t.includes('processo') || t.includes('ficha')) return ['Nome do processo:', 'Responsável (dono):', 'Objetivo:', 'Entradas:', 'Saídas:', 'Recursos necessários:', 'Indicadores:', 'Riscos associados:', 'Interação com outros processos:'];
  if (t.includes('auditoria') || t.includes('audit')) return ['Auditoria #:', 'Data:', 'Auditor líder:', 'Equipe:', 'Escopo:', 'Critério:', 'Resumo das constatações:', 'Não conformidades:', 'Oportunidades de melhoria:', 'Conclusão:'];
  return ['Empresa:', 'Responsável:', 'Data:', 'Objetivo:', 'Descrição:', 'Observações:', 'Aprovação:'];
}

function drawTable(doc, cols, numRows, pageWidth, headerColor) {
  const colWidth = Math.floor(pageWidth / cols.length);
  const startX = 50;
  let y = doc.y;

  doc.fontSize(9).font('Helvetica-Bold').fillColor('#ffffff');
  cols.forEach((col, i) => {
    doc.rect(startX + i * colWidth, y, colWidth, 22).fill(headerColor);
    doc.fillColor('#ffffff').text(col, startX + i * colWidth + 4, y + 6, { width: colWidth - 8 });
  });
  doc.fillColor('#333');
  y += 22;

  doc.font('Helvetica').fontSize(9);
  for (let r = 0; r < numRows; r++) {
    if (y > 720) { doc.addPage(); y = 50; }
    const bg = r % 2 === 0 ? '#ffffff' : '#f8fafc';
    cols.forEach((_, i) => {
      doc.rect(startX + i * colWidth, y, colWidth, 28).fill(bg).stroke('#e5e7eb');
    });
    y += 28;
  }
  doc.y = y + 10;
}

// ═══════════════════════════════════════════════════════════════════
// Certificate PDF
// ═══════════════════════════════════════════════════════════════════

// #46: endpoint publico que devolve nome de pessoa. Limitador brando torna a
// sondagem cara sem atrapalhar quem so quer conferir um certificado.
const certAttempts = new Map();
setInterval(() => {
  const agora = Date.now();
  for (const [k, v] of certAttempts) if (agora - v.start > 60_000) certAttempts.delete(k);
}, 5 * 60_000).unref();

function certRateLimit(req, res, next) {
  const k = req.ip;
  const agora = Date.now();
  const e = certAttempts.get(k);
  if (e && agora - e.start < 60_000) {
    if (e.count >= 20) return res.status(429).json({ error: 'Muitas consultas. Aguarde um minuto.' });
    e.count++;
  } else certAttempts.set(k, { start: agora, count: 1 });
  next();
}

router.get('/ead/api/certificate/:code', certRateLimit, async (req, res) => {
  if (!sql) return res.status(500).json({ error: 'DB não configurado' });
  try {
    const code = req.params.code;
    const certs = await sql`
      SELECT cert.*, u.nome AS aluno_nome, c.titulo AS curso_titulo, c.carga_horaria
      FROM ead_certificates cert
      JOIN ead_users u ON u.id = cert.user_id
      JOIN ead_courses c ON c.id = cert.course_id
      WHERE cert.code = ${code}
    `;
    if (!certs.length) return res.status(404).json({ error: 'Certificado não encontrado' });
    const cert = certs[0];

    if (req.query.format === 'json') {
      return res.json({ nome: cert.aluno_nome, curso: cert.curso_titulo, carga: cert.carga_horaria, code: cert.code, data: cert.created_at });
    }

    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 50 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="certificado-${code}.pdf"`);
    doc.pipe(res);

    doc.rect(20, 20, doc.page.width - 40, doc.page.height - 40).lineWidth(2).stroke('#0b1730');
    doc.rect(25, 25, doc.page.width - 50, doc.page.height - 50).lineWidth(0.5).stroke('#c5383c');

    doc.moveDown(2);
    doc.fontSize(14).font('Helvetica').fillColor('#0b1730').text('ANDERS TECH', { align: 'center' });
    doc.fontSize(10).fillColor('#666').text('Gestão com Tecnologia · Qualidade & Conformidade', { align: 'center' });
    doc.moveDown(2);

    doc.fontSize(28).font('Helvetica-Bold').fillColor('#0b1730').text('CERTIFICADO DE CONCLUSÃO', { align: 'center' });
    doc.moveDown(1.5);

    doc.fontSize(12).font('Helvetica').fillColor('#333').text('Certificamos que', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(22).font('Helvetica-Bold').fillColor('#0b1730').text(cert.aluno_nome, { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(12).font('Helvetica').fillColor('#333').text('concluiu com aproveitamento o curso', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(18).font('Helvetica-Bold').fillColor('#c5383c').text(cert.curso_titulo, { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(12).font('Helvetica').fillColor('#333').text(`com carga horária de ${cert.carga_horaria}`, { align: 'center' });
    doc.moveDown(2);

    const dataFormatada = new Date(cert.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    doc.fontSize(11).fillColor('#333').text(`Passo Fundo, ${dataFormatada}`, { align: 'center' });
    doc.moveDown(2);

    doc.moveTo(200, doc.y).lineTo(400, doc.y).stroke('#333');
    doc.moveDown(0.3);
    doc.fontSize(10).text('Daniel Anders', { align: 'center' });
    doc.fontSize(9).fillColor('#666').text('Anders Tech · Consultor de Qualidade', { align: 'center' });

    doc.moveDown(1.5);
    doc.fontSize(8).fillColor('#999').text(`Código de verificação: ${cert.code}`, { align: 'center' });
    doc.text('Verifique em: ' + APP_URL.replace(/^https?:\/\//, '') + '/ead/certificado/' + cert.code, { align: 'center' });

    doc.end();
  } catch (err) {
    console.error('EAD certificate error:', err);
    res.status(500).json({ error: 'Erro ao gerar certificado' });
  }
});

// ═══════════════════════════════════════════════════════════════════
// Checkout / Pagamento (Asaas) e cupons de desconto
// ═══════════════════════════════════════════════════════════════════

// Carrega e avalia o cupom para este aluno e este curso. Sem código, devolve o
// preço cheio. O valor cobrado é SEMPRE calculado aqui, a partir do banco —
// nunca do que o navegador mostrou na prévia.
async function resolveCupom(codigoBruto, course, userId) {
  const codigo = normalizaCodigo(codigoBruto);
  if (!codigo) return { cupom: null, valores: aplicaDesconto(course.preco, 0) };

  const [cupons, users] = await Promise.all([
    sql`SELECT * FROM ead_coupons WHERE codigo = ${codigo}`,
    sql`SELECT email FROM ead_users WHERE id = ${userId}`,
  ]);
  const cupom = cupons[0];
  let jaUsou = false;
  if (cupom) {
    const usados = await sql`
      SELECT 1 FROM ead_orders
      WHERE user_id = ${userId} AND cupom_id = ${cupom.id} AND status = 'aprovado' LIMIT 1
    `;
    jaUsou = usados.length > 0;
  }

  const r = avaliaCupom(cupom, { courseId: course.id, email: users[0]?.email, jaUsou });
  if (!r.ok) return { erro: r.erro };

  const valores = aplicaDesconto(course.preco, cupom.percentual);
  if (valores.valor_final > 0 && valores.valor_final < VALOR_MINIMO_COBRANCA) {
    return { erro: `O valor com desconto fica abaixo do mínimo de cobrança (R$ ${VALOR_MINIMO_COBRANCA},00).` };
  }
  return { cupom, valores };
}

// Prévia do desconto para a tela de checkout.
router.post('/ead/api/cupom', requireEadAuth, cupomRateLimit, async (req, res) => {
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  try {
    const { courseSlug, codigo } = req.body || {};
    if (!normalizaCodigo(codigo)) return res.status(400).json({ error: 'Informe o código do cupom.' });

    const courses = await sql`SELECT id, preco FROM ead_courses WHERE slug = ${courseSlug} AND ativo = true`;
    if (!courses.length) return res.status(404).json({ error: 'Curso não encontrado' });

    const r = await resolveCupom(codigo, courses[0], req.session.eadUser.id);
    if (r.erro) return res.status(400).json({ error: r.erro });
    res.json({ ok: true, codigo: r.cupom.codigo, percentual: r.cupom.percentual, ...r.valores, parcelas_cartao: asaas.parcelasCartaoEad(r.valores.valor_final) });
  } catch (err) {
    console.error('EAD cupom error:', err.message);
    res.status(500).json({ error: 'Não foi possível validar o cupom. Tente novamente.' });
  }
});

router.post('/ead/api/checkout', requireEadAuth, cupomRateLimit, async (req, res) => {
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });

  try {
    const userId = req.session.eadUser.id;
    const { courseSlug, metodo, cpfCnpj, cupom: codigoCupom } = req.body;

    const courses = await sql`SELECT * FROM ead_courses WHERE slug = ${courseSlug} AND ativo = true`;
    if (!courses.length) return res.status(404).json({ error: 'Curso não encontrado' });
    const course = courses[0];

    const jaMatriculado = await sql`
      SELECT id FROM ead_enrollments
      WHERE user_id = ${userId} AND course_id = ${course.id} AND revogada_em IS NULL
    `;
    if (jaMatriculado.length) {
      return res.json({ ok: true, status: 'aprovado', redirect: '/ead/player/' + courseSlug });
    }

    const resolvido = await resolveCupom(codigoCupom, course, userId);
    if (resolvido.erro) return res.status(400).json({ error: resolvido.erro, cupomInvalido: true });
    const { cupom, valores } = resolvido;
    const cupomId = cupom ? cupom.id : null;

    // Cupom de 100%: matrícula sem gateway e sem CPF. Uma instrução só: o uso
    // do cupom é reservado com a condição de limite DENTRO do UPDATE, então dois
    // alunos usando a última vaga ao mesmo tempo não passam os dois.
    if (cupom && valores.valor_final === 0) {
      // O pedido de cupom nascia sem origem: o "de onde veio" do aluno se perdia.
      const origemCupom = await origemDoPedido(sql, req, userId);
      const linhas = await sql`
        WITH reserva AS (
          UPDATE ead_coupons SET usos = usos + 1
          WHERE id = ${cupom.id} AND ativo AND (max_usos IS NULL OR usos < max_usos)
          RETURNING id
        ), pedido AS (
          INSERT INTO ead_orders (user_id, course_id, valor, valor_original, metodo, status, cupom_id, paid_at,
                                  atribuicao, canal, consent_marketing, parceiro_codigo)
          SELECT ${userId}::int, ${course.id}::int, 0, ${valores.valor_original}::numeric, 'cupom', 'aprovado', id, NOW(),
                 ${origemCupom.atribuicao ? JSON.stringify(origemCupom.atribuicao) : null}::jsonb, ${origemCupom.canal},
                 ${!!origemCupom.consent_marketing}, ${origemCupom.parceiro_codigo}
          FROM reserva
          RETURNING id
        )
        INSERT INTO ead_enrollments (user_id, course_id, order_id)
        SELECT ${userId}::int, ${course.id}::int, id FROM pedido
        ON CONFLICT (user_id, course_id) DO UPDATE SET revogada_em = NULL, revogada_motivo = NULL
        RETURNING id
      `;
      if (!linhas.length) {
        return res.status(400).json({ error: 'Este cupom já atingiu o limite de usos.', cupomInvalido: true });
      }
      await avisaMatricula({ user_id: userId, course_id: course.id });
      return res.json({ ok: true, status: 'aprovado', redirect: '/ead/player/' + courseSlug });
    }

    // A tela só manda 'cupom' depois de a prévia mostrar 100%. Se o cupom mudou
    // no meio do caminho, não vale cair numa cobrança de cartão que ninguém pediu.
    if (metodo === 'cupom') {
      return res.status(409).json({ error: 'O desconto deste cupom mudou. Recarregue a página.', cupomInvalido: true });
    }

    if (!asaas.asaasConfigurado()) {
      // Fail-closed: sem chave, recusar em vez de liberar grátis.
      console.error('ASAAS_API_KEY não configurada — checkout recusado');
      return res.status(503).json({ error: 'Pagamento não configurado. Entre em contato com o suporte.' });
    }

    const users = await sql`SELECT id, nome, email, telefone, cpf_cnpj, asaas_customer_id FROM ead_users WHERE id = ${userId}`;
    if (!users.length) return res.status(404).json({ error: 'Usuário não encontrado' });
    const user = users[0];

    let doc = user.cpf_cnpj || asaas.normalizaDoc(cpfCnpj);
    if (!doc) return res.status(400).json({ error: 'CPF ou CNPJ é obrigatório', precisaDocumento: true });
    if (!asaas.docValido(doc)) return res.status(400).json({ error: 'CPF ou CNPJ inválido', precisaDocumento: true });
    doc = asaas.normalizaDoc(doc);

    let customerId = user.asaas_customer_id;
    if (!customerId) {
      const cliente = await asaas.criarCliente({ nome: user.nome, email: user.email, cpfCnpj: doc, telefone: user.telefone });
      customerId = cliente.id;
      await sql`UPDATE ead_users SET asaas_customer_id = ${customerId}, cpf_cnpj = ${doc} WHERE id = ${userId}`;
    } else if (!user.cpf_cnpj) {
      await sql`UPDATE ead_users SET cpf_cnpj = ${doc} WHERE id = ${userId}`;
    }

    // Boleto voltou em 18/11/2026 (Anders). Matrícula sai na compensação, pelo webhook.
    const metodoInterno = metodo === 'pix' ? 'pix' : metodo === 'boleto' ? 'boleto' : 'cartao';
    // Cartão parcelado sem juros (13/12/2026): o total é o preço do curso; o número
    // de parcelas vem da regra do servidor (asaas.parcelasCartaoEad), nunca do navegador sozinho.
    let parcelas = 1;
    if (metodoInterno === 'cartao') {
      const pedidas = parseInt(req.body.parcelas, 10) || 1;
      const opcoes = asaas.parcelasCartaoEad(valores.valor_final);
      if (!opcoes.some(o => o.parcelas === pedidas)) return res.status(400).json({ error: 'Número de parcelas inválido para este valor.' });
      parcelas = pedidas;
    }

    // Reaproveita cobrança pendente em vez de criar outra a cada tentativa —
    // mas só a do MESMO valor e cupom: quem gerou um Pix cheio e depois aplicou
    // cupom não pode receber de volta o QR code sem desconto.
    const pendente = await sql`
      SELECT id, metodo, asaas_invoice_url, pix_qr_code, pix_qr_code_base64
      FROM ead_orders
      WHERE user_id = ${userId} AND course_id = ${course.id} AND status = 'pendente'
        AND metodo = ${metodoInterno} AND asaas_payment_id IS NOT NULL
        AND valor = ${valores.valor_final} AND cupom_id IS NOT DISTINCT FROM ${cupomId} AND parcelas = ${parcelas}
      ORDER BY created_at DESC LIMIT 1
    `;
    if (pendente.length) {
      const o = pendente[0];
      if (o.metodo === 'pix' && o.pix_qr_code) {
        return res.json({ ok: true, status: 'pix_pending', orderId: o.id, qr_code: o.pix_qr_code, qr_code_base64: o.pix_qr_code_base64 });
      }
      if ((o.metodo === 'cartao' || o.metodo === 'boleto') && o.asaas_invoice_url) {
        return res.json({ ok: true, status: 'redirect', init_point: o.asaas_invoice_url, orderId: o.id });
      }
    }

    // Sem cookie nem `atrib` no corpo, a origem vem do cadastro do aluno (ead/origem.js).
    const origem = await origemDoPedido(sql, req, userId);
    const order = await sql`
      INSERT INTO ead_orders (user_id, course_id, valor, valor_original, metodo, status, cupom_id, parcelas,
                              atribuicao, canal, consent_marketing, parceiro_codigo)
      VALUES (${userId}, ${course.id}, ${valores.valor_final}, ${valores.valor_original}, ${metodoInterno}, 'pendente', ${cupomId}, ${parcelas},
              ${origem.atribuicao ? JSON.stringify(origem.atribuicao) : null}::jsonb, ${origem.canal}, ${origem.consent_marketing}, ${origem.parceiro_codigo})
      RETURNING id
    `;
    const orderId = order[0].id;
    await registrarConversao(sql, { evento: 'checkout_started', refTipo: 'ead_order', refId: orderId, valor: valores.valor_final, origem });
    await registrarDoServidor(sql, 'checkout_started', { produto: 'ead', curso: course.slug, valor: Number(valores.valor_final), metodo: metodoInterno, canal: origem.canal }, { email: user.email });
    // Caixa única de leads: um lead por pessoa e curso, não um por tentativa
    // (trocar de Pix para boleto gera outro pedido, não outro lead).
    const jaLead = await sql`
      SELECT id FROM leads WHERE source = 'ead_checkout' AND email = ${user.email}
         AND interesse = ${'Curso: ' + course.titulo} LIMIT 1`;
    if (!jaLead.length) {
      await registrarLeadDeOrigem(sql, {
        origem, source: 'ead_checkout', nome: user.nome, email: user.email, telefone: user.telefone,
        interesse: 'Curso: ' + course.titulo, mensagem: `Pedido nº ${orderId} · ${metodoInterno} · R$ ${valores.valor_final}`,
        refTipo: 'ead_order', refId: orderId, valor: valores.valor_final,
      });
    }

    // O valor cobrado vem SEMPRE do banco, nunca do corpo da requisição.
    const cobranca = await asaas.criarCobranca({
      customerId,
      valor: valores.valor_final,
      descricao: cupom
        ? `Curso: ${course.titulo} (cupom ${cupom.codigo}, ${cupom.percentual}% de desconto)`
        : `Curso: ${course.titulo}`,
      orderId,
      parcelas,
      billingType: { pix: 'PIX', boleto: 'BOLETO', cartao: 'CREDIT_CARD' }[metodoInterno],
      // Cartão e boleto pagam na fatura do Asaas; depois de pagar, a pessoa volta
      // para a tela que confere o status real do pedido (checkout-sucesso.html).
      retorno: `${APP_URL}/ead/checkout/sucesso?pedido=${orderId}`,
    });

    // Lembrete de checkout abandonado (1 h, 24 h e 72 h): só agenda com REGUA_ATIVA=true,
    // e só sai se o pedido ainda estiver pendente na hora do envio.
    await aoCheckout(sql, { refTipo: 'ead_order', refId: orderId, email: user.email, produto: 'Curso ' + course.titulo,
      fatura: cobranca.invoiceUrl || null, voltar: '/ead/checkout/' + course.slug }).catch(e => console.error('[regua] checkout EAD:', e.message));

    if (metodoInterno === 'pix') {
      const qr = await asaas.obterQrCodePix(cobranca.id);
      await sql`
        UPDATE ead_orders
        SET asaas_payment_id = ${String(cobranca.id)}, asaas_invoice_url = ${cobranca.invoiceUrl || null},
            pix_qr_code = ${qr.payload || null}, pix_qr_code_base64 = ${qr.encodedImage || null}
        WHERE id = ${orderId}
      `;
      return res.json({
        ok: true, status: 'pix_pending', orderId,
        qr_code: qr.payload, qr_code_base64: qr.encodedImage, expira_em: qr.expirationDate || null,
      });
    }

    await sql`
      UPDATE ead_orders SET asaas_payment_id = ${String(cobranca.id)}, asaas_invoice_url = ${cobranca.invoiceUrl || null},
             asaas_installment_id = ${cobranca.installment ? String(cobranca.installment) : null}
      WHERE id = ${orderId}
    `;
    return res.json({ ok: true, status: 'redirect', init_point: cobranca.invoiceUrl, orderId });
  } catch (err) {
    console.error('EAD checkout error:', err.message);
    res.status(502).json({ error: 'Não foi possível iniciar o pagamento. Tente novamente.' });
  }
});

// ── Webhook do Asaas ──────────────────────────────────────────────────────────
// Autenticado pelo token configurado no painel, enviado no header asaas-access-token.
router.post('/ead/api/webhook/asaas', async (req, res) => {
  const segredo = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!segredo) {
    console.error('ASAAS_WEBHOOK_TOKEN não configurado — webhook rejeitado (fail-closed)');
    return res.sendStatus(503);
  }

  const a = Buffer.from(String(req.headers['asaas-access-token'] || ''), 'utf8');
  const b = Buffer.from(segredo, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    console.error('Webhook Asaas: token inválido');
    return res.sendStatus(401);
  }

  // Camada extra opcional: o Asaas publica os IPs de saída do webhook
  // (docs.asaas.com, "IPs oficiais", conferido em 18/11/2026). Desligada por
  // padrão porque o sandbox usa outros IPs; ligar em produção com
  // ASAAS_WEBHOOK_IPS=52.67.12.206,18.230.8.159,54.94.136.112,54.94.183.101
  const ipsAsaas = String(process.env.ASAAS_WEBHOOK_IPS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (ipsAsaas.length && !ipsAsaas.includes(String(req.ip || '').replace(/^::ffff:/, ''))) {
    console.error(`Webhook Asaas: IP fora da lista (${req.ip})`);
    return res.sendStatus(403);
  }

  if (!sql) return res.sendStatus(503);

  // Processamento em ead/liberacao.js, com o livro de eventos (asaas_eventos):
  //   200 → processado, ignorado, não conferido na API (reenviar não muda nada) ou
  //         evento DUPLICADO (mesmo id já processado: o Asaas reenvia até ver 200);
  //   500 → falha de banco ou de rede ao consultar a API: o Asaas reenvia o mesmo
  //         evento e o reprocessamento é seguro (aprovação atômica). Depois de 5
  //         entregas com erro vira 200 para não pausar a fila do Asaas inteira; o
  //         pedido segue coberto pela conferência de reserva e o erro fica no painel.
  try {
    const r = await receberWebhook(req.body || {});
    res.sendStatus(r.http);
  } catch (err) {
    // Nem o livro de eventos gravou (banco fora): 500 para o Asaas reenviar.
    console.error('EAD webhook error:', err);
    res.sendStatus(500);
  }
});

// Status do pedido para a tela (Pix na própria página e volta da fatura do Asaas).
// Pendente há mais de 15 s: confere a cobrança na API e libera pelo mesmo caminho
// do webhook, para o acesso sair mesmo se o webhook atrasar ou não chegar.
router.get('/ead/api/order/:orderId/status', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  try {
    const orderId = parseInt(req.params.orderId, 10);
    const userId = req.session.eadUser.id;
    const ler = () => sql`
      SELECT o.id, o.status, o.metodo, o.valor, o.parcelas, o.pix_qr_code, o.pix_qr_code_base64, o.asaas_invoice_url,
             o.recusado_em, c.slug, c.titulo
      FROM ead_orders o JOIN ead_courses c ON c.id = o.course_id
      WHERE o.id = ${orderId} AND o.user_id = ${userId}
    `;
    let orders = await ler();
    if (!orders.length) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (orders[0].status === 'pendente' || orders[0].status === 'vencido') {
      const r = await conferirPedidoEad(orderId).catch(e => { console.error('[ead] conferência:', e.message); return null; });
      if (r?.resultado === 'liberado') orders = await ler();
    }
    const o = orders[0];
    const pend = o.status === 'pendente';
    res.json({
      status: o.status, metodo: o.metodo,
      qr_code: pend ? o.pix_qr_code : null,
      qr_code_base64: pend ? o.pix_qr_code_base64 : null,
      invoice_url: pend ? o.asaas_invoice_url : null,
      // Para a tela de retorno e o purchase do GA4 (valor em reais, uma vez por pedido).
      pedido: o.id, valor: Number(o.valor), parcelas: o.parcelas || 1, curso: o.titulo, slug: o.slug,
      recusado: pend && !!o.recusado_em,
    });
  } catch (err) {
    console.error('EAD order status error:', err);
    res.status(500).json({ error: 'Erro ao consultar pedido' });
  }
});

router.get('/ead/api/my-orders', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  try {
    const userId = req.session.eadUser.id;
    const orders = await sql`
      SELECT o.id, o.valor, o.metodo, o.status, o.created_at, o.paid_at, o.asaas_payment_id, c.titulo AS curso
      FROM ead_orders o JOIN ead_courses c ON c.id = o.course_id
      WHERE o.user_id = ${userId} ORDER BY o.created_at DESC LIMIT 100
    `;
    // Garantia de 7 dias (ead/garantia.js): o id da cobrança no Asaas não sai daqui.
    res.json(orders.map(({ asaas_payment_id, ...o }) => {
      const g = podeReembolsar({ ...o, asaas_payment_id });
      return { ...o, reembolsavel: g.ok, garantia_ate: g.ok ? g.limite.toISOString() : null };
    }));
  } catch (err) {
    console.error('EAD my-orders error:', err);
    res.status(500).json({ error: 'Erro ao buscar pedidos' });
  }
});

// Garantia de 7 dias (ead/garantia.js): o aluno pede, o estorno sai pelo Asaas e o webhook
// PAYMENT_REFUNDED revoga a matrícula. Nada passa pelo Daniel.
router.post('/ead/api/order/:id/reembolso', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  try {
    const userId = req.session.eadUser.id;
    const rows = await sql`SELECT id, status, valor, paid_at, asaas_payment_id, asaas_installment_id FROM ead_orders
                            WHERE id = ${parseInt(req.params.id, 10) || 0} AND user_id = ${userId}`;
    if (!rows.length) return res.status(404).json({ error: 'Pedido não encontrado' });
    const g = podeReembolsar(rows[0]);
    if (!g.ok) return res.status(400).json({ error: g.motivo });
    if (!asaas.asaasConfigurado()) return res.status(503).json({ error: 'Reembolso indisponível agora. Tente de novo em alguns minutos.' });
    // Cartão parcelado: o Asaas estorna o parcelamento inteiro (todas as parcelas).
    if (rows[0].asaas_installment_id) await asaas.estornarParcelamento(rows[0].asaas_installment_id);
    else await asaas.estornarCobranca(rows[0].asaas_payment_id);
    // cancel (telemetria): pedido de reembolso da garantia. A venda sai das contas
    // quando o webhook marcar o estorno em `conversoes` (estornada_em).
    await registrarDoServidor(sql, 'cancel', { produto: 'ead', valor: Number(rows[0].valor), motivo: 'garantia-7-dias' }, { email: req.session.eadUser.email });
    res.json({ ok: true, mensagem: 'Reembolso solicitado. O valor volta pelo mesmo meio de pagamento e o acesso ao curso é encerrado.' });
  } catch (err) {
    console.error('EAD reembolso error:', err.message);
    res.status(502).json({ error: 'Não foi possível pedir o reembolso agora. Tente de novo em alguns minutos.' });
  }
});

// Oferta antes do reembolso (ead/garantia.js, 15/12/2026): trocar por outro curso de
// mesmo preço ou tirar a dúvida no WhatsApp. O reembolso fica na mesma tela, a um clique.
async function pedidoParaTroca(orderId, userId) {
  const rows = await sql`
    SELECT o.id, o.status, o.valor, o.paid_at, o.asaas_payment_id, o.trocado_em, o.course_id,
           c.titulo, c.preco,
           EXISTS (SELECT 1 FROM ead_certificates ce WHERE ce.user_id = o.user_id AND ce.course_id = o.course_id) AS certificado
      FROM ead_orders o JOIN ead_courses c ON c.id = o.course_id
     WHERE o.id = ${parseInt(orderId, 10) || 0} AND o.user_id = ${userId}`;
  return rows[0] || null;
}
async function opcoesDoPedido(p, userId) {
  const [cursos, meus] = await Promise.all([
    sql`SELECT id, slug, titulo, carga_horaria, preco, ativo FROM ead_courses WHERE ativo = true ORDER BY ordem, id`,
    sql`SELECT course_id FROM ead_enrollments WHERE user_id = ${userId} AND revogada_em IS NULL`,
  ]);
  return opcoesDeTroca({ id: p.course_id, preco: p.preco }, cursos, meus.map(m => m.course_id));
}

router.get('/ead/api/order/:id/troca', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  try {
    const userId = req.session.eadUser.id;
    const p = await pedidoParaTroca(req.params.id, userId);
    if (!p) return res.status(404).json({ error: 'Pedido não encontrado' });
    const pode = podeTrocar(p, { certificado: p.certificado });
    res.json({
      curso: p.titulo,
      opcoes: pode.ok ? await opcoesDoPedido(p, userId) : [],
      garantia_ate: pode.ok ? pode.limite.toISOString() : null,
      whatsapp: waLink(`Olá! Vim pela página Meus cursos (/ead/meus-cursos) e tenho uma dúvida sobre o curso ${p.titulo} antes de pedir o reembolso`),
    });
  } catch (err) {
    console.error('EAD troca opções error:', err.message);
    res.status(500).json({ error: 'Erro ao buscar as opções' });
  }
});

router.post('/ead/api/order/:id/troca', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  try {
    const userId = req.session.eadUser.id;
    const p = await pedidoParaTroca(req.params.id, userId);
    if (!p) return res.status(404).json({ error: 'Pedido não encontrado' });
    const pode = podeTrocar(p, { certificado: p.certificado });
    if (!pode.ok) return res.status(400).json({ error: pode.motivo });
    const destino = (await opcoesDoPedido(p, userId)).find(c => c.slug === String((req.body || {}).curso || ''));
    if (!destino) return res.status(400).json({ error: 'Escolha um curso de mesmo preço que você ainda não tem.' });
    const [novo] = await sql`SELECT id FROM ead_courses WHERE slug = ${destino.slug}`;
    // Uma instrução só: pedido, matrícula antiga e matrícula nova mudam juntos ou nada muda.
    // O WHERE trocado_em IS NULL impede a segunda troca em cliques simultâneos.
    const r = await sql`
      WITH o AS (
        UPDATE ead_orders SET course_id = ${novo.id}, trocado_de_course_id = course_id, trocado_em = NOW()
         WHERE id = ${p.id} AND user_id = ${userId} AND status = 'aprovado' AND trocado_em IS NULL AND course_id = ${p.course_id}
        RETURNING id, user_id
      ), antiga AS (
        UPDATE ead_enrollments SET revogada_em = NOW(), revogada_motivo = 'troca de curso na garantia'
         WHERE user_id = ${userId} AND course_id = ${p.course_id} AND revogada_em IS NULL AND EXISTS (SELECT 1 FROM o)
        RETURNING id
      )
      INSERT INTO ead_enrollments (user_id, course_id, order_id)
      SELECT user_id, ${novo.id}, id FROM o
      ON CONFLICT (user_id, course_id) DO UPDATE SET revogada_em = NULL, revogada_motivo = NULL, order_id = EXCLUDED.order_id
      RETURNING id`;
    if (!r.length) return res.status(409).json({ error: 'Este pedido já foi trocado.' });
    res.json({ ok: true, curso: destino, mensagem: `Pronto: seu acesso agora é ao curso ${destino.titulo}. A garantia de 7 dias continua valendo até ${pode.limite.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.` });
  } catch (err) {
    console.error('EAD troca error:', err.message);
    res.status(500).json({ error: 'Não foi possível trocar agora. Tente de novo em alguns minutos.' });
  }
});

// ── Recuperação de senha (#71) ────────────────────────────────────────────────
// Resposta idêntica para e-mail existente e inexistente: o endpoint não pode
// virar oráculo de enumeração de contas.
router.post('/ead/api/esqueci-senha', loginRateLimit, async (req, res) => {
  const generico = { ok: true, message: 'Se o e-mail estiver cadastrado, enviaremos o link em instantes.' };
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!email) return res.json(generico);
    const users = await sql`SELECT id, nome, email FROM ead_users WHERE email = ${email}`;
    if (users.length && resend) {
      const token = await criarToken(sql, 'ead', users[0].id);
      const link = `${APP_URL}/ead/redefinir-senha?token=${token}`;
      try {
        await resend.emails.send({
          from: 'Anders Tech <noreply@anderstech.net>',
          to: users[0].email,
          subject: 'Redefinir sua senha — Anders Tech',
          html: emailReset({ nome: users[0].nome, link }),
        });
      } catch (e) { console.error('Falha ao enviar reset:', e.message); }
    }
    res.json(generico);
  } catch (err) {
    console.error('Esqueci senha error:', err);
    res.json(generico);
  }
});

router.post('/ead/api/redefinir-senha', loginRateLimit, async (req, res) => {
  try {
    const r = await consumirToken(sql, 'ead', req.body?.token, req.body?.senha, 'ead_users');
    if (!r.ok) return res.status(400).json({ error: r.erro });
    res.json({ ok: true });
  } catch (err) {
    console.error('Redefinir senha error:', err);
    res.status(500).json({ error: 'Erro ao redefinir senha' });
  }
});

// ── Anotações da aula (#60) ───────────────────────────────────────────────────
// Antes só existiam no localStorage do navegador.
router.put('/ead/api/lesson/:lessonId/nota', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  try {
    const userId = req.session.eadUser.id;
    const lessonId = parseInt(req.params.lessonId, 10);
    const idx = parseInt(req.body?.idx, 10) || 0;
    const conteudo = String(req.body?.conteudo ?? '').slice(0, 20000);

    const acesso = await acessoAula(sql, userId, lessonId);
    if (!acesso.existe) return res.status(404).json({ error: 'Aula não encontrada' });
    if (!acesso.nivel) return res.status(403).json({ error: 'Você não está matriculado neste curso' });

    await sql`
      INSERT INTO ead_notes (user_id, lesson_id, idx, conteudo, updated_at)
      VALUES (${userId}, ${lessonId}, ${idx}, ${conteudo}, NOW())
      ON CONFLICT (user_id, lesson_id, idx) DO UPDATE SET conteudo = EXCLUDED.conteudo, updated_at = NOW()
    `;
    res.json({ ok: true });
  } catch (err) {
    console.error('EAD nota error:', err);
    res.status(500).json({ error: 'Erro ao salvar anotação' });
  }
});

router.get('/ead/api/lesson/:lessonId/notas', requireEadAuth, async (req, res) => {
  if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  try {
    const userId = req.session.eadUser.id;
    const lessonId = parseInt(req.params.lessonId, 10);
    const notas = await sql`
      SELECT idx, conteudo FROM ead_notes WHERE user_id = ${userId} AND lesson_id = ${lessonId}
    `;
    res.json(notas);
  } catch (err) {
    console.error('EAD notas error:', err);
    res.status(500).json({ error: 'Erro ao buscar anotações' });
  }
});

// ═══════════════════════════════════════════════════════════════════
// Page serving
// ═══════════════════════════════════════════════════════════════════

function sendEadPage(filename, req, res) {
  try {
    const filePath = join(__dirname, 'pages', filename);
    if (!existsSync(filePath)) return false;
    const html = readFileSync(filePath, 'utf8');
    res.type('html').send(injectShared(html, req.path));
    return true;
  } catch { return false; }
}

router.get('/ead', (req, res) => res.redirect('/ead/cursos'));
// A grade era montada só no navegador: o Google via "Carregando cursos...".
// Agora sai pronta do servidor; o script da página sobrescreve depois com o
// estado de quem está logado.
router.get('/ead/cursos', async (req, res) => {
  try {
    const filePath = join(__dirname, 'pages', 'cursos.html');
    if (!existsSync(filePath)) return res.redirect('/');
    let html = readFileSync(filePath, 'utf8');
    if (sql) {
      const cursos = await sql`
        SELECT c.slug, c.titulo, c.subtitulo, c.descricao, c.carga_horaria, c.preco, c.preco_original,
          (SELECT COUNT(*)::int FROM ead_modules m WHERE m.course_id = c.id) AS total_modulos,
          (SELECT COUNT(*)::int FROM ead_lessons l JOIN ead_modules m ON l.module_id = m.id WHERE m.course_id = c.id) AS total_aulas
        FROM ead_courses c WHERE c.ativo = true ORDER BY c.ordem
      `;
      html = injetar(html, '<div class="loading">Carregando cursos...</div>', renderGrade(cursos, promoAtiva()));
      // Troca o ItemList de preços fixos pelo gerado do banco.
      html = html.replace(/<script type="application\/ld\+json">\s*\{\s*"@context"[^]*?"@type":\s*"ItemList"[^]*?<\/script>/,
        `<script type="application/ld+json">${JSON.stringify(schemaCursos(cursos, APP_URL))}</script>`);
    }
    res.type('html').send(injectShared(html, req.path));
  } catch (err) {
    console.error('EAD cursos SSR error:', err);
    if (!sendEadPage('cursos.html', req, res)) res.redirect('/');
  }
});
// #65: as 4 paginas de curso tinham o MESMO <title>, sem description, sem
// canonical, sem Open Graph e sem conteudo no HTML — tudo vinha por JS. Sao as
// paginas de produto: agora as tags saem prontas do servidor, com preco no
// schema Course/Offer (elegivel a rich result agora que o curso e pago).
// 1ª aula grátis (ead/aula-gratis.js). Até 08/12/2026 esta página trazia a aula
// inteira, sem cadastro; agora mostra o começo e leva à conta de aluno, onde a
// aula inteira abre no player. Sem estado de login aqui: a página é cacheável.
let cssAulaCache = null;
router.get('/ead/curso/:slug/aula-gratis', async (req, res) => {
  if (!sql || !/^[a-z0-9-]{2,80}$/.test(req.params.slug)) return res.redirect('/ead/cursos');
  try {
    const cursos = await sql`SELECT * FROM ead_courses WHERE slug = ${req.params.slug} AND ativo = true`;
    if (!cursos.length) return res.status(404).type('html').send(injectShared(readFileSync(join(dirname(__dirname), 'pages', '404.html'), 'utf8'), req.path));
    const [aula, total] = await Promise.all([
      primeiraAula(sql, cursos[0].id),
      sql`SELECT COUNT(*)::int AS n FROM ead_lessons l JOIN ead_modules m ON m.id = l.module_id WHERE m.course_id = ${cursos[0].id}`,
    ]);
    if (!aula) return res.redirect('/ead/curso/' + req.params.slug);
    if (!cssAulaCache) cssAulaCache = cssDaAula(readFileSync(join(__dirname, 'pages', 'player.html'), 'utf8'));
    res.set('Cache-Control', 'public, max-age=300').type('html')
      .send(injectShared(renderAulaGratis(cursos[0], aula, total[0].n, cssAulaCache, APP_URL), req.path));
  } catch (err) {
    console.error('EAD aula grátis error:', err.message);
    res.redirect('/ead/curso/' + req.params.slug);
  }
});

// Porta única da aula grátis: todo botão "Fazer a 1ª aula grátis" vem para cá.
// Logado vai direto ao player; sem login, ao cadastro, que volta para o player.
// Assim as páginas que mostram o botão não dependem de quem está logado.
router.get('/ead/curso/:slug/comecar', (req, res) => {
  if (!/^[a-z0-9-]{2,80}$/.test(req.params.slug)) return res.redirect('/ead/cursos');
  res.set('Cache-Control', 'no-store');
  const player = '/ead/player/' + req.params.slug;
  if (req.session?.eadUser) return res.redirect(302, player);
  res.redirect(302, '/ead/registro?aula=' + req.params.slug + '&redirect=' + encodeURIComponent(player));
});

router.get('/ead/curso/:slug', async (req, res) => {
  try {
    const filePath = join(__dirname, 'pages', 'curso-detail.html');
    if (!existsSync(filePath)) return res.redirect('/ead/cursos');
    let html = readFileSync(filePath, 'utf8');

    // Slug fora do formato também respondia 200 com o HTML genérico (o rastreio de
    // links de 13/12/2026 achou /ead/curso/'+c.slug+' indexável): 404 de fato.
    if (sql && !/^[a-z0-9-]{2,80}$/.test(req.params.slug)) {
      return res.status(404).type('html').send(injectShared(
        readFileSync(join(dirname(__dirname), 'pages', '404.html'), 'utf8'), req.path));
    }
    if (sql && /^[a-z0-9-]{2,80}$/.test(req.params.slug)) {
      // preco_original, publico e prerequisito só apareciam depois do JavaScript.
      const rows = await sql`
        SELECT id, titulo, subtitulo, descricao, objetivo, carga_horaria, preco, preco_original,
               publico, prerequisito, slug
        FROM ead_courses WHERE slug = ${req.params.slug} AND ativo = true
      `;
      // Curso inexistente devolvia 200 com o HTML generico — soft 404, que faria
      // o Google indexar qualquer /ead/curso/<qualquer-coisa>. Agora 404 de fato.
      if (!rows.length) {
        return res.status(404).type('html').send(injectShared(
          readFileSync(join(dirname(__dirname), 'pages', '404.html'), 'utf8'), req.path));
      }
      {
        const c = rows[0];
        // O corpo também era só JavaScript: o <h1>, o preço e a ementa vinham
        // do navegador. Em página de PRODUTO isso significa quatro cursos
        // invisíveis para busca. Agora o conteúdo sai no primeiro byte.
        const linhas = await sql`
          SELECT m.id AS modulo_id, m.titulo AS modulo, m.descricao AS modulo_descricao,
                 l.titulo AS aula, l.duracao, l.entregavel_titulo
            FROM ead_modules m
            LEFT JOIN ead_lessons l ON l.module_id = m.id
           WHERE m.course_id = ${c.id}
           ORDER BY m.ordem, m.id, l.ordem, l.id
        `;
        const porModulo = new Map();
        for (const r of linhas) {
          if (!porModulo.has(r.modulo_id)) porModulo.set(r.modulo_id, { titulo: r.modulo, descricao: r.modulo_descricao, aulas: [] });
          if (r.aula) porModulo.get(r.modulo_id).aulas.push({ titulo: r.aula, duracao: r.duracao, entregavel_titulo: r.entregavel_titulo });
        }
        const modulos = [...porModulo.values()];

        // Estado de quem está logado sai do servidor (antes o script refazia a
        // página inteira no navegador). Por isso a resposta não é cacheada.
        let matriculado = false;
        if (req.session?.eadUser) {
          const m = await sql`SELECT 1 FROM ead_enrollments WHERE user_id = ${req.session.eadUser.id} AND course_id = ${c.id} AND revogada_em IS NULL`;
          matriculado = m.length > 0;
          html = html.replace('<a href="/ead/login" id="navAuth">Entrar</a>', '<a href="/ead/meus-cursos" id="navAuth">Meus cursos</a>');
        }

        // Prova social só real (ead/depoimentos.js): falha aqui não derruba a página.
        const prova = await provaDoCurso(sql, c.id).catch((err) => { console.error('[curso] prova:', err.message); return null; });
        const { titulo, head } = headDoCurso(c, modulos, APP_URL, promoAtiva());
        html = html.replace(/<title>[^<]*<\/title>/, `<title>${titulo.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>`)
                   .replace('</head>', head + '</head>');
        html = injetar(html, '<div class="loading">Carregando curso...</div>',
          renderDetalhe(c, modulos, promoAtiva(), { matriculado, prova }));
        res.set('Cache-Control', 'private, no-cache');
      }
    }
    res.type('html').send(injectShared(html, req.path));
  } catch (err) {
    console.error('EAD curso detail error:', err);
    res.redirect('/ead/cursos');
  }
});
// Já logado: segue para onde ia (só caminho interno), em vez de cair sempre em
// "Meus cursos" — o botão da aula grátis manda o cadastro de volta ao player.
router.get('/ead/login', (req, res) => {
  if (req.session?.eadUser) return res.redirect(destinoInterno(req.query.redirect));
  if (!sendEadPage('login.html', req, res)) res.redirect('/');
});
router.get('/ead/entrar', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!sendEadPage('entrar.html', req, res)) res.redirect('/ead/login');
});
router.get('/ead/registro', (req, res) => {
  if (req.session?.eadUser) return res.redirect(destinoInterno(req.query.redirect));
  if (!sendEadPage('registro.html', req, res)) res.redirect('/');
});
router.get('/ead/meus-cursos', requireEadAuth, (req, res) => { if (!sendEadPage('meus-cursos.html', req, res)) res.redirect('/ead/cursos'); });
router.get('/ead/player/:slug', requireEadAuth, (req, res) => { if (!sendEadPage('player.html', req, res)) res.redirect('/ead/meus-cursos'); });
router.get('/ead/checkout/sucesso', requireEadAuth, (req, res) => { if (!sendEadPage('checkout-sucesso.html', req, res)) res.redirect('/ead/meus-cursos'); });
router.get('/ead/checkout/erro', requireEadAuth, (req, res) => { if (!sendEadPage('checkout-erro.html', req, res)) res.redirect('/ead/cursos'); });
router.get('/ead/checkout/pendente', requireEadAuth, (req, res) => { if (!sendEadPage('checkout-pendente.html', req, res)) res.redirect('/ead/meus-cursos'); });
// "Comprar agora" sem sessão levava à tela de LOGIN: quem nunca comprou tinha de achar
// "Criar conta", e o cadastro pedia 6 campos (12/12/2026). Agora vai direto ao cadastro,
// que volta ao checkout; quem já tem conta entra pelo link do próprio cadastro.
router.get('/ead/checkout/:slug', (req, res, next) => {
  if (req.session?.eadUser || !/^[a-z0-9-]{2,80}$/.test(req.params.slug)) return next();
  res.redirect(`/ead/registro?compra=${req.params.slug}&redirect=${encodeURIComponent(req.originalUrl)}`);
}, requireEadAuth, (req, res) => { if (!sendEadPage('checkout.html', req, res)) res.redirect('/ead/cursos'); });
router.get('/ead/certificado/:code', async (req, res) => {
  try {
    const filePath = join(__dirname, 'pages', 'certificado.html');
    if (!existsSync(filePath)) return res.redirect('/ead/cursos');
    let html = readFileSync(filePath, 'utf8');
    // OG tags dinamicas: preview rico ao compartilhar nas redes sociais
    if (sql && /^[A-Za-z0-9-]{4,40}$/.test(req.params.code)) {
      try {
        const certs = await sql`
          SELECT u.nome AS nome, c.titulo AS curso
          FROM ead_certificates cert
          JOIN ead_users u ON u.id = cert.user_id
          JOIN ead_courses c ON c.id = cert.course_id
          WHERE cert.code = ${req.params.code}
        `;
        if (certs.length) {
          const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
          const og = '<meta property="og:type" content="website">'
            + '<meta property="og:site_name" content="Anders Tech EAD">'
            + `<meta property="og:title" content="${esc(certs[0].nome)} concluiu: ${esc(certs[0].curso)}">`
            + '<meta property="og:description" content="Certificado verificável emitido pela Anders Tech — cursos de gestão da qualidade para a indústria. Comece o seu em anderstech.net/ead/cursos">'
            + `<meta property="og:url" content="${APP_URL}/ead/certificado/${encodeURIComponent(req.params.code)}">`
            + `<meta property="og:image" content="${APP_URL}/assets/logo-horizontal-transparent.png">`
            + '<meta name="twitter:card" content="summary">';
          html = html.replace('</head>', og + '</head>');
        }
      } catch { /* sem OG dinamica se a consulta falhar */ }
    }
    html = injectShared(html, req.path);
    res.type('html').send(html);
  } catch { res.redirect('/ead/cursos'); }
});

// /precos (pages/precos.html): curso online, consultoria por hora e consultoria
// recorrente lado a lado. O preço dos cursos vem do banco (o da consultoria, de
// consultoria/preco.js, pelo inject.js); sem banco, a coluna aponta para /ead/cursos.
router.get('/precos', async (req, res) => {
  try {
    let html = readFileSync(join(dirname(__dirname), 'pages', 'precos.html'), 'utf8');
    const cursos = sql
      ? await sql`SELECT slug, titulo, preco, carga_horaria FROM ead_courses WHERE ativo = true ORDER BY ordem`
        .catch((err) => { console.error('[precos] cursos:', err.message); return []; })
      : [];
    const promo = promoAtiva();
    const { '@context': _ctx, ...consultoria } = servicosJsonLd();
    const catalogo = {
      '@context': 'https://schema.org', '@type': 'OfferCatalog', name: 'Preços da Anders Tech', url: `${APP_URL}/precos`,
      itemListElement: [
        { '@type': 'OfferCatalog', name: 'Cursos online', itemListElement: ofertasCursos(cursos, promo, APP_URL) },
        consultoria,
      ],
    };
    html = html.replace('<div id="precos-cursos"></div>', precosCursosHtml(cursos, promo))
      .replace('<div id="precos-jsonld"></div>', `<script type="application/ld+json">${JSON.stringify(catalogo).replace(/</g, '\\u003c')}</script>`);
    res.set('Cache-Control', 'public, max-age=300');
    res.type('html').send(injectShared(html, '/precos'));
  } catch (err) {
    console.error('[precos] página:', err.message);
    res.redirect('/contratar');
  }
});

// Depoimento do aluno certificado (/ead/curso/<slug>/depoimento): formulário com
// consentimento explícito; publicação só depois de aprovado no painel de crescimento.
router.use(depoimentosRouter(sql));

export { router as eadRouter };
