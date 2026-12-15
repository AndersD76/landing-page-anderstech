// ── Mensageria: outbound, régua e tarefas ────────────────────────────────────
// Uma fila só (`mensagens`). O conteúdo é montado NA HORA DO ENVIO a partir da
// chave do modelo, e a condição é conferida no último instante: se o pedido já
// foi pago, o lembrete de checkout não sai; se a pessoa pediu para sair, nada sai.
//
// DESLIGADO POR PADRÃO. Em 21/09/2026 o Anders não quis resposta automática nem
// régua; em 20/11/2026 decidiu ligar régua e outbound (o outbound só sai para a
// empresa que ele iniciar em /admin/operacao). Em 01/12/2026: "tarefas não vou executar".
// Desde 12/12/2026 o outbound pode iniciar sozinho (lote automático, comercial/index.js)
// e a sequência não tem mais tarefa de ligação. Envia só com:
//   OUTBOUND_ATIVO=true + OUTBOUND_REMETENTE  (domínio secundário verificado no Resend)
//   OUTBOUND_AUTO_LOTE=N                      (opcional: N contas novas por dia útil, sem clique)
//   REGUA_ATIVA=true                          (isca, checkout abandonado em 1 h/24 h, cobrança vencida, indicação)
//   EMAIL_RECUPERACAO_PAGAMENTO=true          (além da régua: checkout em 72 h, cartão recusado, parcela vencida)
// Sequências novas de 15/12/2026 (onboarding, fim da aula grátis, reconquista): cada uma
// com flag própria, desligada por padrão (SEQUENCIAS, no fim do arquivo).
// Toda mensagem: 1 objetivo, 1 CTA, UTM, clique rastreado e descadastro em 1 clique
// (link + cabeçalho List-Unsubscribe-Post, RFC 8058).

import crypto from 'node:crypto';
import { layout, esc } from '../emails.js';
import { EMPRESA, waLink } from '../config/empresa.js';
import { moeda, qtd, TEXTO_GARANTIA } from '../ead/render.js';
import { precoAnterior } from '../ead/catalogo.js';
import { OFERTA, precoAPartirDe } from '../comercial/index.js';

const SITE = 'https://anderstech.net';
const flag = (n) => process.env[n] === 'true';
export const outboundAtivo = () => flag('OUTBOUND_ATIVO') && !!process.env.OUTBOUND_REMETENTE;
export const reguaAtiva = () => flag('REGUA_ATIVA');
// E-mails de recuperação de pagamento criados em 13/12/2026 (checkout em 72 h, cartão
// recusado, parcela vencida D0/D5). Em produção a REGUA_ATIVA já está ligada: sem esta
// flag própria, o deploy passaria a mandar e-mail novo a cliente real sem o dono ter
// aprovado o texto (regra da operação de 15/12/2026). Só "true" liga, e só com a régua.
export const recuperacaoPagamentoAtiva = () => reguaAtiva() && flag('EMAIL_RECUPERACAO_PAGAMENTO');
// E-mail de quem concluiu a aula grátis do EAD (tipo 'aluno', 08/12/2026). Ligado
// por padrão: vai só para quem criou a conta de aluno e fez a aula, com descadastro
// em 1 clique. Para desligar: EAD_EMAIL_AULA_GRATIS=false no Railway.
export const emailAulaGratisAtivo = () => process.env.EAD_EMAIL_AULA_GRATIS !== 'false';

const HORA = 3600_000, DIA = 24 * HORA;

// ── Utilidades ──
function token() { return crypto.randomBytes(18).toString('hex'); }
export const normEmail = (e) => (e ? String(e).trim().toLowerCase() : null);

// Próximo horário comercial em Brasília (seg–sex, 8h–18h) a partir de `ms`.
export function janelaComercial(ms) {
  const BR = -3 * HORA;
  let d = new Date(ms + BR);
  for (let i = 0; i < 14; i++) {
    const dow = d.getUTCDay(), h = d.getUTCHours();
    if (dow >= 1 && dow <= 5 && h >= 8 && h < 18) return d.getTime() - BR;
    if (dow >= 1 && dow <= 5 && h < 8) { d.setUTCHours(8, 0, 0, 0); continue; }
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 8, 0, 0));
  }
  return ms;
}

// Link rastreado: /m/<token>?u=<caminho interno com UTM>.
function link(tok, caminho, campanha, conteudo) {
  const sep = caminho.includes('?') ? '&' : '?';
  const destino = `${caminho}${sep}utm_source=anderstech&utm_medium=email&utm_campaign=${campanha}&utm_content=${conteudo}`;
  return `${SITE}/m/${tok}?u=${encodeURIComponent(destino)}`;
}

function rodape(tok) {
  return `<hr class="divider"><p style="font-size:12px;color:#8190ac">Você recebeu esta mensagem de ${esc(EMPRESA.nome)} (CNPJ ${esc(EMPRESA.cnpj)}). `
    + `<a href="${SITE}/sair/${tok}" style="color:#8190ac">Não quero mais receber</a> — um clique e pronto.</p>`;
}

const corpo = (tok, html) => layout(`<div class="body">${html}${rodape(tok)}</div>`);
const btn = (href, txt) => `<a href="${href}" class="cta">${esc(txt)}</a>`;

