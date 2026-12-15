// ── Indicação do aluno (15/12/2026) ──────────────────────────────────────────
// Link pessoal em "Meus cursos". Cada aluno vira um parceiro do programa que já
// existe (/p/<código>, cookie at_parceiro de 90 dias), do tipo 'aluno' e ativo na
// hora: sem aprovação do dono, que não executa tarefa manual. O crédito usa o que
// o programa já grava em ead_orders, leads e conversoes (parceiro_codigo).
//
// Recompensa: o programa de parceiros não tem regra de comissão definida, então
// aqui nada é prometido. A indicação só é registrada e mostrada ao aluno; o valor,
// se houver, é decisão do dono (pendência registrada no relatório da frente D).

import { Router } from 'express';
import crypto from 'node:crypto';
import { EMPRESA, waLink } from '../config/empresa.js';
import { codigoParceiroValido } from './atribuicao.js';

const SITE = 'https://anderstech.net';

function codigoNovo(nome) {
  const base = String(nome || 'aluno').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'aluno';
  return `${base}-${crypto.randomInt(100, 1000)}`.replace(/^-/, '');
}

/** O parceiro do aluno, criado na primeira vez (idempotente por ead_user_id). */
export async function parceiroDoAluno(sql, aluno) {
  const atual = await sql`SELECT id, codigo, token, status FROM parceiros WHERE ead_user_id = ${aluno.id}`;
  if (atual.length) return atual[0];
  for (let i = 0; i < 5; i++) {
    const codigo = codigoNovo(String(aluno.nome || '').split(/\s+/)[0]);
    if (!codigoParceiroValido(codigo)) continue;
    const r = await sql`
      INSERT INTO parceiros (codigo, token, nome, tipo, email, status, ead_user_id, observacao)
      VALUES (${codigo}, ${crypto.randomBytes(24).toString('hex')}, ${aluno.nome || 'Aluno'}, 'aluno', ${aluno.email || null}, 'ativo', ${aluno.id},
              'link de indicação do aluno (Meus cursos)')
      ON CONFLICT DO NOTHING RETURNING id, codigo, token, status`;
    if (r.length) return r[0];
    const outro = await sql`SELECT id, codigo, token, status FROM parceiros WHERE ead_user_id = ${aluno.id}`;
    if (outro.length) return outro[0]; // corrida entre duas abas: vale o que entrou primeiro
  }
  return null;
}

/**
 * Números da indicação. Compra do próprio aluno pelo próprio link não conta, e
 * venda estornada não conta (conversoes.estornada_em).
 */
export async function numerosIndicacao(sql, parceiro, alunoId) {
  const [cl, ct, cp] = await Promise.all([
    sql`SELECT COUNT(*)::int AS n FROM parceiro_cliques WHERE parceiro_id = ${parceiro.id}`,
    sql`SELECT COUNT(*)::int AS n FROM leads WHERE parceiro_codigo = ${parceiro.codigo} AND source <> 'parceiro_cadastro'`,
    sql`SELECT COUNT(*)::int AS n FROM conversoes v
         WHERE v.parceiro_codigo = ${parceiro.codigo} AND v.evento = 'payment_succeeded' AND v.estornada_em IS NULL
           AND NOT (v.ref_tipo = 'ead_order' AND EXISTS (SELECT 1 FROM ead_orders o WHERE o.id = v.ref_id AND o.user_id = ${alunoId}))`,
  ]);
  return { cliques: cl[0].n, contatos: ct[0].n, compras: cp[0].n };
}

export function rotasIndicacao(sql) {
  const r = Router();
  r.get('/ead/api/indicacao', async (req, res) => {
    const aluno = req.session && req.session.eadUser;
    if (!aluno) return res.status(401).json({ error: 'Não autenticado' });
    if (!sql) return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
    try {
      const p = await parceiroDoAluno(sql, aluno);
      if (!p || p.status !== 'ativo') return res.json({ link: null });
      res.set('Cache-Control', 'no-store');
      res.json({
        link: `${SITE}/p/${p.codigo}?para=/ead/cursos`,
        painel: `${EMPRESA.dominio.replace(/\/$/, '')}/parceiro/${p.token}`,
        ...(await numerosIndicacao(sql, p, aluno.id)),
        recompensa: null,
        // WhatsApp do bloco de consultoria de Meus cursos: número e origem do servidor.
        whatsapp: waLink('Olá! Vim pela página Meus cursos (/ead/meus-cursos) e quero falar sobre consultoria para a minha empresa'),
      });
    } catch (err) {
      console.error('[indicação] aluno:', err.message);
      res.status(500).json({ error: 'Erro ao montar o link de indicação' });
    }
  });
  return r;
}
