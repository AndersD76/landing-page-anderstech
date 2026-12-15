// Garantia de 7 dias dos cursos EAD (01/12/2026).
//
// Prompt de crescimento do Daniel: garantia de devolução pode ser criada, e dúvida de
// cliente se resolve dentro do app, sem passar por ele. O aluno pede em "Meus cursos";
// o estorno sai direto pelo Asaas e o webhook (PAYMENT_REFUNDED) revoga a matrícula.
// Nada chega no e-mail ou no WhatsApp do Daniel.

export const DIAS_GARANTIA = 7;

export function podeReembolsar(pedido, agora = new Date()) {
  if (!pedido || pedido.status !== 'aprovado') return { ok: false, motivo: 'Só pedidos pagos podem ser reembolsados.' };
  if (!pedido.asaas_payment_id || !(Number(pedido.valor) > 0)) return { ok: false, motivo: 'Este pedido não teve cobrança a devolver.' };
  const pago = pedido.paid_at ? new Date(pedido.paid_at) : null;
  if (!pago || Number.isNaN(pago.getTime())) return { ok: false, motivo: 'Pagamento sem data registrada.' };
  const limite = new Date(pago.getTime() + DIAS_GARANTIA * 24 * 3600 * 1000);
  if (agora > limite) return { ok: false, motivo: `A garantia de ${DIAS_GARANTIA} dias terminou em ${limite.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.` };
  return { ok: true, limite };
}

// ── Oferta antes do reembolso (15/12/2026) ──
// Antes de confirmar o reembolso, "Meus cursos" mostra duas saídas: trocar por
// outro curso de MESMO preço ou tirar a dúvida no WhatsApp. O reembolso continua
// a um clique na mesma tela (CDC: nada de labirinto para desistir). A troca é uma
// por pedido, dentro da garantia, e não vale para curso já concluído com
// certificado. O pedido passa a apontar para o curso novo: se depois o aluno
// pedir reembolso, o webhook revoga a matrícula do curso novo.
export function podeTrocar(pedido, { certificado = false } = {}, agora = new Date()) {
  const g = podeReembolsar(pedido, agora);
  if (!g.ok) return g;
  if (pedido.trocado_em) return { ok: false, motivo: 'Este pedido já foi trocado uma vez.' };
  if (certificado) return { ok: false, motivo: 'O curso já foi concluído com certificado.' };
  return { ok: true, limite: g.limite };
}

/** Cursos ativos de mesmo preço que o aluno ainda não tem (matrícula ativa). */
export function opcoesDeTroca(cursoAtual, cursos, cursosDoAluno = []) {
  const preco = Number(cursoAtual && cursoAtual.preco);
  if (!(preco > 0)) return [];
  const tem = new Set(cursosDoAluno.map(Number));
  return cursos
    .filter(c => c.ativo !== false && Number(c.id) !== Number(cursoAtual.id) && !tem.has(Number(c.id)))
    .filter(c => Math.abs(Number(c.preco) - preco) < 0.005)
    .map(c => ({ slug: c.slug, titulo: c.titulo, carga_horaria: c.carga_horaria || null, preco: Number(c.preco) }));
}