// ── Modelos ──
// Cada modelo: assunto(p), html(tok, p). `p` são os params gravados na fila.
const mes = (iso) => iso ? new Date(iso + 'T12:00:00-03:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) : 'em breve';
const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (iso) => { const d = new Date(String(iso).slice(0, 10) + 'T12:00:00-03:00'); return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString('pt-BR'); };
// Preço "a partir de" pela regra do site, para a distância da conta (comercial/index.js).
const frasePreco = (p) => {
  const v = precoAPartirDe(p.km);
  return v ? `Para vocês fica a partir de <b>${brl(v)}</b> (até 20 funcionários), à vista no Pix ou em até 12x no cartão ou boleto. ` : '';
};
const linkOferta = (t, p, conteudo) => link(t, OFERTA.caminho, 'outbound-pbqph-' + (p.segmento || 'c'), conteudo);

export const MODELOS = {
  // Outbound PBQP-H — segmento A (certificado vence nos próximos 12 meses), B (vencido no
  // snapshot) e C (estável). Oferta única: auditoria interna (comercial/index.js).
  // Textos aprovados pelo Daniel em 12/12/2026; nada sai antes de OUTBOUND_ATIVO.
  'out-a-1': {
    assunto: (p) => `PBQP-H da ${p.empresa} vence em ${mes(p.validade)}`,
    html: (t, p) => `<p>Olá.</p><p>Pelo cadastro público do SiAC, o certificado PBQP-H da <b>${esc(p.empresa)}</b> vence em ${mes(p.validade)}. Antes da auditoria da certificadora, a auditoria interna do ciclo precisa estar feita e registrada.</p><p>Eu faço essa auditoria interna: 16 horas presenciais, no escritório e na obra, com relatório das constatações para dar tempo de corrigir antes da certificadora. Atendo a partir de Passo Fundo, a ${esc(p.km)} km de vocês, com o deslocamento incluído.</p><p>${frasePreco(p)}O preço exato e a contratação estão no site:</p>${btn(linkOferta(t, p, 'e1'), 'Ver o preço e contratar')}<p>Daniel Anders · Anders Tech · WhatsApp ${esc(EMPRESA.whatsappFormatado)}</p>`,
  },
  'out-a-2': {
    assunto: (p) => `Re: PBQP-H da ${p.empresa}`,
    html: (t, p) => `<p>Complementando: na auditoria interna eu passo, com a equipe, pelos requisitos do SiAC no escritório e na obra: controle de documentos e registros, inspeção de materiais e de serviços e o tratamento das não conformidades da última auditoria.</p><p>A data vocês escolhem, com folga antes da certificadora. A contratação é direta pelo site:</p>${btn(linkOferta(t, p, 'e2'), 'Ver o preço da auditoria interna')}<p>Daniel</p>`,
  },
  'out-a-4': {
    assunto: (p) => `Re: PBQP-H da ${p.empresa}`,
    html: (t, p) => `<p>Último contato meu sobre isso, para não lotar sua caixa. Se a auditoria interna já está encaminhada, ótimo. Se ficar apertada perto da data da certificadora, o preço e a contratação estão aqui, ou é só responder este e-mail:</p>${btn(linkOferta(t, p, 'e4'), 'Ver o preço')}<p>Daniel</p>`,
  },
  'out-b-1': {
    assunto: (p) => `PBQP-H da ${p.empresa}: renovado?`,
    html: (t, p) => `<p>Olá.</p><p>No cadastro do SiAC que consultei, o PBQP-H da <b>${esc(p.empresa)}</b> aparecia com validade em ${mes(p.validade)}. Se já renovaram, desconsidere.</p><p>Se a renovação ficou parada, o primeiro passo é uma auditoria interna para saber o que falta: 16 horas presenciais, com relatório das constatações. Atendo a partir de Passo Fundo (${esc(p.km)} km), com o deslocamento incluído.</p><p>${frasePreco(p)}</p>${btn(linkOferta(t, p, 'e1'), 'Ver o preço e contratar')}<p>Daniel Anders · Anders Tech · WhatsApp ${esc(EMPRESA.whatsappFormatado)}</p>`,
  },
  'out-c-1': {
    assunto: (p) => `Auditoria interna do PBQP-H na ${p.empresa}`,
    html: (t, p) => `<p>Olá.</p><p>Pelo cadastro do SiAC, a <b>${esc(p.empresa)}</b> tem PBQP-H vigente até ${mes(p.validade)}. Entre uma auditoria da certificadora e outra, o sistema pede auditoria interna a intervalos planejados, com registro.</p><p>Eu faço essa auditoria: 16 horas presenciais, no escritório e na obra, com relatório das constatações. ${frasePreco(p)}</p>${btn(linkOferta(t, p, 'e1'), 'Ver o preço e contratar')}<p>Daniel Anders · Anders Tech · WhatsApp ${esc(EMPRESA.whatsappFormatado)}</p>`,
  },

  // Régua da isca de transição ISO 9001:2026 (o 1º e-mail, com o resultado, sai
  // na hora pelo /api/contact). Mais 4, terminando na oferta.
  'isca-2026-2': {
    assunto: () => 'O ponto da ISO 9001:2026 que mais reprova na transição',
    html: (t, p) => `<p>${p.nome ? esc(p.nome) + ', o' : 'O'} ajuste mais esquecido da versão 2026 é o 6.1: riscos e oportunidades viraram três requisitos (levantar, agir nos riscos, agir nas oportunidades). Oportunidade tem plano próprio, não é "risco positivo".</p>${btn(link(t, '/iso-9001-2026', 'regua-isca-2026', 'm2'), 'Ver as mudanças requisito a requisito')}`,
  },
  'isca-2026-3': {
    assunto: () => 'Pergunte isto à sua certificadora esta semana',
    html: (t) => `<p>Três perguntas: quando vocês estarão acreditados para a ISO 9001:2026? Em qual auditoria fazemos a transição? Ela pode ser remota? Pelo cronograma oficial, as decisões de acreditação vão até 30/09/2027 e a transição pode ser remota.</p>${btn(link(t, '/iso-9001-2026', 'regua-isca-2026', 'm3'), 'Ver o cronograma oficial')}`,
  },
  'isca-2026-4': {
    assunto: () => 'Refaça o diagnóstico depois dos ajustes',
    html: (t, p) => `<p>Seu diagnóstico abre com as mesmas respostas. Depois de cada ajuste, atualize e veja o percentual subir. Mande o link para a diretoria: é a forma mais rápida de alinhar o que falta.</p>${btn(p.url ? `${SITE}/m/${t}?u=${encodeURIComponent(String(p.url).replace(/^https?:\/\/[^/]+/, '') + '&utm_source=anderstech&utm_medium=email&utm_campaign=regua-isca-2026&utm_content=m4')}` : link(t, '/transicao-iso-9001-2026', 'regua-isca-2026', 'm4'), 'Abrir meu diagnóstico')}`,
  },
  'isca-2026-5': {
    assunto: () => 'Quer ajuda para fechar as lacunas da transição?',
    html: (t) => `<p>Se fizer sentido ter alguém do lado para fechar as lacunas antes da auditoria, o preço da consultoria sai na hora pelo porte e pela cidade da empresa. Atendo presencialmente a até 300 km de Passo Fundo.</p>${btn(link(t, '/contratar?servico=iso-9001', 'regua-isca-2026', 'm5'), 'Ver o preço')}<p>Daniel Anders · ${esc(EMPRESA.whatsappFormatado)}</p>`,
  },

  // Régua das iscas do motor orgânico (5 e-mails do cluster, terminando na oferta).
  // Só para quem marcou o opt-in de marketing (organico/iscas.js).
  'org-1': {
    assunto: (p) => `${p.nome ? p.nome + ', o' : 'O'} primeiro passo depois do material`,
    html: (t, p) => `<p>Obrigado por baixar o material. O primeiro passo é aplicar num processo só, não na empresa inteira: escolha o que mais gera retrabalho ou reclamação e comece por ele.</p>${btn(link(t, p.pilar || '/iso-9001', 'regua-isca-' + (p.isca || 'org'), 'm1'), 'Ver o guia completo')}`,
  },
  'org-2': {
    assunto: () => 'O erro que mais aparece em auditoria',
    html: (t, p) => `<p>Em auditoria, o que mais derruba empresa não é falta de documento: é documento que não bate com a rotina. Antes da auditoria, confira se o que está escrito é o que o chão de fábrica faz.</p>${btn(link(t, '/norma-iso-9001', 'regua-isca-' + (p.isca || 'org'), 'm2'), 'Ver os requisitos explicados')}`,
  },
  'org-3': {
    assunto: () => 'Como medir se o ajuste funcionou',
    html: (t, p) => `<p>Todo ajuste precisa de um número antes e depois: reclamações por mês, retrabalho, prazo. Sem isso, não dá para mostrar eficácia ao auditor nem à diretoria.</p>${btn(link(t, '/transicao-iso-9001-2026', 'regua-isca-' + (p.isca || 'org'), 'm3'), 'Fazer o diagnóstico grátis')}`,
  },
  'org-4': {
    assunto: () => 'Um exemplo prático, passo a passo',
    html: (t, p) => `<p>Veja o requisito correspondente explicado com o que o auditor pede como evidência e os erros mais comuns:</p>${btn(link(t, p.pilar || '/norma-iso-9001', 'regua-isca-' + (p.isca || 'org'), 'm4'), 'Ver o exemplo')}`,
  },
  'org-5': {
    assunto: () => 'Quer ajuda para aplicar na sua empresa?',
    html: (t, p) => `<p>Se fizer sentido ter alguém do lado, o preço da consultoria sai na hora pelo porte e pela cidade da empresa. Atendo presencialmente a até 300 km de Passo Fundo.</p>${btn(link(t, p.comercial || '/contratar', 'regua-isca-' + (p.isca || 'org'), 'm5'), 'Ver o preço')}<p>Daniel Anders · ${esc(EMPRESA.whatsappFormatado)}</p>`,
  },

  // Checkout abandonado (1 h e 24 h) e cobrança vencida.
  'checkout-1h': {
    assunto: (p) => `Seu pedido ficou pela metade: ${p.produto}`,
    html: (t, p) => `<p>O pagamento de <b>${esc(p.produto)}</b> ainda não foi concluído. O link da cobrança continua valendo:</p>${p.fatura ? btn(p.fatura, 'Concluir o pagamento') : btn(link(t, p.voltar || '/', 'regua-checkout', '1h'), 'Voltar ao pedido')}<p>Se travou em alguma etapa, responda este e-mail.</p>`,
  },
  'checkout-24h': {
    assunto: (p) => `Ainda quer ${p.produto}?`,
    html: (t, p) => `<p>Passando só para lembrar do pedido de <b>${esc(p.produto)}</b>. Se mudou de ideia, tudo bem: é só ignorar.</p>${p.fatura ? btn(p.fatura, 'Concluir o pagamento') : btn(link(t, p.voltar || '/', 'regua-checkout', '24h'), 'Voltar ao pedido')}`,
  },
  // 3º toque (13/12/2026): transacional, sobre um pedido que a própria pessoa abriu.
  // Sai só se o pedido continuar pendente (aindaFazSentido) e é o último.
  'checkout-72h': {
    assunto: (p) => `Último lembrete: ${p.produto}`,
    html: (t, p) => `<p>O pedido de <b>${esc(p.produto)}</b> continua aberto. Este é o último lembrete: depois dele, não mandamos mais nada sobre este pedido.</p>${p.fatura ? btn(p.fatura, 'Concluir o pagamento') : btn(link(t, p.voltar || '/', 'regua-checkout', '72h'), 'Voltar ao pedido')}<p>Se a forma de pagamento foi o problema, responda este e-mail.</p>`,
  },
  // Cartão recusado pelo emissor ou pela análise de risco (evento do Asaas). A mesma
  // fatura aceita outro cartão; no site dá para trocar para Pix ou boleto.
  'cartao-recusado': {
    assunto: (p) => `O cartão não foi aprovado: ${p.produto}`,
    html: (t, p) => `<p>O pagamento de <b>${esc(p.produto)}</b> no cartão não foi aprovado. Nenhum valor foi cobrado.</p><p>Dá para tentar de novo com outro cartão na mesma página de pagamento, ou voltar ao pedido e escolher Pix ou boleto.</p>${p.fatura ? btn(p.fatura, 'Tentar de novo') : ''}<p><a href="${link(t, p.voltar || '/', 'regua-recusa', 'voltar')}">Voltar ao pedido e trocar a forma de pagamento</a></p>`,
  },
  // Conta criada pelo "Comprar agora" sem chegar a gerar o pedido (12/12/2026): sem
  // pedido não há lembrete de checkout, e o cadastro antes do pagamento criou esse vão.
  'cadastro-compra-1h': {
    assunto: (p) => `Falta só o pagamento: ${p.produto}`,
    html: (t, p) => `<p>Sua conta já está criada. Para liberar todas as aulas de <b>${esc(p.produto)}</b>, falta só o pagamento, no Pix, cartão ou boleto, com garantia de 7 dias.</p>${btn(link(t, p.voltar || '/ead/cursos', 'regua-cadastro', '1h'), 'Ir para o pagamento')}<p>Prefere conhecer antes? A 1ª aula é grátis com a sua conta: <a href="${link(t, p.aula || '/ead/cursos', 'regua-cadastro', '1h-aula')}">fazer a 1ª aula</a>.</p>`,
  },
  'cadastro-compra-24h': {
    assunto: (p) => `Ainda quer ${p.produto}?`,
    html: (t, p) => `<p>Último lembrete sobre <b>${esc(p.produto)}</b>: o curso é online, no seu ritmo, com certificado, e a garantia de 7 dias devolve o valor se não gostar.</p>${btn(link(t, p.voltar || '/ead/cursos', 'regua-cadastro', '24h'), 'Concluir a compra')}`,
  },
  'cobranca-vencida': {
    assunto: (p) => `Pagamento não identificado: ${p.produto}`,
    html: (t, p) => `<p>A cobrança de <b>${esc(p.produto)}</b> venceu sem pagamento identificado. Se já pagou, desconsidere. Se quiser outra forma de pagamento, responda este e-mail.</p>${p.fatura ? btn(p.fatura, 'Ver a cobrança') : ''}`,
  },
  // Parcela da consultoria vencida depois do pedido aprovado (consultoria_parcelas).
  // Texto só factual: qual parcela, valor, vencimento e o link da fatura no Asaas.
  'parcela-vencida': {
    assunto: (p) => `Parcela ${p.numero || ''}${p.total ? ' de ' + p.total : ''} em aberto: ${p.produto}`,
    html: (t, p) => `<p>A parcela ${p.numero ? '<b>' + esc(p.numero) + (p.total ? ' de ' + esc(p.total) : '') + '</b> ' : ''}de <b>${esc(p.produto)}</b>${p.valor ? ', no valor de <b>' + brl(p.valor) + '</b>' : ''}, venceu${p.vencimento ? ' em ' + esc(dataBR(p.vencimento)) : ''} sem pagamento identificado. Se já pagou, desconsidere.</p>${p.fatura ? btn(p.fatura, 'Ver a fatura e pagar') : ''}<p>Se precisar de outra data ou forma de pagamento, responda este e-mail.</p>`,
  },
  'parcela-vencida-d5': {
    assunto: (p) => `Lembrete: parcela ${p.numero || ''} em aberto: ${p.produto}`,
    html: (t, p) => `<p>A parcela ${p.numero ? esc(p.numero) + (p.total ? ' de ' + esc(p.total) : '') + ' ' : ''}de <b>${esc(p.produto)}</b>${p.valor ? ' (' + brl(p.valor) + ')' : ''} continua em aberto${p.vencimento ? ' desde ' + esc(dataBR(p.vencimento)) : ''}. Se já pagou, desconsidere: a baixa do boleto pode levar até 3 dias úteis.</p>${p.fatura ? btn(p.fatura, 'Ver a fatura e pagar') : ''}`,
  },
  'indicacao-45d': {
    assunto: () => 'Uma pergunta rápida sobre a consultoria',
    html: (t) => `<p>Faz pouco mais de um mês que começamos. Se o trabalho está ajudando, uma indicação para outra empresa que precise de ISO 9001 ou PBQP-H faz muita diferença para mim.</p>${btn(link(t, '/', 'regua-indicacao', 'm1'), 'Mandar o site para quem precisa')}<p>E se algo não está bom, me conte respondendo este e-mail.</p>`,
  },

  // 24 h depois de concluir a aula grátis do EAD, se não comprou (tipo 'aluno').
  // Os números saem do banco na hora do envio (dadosAulaGratis), nunca de quando
  // a aula foi concluída: preço ou aulas podem ter mudado no meio do caminho.
  'ead-aula1-24h': {
    assunto: (p) => `${p.nome ? p.nome + ', você' : 'Você'} concluiu a 1ª aula de ${p.titulo}`,
    html: (t, p) => {
      const resto = Math.max((p.total_aulas || 0) - 1, 0);
      const itens = [`mais ${qtd(resto, 'aula', 'aulas')} em ${qtd(p.total_modulos, 'módulo', 'módulos')}`, p.modelos ? `${qtd(p.modelos, 'modelo', 'modelos')} para baixar` : null,
        'avaliação final e certificado de conclusão em PDF, com código de verificação'].filter(Boolean).join(', ');
      return `<p>Olá${p.nome ? ', ' + esc(p.nome) : ''}.</p>`
        + `<p>Você concluiu a 1ª aula do curso <b>${esc(p.titulo)}</b>. O curso completo tem ${esc(itens)}.${p.carga_horaria ? ` Carga horária: ${esc(p.carga_horaria)}.` : ''}</p>`
        + `<div class="meta">${p.preco_original ? `<s>${moeda(p.preco_original)}</s> ` : ''}<b>${moeda(p.preco)}</b> no Pix, cartão ou boleto.<br>${esc(TEXTO_GARANTIA)}</div>`
        + btn(link(t, '/ead/checkout/' + p.slug, 'aula-gratis', 'aula1-24h'), 'Continuar o curso completo')
        + `<p>Quer rever a aula antes? <a href="${link(t, '/ead/player/' + p.slug, 'aula-gratis', 'aula1-rever')}">Abrir a 1ª aula</a>.</p>`
        // A promessa do rodapé acompanha a flag: com a sequência ligada são até 3 e-mails.
        + `<p style="font-size:13px">Você recebe este e-mail porque criou a conta de aluno em anderstech.net e concluiu a aula grátis. ${p.seq ? 'São no máximo 3 sobre este curso.' : 'É o único sobre este curso.'}</p>`;
    },
  },

  // ══ Sequências de marketing da frente D (15/12/2026) ══════════════════════
  // Bloco próprio no fim do objeto: a frente A acrescenta modelos transacionais
  // acima. Cada sequência tem flag própria em SEQUENCIAS (fim do arquivo),
  // DESLIGADA por padrão. Os números (aulas, progresso, preço) saem do banco na
  // hora do envio; nada de resultado, depoimento ou prazo inventado.

  // Fim da aula grátis: mais 2 e-mails depois do ead-aula1-24h (EAD_EMAIL_AULA_GRATIS_SEQ).
  'ead-aula1-d3': {
    assunto: (p) => `O que vem depois da 1ª aula de ${p.titulo}`,
    html: (t, p) => `<p>Olá${p.nome ? ', ' + esc(p.nome) : ''}.</p>`
      + `<p>Você fez a 1ª aula do curso <b>${esc(p.titulo)}</b>. Os módulos do curso completo:</p>`
      + `<ul>${(p.modulos || []).slice(0, 8).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`
      + `<p>São ${qtd(p.total_aulas, 'aula', 'aulas')} no seu ritmo${p.modelos ? `, ${qtd(p.modelos, 'modelo', 'modelos')} para baixar` : ''}, avaliação final e certificado em PDF com código de verificação.</p>`
      + btn(link(t, '/ead/curso/' + p.slug, 'aula-gratis', 'aula1-d3'), 'Ver o conteúdo completo')
      + `<p>Dúvida antes de decidir? <a href="${waLink(`Olá! Vim pelo e-mail da aula grátis do curso ${p.titulo}`)}">Pergunte no WhatsApp</a>.</p>`
      + '<p style="font-size:13px">Você recebe este e-mail porque criou a conta de aluno e concluiu a aula grátis. São no máximo 3 sobre este curso.</p>',
  },
  'ead-aula1-d7': {
    assunto: (p) => `Último e-mail sobre ${p.titulo}`,
    html: (t, p) => `<p>Olá${p.nome ? ', ' + esc(p.nome) : ''}.</p>`
      + `<p>Este é o último e-mail sobre o curso <b>${esc(p.titulo)}</b>. Se quiser continuar de onde a 1ª aula parou:</p>`
      + `<div class="meta"><b>${moeda(p.preco)}</b> no Pix, cartão ou boleto.<br>${esc(TEXTO_GARANTIA)}</div>`
      + btn(link(t, '/ead/checkout/' + p.slug, 'aula-gratis', 'aula1-d7'), 'Continuar o curso completo')
      + '<p style="font-size:13px">Depois deste, nenhum outro e-mail sobre este curso.</p>',
  },

  // Onboarding do aluno matriculado: 7 e-mails em 30 dias (EAD_EMAIL_ONBOARDING).
  // Param a param vem de dadosOnboarding: progresso real e a próxima aula.
  'onb-1': {
    assunto: (p) => `Comece por aqui: ${p.titulo}`,
    html: (t, p) => `<p>Olá${p.nome ? ', ' + esc(p.nome) : ''}.</p>`
      + `<p>Seu acesso ao curso <b>${esc(p.titulo)}</b> está liberado. Como funciona: ${qtd(p.total_aulas, 'aula', 'aulas')} no seu ritmo; ao terminar cada uma, marque como concluída e o progresso fica salvo.${p.modelos ? ` Ao longo do curso há ${qtd(p.modelos, 'modelo', 'modelos')} para baixar e usar na empresa.` : ''} No fim, a avaliação final libera o certificado em PDF.</p>`
      + btn(link(t, '/ead/player/' + p.slug, 'onboarding-ead', 'd1'), p.concluidas ? 'Continuar de onde parei' : 'Abrir a 1ª aula')
      + `<p style="font-size:13px">${esc(TEXTO_GARANTIA)} O pedido é feito em <a href="${link(t, '/ead/meus-cursos', 'onboarding-ead', 'd1-garantia')}">Meus cursos</a>.</p>`,
  },
  'onb-2': {
    assunto: (p) => p.modelos ? `Os modelos do curso ${p.titulo} são para usar` : `Como aproveitar melhor o curso ${p.titulo}`,
    html: (t, p) => `<p>${p.modelos ? `O curso tem ${qtd(p.modelos, 'modelo', 'modelos')} para baixar, na aula em que cada um é explicado. Baixe e preencha com um caso da sua empresa enquanto assiste: é o jeito mais rápido de o conteúdo virar rotina.` : 'Ao fim de cada aula, anote um exemplo da sua empresa onde aquilo se aplica. É o jeito mais rápido de o conteúdo virar rotina.'}</p>`
      + `<p>Você está em ${p.concluidas} de ${p.total_aulas} aulas.${p.proxima ? ` Próxima: <b>${esc(p.proxima)}</b>.` : ''}</p>`
      + btn(link(t, '/ead/player/' + p.slug, 'onboarding-ead', 'd3'), 'Continuar o curso'),
  },
  'onb-3': {
    assunto: (p) => `Seu progresso: ${p.concluidas} de ${p.total_aulas} aulas`,
    html: (t, p) => `<p>Seu progresso no curso <b>${esc(p.titulo)}</b>: <b>${p.concluidas} de ${p.total_aulas} aulas</b> concluídas.</p>`
      + (p.proxima ? `<p>Próxima aula: <b>${esc(p.proxima)}</b>.</p>` : '<p>Você concluiu todas as aulas. Falta a avaliação final.</p>')
      + btn(link(t, '/ead/player/' + p.slug + (p.proxima ? '' : '?exam=1'), 'onboarding-ead', 'd6'), p.proxima ? 'Continuar de onde parei' : 'Fazer a avaliação final'),
  },
  'onb-4': {
    assunto: (p) => p.faltam ? `Uma aula por dia: ${qtd(p.faltam, 'dia', 'dias')} até o fim de ${p.titulo}` : `Falta a avaliação final de ${p.titulo}`,
    html: (t, p) => (p.faltam
      ? `<p>Faltam ${qtd(p.faltam, 'aula', 'aulas')} no curso <b>${esc(p.titulo)}</b>. No ritmo de uma por dia, você termina em ${qtd(p.faltam, 'dia', 'dias')}.</p>`
      : `<p>Você concluiu as aulas do curso <b>${esc(p.titulo)}</b>. Falta só a avaliação final para liberar o certificado.</p>`)
      + btn(link(t, '/ead/player/' + p.slug + (p.faltam ? '' : '?exam=1'), 'onboarding-ead', 'd10'), p.faltam ? 'Fazer a aula de hoje' : 'Fazer a avaliação final'),
  },
  'onb-5': {
    assunto: (p) => p.faltam ? `Faltam ${qtd(p.faltam, 'aula', 'aulas')} para a avaliação final` : 'Seu certificado está a uma avaliação',
    html: (t, p) => `<p>No curso <b>${esc(p.titulo)}</b>, ${p.faltam ? `faltam ${qtd(p.faltam, 'aula', 'aulas')} para a avaliação final` : 'falta só a avaliação final'}. Aprovado na avaliação, o certificado sai na hora, em PDF, com código de verificação.</p>`
      + btn(link(t, '/ead/player/' + p.slug + (p.faltam ? '' : '?exam=1'), 'onboarding-ead', 'd15'), 'Continuar'),
  },
  'onb-6': {
    assunto: () => 'Como funcionam a avaliação final e o certificado',
    html: (t, p) => `<p>Depois da última aula do curso <b>${esc(p.titulo)}</b>, a avaliação final abre no próprio player. Aprovado, você baixa o certificado de conclusão em PDF${p.carga_horaria ? `, com a carga horária de ${esc(p.carga_horaria)}` : ''} e um código que qualquer pessoa confere no site.</p>`
      + `<p>Hoje você está em ${p.concluidas} de ${p.total_aulas} aulas.</p>`
      + btn(link(t, '/ead/player/' + p.slug + (p.faltam ? '' : '?exam=1'), 'onboarding-ead', 'd22'), p.faltam ? 'Continuar o curso' : 'Fazer a avaliação final'),
  },
  'onb-7': {
    assunto: (p) => `Um mês de curso: ${p.titulo}`,
    html: (t, p) => `<p>Faz um mês que você começou o curso <b>${esc(p.titulo)}</b> e está em ${p.concluidas} de ${p.total_aulas} aulas. O acesso continua aberto, sem prazo.</p>`
      + btn(link(t, '/ead/player/' + p.slug + (p.faltam ? '' : '?exam=1'), 'onboarding-ead', 'd30'), p.faltam ? 'Continuar de onde parei' : 'Fazer a avaliação final')
      + `<p>Ficou alguma dúvida sobre o conteúdo? <a href="${waLink(`Olá! Vim pelo e-mail do curso ${p.titulo}`)}">Pergunte no WhatsApp</a>. Se a empresa quiser alguém do lado para aplicar, o <a href="${link(t, '/contratar', 'onboarding-ead', 'd30-consultoria')}">preço da consultoria</a> sai na hora no site.</p>`
      + '<p style="font-size:13px">Este é o último e-mail desta série de boas-vindas.</p>',
  },

  // Reconquista: aluno sem nenhuma atividade há 60+ dias (EMAIL_RECONQUISTA). 3 e-mails.
  'reconq-1': {
    assunto: (p) => p.titulo ? `Seu curso ${p.titulo} continua aqui` : 'Seu próximo curso na Anders Tech',
    html: (t, p) => `<p>Olá${p.nome ? ', ' + esc(p.nome) : ''}.</p>` + (p.titulo
      ? `<p>Você parou o curso <b>${esc(p.titulo)}</b> em ${p.concluidas} de ${p.total_aulas} aulas. O acesso continua aberto${p.proxima ? `; a próxima aula é <b>${esc(p.proxima)}</b>` : ''}.</p>`
        + btn(link(t, '/ead/player/' + p.slug + (p.proxima ? '' : '?exam=1'), 'reconquista', 'r1'), p.proxima ? 'Continuar de onde parei' : 'Fazer a avaliação final')
      : `<p>Você concluiu ${p.concluidos > 1 ? 'seus cursos' : 'seu curso'} na Anders Tech. ${p.outro ? `Se quiser seguir, a 1ª aula do curso <b>${esc(p.outro.titulo)}</b> é grátis com a sua conta.` : ''}</p>`
        + (p.outro ? btn(link(t, '/ead/curso/' + p.outro.slug + '/comecar', 'reconquista', 'r1'), 'Fazer a 1ª aula grátis') : btn(link(t, '/ead/cursos', 'reconquista', 'r1'), 'Ver os cursos'))),
  },
  'reconq-2': {
    assunto: (p) => p.titulo ? `${qtd(p.faltam, 'aula', 'aulas')} para o certificado de ${p.titulo}` : 'Levar o que você aprendeu para a empresa',
    html: (t, p) => (p.titulo
      ? `<p>No curso <b>${esc(p.titulo)}</b>, ${p.faltam ? `faltam ${qtd(p.faltam, 'aula', 'aulas')} e a avaliação final` : 'falta só a avaliação final'} para o certificado em PDF.</p>`
        + btn(link(t, '/ead/player/' + p.slug + (p.faltam ? '' : '?exam=1'), 'reconquista', 'r2'), 'Continuar')
      : '<p>Se a empresa quiser aplicar com alguém do lado, o preço da consultoria sai na hora no site, pelo porte e pela cidade. Atendimento presencial a até 300 km de Passo Fundo.</p>'
        + btn(link(t, '/contratar', 'reconquista', 'r2'), 'Ver o preço da consultoria')),
  },
  'reconq-3': {
    assunto: () => 'Último e-mail desta série',
    html: (t, p) => `<p>Este é o último e-mail desta série. ${p.titulo ? `O curso <b>${esc(p.titulo)}</b> continua no seu acesso, sem prazo.` : 'Seus certificados continuam disponíveis em Meus cursos.'}</p>`
      + btn(link(t, '/ead/meus-cursos', 'reconquista', 'r3'), 'Abrir Meus cursos')
      + `<p>Alguma dúvida ou sugestão de curso? <a href="${waLink('Olá! Vim pelo e-mail de reconquista dos Cursos Anders Tech')}">Fale pelo WhatsApp</a>.</p>`,
  },
};

// Só e-mail: a ligação do toque 3 saiu em 12/12/2026 (o Daniel não executa tarefa manual).
export const SEQ_OUTBOUND = {
  A: [['out-a-1', 0], ['out-a-2', 4], ['out-a-4', 10]],
  B: [['out-b-1', 0], ['out-a-2', 4], ['out-a-4', 10]],
  C: [['out-c-1', 0], ['out-a-4', 10]],
};
export const SEQ_ISCA_2026 = [['isca-2026-2', 2], ['isca-2026-3', 5], ['isca-2026-4', 9], ['isca-2026-5', 14]];

export function renderizar(chave, tok, params) {
  const m = MODELOS[chave];
  if (!m) return null;
  return { assunto: m.assunto(params), html: corpo(tok, m.html(tok, params)) };
}

// ── Fila ──
export async function agendar(sql, { tipo, chave, refTipo = null, refId = null, email = null, params = {}, quando }) {
  const tok = token();
  await sql`
    INSERT INTO mensagens (tipo, chave, ref_tipo, ref_id, email, params, token, agendada_para)
    VALUES (${tipo}, ${chave}, ${refTipo}, ${refId == null ? null : String(refId)}, ${normEmail(email)}, ${JSON.stringify(params)}::jsonb, ${tok}, ${new Date(quando).toISOString()})`;
  return tok;
}

export async function cancelarPorRef(sql, refTipo, refId, motivo = 'cancelada') {
  await sql`UPDATE mensagens SET status = ${motivo} WHERE ref_tipo = ${refTipo} AND ref_id = ${String(refId)} AND status = 'agendada'`;
}

export async function suprimir(sql, email, motivo) {
  const e = normEmail(email);
  if (!e) return;
  await sql`INSERT INTO supressao (email, motivo) VALUES (${e}, ${motivo}) ON CONFLICT (email) DO NOTHING`;
  await sql`UPDATE mensagens SET status = 'cancelada' WHERE email = ${e} AND status = 'agendada' AND tipo <> 'tarefa'`;
  await sql`UPDATE leads SET email_optout = TRUE WHERE lower(email) = ${e}`;
  await sql`UPDATE outbound_contas SET status = 'sair' WHERE lower(email) = ${e}`;
}

// Condição conferida na hora do envio. false = a mensagem perdeu o sentido.
async function aindaFazSentido(sql, m) {
  if (m.ref_tipo === 'ead_order') {
    // Quem já tem o curso (pagou por outro pedido, ex.: trocou o cartão recusado por Pix)
    // não recebe lembrete nem aviso de recusa do pedido antigo.
    const r = await sql`SELECT o.status, EXISTS (SELECT 1 FROM ead_enrollments e WHERE e.user_id = o.user_id AND e.course_id = o.course_id AND e.revogada_em IS NULL) AS tem_curso
                          FROM ead_orders o WHERE o.id = ${parseInt(m.ref_id, 10)}`;
    if (!r[0] || r[0].tem_curso) return false;
    return m.chave === 'cobranca-vencida' ? r[0].status === 'vencido' : r[0].status === 'pendente';
  }
  if (m.ref_tipo === 'consultoria_pedido') {
    const r = await sql`SELECT status FROM consultoria_pedidos WHERE id = ${parseInt(m.ref_id, 10)}`;
    if (m.chave === 'indicacao-45d') return r[0]?.status === 'aprovado';
    return m.chave === 'cobranca-vencida' ? r[0]?.status === 'vencido' : r[0]?.status === 'pendente';
  }
  if (m.ref_tipo === REF_PARCELA) {
    // Parcela paga (ou apagada) e pedido estornado encerram os lembretes.
    const r = await sql`SELECT pa.status, pe.status AS pedido FROM consultoria_parcelas pa JOIN consultoria_pedidos pe ON pe.id = pa.pedido_id
                          WHERE pa.asaas_payment_id = ${String(m.ref_id)}`;
    return r[0]?.status === 'vencido' && r[0]?.pedido === 'aprovado';
  }
  if (m.ref_tipo === REF_CADASTRO_COMPRA) {
    // Qualquer pedido do curso encerra: aprovado já comprou; pendente tem o lembrete de checkout.
    const [u, c] = String(m.ref_id || '').split(':').map(n => parseInt(n, 10));
    const r = await sql`SELECT EXISTS (SELECT 1 FROM ead_orders WHERE user_id = ${u} AND course_id = ${c}) AS tem_pedido`;
    return !r[0]?.tem_pedido;
  }
  if (m.ref_tipo === 'lead') {
    const r = await sql`SELECT status, email_optout, optin_marketing FROM leads WHERE id = ${parseInt(m.ref_id, 10)}`;
    return !!r[0] && r[0].optin_marketing && !r[0].email_optout && ['novo', 'contatado', null].includes(r[0].status);
  }
  if (m.ref_tipo === 'outbound') {
    const r = await sql`SELECT status FROM outbound_contas WHERE cnpj = ${m.ref_id}`;
    return r[0]?.status === 'em_sequencia';
  }
  return true;
}

// ── Aula grátis do EAD (ref_tipo 'ead_aula1', ref_id '<aluno>:<curso>') ──
export const REF_AULA_GRATIS = 'ead_aula1';

/**
 * Params do e-mail da aula grátis, lidos na hora do envio. null = não envia:
 * já comprou (ou está pagando, com a régua de checkout ligada), conta ou curso
 * desativado, já foi enviado, ou a fila ficou parada e o "24 h depois" passou.
 */
export async function dadosAulaGratis(sql, m, agora = Date.now()) {
  if (agora - new Date(m.agendada_para).getTime() > 3 * DIA) return null;
  const [userId, courseId] = String(m.ref_id || '').split(':').map(n => parseInt(n, 10));
  if (!Number.isInteger(userId) || !Number.isInteger(courseId)) return null;
  const r = await sql`
    SELECT u.nome, u.ativo, c.slug, c.titulo, c.preco, c.preco_original, c.carga_horaria, c.ativo AS curso_ativo,
      (SELECT COUNT(*)::int FROM ead_modules mo WHERE mo.course_id = c.id) AS total_modulos,
      (SELECT COUNT(*)::int FROM ead_lessons l JOIN ead_modules mo ON mo.id = l.module_id WHERE mo.course_id = c.id) AS total_aulas,
      (SELECT COUNT(*)::int FROM ead_lessons l JOIN ead_modules mo ON mo.id = l.module_id
        WHERE mo.course_id = c.id AND l.entregavel_titulo IS NOT NULL) AS modelos,
      EXISTS (SELECT 1 FROM ead_enrollments e WHERE e.user_id = u.id AND e.course_id = c.id AND e.revogada_em IS NULL) AS matriculado,
      EXISTS (SELECT 1 FROM ead_orders o WHERE o.user_id = u.id AND o.course_id = c.id AND o.status = 'aprovado') AS pagou,
      EXISTS (SELECT 1 FROM ead_orders o WHERE o.user_id = u.id AND o.course_id = c.id AND o.status = 'pendente'
               AND o.created_at > NOW() - INTERVAL '3 days') AS pagando,
      EXISTS (SELECT 1 FROM mensagens x WHERE x.ref_tipo = ${REF_AULA_GRATIS} AND x.ref_id = ${String(m.ref_id)}
               AND x.chave = ${m.chave} AND x.status = 'enviada') AS ja_enviado,
      ARRAY(SELECT mo.titulo FROM ead_modules mo WHERE mo.course_id = c.id ORDER BY mo.ordem, mo.id) AS modulos
      FROM ead_users u, ead_courses c
     WHERE u.id = ${userId} AND c.id = ${courseId}`;
  const d = r[0];
  if (!d || d.ativo === false || !d.curso_ativo || d.matriculado || d.pagou || d.ja_enviado) return null;
  // Pedido pendente recente: com a régua ligada, o lembrete de checkout já cuida.
  if (d.pagando && reguaAtiva()) return null;
  return {
    nome: String(d.nome || '').trim().split(/\s+/)[0] || null, slug: d.slug, titulo: d.titulo,
    preco: d.preco, preco_original: precoAnterior(d), carga_horaria: d.carga_horaria,
    total_aulas: d.total_aulas, total_modulos: d.total_modulos, modelos: d.modelos,
    modulos: d.modulos || [], seq: seqAtiva('aula-gratis-seq'),
  };
}

/**
 * Agenda o e-mail para 24 h depois da conclusão da aula grátis. Um por pessoa e
 * curso: reconcluir a aula ou concluir de novo noutro dia não agenda outro.
 */
export async function aoConcluirAulaGratis(sql, { userId, courseId, email, quando = Date.now() + DIA }) {
  if (!sql || !emailAulaGratisAtivo() || !email || !userId || !courseId) return false;
  const ref = `${userId}:${courseId}`;
  const r = await sql`
    INSERT INTO mensagens (tipo, chave, ref_tipo, ref_id, email, params, token, agendada_para)
    SELECT 'aluno', 'ead-aula1-24h', ${REF_AULA_GRATIS}, ${ref}, ${normEmail(email)}, '{}'::jsonb, ${token()}, ${new Date(quando).toISOString()}
     WHERE NOT EXISTS (SELECT 1 FROM mensagens WHERE ref_tipo = ${REF_AULA_GRATIS} AND ref_id = ${ref})
    RETURNING id`;
  // 2º e 3º e-mails (EAD_EMAIL_AULA_GRATIS_SEQ): contados a partir da conclusão da aula.
  if (r.length && seqAtiva('aula-gratis-seq')) {
    for (const [chave, dias] of SEQUENCIAS['aula-gratis-seq'].passos) {
      await agendar(sql, { tipo: 'aluno', chave, refTipo: REF_AULA_GRATIS, refId: ref, email, quando: quando - DIA + dias * DIA });
    }
  }
  return r.length > 0;
}

/**
 * Envia o que está vencido na fila. Tipos: 'outbound' (janela comercial, limite
 * diário, remetente do domínio secundário), 'regua' e 'aluno' (aula grátis do
 * EAD). 'tarefa' nunca é enviada: aparece no painel para o Daniel fazer.
 */
export async function processarFila(sql, resend, { agora = Date.now() } = {}) {
  if (!sql || !resend) return { enviadas: 0 };
  const tipos = [];
  if (outboundAtivo()) tipos.push('outbound');
  if (reguaAtiva()) tipos.push('regua');
  if (emailAulaGratisAtivo() || algumaSeqAluno()) tipos.push('aluno');
  if (!tipos.length) return { enviadas: 0, motivo: 'desligado' };

  const limite = parseInt(process.env.OUTBOUND_LIMITE_DIA, 10) || 40;
  const hoje = await sql`SELECT COUNT(*)::int AS n FROM mensagens WHERE tipo = 'outbound' AND status = 'enviada' AND enviada_em > date_trunc('day', NOW() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'`;
  let folgaOutbound = Math.max(0, limite - hoje[0].n);
  const dentroDaJanela = janelaComercial(agora) === agora;

  // Sequência desligada congela: a mensagem fica 'agendada' e sai do SELECT, para não
  // ocupar as 25 vagas da rodada. O e-mail de 24 h da aula grátis tem flag própria.
  const congeladas = chavesCongeladas();
  if (!emailAulaGratisAtivo()) congeladas.push('ead-aula1-24h');
  const fila = await sql`
    SELECT * FROM mensagens WHERE status = 'agendada' AND tipo = ANY(${tipos}) AND agendada_para <= ${new Date(agora).toISOString()}
       AND NOT (chave = ANY(${congeladas}))
     ORDER BY agendada_para LIMIT 25`;
  let enviadas = 0;
  for (const m of fila) {
    if (m.tipo === 'outbound' && (!dentroDaJanela || folgaOutbound <= 0)) continue;
    try {
      const sup = m.email ? await sql`SELECT 1 FROM supressao WHERE email = ${m.email}` : [];
      if (!m.email || sup.length) { await sql`UPDATE mensagens SET status = 'suprimida' WHERE id = ${m.id}`; continue; }
      let params = m.params || {};
      const dadosNaHora = { [REF_AULA_GRATIS]: dadosAulaGratis, ead_onboard: dadosOnboarding, ead_reconquista: dadosReconquista }[m.ref_tipo];
      if (dadosNaHora) {
        params = await dadosNaHora(sql, m, agora);
        if (!params) { await sql`UPDATE mensagens SET status = 'sem_sentido' WHERE id = ${m.id}`; continue; }
      } else if (!(await aindaFazSentido(sql, m))) { await sql`UPDATE mensagens SET status = 'sem_sentido' WHERE id = ${m.id}`; continue; }
      const r = renderizar(m.chave, m.token, params);
      if (!r) { await sql`UPDATE mensagens SET status = 'erro', erro = 'modelo inexistente' WHERE id = ${m.id}`; continue; }
      const from = m.tipo === 'outbound' ? process.env.OUTBOUND_REMETENTE
        : m.tipo === 'aluno' ? `Anders Tech Cursos <${EMPRESA.emailRemetente}>`
          : `Daniel Anders · Anders Tech <${EMPRESA.emailRemetente}>`;
      // 20/11/2026: os textos pedem "responda este e-mail", mas a régua saía de
      // noreply@ sem replyTo (resposta perdida) e o outbound só tinha replyTo se a
      // variável existisse. Agora a resposta sempre cai na caixa do Daniel.
      const replyTo = (m.tipo === 'outbound' ? process.env.OUTBOUND_RESPONDER_PARA : process.env.REGUA_RESPONDER_PARA) || EMPRESA.email;
      await resend.emails.send({
        from, to: m.email, subject: r.assunto, html: r.html, replyTo,
        headers: { 'List-Unsubscribe': `<${SITE}/sair/${m.token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
      await sql`UPDATE mensagens SET status = 'enviada', enviada_em = NOW() WHERE id = ${m.id}`;
      if (m.tipo === 'outbound') folgaOutbound--;
      enviadas++;
    } catch (err) {
      await sql`UPDATE mensagens SET status = 'erro', erro = ${String(err.message).slice(0, 300)} WHERE id = ${m.id}`;
    }
  }
  return { enviadas };
}

// ── Gatilhos chamados pelo resto do app (só agendam se a régua estiver ligada) ──
export async function aoLeadIsca(sql, { leadId, email, nome, url, optin = false }) {
  if (!sql || !reguaAtiva() || !email || !optin) return;
  for (const [chave, dias] of SEQ_ISCA_2026) {
    await agendar(sql, { tipo: 'regua', chave, refTipo: 'lead', refId: leadId, email, params: { nome, url }, quando: Date.now() + dias * DIA });
  }
}

export async function aoCheckout(sql, { refTipo, refId, email, produto, fatura, voltar }) {
  if (!sql || !reguaAtiva() || !email) return;
  const passos = [['checkout-1h', 1], ['checkout-24h', 24], ...(recuperacaoPagamentoAtiva() ? [['checkout-72h', 72]] : [])];
  for (const [chave, h] of passos) {
    await agendar(sql, { tipo: 'regua', chave, refTipo, refId, email, params: { produto, fatura, voltar }, quando: Date.now() + h * HORA });
  }
}

export const REF_CADASTRO_COMPRA = 'ead_cadastro';

/** Conta criada pelo "Comprar agora" (registro com ?compra=<slug>): 2 lembretes, 1 h e 24 h. */
export async function aoCadastroParaCompra(sql, { userId, courseId, slug, produto, email }) {
  if (!sql || !reguaAtiva() || !email || !userId || !courseId) return;
  const params = { produto, voltar: `/ead/login?redirect=${encodeURIComponent('/ead/checkout/' + slug)}`, aula: `/ead/curso/${slug}/comecar` };
  for (const [chave, h] of [['cadastro-compra-1h', 1], ['cadastro-compra-24h', 24]]) {
    await agendar(sql, { tipo: 'regua', chave, refTipo: REF_CADASTRO_COMPRA, refId: `${userId}:${courseId}`, email, params, quando: Date.now() + h * HORA });
  }
}

export async function aoCobrancaVencida(sql, { refTipo, refId, email, produto, fatura }) {
  if (!sql || !reguaAtiva() || !email) return;
  await agendar(sql, { tipo: 'regua', chave: 'cobranca-vencida', refTipo, refId, email, params: { produto, fatura }, quando: Date.now() });
}

// Agenda só se ainda não houver a mesma chave para a mesma referência: o Asaas
// pode mandar a recusa ou o vencimento mais de uma vez.
async function agendarUmaVez(sql, args) {
  const r = await sql`SELECT 1 FROM mensagens WHERE ref_tipo = ${args.refTipo} AND ref_id = ${String(args.refId)} AND chave = ${args.chave} LIMIT 1`;
  if (r.length) return false;
  await agendar(sql, args);
  return true;
}

/** Cartão recusado: 1 e-mail por pedido, 15 min depois (quem tentar outro cartão na hora e passar não recebe). */
export async function aoCartaoRecusado(sql, { refTipo, refId, email, produto, fatura, voltar }) {
  if (!sql || !recuperacaoPagamentoAtiva() || !email) return false;
  return agendarUmaVez(sql, { tipo: 'regua', chave: 'cartao-recusado', refTipo, refId, email, params: { produto, fatura, voltar }, quando: Date.now() + 15 * 60_000 });
}

export const REF_PARCELA = 'consultoria_parcela';

/** Parcela vencida da consultoria: aviso no dia (D0) e lembrete no D5, por parcela. */
export async function aoParcelaVencida(sql, { paymentId, email, produto, numero, total, valor, vencimento, fatura }) {
  if (!sql || !recuperacaoPagamentoAtiva() || !email || !paymentId) return 0;
  const params = { produto, numero, total, valor, vencimento, fatura };
  let n = 0;
  for (const [chave, dias] of [['parcela-vencida', 0], ['parcela-vencida-d5', 5]]) {
    if (await agendarUmaVez(sql, { tipo: 'regua', chave, refTipo: REF_PARCELA, refId: paymentId, email, params, quando: Date.now() + dias * DIA })) n++;
  }
  return n;
}

export async function aoConsultoriaPaga(sql, { refId, email }) {
  if (!sql || !reguaAtiva() || !email) return;
  await agendar(sql, { tipo: 'regua', chave: 'indicacao-45d', refTipo: 'consultoria_pedido', refId, email, quando: Date.now() + 45 * DIA });
}

// ── Outbound: contas a partir do dado próprio ──
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

export function pontuarConta(r, km, hoje = new Date()) {
  let s = 0; const m = [];
  if (km <= 50) { s += 30; m.push('até 50 km'); } else if (km <= 100) { s += 25; m.push('51–100 km'); } else { s += 15; m.push('101–300 km'); }
  const mv = r.validade ? Math.round((new Date(r.validade + 'T12:00:00-03:00') - hoje) / (30.44 * DIA)) : null;
  let segmento = 'C';
  if (mv === null) m.push('sem validade');
  else if (mv < 0) { s += 15; segmento = 'B'; m.push(`validade vencida há ${-mv} mês(es)`); }
  else if (mv <= 6) { s += 30; segmento = 'A'; m.push(`vence em ${mv} mês(es)`); }
  else if (mv <= 12) { s += 20; segmento = 'A'; m.push(`vence em ${mv} meses`); }
  else { s += 5; m.push(`vence em ${mv} meses`); }
  if (r.nivel === 'A') { s += 10; m.push('nível A'); } else if (r.nivel === 'B') { s += 5; m.push('nível B'); }
  if (/Edifica/i.test(r.subsetor || '')) { s += 5; m.push('edificações'); }
  return { score: s, motivos: m.join('; '), segmento };
}

export function montarContas(registros, municipiosDist, hoje = new Date()) {
  const kmPor = new Map(municipiosDist.map(m => [`${m.uf}|${norm(m.nome)}`, m.km]));
  const vistos = new Set(), contas = [];
  for (const r of registros) {
    const km = kmPor.get(`${r.uf}|${norm(r.municipio_titulo || r.municipio)}`);
    if (km === undefined || !r.cnpj || vistos.has(r.cnpj)) continue;
    vistos.add(r.cnpj);
    contas.push({ ...r, km, ...pontuarConta(r, km, hoje) });
  }
  return contas.sort((a, b) => b.score - a.score || a.km - b.km);
}

// Busca e-mail e telefone na base pública do SiAC (mesma fonte da carga
// mensal). O contato fica só no banco — nunca em página nem no repositório.
export async function contatosSiac({ fetchImpl = fetch } = {}) {
  const r = await fetchImpl('https://pbqp-h.cidades.gov.br/sistemas/siac/empresas-certificadas/?tabela=show', { headers: { 'User-Agent': 'AndersTechBot/1.0 (+https://anderstech.net)' } });
  const bruto = JSON.parse(Buffer.from(await r.arrayBuffer()).toString('latin1'));
  const mapa = new Map();
  for (const e of bruto) {
    const cnpj = String(e.cnpj || '').replace(/\D/g, '');
    if (!cnpj) continue;
    const email = String(e['e-mail'] || e.email || '').trim().toLowerCase().split(/[;, ]+/)[0] || null;
    mapa.set(cnpj, { email: /@/.test(email || '') ? email : null, telefone: String(e.telefone || '').trim() || null });
  }
  return mapa;
}

export async function sincronizarContas(sql, { registros, municipios, buscarContatos = true }) {
  const contas = montarContas(registros, municipios);
  let contatos = new Map();
  if (buscarContatos) { try { contatos = await contatosSiac(); } catch (err) { console.error('[outbound] contatos SiAC:', err.message); } }
  for (const c of contas) {
    const ct = contatos.get(String(c.cnpj).replace(/\D/g, '')) || {};
    await sql`
      INSERT INTO outbound_contas (cnpj, empresa, municipio, uf, km, nivel, subsetor, organismo, validade, segmento, score, motivos, email, telefone)
      VALUES (${c.cnpj}, ${c.empresa}, ${c.municipio_titulo || c.municipio}, ${c.uf}, ${c.km}, ${c.nivel}, ${c.subsetor}, ${c.organismo}, ${c.validade || null},
              ${c.segmento}, ${c.score}, ${c.motivos}, ${ct.email || null}, ${ct.telefone || null})
      ON CONFLICT (cnpj) DO UPDATE SET empresa = EXCLUDED.empresa, km = EXCLUDED.km, nivel = EXCLUDED.nivel, validade = EXCLUDED.validade,
        segmento = EXCLUDED.segmento, score = EXCLUDED.score, motivos = EXCLUDED.motivos,
        email = COALESCE(EXCLUDED.email, outbound_contas.email), telefone = COALESCE(EXCLUDED.telefone, outbound_contas.telefone), atualizado_em = NOW()`;
  }
  return { contas: contas.length, comEmail: [...contatos.values()].length ? contas.filter(c => (contatos.get(String(c.cnpj).replace(/\D/g, '')) || {}).email).length : null };
}

export async function iniciarSequencia(sql, cnpj) {
  const r = await sql`SELECT * FROM outbound_contas WHERE cnpj = ${cnpj}`;
  const c = r[0];
  if (!c) return { erro: 'conta não encontrada' };
  if (c.status !== 'novo') return { erro: `conta está "${c.status}"` };
  const e = normEmail(c.email);
  if (!e) return { erro: 'conta sem e-mail' };
  if ((await sql`SELECT 1 FROM supressao WHERE email = ${e}`).length) return { erro: 'e-mail na lista de supressão' };
  const seq = SEQ_OUTBOUND[c.segmento] || SEQ_OUTBOUND.C;
  const params = { empresa: c.empresa, validade: c.validade ? new Date(c.validade).toISOString().slice(0, 10) : null, km: c.km, uf: c.uf, segmento: (c.segmento || 'c').toLowerCase(), telefone: c.telefone };
  for (const [chave, dias] of seq) {
    await agendar(sql, {
      tipo: chave.startsWith('tarefa') ? 'tarefa' : 'outbound', chave, refTipo: 'outbound', refId: c.cnpj, email: e, params,
      quando: janelaComercial(Date.now() + dias * DIA),
    });
  }
  await sql`UPDATE outbound_contas SET status = 'em_sequencia', atualizado_em = NOW() WHERE cnpj = ${cnpj}`;
  return { ok: true, toques: seq.length };
}

// Lote automático (OUTBOUND_AUTO_LOTE=N): N contas novas por dia útil, as de maior
// pontuação, sem ninguém clicar em "iniciar". Base vazia ou com mais de 30 dias é
// sincronizada antes com o SiAC (mesma rotina do botão de /admin/operacao).
export async function outboundAutomatico(sql, { registros, municipios, agora = Date.now(), sincronizar = sincronizarContas } = {}) {
  const lote = parseInt(process.env.OUTBOUND_AUTO_LOTE, 10) || 0;
  if (!sql || !outboundAtivo() || lote <= 0) return { iniciadas: 0, motivo: 'desligado' };
  if (janelaComercial(agora) !== agora) return { iniciadas: 0, motivo: 'fora do horário comercial' };
  const [b] = await sql`SELECT COUNT(*)::int AS n, MAX(atualizado_em) AS ult FROM outbound_contas`;
  if (registros && municipios && (!b.n || agora - new Date(b.ult).getTime() > 30 * DIA)) await sincronizar(sql, { registros, municipios });
  const [h] = await sql`
    SELECT COUNT(*)::int AS n FROM mensagens
     WHERE tipo = 'outbound' AND chave IN ('out-a-1', 'out-b-1', 'out-c-1')
       AND created_at > date_trunc('day', NOW() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'`;
  const falta = Math.max(0, lote - h.n);
  if (!falta) return { iniciadas: 0, motivo: 'lote do dia completo' };
  const alvo = await sql`SELECT cnpj FROM outbound_contas WHERE status = 'novo' AND email IS NOT NULL ORDER BY score DESC, km LIMIT ${falta}`;
  let iniciadas = 0;
  for (const a of alvo) if ((await iniciarSequencia(sql, a.cnpj)).ok) iniciadas++;
  return { iniciadas };
}

// A construtora prospectada fez pedido (respondeu) ou pagou (cliente): a sequência para.
export async function contaVirouPedido(sql, cnpj, status) {
  const d = String(cnpj || '').replace(/\D/g, '');
  if (!sql || d.length !== 14 || !['respondeu', 'cliente'].includes(status)) return false;
  const r = await sql`
    UPDATE outbound_contas SET status = ${status}, atualizado_em = NOW()
     WHERE regexp_replace(cnpj, '[^0-9]', '', 'g') = ${d} AND status IN ('novo', 'em_sequencia', 'respondeu')
    RETURNING cnpj`;
  for (const c of r) await cancelarPorRef(sql, 'outbound', c.cnpj);
  return r.length > 0;
}

export async function mudarStatusConta(sql, cnpj, status, nota) {
  const validos = ['novo', 'em_sequencia', 'respondeu', 'sair', 'cliente', 'descartado'];
  if (!validos.includes(status)) return { erro: 'status: ' + validos.join(', ') };
  const r = await sql`UPDATE outbound_contas SET status = ${status}, nota = COALESCE(${nota || null}, nota), atualizado_em = NOW() WHERE cnpj = ${cnpj} RETURNING email`;
  if (!r.length) return { erro: 'conta não encontrada' };
  if (status !== 'em_sequencia') await cancelarPorRef(sql, 'outbound', cnpj);
  if (status === 'sair') await suprimir(sql, r[0].email, 'pediu para sair (outbound)');
  return { ok: true };
}

// Roteiro da tarefa de ligação (toque 3), mostrado no painel.
export function roteiroLigacao(p) {
  return `Bom dia, aqui é o Daniel Anders, consultor de qualidade de Passo Fundo. Falo com quem cuida do PBQP-H da ${p.empresa}? `
    + `Liguei porque o certificado de vocês ${p.segmento === 'b' ? 'aparecia com validade em ' + mes(p.validade) : 'vence em ' + mes(p.validade)}, pelo cadastro público do SiAC. `
    + 'Eu faço a renovação do começo ao fim, presencial. Dois minutos agora, ou prefere que eu mande o preço por e-mail?';
}

// Objeções da oferta única (comercial/index.js); /admin/operacao lê daqui.
export { RESPOSTAS as OBJECOES } from '../comercial/index.js';

// ══ Sequências novas com flag própria (frente D, 15/12/2026) ════════════════
// Cada sequência nasce DESLIGADA e liga sozinha com a variável dela = 'true' no
// Railway (.env.example). Desligar congela: o que já estava na fila continua
// 'agendada' e não sai, nem perde a vez para o resto da fila (processarFila).
// Prévia, contagem e envio de teste: /admin/crescimento (growth/painel-sequencias.js).
export const SEQUENCIAS = {
  'onboarding-ead': {
    nome: 'Onboarding do aluno matriculado', flag: 'EAD_EMAIL_ONBOARDING', tipo: 'aluno', ref: 'ead_onboard',
    gatilho: 'matrícula paga (pedido aprovado) nos últimos 2 dias',
    passos: [['onb-1', 1], ['onb-2', 3], ['onb-3', 6], ['onb-4', 10], ['onb-5', 15], ['onb-6', 22], ['onb-7', 30]],
  },
  'aula-gratis-seq': {
    nome: 'Fim da aula grátis (2º e 3º e-mails)', flag: 'EAD_EMAIL_AULA_GRATIS_SEQ', tipo: 'aluno', ref: REF_AULA_GRATIS,
    gatilho: 'aula grátis concluída sem compra (depois do e-mail de 24 h)',
    passos: [['ead-aula1-d3', 3], ['ead-aula1-d7', 7]],
  },
  reconquista: {
    nome: 'Reconquista do aluno parado', flag: 'EMAIL_RECONQUISTA', tipo: 'aluno', ref: 'ead_reconquista',
    gatilho: 'aluno matriculado sem nenhuma atividade há 60+ dias (um ciclo por ano)',
    passos: [['reconq-1', 0], ['reconq-2', 7], ['reconq-3', 14]],
  },
};
export const seqAtiva = (k) => !!SEQUENCIAS[k] && process.env[SEQUENCIAS[k].flag] === 'true';
const SEQ_DA_CHAVE = Object.fromEntries(Object.entries(SEQUENCIAS).flatMap(([k, s]) => s.passos.map(([c]) => [c, k])));
export const sequenciaDaChave = (chave) => SEQ_DA_CHAVE[chave] || null;
// Chaves que não podem sair agora: as das sequências desligadas.
export const chavesCongeladas = () => Object.entries(SEQUENCIAS).filter(([k]) => !seqAtiva(k)).flatMap(([, s]) => s.passos.map(([c]) => c));
export const algumaSeqAluno = () => Object.entries(SEQUENCIAS).some(([k, s]) => s.tipo === 'aluno' && seqAtiva(k));

const primeiro = (nome) => String(nome || '').trim().split(/\s+/)[0] || null;

// Progresso do aluno num curso, lido na hora do envio.
async function progressoCurso(sql, userId, courseId) {
  const r = await sql`
    SELECT u.nome, u.ativo, c.slug, c.titulo, c.carga_horaria, c.ativo AS curso_ativo,
      (SELECT COUNT(*)::int FROM ead_lessons l JOIN ead_modules mo ON mo.id = l.module_id WHERE mo.course_id = c.id) AS total_aulas,
      (SELECT COUNT(*)::int FROM ead_progress p JOIN ead_lessons l ON l.id = p.lesson_id JOIN ead_modules mo ON mo.id = l.module_id
        WHERE mo.course_id = c.id AND p.user_id = u.id AND p.completed = true) AS concluidas,
      (SELECT COUNT(*)::int FROM ead_lessons l JOIN ead_modules mo ON mo.id = l.module_id
        WHERE mo.course_id = c.id AND l.entregavel_titulo IS NOT NULL) AS modelos,
      (SELECT l.titulo FROM ead_lessons l JOIN ead_modules mo ON mo.id = l.module_id
        WHERE mo.course_id = c.id AND NOT EXISTS (SELECT 1 FROM ead_progress p WHERE p.user_id = u.id AND p.lesson_id = l.id AND p.completed = true)
        ORDER BY mo.ordem, mo.id, l.ordem, l.id LIMIT 1) AS proxima,
      EXISTS (SELECT 1 FROM ead_enrollments e WHERE e.user_id = u.id AND e.course_id = c.id AND e.revogada_em IS NULL) AS matriculado,
      EXISTS (SELECT 1 FROM ead_certificates ce WHERE ce.user_id = u.id AND ce.course_id = c.id) AS certificado
      FROM ead_users u, ead_courses c WHERE u.id = ${userId} AND c.id = ${courseId}`;
  const d = r[0];
  if (!d) return null;
  return { ...d, nome: primeiro(d.nome), faltam: Math.max((d.total_aulas || 0) - (d.concluidas || 0), 0) };
}

/** Params do onboarding na hora do envio. null = não envia (revogou, tem certificado, fila parada). */
export async function dadosOnboarding(sql, m, agora = Date.now()) {
  if (agora - new Date(m.agendada_para).getTime() > 3 * DIA) return null;
  const [userId, courseId] = String(m.ref_id || '').split(':').map(n => parseInt(n, 10));
  if (!Number.isInteger(userId) || !Number.isInteger(courseId)) return null;
  const d = await progressoCurso(sql, userId, courseId);
  // Com certificado a série perdeu o objeto: o aluno terminou.
  if (!d || d.ativo === false || !d.curso_ativo || !d.matriculado || d.certificado) return null;
  return d;
}

/**
 * Agenda o onboarding de quem se matriculou com pedido aprovado nos últimos 2 dias.
 * Roda pela rotina da fila (growth/routes.js), sem mexer no webhook de pagamento:
 * ligar a flag não manda série atrasada para matrícula antiga.
 */
export async function agendarOnboarding(sql, { agora = Date.now() } = {}) {
  if (!sql || !seqAtiva('onboarding-ead')) return 0;
  const s = SEQUENCIAS['onboarding-ead'];
  const novas = await sql`
    SELECT e.user_id, e.course_id, e.created_at, u.email
      FROM ead_enrollments e JOIN ead_orders o ON o.id = e.order_id JOIN ead_users u ON u.id = e.user_id
     WHERE o.status = 'aprovado' AND e.revogada_em IS NULL AND u.ativo IS NOT FALSE
       AND e.created_at > ${new Date(agora - 2 * DIA).toISOString()}
       AND NOT EXISTS (SELECT 1 FROM mensagens x WHERE x.ref_tipo = ${s.ref} AND x.ref_id = e.user_id || ':' || e.course_id)
     LIMIT 200`;
  for (const n of novas) {
    const base = new Date(n.created_at).getTime();
    for (const [chave, dias] of s.passos) {
      await agendar(sql, { tipo: s.tipo, chave, refTipo: s.ref, refId: `${n.user_id}:${n.course_id}`, email: n.email, quando: base + dias * DIA });
    }
  }
  return novas.length;
}

/** Aluno parado: o curso em andamento mais recente, ou o próximo curso para quem concluiu tudo. */
export async function dadosReconquista(sql, m, agora = Date.now()) {
  if (agora - new Date(m.agendada_para).getTime() > 3 * DIA) return null;
  const userId = parseInt(m.ref_id, 10);
  if (!Number.isInteger(userId)) return null;
  const [u] = await sql`
    SELECT u.nome, u.ativo,
      (SELECT MAX(p.completed_at) FROM ead_progress p WHERE p.user_id = u.id) AS ult_aula,
      (SELECT MAX(e.created_at) FROM ead_enrollments e WHERE e.user_id = u.id) AS ult_matricula
      FROM ead_users u WHERE u.id = ${userId}`;
  if (!u || u.ativo === false) return null;
  // Voltou a estudar ou comprou depois que a série começou: o objetivo foi atingido.
  const inicio = new Date(m.created_at || 0).getTime();
  if ([u.ult_aula, u.ult_matricula].some(t => t && new Date(t).getTime() > inicio)) return null;
  const cursos = await sql`
    SELECT e.course_id FROM ead_enrollments e JOIN ead_courses c ON c.id = e.course_id
     WHERE e.user_id = ${userId} AND e.revogada_em IS NULL AND c.ativo = true ORDER BY e.created_at DESC`;
  if (!cursos.length) return null;
  let concluidos = 0;
  for (const c of cursos) {
    const d = await progressoCurso(sql, userId, c.course_id);
    if (d && !d.certificado) return { ...d, concluidos };
    concluidos++;
  }
  const [outro] = await sql`
    SELECT c.slug, c.titulo FROM ead_courses c
     WHERE c.ativo = true AND NOT EXISTS (SELECT 1 FROM ead_enrollments e WHERE e.user_id = ${userId} AND e.course_id = c.id)
     ORDER BY c.ordem NULLS LAST, c.id LIMIT 1`;
  return { nome: primeiro(u.nome), titulo: null, concluidos, outro: outro || null };
}

/** Alunos matriculados sem atividade (aula, matrícula ou certificado) há 60+ dias. Um ciclo por ano. */
export async function agendarReconquista(sql, { agora = Date.now(), lote = 50 } = {}) {
  if (!sql || !seqAtiva('reconquista')) return 0;
  const s = SEQUENCIAS.reconquista;
  const corte = new Date(agora - 60 * DIA).toISOString();
  const alvo = await sql`
    SELECT u.id, u.email FROM ead_users u
     WHERE u.ativo IS NOT FALSE
       AND EXISTS (SELECT 1 FROM ead_enrollments e WHERE e.user_id = u.id AND e.revogada_em IS NULL)
       AND COALESCE(GREATEST(
             (SELECT MAX(p.completed_at) FROM ead_progress p WHERE p.user_id = u.id),
             (SELECT MAX(e.created_at) FROM ead_enrollments e WHERE e.user_id = u.id),
             (SELECT MAX(ce.created_at) FROM ead_certificates ce WHERE ce.user_id = u.id)), u.created_at) < ${corte}
       AND NOT EXISTS (SELECT 1 FROM supressao sp WHERE sp.email = lower(u.email))
       AND NOT EXISTS (SELECT 1 FROM mensagens x WHERE x.ref_tipo = ${s.ref} AND x.ref_id = u.id::text
                        AND x.created_at > ${new Date(agora - 365 * DIA).toISOString()})
     ORDER BY u.id LIMIT ${lote}`;
  for (const a of alvo) {
    for (const [chave, dias] of s.passos) {
      await agendar(sql, { tipo: s.tipo, chave, refTipo: s.ref, refId: a.id, email: a.email, quando: agora + dias * DIA });
    }
  }
  return alvo.length;
}

/** Rotina única das sequências agendadas por varredura (chamada junto com a fila). */
export async function agendarSequencias(sql, opts = {}) {
  return { onboarding: await agendarOnboarding(sql, opts), reconquista: await agendarReconquista(sql, opts) };
}

// Params de exemplo para a prévia e o envio de teste: nenhum dado de pessoa real.
export const AMOSTRA_ALUNO = {
  nome: 'Ana', slug: 'iso-9001-2015-interpretacao', titulo: 'Interpretação da ISO 9001', carga_horaria: '16 horas',
  total_aulas: 12, total_modulos: 4, concluidas: 3, faltam: 9, modelos: 5, proxima: 'Contexto da organização',
  preco: 197, preco_original: null, modulos: ['Fundamentos', 'Contexto e liderança', 'Planejamento e apoio', 'Operação e melhoria'],
  concluidos: 0, outro: { slug: '5s-pratica-industrial', titulo: '5S na prática industrial' }, seq: true,
};
