import { EMPRESA, waLink } from './config/empresa.js';

const BRAND = { navy: '#203864', red: '#FE0000', paper: '#F4F6FA', white: '#FFFFFF' };

export function esc(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function layout(content) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>
body{margin:0;padding:0;background:${BRAND.paper};font-family:'Helvetica Neue',Arial,sans-serif;color:#16233f}
.wrap{max-width:600px;margin:0 auto;padding:20px}
.header{background:${BRAND.navy};padding:32px 40px;text-align:center}
.header h1{color:${BRAND.white};font-size:22px;font-weight:700;margin:0;letter-spacing:-.02em}
.header small{color:${BRAND.red};font-size:11px;letter-spacing:.16em;text-transform:uppercase;display:block;margin-top:6px}
.body{background:${BRAND.white};padding:40px;border:1px solid #e2e6ee}
.body h2{font-size:20px;color:${BRAND.navy};margin:0 0 16px;line-height:1.3}
.body p{font-size:15px;line-height:1.7;color:#46577a;margin:0 0 14px}
.body b{color:#16233f}
.cta{display:inline-block;background:${BRAND.red};color:${BRAND.white};padding:14px 32px;font-size:15px;font-weight:600;text-decoration:none;margin:18px 0;border-radius:2px}
.footer{padding:28px 40px;text-align:center;font-size:12px;color:#8190ac;line-height:1.6}
.footer a{color:${BRAND.navy}}
.divider{border:0;height:1px;background:#e2e6ee;margin:20px 0}
.meta{background:${BRAND.paper};padding:20px 24px;font-size:13px;color:#46577a;line-height:1.7;margin:16px 0;border-left:3px solid ${BRAND.red}}
</style></head><body><div class="wrap">
<div class="header"><h1>anders<span style="color:${BRAND.red}">tech</span></h1><small>Gestão com Tecnologia</small></div>
${content}
<div class="footer">
Anders Tech — CNPJ 42.073.416/0001-80<br>
Passo Fundo · RS · (54) 99964-8368<br>
<a href="https://anderstech.net">anderstech.net</a> · <a href="https://andersdev.com.br">andersdev.com.br</a>
</div></div></body></html>`;
}

export function notifyNewLead({ nome, empresa, email, telefone, cargo, prazo, interesse, mensagem, source, landing_page, utm_medium, utm_campaign, leadId, roiData, canal, score, motivos, paginas, parceiro_codigo }) {
  // Nome agora é opcional (lead da calculadora e do pop-up chega só com
  // e-mail), então nenhuma linha pode assumir que ele existe.
  // 18/11/2026: o aviso passou a dizer DE ONDE veio (canal calculado a partir
  // do clique de anúncio, UTM, parceiro ou referrer), o score que ordena a fila
  // e o que a pessoa viu no site antes de chamar.
  const rows = [
    ['Score', score != null ? `<b>${esc(score)}</b>/100${motivos && motivos.length ? ` · ${esc(motivos.join(', '))}` : ''}` : '—'],
    ['Canal', esc(canal) || '—'],
    ...(parceiro_codigo ? [['Parceiro', esc(parceiro_codigo)]] : []),
    ...(paginas && paginas.length ? [['Viu no site', paginas.slice(0, 12).map(esc).join('<br>')]] : []),
    ['Nome', esc(nome) || '—'],
    ['Empresa', esc(empresa) || '—'],
    ['Cargo', esc(cargo) || '—'],
    ['Prazo de decisão', { agora: 'Decide agora', '90_dias': 'Próximos 90 dias', avaliando: 'Só avaliando' }[prazo] || '—'],
    ['Email', esc(email) || '—'],
    ['Telefone', esc(telefone) || '—'],
    ['Interesse', esc(interesse) || '—'],
    ['Fonte', esc(source) || 'site_form'],
    ['Página de entrada', esc(landing_page) || '—'],
    ['Campanha', [esc(utm_medium), esc(utm_campaign)].filter(Boolean).join(' · ') || '—'],
  ].map(([k, v]) => `<tr><td style="padding:6px 12px;font-size:13px;color:#8190ac;border-bottom:1px solid #f0f2f6">${k}</td><td style="padding:6px 12px;font-size:14px;font-weight:500;border-bottom:1px solid #f0f2f6">${v}</td></tr>`).join('');

  let roiBlock = '';
  if (roiData) {
    roiBlock = `<div class="meta"><b>Calculadora ROI:</b><br>
Faturamento: R$ ${esc(roiData.faturamento) || 0} · ${esc(roiData.funcionarios) || '—'} funcionários<br>
Setor: ${esc(roiData.setor) || '—'} · Motivação: ${esc(roiData.motivacao) || '—'}<br>
Investimento: R$ ${esc(roiData.investMin) || 0} – ${esc(roiData.investMax) || 0}<br>
Economia 24m: R$ ${esc(roiData.savings24) || 0} · ROI: ${esc(roiData.roi) || 0}%</div>`;
  }

  return layout(`<div class="body">
<h2>Novo lead #${esc(leadId) || '—'}</h2>
<table style="width:100%;border-collapse:collapse">${rows}</table>
${mensagem ? `<div class="meta">${esc(mensagem)}</div>` : ''}
${roiBlock}
<hr class="divider">
<a href="https://anderstech.net/admin" class="cta">Ver no painel</a>
<a href="https://wa.me/55${(telefone || '').replace(/\D/g, '')}" style="margin-left:12px;color:${BRAND.navy};font-size:14px;font-weight:600;text-decoration:none">WhatsApp →</a>
</div>`);
}

export function autoReplyContact({ nome, interesse }) {
  const tips = {
    'ISO 9001': 'Enquanto isso, confira nosso artigo: <a href="https://anderstech.net/blog/quanto-custa-certificacao-iso-9001">Quanto custa a certificação ISO 9001?</a>',
    'PBQP-H': 'Enquanto isso, confira nosso guia: <a href="https://anderstech.net/blog/pbqp-h-o-que-e-para-que-serve">PBQP-H: o que é e para que serve?</a>',
    'Otimização de processos': 'Enquanto isso, confira: <a href="https://anderstech.net/blog/como-reduzir-retrabalho-na-producao">Como reduzir retrabalho na produção</a>',
  };
  const matchedTip = Object.entries(tips).find(([k]) => (interesse || '').includes(k));
  const tip = matchedTip ? `<p>${matchedTip[1]}</p>` : '';

  return layout(`<div class="body">
<h2>Olá${nome ? ', ' + esc(String(nome).split(' ')[0]) : ''}!</h2>
<p>Recebemos sua mensagem e vamos responder em até <b>24 horas úteis</b>.</p>
<p>Se precisar falar antes, o Daniel está disponível no WhatsApp:</p>
<a href="https://wa.me/5554999648368" class="cta">Falar no WhatsApp</a>
<hr class="divider">
${tip}
<p style="font-size:13px;color:#8190ac">Este é um email automático. Não é necessário responder.</p>
</div>`);
}

export function portalWelcome({ nome, email, senhaTemporaria }) {
  return layout(`<div class="body">
<h2>Bem-vindo ao Portal Anders Tech, ${esc(nome.split(' ')[0])}!</h2>
<p>Sua conta no <b>Portal do Cliente</b> foi criada. Aqui você poderá acompanhar seus contratos, eventos, pagamentos e atas de reunião.</p>
<div class="meta">
<b>Seus dados de acesso:</b><br>
Email: ${esc(email)}<br>
Senha temporária: <b>${esc(senhaTemporaria)}</b>
</div>
<p>Recomendamos que altere sua senha no primeiro acesso.</p>
<a href="https://anderstech.net/portal" class="cta">Acessar o Portal</a>
<hr class="divider">
<p>Se tiver qualquer dúvida, entre em contato pelo WhatsApp:</p>
<a href="https://wa.me/5554999648368" style="color:${BRAND.navy};font-size:14px;font-weight:600;text-decoration:none">(54) 99964-8368 →</a>
</div>`);
}

export function checklistDelivery({ nome }) {
  return layout(`<div class="body">
<h2>${nome ? esc(String(nome).split(' ')[0]) + ', aqui' : 'Aqui'} está seu Checklist ISO 9001</h2>
<p>Obrigado pelo interesse. O <b>Checklist Diagnóstico ISO 9001 — 47 pontos</b> está pronto para uso.</p>
<p>Use este checklist para avaliar em quais requisitos sua empresa já atende e onde precisa melhorar antes de uma auditoria.</p>
<div class="meta">
<b>O que está dentro:</b><br>
✓ 47 pontos organizados em 7 categorias da norma<br>
✓ Contexto da organização · Liderança · Planejamento<br>
✓ Apoio e recursos · Operação · Avaliação · Melhoria<br>
✓ Espaço para notas e plano de ação por item
</div>
<p>O checklist é uma ferramenta de diagnóstico inicial. Para uma avaliação completa da sua operação — com dados reais e recomendações específicas — oferecemos um <b>diagnóstico gratuito de 30 minutos</b>.</p>
<a href="https://wa.me/5554999648368?text=Oi%2C%20baixei%20o%20checklist%20ISO%209001%20e%20gostaria%20de%20agendar%20o%20diagn%C3%B3stico%20gratuito." class="cta">Agendar diagnóstico gratuito</a>
<hr class="divider">
<p>Enquanto isso, confira nossos artigos:</p>
<p>→ <a href="https://anderstech.net/blog/quanto-custa-certificacao-iso-9001">Quanto custa a certificação ISO 9001?</a></p>
<p>→ <a href="https://anderstech.net/iso-9001-vale-a-pena">ISO 9001 vale a pena para minha empresa?</a></p>
<p>→ <a href="https://anderstech.net/calculadora-roi-certificacao">Calculadora ROI da certificação</a></p>
</div>`);
}

// Entrega do diagnóstico de transição ISO 9001:2026 (isca). É o material que a
// pessoa pediu na tela ("receber por e-mail"), não régua: um envio, uma vez.
// UTM obrigatória nos links (regra 1 do CLAUDE.md).
export function diagnosticoTransicaoDelivery({ nome, url, pct, lacunas }) {
  const utm = 'utm_source=anderstech&utm_medium=email&utm_campaign=isca-transicao-2026';
  const link = `${url}${url.includes('?') ? '&' : '?'}${utm}`;
  const wa = 'https://wa.me/5554999648368?text=' + encodeURIComponent('Olá! Vim pelo e-mail do Diagnóstico de transição ISO 9001:2026 e quero planejar a transição.');
  return layout(`<div class="body">
<h2>${nome ? esc(String(nome).split(' ')[0]) + ', aqui' : 'Aqui'} está o seu diagnóstico de transição</h2>
<p>Resultado: <b>${esc(pct)}% pronto</b> para a ISO 9001:2026${Number(lacunas) ? `, com <b>${esc(lacunas)} ponto(s)</b> para ajustar` : ''}.</p>
<p>O link abaixo reabre as suas respostas e o que fazer em cada ponto:</p>
<a href="${esc(link)}" class="cta">Abrir meu diagnóstico</a>
<div class="meta">Prazo final da transição: <b>30/09/2029</b>. Depois dessa data, certificados pela versão 2015 perdem a validade.</div>
<p>O Daniel vai entrar em contato para ajudar a planejar a transição. Se preferir adiantar, chame no <a href="${esc(wa)}">WhatsApp</a>.</p>
<hr class="divider">
<p>→ <a href="https://anderstech.net/iso-9001-2026?${utm}">ISO 9001:2026: o que muda e o cronograma oficial</a></p>
</div>`);
}

// ── EAD ───────────────────────────────────────────────────────────────────────
// Centralizados aqui (achado #55d): antes viviam inline em ead/routes.js, com
// marcação e rodapé próprios, divergindo da identidade dos demais e-mails.

// Boas-vindas do aluno (13/12/2026). O link levava sempre à grade de cursos, sem UTM,
// e o WhatsApp saía cru, sem a origem (regra 2). Quem veio pela aula grátis volta
// direto para ela; o texto não fala mais em "casos reais" (não há caso publicado).
// Sem senha no cadastro, o e-mail diz como entrar de novo: pelo link de acesso.
const UTM_BOAS_VINDAS = 'utm_source=anderstech&utm_medium=email&utm_campaign=ead-boas-vindas';
export function eadBoasVindas({ nome, aula = null, semSenha = false }) {
  const destino = aula && /^[a-z0-9-]{2,80}$/.test(aula) ? `/ead/curso/${aula}/comecar` : '/ead/meus-cursos';
  const rotulo = aula ? 'Fazer a 1ª aula grátis' : 'Ir para Meus cursos';
  return layout(`<div class="body">
<h2>Bem-vindo aos Cursos Anders Tech, ${esc(String(nome || '').split(' ')[0])}!</h2>
<p>Sua conta foi criada. Os treinamentos são de gestão da qualidade aplicada à indústria, com exercícios e modelos para baixar. A 1ª aula de cada curso abre com a sua conta.</p>
<a href="https://anderstech.net${destino}?${UTM_BOAS_VINDAS}" class="cta">${rotulo}</a>
${semSenha ? `<p style="font-size:13px">Para entrar de novo, use <b>Receber link de acesso</b> na tela de entrada: o link chega neste e-mail e vale por 30 minutos. Se preferir senha, crie uma em "Meus cursos".</p>` : ''}
<hr class="divider">
<p>Dúvidas? Fale com a gente no WhatsApp:</p>
<a href="${waLink('Olá! Vim pelo e-mail de boas-vindas dos cursos')}" style="color:${BRAND.navy};font-size:14px;font-weight:600;text-decoration:none">(54) 99964-8368 →</a>
</div>`);
}

// Link de acesso sem senha (13/12/2026): pedido pela própria pessoa na tela de
// entrada ou no cadastro com e-mail que já tem conta. Transacional, sai sempre.
export function eadLinkAcesso({ nome, link, minutos = 30 }) {
  return layout(`<div class="body">
<h2>Seu link de acesso${nome ? ', ' + esc(String(nome).split(' ')[0]) : ''}</h2>
<p>Clique no botão para entrar nos Cursos Anders Tech sem senha.</p>
<a href="${esc(link)}" class="cta">Entrar nos cursos</a>
<p style="font-size:13px">O link vale por ${minutos} minutos e só pode ser usado uma vez. Se não foi você quem pediu, ignore este e-mail: ninguém entra na sua conta sem abrir este link.</p>
</div>`);
}

// Recibo da compra do curso (13/12/2026): antes dizia "o comprovante fica no
// histórico de pedidos", mas o histórico não mostrava comprovante nem valor.
// Agora o e-mail É o recibo: pedido, valor, forma de pagamento, data e o link do
// comprovante que o Asaas gera (quando há cobrança).
const METODO_EAD = { pix: 'Pix', cartao: 'Cartão de crédito', boleto: 'Boleto', cupom: 'Cupom de desconto' };
export function eadMatriculaConfirmada({ nome, curso, pedido, valor, metodo, parcelas, pagoEm, comprovante }) {
  const v = Number(valor);
  const forma = metodo === 'cupom' || v === 0 ? 'Cupom de 100%: nenhum valor cobrado'
    : `${METODO_EAD[metodo] || 'Pagamento'}${Number(parcelas) > 1 ? ` em ${parcelas}x de ${moedaBR(Math.floor((v / parcelas) * 100) / 100)} sem juros` : ' à vista'}`;
  const data = (pagoEm ? new Date(pagoEm) : new Date()).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const recibo = pedido ? `<div class="meta">
<b>Recibo · pedido nº ${esc(pedido)}</b><br>
${esc(curso)}<br>
Valor: <b>${moedaBR(v || 0)}</b> · ${esc(forma)}<br>
Data: ${esc(data)} · Anders Tech, CNPJ ${esc(EMPRESA.cnpj)}
</div>` : '';
  return layout(`<div class="body">
<h2>Pagamento confirmado!</h2>
<p>Olá, ${esc(String(nome || '').split(' ')[0])}. Seu pagamento foi aprovado e você já tem acesso ao treinamento <b>${esc(curso)}</b>.</p>
${recibo}
<div class="meta">
Acesso vitalício · Templates para download · Certificado de conclusão ao final
</div>
<a href="https://anderstech.net/ead/meus-cursos" class="cta">Acessar meus treinamentos</a>
<hr class="divider">
${comprovante ? `<p>Comprovante do pagamento emitido pelo Asaas: <a href="${esc(comprovante)}">abrir o comprovante</a>.</p>` : ''}
${v > 0 ? '<p>Garantia de 7 dias: se não gostar, peça o reembolso em "Meus cursos", no histórico de pedidos.</p>' : ''}
</div>`);
}

// ── Consultoria contratada pelo site (consultoria/routes.js) ──────────────────
const moedaBR = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const METODO_EMAIL = { pix: 'Pix', cartao: 'Cartão de crédito', boleto: 'Boleto' };

function resumoPedido(p) {
  const pag = `${METODO_EMAIL[p.metodo]} · ${p.parcelas === 1 ? 'à vista' : `${p.parcelas}x de ${moedaBR(p.valor_parcela)}`} · total ${moedaBR(p.total_pago)}`;
  return `<div class="meta">
<b>Pedido nº ${p.id}</b> — ${esc(p.servico_nome)}${p.meses ? ` (${p.meses} meses)` : ''}<br>
${p.horas_totais} horas · preço ${moedaBR(p.total)} · ${esc(pag)}<br>
${esc(p.razao_social)} · CNPJ ${esc(p.cnpj)}<br>
${esc(p.endereco)}, ${esc(p.cidade)}/${esc(p.uf)} · CEP ${esc(p.cep)} · ${p.km} km<br>
${esc(p.representante)} (${esc(p.cargo)}) · CPF ${esc(p.cpf)}<br>
${esc(p.email)} · ${esc(p.telefone)} · ${p.funcionarios} funcionários${p.tem_projeto ? ' · projeta o produto' : ''}
</div>`;
}

// Para o Anders: pedido criado, pagamento ainda não confirmado. É o lead mais
// quente que o site produz — chega antes do dinheiro, para ele poder agir.
export function consultoriaNovoPedido(p) {
  return layout(`<div class="body">
<h2>Novo pedido de consultoria (aguardando pagamento)</h2>
<p>Um cliente aceitou o contrato e escolheu a forma de pagamento. Ainda não pagou.</p>
${resumoPedido(p)}
<a href="https://wa.me/55${esc(String(p.telefone).replace(/\D/g, ''))}" class="cta">Chamar no WhatsApp</a>
</div>`);
}

// Para o Anders: primeiro pagamento confirmado. Dados para a nota fiscal e o
// prazo de 2 dias úteis que o cliente recebeu.
export function consultoriaPagoAnders(p) {
  return layout(`<div class="body">
<h2>Consultoria paga: pedido nº ${p.id}</h2>
<p>O primeiro pagamento foi confirmado pelo Asaas. O cliente foi avisado de que você entra em contato em <b>até 2 dias úteis</b>.</p>
${resumoPedido(p)}
<p><b>Nota fiscal:</b> emitir para ${esc(p.razao_social)}, CNPJ ${esc(p.cnpj)}. O contrato preenchido vai em anexo.</p>
</div>`);
}

// Para o Anders: estorno, chargeback ou cancelamento de pedido já pago.
export function consultoriaStatus(p, status) {
  return layout(`<div class="body">
<h2>Pedido de consultoria nº ${p.id}: ${esc(status)}</h2>
<p>O Asaas informou uma mudança no pagamento deste pedido. Confira no painel do Asaas antes de agendar ou continuar o trabalho.</p>
${resumoPedido(p)}
</div>`);
}

export function consultoriaPagoCliente(p, linkContrato) {
  return layout(`<div class="body">
<h2>Pagamento confirmado, ${esc(String(p.representante).split(' ')[0])}!</h2>
<p>Recebemos o pagamento do pedido nº ${p.id}: <b>${esc(p.servico_nome)}</b> para ${esc(p.razao_social)}.</p>
<p>A Anders Tech entra em contato em <b>até 2 dias úteis</b> para agendar a reunião de início e montar o cronograma.</p>
${resumoPedido(p)}
<p>O contrato preenchido, com o registro do seu aceite, vai em anexo. Ele também fica disponível neste link:</p>
<a href="${esc(linkContrato)}" class="cta">Baixar o contrato</a>
${p.comprovante_url ? `<p>Comprovante do pagamento emitido pelo Asaas: <a href="${esc(p.comprovante_url)}">abrir o comprovante</a>.</p>` : ''}
<hr class="divider">
<p>Dúvidas? Fale com a gente no WhatsApp:</p>
<a href="https://wa.me/5554999648368" style="color:${BRAND.navy};font-size:14px;font-weight:600;text-decoration:none">(54) 99964-8368 →</a>
</div>`);
}
