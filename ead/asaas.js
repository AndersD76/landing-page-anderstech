// ── Cliente do Asaas ──────────────────────────────────────────────────────────
// Substitui a integracao com o Mercado Pago. Concentrado aqui para nao engordar
// ead/routes.js (achado #55) e para deixar o webhook testavel isoladamente (#63).

const API = process.env.ASAAS_API_URL || 'https://api.asaas.com/v3';

function requireKey() {
  const key = process.env.ASAAS_API_KEY;
  if (!key) throw new Error('ASAAS_API_KEY nao configurada');
  return key;
}

export function asaasConfigurado() {
  return Boolean(process.env.ASAAS_API_KEY);
}

async function call(path, { method = 'GET', body, idempotencyKey } = {}) {
  const headers = { access_token: requireKey() };
  if (body) headers['Content-Type'] = 'application/json';
  // Evita cobranca duplicada quando a mesma requisicao e reenviada (achado #29).
  if (idempotencyKey) headers['access-token-idempotency'] = idempotencyKey;

  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const detalhe = data?.errors?.[0]?.description || `HTTP ${res.status}`;
    const err = new Error(`Asaas ${method} ${path}: ${detalhe}`);
    err.status = res.status;
    err.asaas = data;
    throw err;
  }
  return data;
}

// ── Validacao de CPF/CNPJ (digitos verificadores) ─────────────────────────────
export function normalizaDoc(v) {
  return String(v || '').replace(/\D/g, '');
}

export function docValido(v) {
  const d = normalizaDoc(v);
  if (d.length === 11) return cpfValido(d);
  if (d.length === 14) return cnpjValido(d);
  return false;
}

function cpfValido(c) {
  if (/^(\d)\1{10}$/.test(c)) return false;
  for (const [len, pos] of [[9, 10], [10, 11]]) {
    let soma = 0;
    for (let i = 0; i < len; i++) soma += Number(c[i]) * (pos - i);
    let dig = (soma * 10) % 11;
    if (dig === 10) dig = 0;
    if (dig !== Number(c[len])) return false;
  }
  return true;
}

