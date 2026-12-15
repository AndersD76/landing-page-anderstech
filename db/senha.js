// ── Recuperação e troca de senha (achado #71) ─────────────────────────────────
// Não existia em nenhum dos dois módulos. No portal a senha é gerada pelo
// sistema, então quem perdesse o e-mail ficava sem acesso e sem saída.
// Guardamos o hash do token, nunca o token — vazamento da tabela não permite
// redefinir a senha de ninguém.

import crypto from 'crypto';
import bcrypt from 'bcryptjs';

const VALIDADE_MIN = 30;

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// 13/12/2026: era `INTERVAL '${VALIDADE_MIN} minutes'` dentro do sql`...`. O driver
// troca o ${...} por $4 e o Postgres lê '$4 minutes' como texto, não como
// parâmetro: o INSERT falhava sempre ("bind message supplies 4 parameters") e o
// esqueci-senha do EAD e do portal respondia "enviaremos o link" sem enviar nada.
// make_interval recebe o número como parâmetro de verdade.
export async function criarToken(sql, escopo, userId, minutos = VALIDADE_MIN) {
  const token = crypto.randomBytes(32).toString('hex');
  await sql`
    INSERT INTO password_resets (escopo, user_id, token_hash, expira_em)
    VALUES (${escopo}, ${userId}, ${hashToken(token)}, NOW() + make_interval(mins => ${minutos}::int))
  `;
  return token;
}

// ── Link de acesso por e-mail (13/12/2026) ───────────────────────────────────
// Entrar sem senha: o aluno pede o link e o e-mail traz um token de uso único que
// vale 30 minutos; só o hash fica no banco. Mesma tabela e mesma regra do reset,
// com escopo próprio: token de entrada nunca troca senha, e vice-versa. O UPDATE
// ... RETURNING confere a validade e marca o uso na mesma instrução, então dois
// cliques no mesmo link não abrem duas sessões.
export const ESCOPO_LINK_EAD = 'ead-link';

export async function consumirTokenAcesso(sql, escopo, token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const linhas = await sql`
    UPDATE password_resets SET usado_em = NOW()
     WHERE escopo = ${escopo} AND token_hash = ${hashToken(token)}
       AND usado_em IS NULL AND expira_em > NOW()
    RETURNING user_id`;
  return linhas.length ? linhas[0].user_id : null;
}

export async function consumirToken(sql, escopo, token, novaSenha, tabela) {
  if (!token || typeof novaSenha !== 'string' || novaSenha.length < 8) {
    return { ok: false, erro: 'Senha deve ter pelo menos 8 caracteres' };
  }
  const linhas = await sql`
    SELECT id, user_id FROM password_resets
    WHERE escopo = ${escopo} AND token_hash = ${hashToken(token)}
      AND usado_em IS NULL AND expira_em > NOW()
    LIMIT 1
  `;
  if (!linhas.length) return { ok: false, erro: 'Link inválido ou expirado' };

  const hash = await bcrypt.hash(novaSenha, 10);
  const upd = tabela === 'portal_users'
    ? sql`UPDATE portal_users SET senha_hash = ${hash} WHERE id = ${linhas[0].user_id}`
    // senha_definida (027): a conta criada só com nome e e-mail passa a ter senha própria.
    : sql`UPDATE ead_users SET senha_hash = ${hash}, senha_definida = TRUE WHERE id = ${linhas[0].user_id}`;

  await sql.transaction([
    upd,
    sql`UPDATE password_resets SET usado_em = NOW() WHERE id = ${linhas[0].id}`,
  ]);
  // SEG-11: quem roubou a sessão não pode continuar logado depois que o dono
  // troca a senha. As sessões vivem na tabela `session` (connect-pg-simple);
  // derruba todas as do usuário. Sem a tabela (dev com MemoryStore), segue.
  const chave = tabela === 'portal_users' ? 'portalUser' : 'eadUser';
  try {
    await sql`DELETE FROM session WHERE sess -> ${chave} ->> 'id' = ${String(linhas[0].user_id)}`;
  } catch { /* sem tabela de sessão: nada a derrubar */ }
  return { ok: true };
}

export function emailReset({ nome, link }) {
  return `<div style="font-family:sans-serif;max-width:560px;margin:0 auto">
    <h2 style="color:#0b1730">Redefinir sua senha</h2>
    <p>Olá, ${String(nome || '').split(' ')[0]}. Recebemos um pedido para redefinir sua senha.</p>
    <p><a href="${link}" style="display:inline-block;padding:12px 24px;background:#c5383c;color:#fff;text-decoration:none;font-weight:bold">Criar nova senha</a></p>
    <p style="font-size:13px;color:#666">O link vale por ${VALIDADE_MIN} minutos e só pode ser usado uma vez.
    Se não foi você quem pediu, ignore este e-mail — sua senha continua a mesma.</p>
  </div>`;
}
