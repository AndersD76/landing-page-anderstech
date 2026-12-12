// ── Comercial: oferta única, experimento, respostas e placar da prospecção ───
//
// Prompt de faturamento de 12/12/2026. Medido no banco nesse dia (só agregados):
// 30 dias com 99 page_views, 2 cliques no WhatsApp e 0 checkout; a venda pelo site
// (EAD e /contratar) nunca faturou. O único contrato real no portal é uma implantação
// de ISO 9001 em indústria, fechada por conversa e aguardando assinatura (o outro era
// dado de teste, apagado em 12/12); não há fonte pública com contato dessas indústrias.
// A base que existe inteira, com gatilho de data, é a do PBQP-H: 143
// construtoras do SiAC a até 300 km de Passo Fundo, 127 com e-mail público e 115 com
// certificado vencendo em até 12 meses. O canal (e-mail de prospecção) foi aprovado
// pelo Daniel em 20/11 e nunca foi ao ar.
//
// Sem .md (decisão de 18/11): tudo aqui é usado pelos e-mails (growth/mensageria.js),
// pelo lote automático e pelo painel de crescimento (growth/painel.js).

import { calculaPreco } from '../consultoria/preco.js';

export const OFERTA = {
  servico: 'auditoria-interna',
  nome: 'Auditoria interna do PBQP-H',
  horas: 16,
  publico: 'Construtoras com PBQP-H no RS, a até 300 km de Passo Fundo pela estrada, com a auditoria da certificadora chegando',
  canal: 'E-mail de prospecção a partir do cadastro público do SiAC (3 e-mails em 10 dias, descadastro em 1 clique)',
  caminho: '/contratar?servico=auditoria-interna',
};

// Preço para a conta pela regra do site, no menor porte (até 20 funcionários): é o
// "a partir de" honesto, porque o porte só a empresa informa.
export function precoAPartirDe(km) {
  const p = calculaPreco({ servico: OFERTA.servico, funcionarios: 10, km: Number(km) });
  return p.erro ? null : p.total;
}

// Lote automático: o Daniel não inicia empresa à mão (decisão de 01/12/2026, "tarefas não
// vou executar"). Com OUTBOUND_ATIVO + OUTBOUND_REMETENTE + OUTBOUND_AUTO_LOTE=N, o app
// inicia N contas por dia útil, das de maior pontuação (certificado mais perto de vencer).
export const LOTE_PADRAO_SUGERIDO = 10;

export const EXPERIMENTO = {
  hipotese: 'Construtora com auditoria da certificadora nos próximos meses compra a auditoria interna com preço fechado quando recebe, por e-mail, a data do próprio certificado e o link para contratar.',
  acao: `${LOTE_PADRAO_SUGERIDO} construtoras novas por dia útil, das que vencem antes; 3 e-mails em 10 dias; link direto para ${OFERTA.caminho}.`,
  indicador: 'Contas que clicaram e checkouts do canal "outbound"; venda só pelo webhook do Asaas.',
  metaSemana1: { contasIniciadas: 50, contasQueClicaram: 5, checkouts: 1 },
  criterios: [
    'PAUSAR se erro de envio passar de 5% dos e-mails (domínio ou lista com problema).',
    'PAUSAR se descadastro passar de 10% das contas iniciadas.',
    'TROCAR O TEXTO se 50 contas iniciadas não derem nenhum clique.',
    'ABANDONAR A OFERTA se a base inteira (120+ contas) passar pela sequência sem nenhum checkout.',
    'CONTINUAR com 5+ contas que clicaram ou 1 checkout na primeira semana.',
  ],
};

// Lê o placar e devolve a decisão do experimento, pelos critérios acima.
export function veredito(p) {
  const env = p.mensagens.enviados || 0, ini = p.contas.iniciadas || 0;
  if (!env) return { fase: 'parado', texto: 'Nenhum e-mail de prospecção enviado ainda.' };
  if ((p.mensagens.erros || 0) / (env + (p.mensagens.erros || 0)) > 0.05) return { fase: 'pausar', texto: 'Erro de envio acima de 5%: pausar (OUTBOUND_AUTO_LOTE=0) e conferir o domínio no Resend.' };
  if (ini && (p.contas.sairam || 0) / ini > 0.10) return { fase: 'pausar', texto: 'Descadastro acima de 10% das contas: pausar e revisar o texto.' };
  if (p.conversoes.vendas > 0) return { fase: 'continuar', texto: `${p.conversoes.vendas} venda(s) pelo canal: continuar.` };
  if (p.conversoes.checkouts > 0 || (p.mensagens.contasClicaram || 0) >= 5) return { fase: 'continuar', texto: 'Meta da semana atingida (checkout ou 5+ contas que clicaram): continuar.' };
  if (ini >= 120 && !p.conversoes.checkouts) return { fase: 'abandonar', texto: 'Base inteira passou pela sequência sem checkout: abandonar a oferta.' };
  if (ini >= 50 && !(p.mensagens.contasClicaram || 0)) return { fase: 'trocar', texto: '50 contas sem nenhum clique: trocar assunto e texto.' };
  return { fase: 'andamento', texto: `Em andamento: ${ini} conta(s) iniciada(s), ${p.mensagens.contasClicaram || 0} clicaram.` };
}