function cnpjValido(c) {
  if (/^(\d)\1{13}$/.test(c)) return false;
  const calc = (base) => {
    let peso = base.length - 7, soma = 0;
    for (let i = 0; i < base.length; i++) {
      soma += Number(base[i]) * peso--;
      if (peso < 2) peso = 9;
    }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(c.slice(0, 12)) === Number(c[12]) && calc(c.slice(0, 13)) === Number(c[13]);
}

// ── Operacoes ─────────────────────────────────────────────────────────────────

export async function criarCliente({ nome, email, cpfCnpj, telefone }) {
  return call('/customers', {
    method: 'POST',
    body: {
      name: nome,
      email,
      cpfCnpj: normalizaDoc(cpfCnpj),
      mobilePhone: telefone ? normalizaDoc(telefone) : undefined,
      notificationDisabled: false,
    },
  });
}

// Vencimento: PIX e cartao sao imediatos, mas o Asaas exige dueDate. Damos 3 dias
// de folga para o aluno concluir o pagamento sem a cobranca vencer.
function vencimentoPadrao(diasFrente = 3) {
  const d = new Date(Date.now() + diasFrente * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

// `referencia` identifica o pedido no webhook: 'ead-order-N' (cursos) ou
// 'cons-pedido-N' (consultoria). Com `parcelas` > 1 vira cobrança parcelada:
// o Asaas cria uma cobrança por parcela, mensais, todas com a mesma referência,
// e devolve a PRIMEIRA (com o id do parcelamento em `installment`). Sem
// `valorParcela`, manda o total (totalValue) e o Asaas divide e acerta os
// centavos na última parcela: é o caso do curso, parcelado sem juros.
//
// `retorno` (13/12/2026): quem pagava com cartão ou boleto ficava na fatura do
// Asaas e não voltava ao site. Com callback.successUrl + autoRedirect, o Asaas
// manda a pessoa de volta depois de pagar. O Asaas só aceita successUrl do
// domínio cadastrado na conta: se recusar, a cobrança sai sem callback (o
// checkout nunca quebra por isso) e a recusa fica em `retornoRecusado` para o
// painel de pagamentos mostrar.
export const retornoRecusado = { em: null, motivo: null };

export async function criarCobranca({ customerId, valor, descricao, orderId, billingType, referencia, parcelas = 1, valorParcela, retorno }) {
  const ref = referencia || `ead-order-${orderId}`;
  const body = {
    customer: customerId,
    billingType,                       // 'PIX' | 'CREDIT_CARD' | 'BOLETO'
    dueDate: vencimentoPadrao(),
    description: descricao,
    externalReference: ref,
  };
  if (parcelas > 1) {
    // Parcelado: em vez de `value`, o Asaas pede a quantidade e o valor da parcela (ou o total).
    body.installmentCount = parcelas;
    if (valorParcela) body.installmentValue = Number(valorParcela);
    else body.totalValue = Number(valor);
  } else {
    body.value = Number(valor);
  }
  if (retorno && billingType !== 'PIX') {
    try {
      return await call('/payments', { method: 'POST', idempotencyKey: ref, body: { ...body, callback: { successUrl: retorno, autoRedirect: true } } });
    } catch (err) {
      if (err.status !== 400) throw err;
      retornoRecusado.em = new Date().toISOString();
      retornoRecusado.motivo = err.message;
      console.error(`[asaas] volta ao site recusada (${err.message}); cobrança ${ref} sai sem callback`);
      // Outra chave de idempotência: a 1ª tentativa não criou cobrança (400).
      return call('/payments', { method: 'POST', idempotencyKey: `${ref}-sem-retorno`, body });
    }
  }
  return call('/payments', { method: 'POST', idempotencyKey: ref, body });
}

// Estorno total da cobrança (garantia de 7 dias do EAD, ead/garantia.js). O Asaas
// confirma pelo webhook PAYMENT_REFUNDED, que revoga a matrícula.
export async function estornarCobranca(paymentId) {
  return call(`/payments/${encodeURIComponent(paymentId)}/refund`, { method: 'POST', body: {} });
}

// Cartão parcelado: o Asaas estorna o parcelamento inteiro, não a 1ª parcela sozinha.
export async function estornarParcelamento(installmentId) {
  return call(`/installments/${encodeURIComponent(installmentId)}/refund`, { method: 'POST', body: {} });
}

export async function obterQrCodePix(paymentId) {
  return call(`/payments/${encodeURIComponent(paymentId)}/pixQrCode`);
}

export async function obterCobranca(paymentId) {
  return call(`/payments/${encodeURIComponent(paymentId)}`);
}

// ── Mapeamento de evento -> estado interno ────────────────────────────────────
// Achado #22: o codigo antigo gravava o status cru do gateway, misturando
// idiomas e deixando entrar valor nao previsto. Aqui a traducao e explicita, e
// evento desconhecido nao vira estado.
const EVENTOS = {
  PAYMENT_CONFIRMED: 'aprovado',
  PAYMENT_RECEIVED: 'aprovado',
  PAYMENT_OVERDUE: 'vencido',
  PAYMENT_DELETED: 'cancelado',
  PAYMENT_REFUND_IN_PROGRESS: 'estorno_em_andamento',
  PAYMENT_REFUNDED: 'estornado',
  PAYMENT_PARTIALLY_REFUNDED: 'estornado_parcial',
  PAYMENT_CHARGEBACK_REQUESTED: 'chargeback',
  PAYMENT_CHARGEBACK_DISPUTE: 'chargeback_disputa',
  PAYMENT_AWAITING_CHARGEBACK_REVERSAL: 'chargeback',
};

// Cartão recusado pelo emissor ou pela análise de risco do Asaas (12/12/2026). Não
// muda o status do pedido: ele continua "pendente", e é isso que mantém o cliente na
// recuperação de checkout abandonado. Só é contado (telemetria pagamento_recusado).
export const RECUSAS = new Set(['PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', 'PAYMENT_REPROVED_BY_RISK_ANALYSIS']);

// Estados que devem RETIRAR o acesso ao curso (achado #77).
const REVOGAM = new Set(['estornado', 'chargeback', 'cancelado']);

export function traduzEvento(evento) {
  const status = EVENTOS[evento] || null;
  return { status, libera: status === 'aprovado', revoga: REVOGAM.has(status) };
}

// ── Cartão parcelado no curso (13/12/2026) ───────────────────────────────────
// Sem juros: o total é o mesmo preço do curso (preço novo não se cria aqui).
// Parcela mínima de R$ 50 para a taxa do cartão não comer a parcela, e no
// máximo EAD_PARCELAS_MAX vezes (padrão 6). EAD_PARCELAS_MAX=1 desliga.
export const PARCELA_MINIMA_EAD = 50;

export function parcelasCartaoEad(valor, max = parseInt(process.env.EAD_PARCELAS_MAX, 10) || 6) {
  const v = Number(valor);
  if (!(v > 0)) return [];
  const n = Math.max(1, Math.min(max, 12, Math.floor(v / PARCELA_MINIMA_EAD)));
  return Array.from({ length: n }, (_, i) => ({ parcelas: i + 1, valorParcela: Math.floor((v / (i + 1)) * 100) / 100, total: v }));
}

// ── Configuração do webhook no Asaas (só leitura; ajuste atrás de flag) ──────
// Nunca houve cobrança real até 12/12/2026, então nada provava que o webhook
// chega. O app confere sozinho (no boot e 1x por dia) e o painel /admin/operacao
// mostra o que falta. Com ASAAS_AUTOCONFIG_WEBHOOK=true, o próprio app cria ou
// corrige o webhook (URL, eventos, fila) com a chave do servidor; desligado por
// padrão porque muda a configuração do gateway.
export const EVENTOS_WEBHOOK = [...Object.keys(EVENTOS), ...RECUSAS];
export const CAMINHO_WEBHOOK = '/ead/api/webhook/asaas';

export function modoChave(k = process.env.ASAAS_API_KEY) {
  if (!k) return 'ausente';
  if (k.startsWith('$aact_prod_')) return 'producao';
  if (k.startsWith('$aact_hmlg_')) return 'sandbox';
  return 'desconhecido';
}

export async function listarWebhooks() {
  const r = await call('/webhooks');
  return Array.isArray(r?.data) ? r.data : [];
}

/**
 * @returns {Promise<{ok:boolean, modo:string, problemas:string[], webhook:object|null, acao:string|null, conferidoEm:string}>}
 */
export async function conferirWebhookAsaas({ appUrl = process.env.APP_URL || 'https://anderstech.net', token = process.env.ASAAS_WEBHOOK_TOKEN, autoconfig = process.env.ASAAS_AUTOCONFIG_WEBHOOK === 'true', email } = {}) {
  const base = { modo: modoChave(), conferidoEm: new Date().toISOString(), acao: null, webhook: null };
  if (!asaasConfigurado()) return { ...base, ok: false, problemas: ['ASAAS_API_KEY não configurada'] };
  const url = String(appUrl).replace(/\/$/, '') + CAMINHO_WEBHOOK;
  const problemas = [];
  if (!token) problemas.push('ASAAS_WEBHOOK_TOKEN não configurado no servidor: todo webhook é recusado');
  const lista = await listarWebhooks();
  const w = lista.find(x => x.url === url) || null;
  const faltando = w ? EVENTOS_WEBHOOK.filter(e => !(w.events || []).includes(e)) : EVENTOS_WEBHOOK;
  if (!w) problemas.push(`nenhum webhook do Asaas aponta para ${url}` + (lista.length ? ` (há ${lista.length} com outra URL)` : ''));
  else {
    if (w.enabled === false) problemas.push('webhook desativado no Asaas');
    if (w.interrupted) problemas.push('fila de webhooks INTERROMPIDA no Asaas: os eventos param de chegar até reativar');
    if (w.apiVersion && Number(w.apiVersion) !== 3) problemas.push(`webhook na API v${w.apiVersion}, esperado v3`);
    if (w.hasAuthToken === false) problemas.push('webhook sem token de autenticação: o site recusa tudo (401)');
    if (faltando.length) problemas.push('eventos não assinados: ' + faltando.join(', '));
  }
  let acao = null;
  if (problemas.length && autoconfig && token) {
    const corpo = {
      name: 'anderstech.net', url, email: email || undefined, enabled: true, interrupted: false, apiVersion: 3,
      authToken: token, sendType: 'SEQUENTIALLY',
      events: [...new Set([...(w?.events || []), ...EVENTOS_WEBHOOK])],
    };
    if (w) { await call(`/webhooks/${encodeURIComponent(w.id)}`, { method: 'PUT', body: corpo }); acao = 'atualizado'; }
    else { await call('/webhooks', { method: 'POST', body: corpo }); acao = 'criado'; }
    console.warn(`[asaas] webhook ${acao} automaticamente (ASAAS_AUTOCONFIG_WEBHOOK): ${problemas.join('; ')}`);
  }
  return {
    ...base, ok: problemas.length === 0, problemas, acao,
    webhook: w ? { id: w.id, url: w.url, enabled: w.enabled, interrupted: w.interrupted, apiVersion: w.apiVersion, hasAuthToken: w.hasAuthToken, faltando } : null,
  };
}