// Objeções da oferta, com a resposta. Só fato: a regra de preço é a do site e a
// imparcialidade está na ISO 9001 (9.2.2) e nas regras de certificação.
export const RESPOSTAS = [
  ['Já fazemos a auditoria interna com a equipe', 'Ótimo. A ISO 9001 pede objetividade e imparcialidade na auditoria interna (9.2.2), e quem é de fora enxerga o que a rotina esconde. Se fizer sentido num ciclo, o preço está no site.'],
  ['Já temos consultor', 'Sem problema. Se ele implantou o sistema, não deve auditar o próprio trabalho; a auditoria interna pode ser feita por mim, e ele segue na manutenção.'],
  ['Está caro / sem verba agora', 'São 16 h presenciais com deslocamento, hospedagem e alimentação incluídos, pela regra do site (R$ 180/h + porte e distância). Dá para pagar em até 12x no cartão ou boleto, com juros a partir de 2 parcelas.'],
  ['A equipe está toda em obra', 'A auditoria acontece em parte na obra, com quem está lá. No escritório eu vejo documentos e registros com quem cuida da qualidade.'],
  ['A certificadora já nos orienta', 'A certificadora não pode prestar consultoria para quem ela audita: é regra de imparcialidade. Ela aponta a não conformidade; a auditoria interna é para achar antes dela.'],
  ['Ainda falta muito para a auditoria', 'A auditoria interna tem de estar feita e as não conformidades tratadas antes da certificadora. Com um ou dois meses de folga dá tempo de corrigir.'],
];

// Quando a construtora responde o e-mail ou chama no WhatsApp: o fechamento é humano.
export const ROTEIRO_RESPOSTA = [
  'Confirmar a data da auditoria da certificadora e quem cuida da qualidade.',
  'Perguntar quantas obras estão em andamento e se ficou não conformidade aberta da última auditoria.',
  'Mandar o link do preço: anderstech.net/contratar?servico=auditoria-interna. O contrato é aceito e pago lá (Pix, cartão ou boleto).',
  'Combinar a data da auditoria interna com folga antes da certificadora.',
];

// Base existente (12/12/2026: 4 leads sem resposta, 0 checkout abandonado, 0 estorno).
// Checkout abandonado e cobrança vencida já têm régua automática (growth/mensageria.js).
export const MENSAGENS_BASE = {
  lead_sem_resposta: 'Olá! Aqui é o Daniel Anders, da Anders Tech. Vi que você baixou um material nosso sobre a ISO 9001. Ficou alguma dúvida para a sua empresa? Se quiser, te digo em 5 minutos o que falta para a certificação.',
  checkout_abandonado: '(automático) régua checkout-1h e checkout-24h, com o link da fatura.',
  cobranca_vencida: '(automático) régua cobranca-vencida, com o link da fatura.',
  estornou: 'Olá! Aqui é o Daniel Anders. Vi que o pedido foi estornado. Pode me contar o que pesou na decisão? Quero entender para melhorar.',
};

// Placar de controle (a "tabela de contatos, respostas, oportunidades e vendas"), só agregado.
export async function placar(sql) {
  const [contas, mensagens, conversoes] = await Promise.all([
    sql`SELECT COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE email IS NOT NULL)::int AS com_email,
               COUNT(*) FILTER (WHERE status = 'novo' AND email IS NOT NULL)::int AS na_fila,
               COUNT(*) FILTER (WHERE status <> 'novo')::int AS iniciadas,
               COUNT(*) FILTER (WHERE status = 'respondeu')::int AS responderam,
               COUNT(*) FILTER (WHERE status = 'cliente')::int AS clientes,
               COUNT(*) FILTER (WHERE status = 'sair')::int AS sairam,
               MAX(atualizado_em) AS ultima_mudanca
          FROM outbound_contas`,
    sql`SELECT COUNT(*) FILTER (WHERE status = 'enviada')::int AS enviados,
               COUNT(*) FILTER (WHERE status = 'erro')::int AS erros,
               COUNT(*) FILTER (WHERE status = 'agendada')::int AS agendados,
               COUNT(DISTINCT ref_id) FILTER (WHERE cliques > 0)::int AS contas_clicaram,
               MIN(enviada_em) AS primeiro_envio
          FROM mensagens WHERE tipo = 'outbound'`,
    sql`SELECT COUNT(*) FILTER (WHERE evento = 'checkout_started')::int AS checkouts,
               COUNT(*) FILTER (WHERE evento = 'payment_succeeded')::int AS vendas,
               COALESCE(SUM(CASE evento WHEN 'payment_succeeded' THEN valor WHEN 'payment_refunded' THEN -valor END), 0)::float AS receita
          FROM conversoes WHERE canal = 'outbound'`,
  ]);
  const m = mensagens[0] || {};
  const p = {
    contas: contas[0] || {},
    mensagens: { enviados: m.enviados, erros: m.erros, agendados: m.agendados, contasClicaram: m.contas_clicaram, primeiroEnvio: m.primeiro_envio },
    conversoes: conversoes[0] || { checkouts: 0, vendas: 0, receita: 0 },
  };
  return { ...p, veredito: veredito(p) };
}
