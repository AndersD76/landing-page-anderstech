// ── Sequências de e-mail no painel de crescimento (15/12/2026) ───────────────
// Cada sequência aparece com o estado da flag (ligada/desligada), quantas
// mensagens estão na fila e quantas já saíram, mais a prévia de cada e-mail com
// dados de exemplo. Daqui sai também o envio de teste: a sequência inteira para
// UM endereço passado no formulário, nunca para lead, aluno ou cliente.
// Arquivo separado de growth/painel.js de propósito: a frente C também mexe lá, e
// aqui o painel só ganha uma chamada (dadosSequencias + secaoSequencias).
//
// LGPD: só contagens. Nenhum e-mail de pessoa aparece no painel.

import {
  MODELOS, SEQUENCIAS, seqAtiva, SEQ_ISCA_2026, SEQ_OUTBOUND, AMOSTRA_ALUNO, renderizar,
  reguaAtiva, outboundAtivo, emailAulaGratisAtivo, normEmail,
} from './mensageria.js';
import { EMPRESA } from '../config/empresa.js';
import { emailValido } from '../config/contato.js';

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n = (v) => Number(v || 0).toLocaleString('pt-BR');

const AMOSTRA_ISCA = { nome: 'Ana', url: null, isca: 'checklist-iso-9001', pilar: '/iso-9001', comercial: '/contratar?servico=iso-9001' };
const AMOSTRA_PEDIDO = {
  produto: 'Curso Interpretação da ISO 9001', fatura: null, voltar: '/ead/checkout/iso-9001-2015-interpretacao',
  aula: '/ead/curso/iso-9001-2015-interpretacao/comecar',
};
const AMOSTRA_OUTBOUND = { empresa: 'Construtora Exemplo', validade: '2027-03-31', km: 161, uf: 'RS', segmento: 'a' };

/**
 * Todas as sequências da fila `mensagens`, as antigas (flag geral) e as novas
 * (flag própria em SEQUENCIAS). `ativa` lê o ambiente na hora: o painel mostra o
 * estado real do Railway, não o do deploy.
 */
export function catalogoSequencias() {
  const novas = Object.entries(SEQUENCIAS).map(([id, s]) => ({
    id, nome: s.nome, flag: s.flag, padrao: 'desligada', ativa: () => seqAtiva(id), gatilho: s.gatilho,
    tipo: s.tipo, passos: s.passos.map(([c, d]) => [c, d]), amostra: AMOSTRA_ALUNO, nova: true,
  }));
  return [
    { id: 'aula-gratis-24h', nome: 'Aula grátis: e-mail de 24 h', flag: 'EAD_EMAIL_AULA_GRATIS', padrao: 'ligada', ativa: emailAulaGratisAtivo,
      gatilho: 'aula grátis concluída sem compra', tipo: 'aluno', passos: [['ead-aula1-24h', 1]], amostra: { ...AMOSTRA_ALUNO, seq: false } },
    ...novas,
    { id: 'isca-2026', nome: 'Isca da transição ISO 9001:2026', flag: 'REGUA_ATIVA', padrao: 'desligada', ativa: reguaAtiva,
      gatilho: 'diagnóstico de transição com opt-in de marketing', tipo: 'regua', passos: SEQ_ISCA_2026, amostra: AMOSTRA_ISCA },
    { id: 'isca-cluster', nome: 'Iscas do motor orgânico', flag: 'REGUA_ATIVA', padrao: 'desligada', ativa: reguaAtiva,
      gatilho: 'isca baixada com opt-in de marketing', tipo: 'regua', passos: [['org-1', 1], ['org-2', 3], ['org-3', 6], ['org-4', 10], ['org-5', 14]], amostra: AMOSTRA_ISCA },
    { id: 'checkout', nome: 'Checkout abandonado', flag: 'REGUA_ATIVA', padrao: 'desligada', ativa: reguaAtiva,
      gatilho: 'pedido criado e não pago', tipo: 'regua', passos: [['checkout-1h', 0], ['checkout-24h', 1]], amostra: AMOSTRA_PEDIDO },
    { id: 'cadastro-compra', nome: 'Conta criada para comprar, sem pedido', flag: 'REGUA_ATIVA', padrao: 'desligada', ativa: reguaAtiva,
      gatilho: '"Comprar agora" sem gerar o pedido', tipo: 'regua', passos: [['cadastro-compra-1h', 0], ['cadastro-compra-24h', 1]], amostra: AMOSTRA_PEDIDO },
    { id: 'cobranca', nome: 'Cobrança vencida', flag: 'REGUA_ATIVA', padrao: 'desligada', ativa: reguaAtiva,
      gatilho: 'cobrança do Asaas venceu sem pagamento', tipo: 'regua', passos: [['cobranca-vencida', 0]], amostra: AMOSTRA_PEDIDO },
    { id: 'indicacao', nome: 'Pedido de indicação (consultoria)', flag: 'REGUA_ATIVA', padrao: 'desligada', ativa: reguaAtiva,
      gatilho: '45 dias depois da consultoria paga', tipo: 'regua', passos: [['indicacao-45d', 45]], amostra: {} },
    { id: 'outbound', nome: 'Prospecção PBQP-H (e-mail frio)', flag: 'OUTBOUND_ATIVO', padrao: 'desligada', ativa: outboundAtivo,
      gatilho: 'construtora do SiAC iniciada (manual ou lote automático)', tipo: 'outbound', passos: SEQ_OUTBOUND.A, amostra: AMOSTRA_OUTBOUND },
  ].filter(s => s.passos.every(([c]) => MODELOS[c]));
}

/** Contagem da fila por sequência e o estado do DNS do e-mail. Cada parte cai sozinha. */
export async function dadosSequencias(sql, { dnsEmail } = {}) {
  let porChave = [];
  try { porChave = await sql`SELECT chave, status, COUNT(*)::int AS n FROM mensagens GROUP BY 1, 2`; } catch (err) { console.error('[painel sequências]', err.message); }
  const conta = (chaves, status) => porChave.filter(r => chaves.includes(r.chave) && r.status === status).reduce((s, r) => s + r.n, 0);
  const lista = catalogoSequencias().map(s => {
    const chaves = s.passos.map(([c]) => c);
    return { id: s.id, nome: s.nome, flag: s.flag, padrao: s.padrao, ligada: s.ativa(), gatilho: s.gatilho, nova: !!s.nova,
      na_fila: conta(chaves, 'agendada'), enviadas: conta(chaves, 'enviada'), erros: conta(chaves, 'erro') };
  });
  let dns = null;
  try { dns = dnsEmail ? await dnsEmail() : null; } catch (err) { console.error('[painel sequências] dns:', err.message); }
  return { lista, dns };
}

function previa(s) {
  return s.passos.map(([c, d]) => {
    const m = MODELOS[c];
    return `<details><summary>${s.tipo === 'regua' && d === 0 ? 'Na hora' : `Dia ${d}`}: ${esc(m.assunto(s.amostra))}</summary><div class="card">${m.html('previa', s.amostra)}</div></details>`;
  }).join('');
}

function secaoDns(dns) {
  if (!dns) return '';
  const falta = dns.itens.filter(i => !i.ok);
  const linhas = dns.itens.map(i => `<tr><td>${esc(i.nome)}</td><td>${esc(i.host)}</td><td>${i.ok ? 'ok' : '<b>FALTA</b>'}</td><td>${esc(i.valor || i.erro || '')}</td></tr>`).join('');
  const dmarc = dns.itens.find(i => i.id === 'dmarc');
  return `<h3>DNS do e-mail (${esc(dns.dominio)})</h3>
${falta.length ? `<div class="card"><b>Alerta:</b> falta ${falta.map(i => esc(i.nome)).join(', ')}. Sem isso os e-mails do site são recusados ou vão para o spam (incidente de 20/11/2026).</div>` : '<p class="sub">SPF, DKIM e DMARC presentes. Conferido só por leitura; nada no DNS é alterado daqui.</p>'}
${dmarc && dmarc.ok && dmarc.politica === 'none' ? '<p class="sub">DMARC em p=none: só monitora, não pede ao provedor que recuse e-mail falso em nome do domínio.</p>' : ''}
<div class="tab"><table><thead><tr><th>Registro</th><th>Host</th><th>Estado</th><th>Valor</th></tr></thead><tbody>${linhas}</tbody></table></div>`;
}

export function secaoSequencias(d) {
  if (!d || !d.lista) return '';
  const cat = new Map(catalogoSequencias().map(s => [s.id, s]));
  const linhas = d.lista.map(s => `<tr><td>${esc(s.nome)}</td><td><b>${s.ligada ? 'ligada' : 'desligada'}</b></td><td><code>${esc(s.flag)}</code>${s.padrao === 'ligada' ? ' (ligada por padrão)' : ''}</td><td>${n(s.na_fila)}</td><td>${n(s.enviadas)}</td><td>${n(s.erros)}</td></tr>`).join('');
  const detalhes = d.lista.map(s => {
    const c = cat.get(s.id);
    return `<details><summary>${esc(s.nome)} (${c.passos.length} e-mail${c.passos.length > 1 ? 's' : ''}) · ${s.ligada ? 'ligada' : 'desligada'}</summary><div class="card">
<p><b>Quando entra:</b> ${esc(s.gatilho)}. ${s.ligada ? '' : `<b>Para ligar:</b> ${esc(s.flag)}=true no Railway.`}</p>
${previa(c)}
<form method="post" action="/admin/crescimento/teste-sequencia"><input type="hidden" name="sequencia" value="${esc(s.id)}">
<input type="email" name="para" required placeholder="endereço de teste" aria-label="Endereço de teste"> <button>Enviar a sequência de teste</button></form>
<p class="sub">O teste vai só para o endereço digitado, com [TESTE] no assunto e dados de exemplo. Endereço de lead, aluno ou cliente é recusado.</p></div></details>`;
  }).join('');
  return `<h2>Sequências de e-mail</h2>
<p class="sub">Desligada não agenda nem envia; ao desligar, o que já estava na fila fica parado. Prévia com dados de exemplo.</p>
<div class="tab"><table><thead><tr><th>Sequência</th><th>Estado</th><th>Flag</th><th>Na fila</th><th>Enviadas</th><th>Erros</th></tr></thead><tbody>${linhas}</tbody></table></div>
${detalhes}
${secaoDns(d.dns)}`;
}

/**
 * Manda a sequência inteira, já renderizada com a amostra, para um endereço de
 * teste. Recusa endereço que esteja em qualquer cadastro de pessoa (lead, aluno,
 * conta prospectada, pedido de consultoria): teste nunca chega a cliente.
 */
export async function enviarTesteSequencia({ resend, sql, id, para }) {
  const s = catalogoSequencias().find(x => x.id === id);
  if (!s) return { ok: false, status: 404, error: 'sequência não existe' };
  const email = normEmail(para);
  if (!email || !emailValido(email)) return { ok: false, status: 400, error: 'informe um e-mail de teste válido' };
  if (sql) {
    const r = await sql`
      SELECT EXISTS (SELECT 1 FROM leads WHERE lower(email) = ${email})
          OR EXISTS (SELECT 1 FROM ead_users WHERE lower(email) = ${email})
          OR EXISTS (SELECT 1 FROM outbound_contas WHERE lower(email) = ${email})
          OR EXISTS (SELECT 1 FROM consultoria_pedidos WHERE lower(email) = ${email}) AS cliente`;
    if (r[0]?.cliente) return { ok: false, status: 400, error: 'este endereço é de um lead, aluno ou cliente: use um endereço só de teste' };
  }
  if (!resend) return { ok: false, status: 503, error: 'Resend não configurado (RESEND_API_KEY)' };
  const enviados = [];
  for (const [chave] of s.passos) {
    const r = renderizar(chave, 'teste', s.amostra);
    await resend.emails.send({
      from: s.tipo === 'aluno' ? `Anders Tech Cursos <${EMPRESA.emailRemetente}>` : `Daniel Anders · Anders Tech <${EMPRESA.emailRemetente}>`,
      to: email, subject: '[TESTE] ' + r.assunto, html: r.html,
    });
    enviados.push(r.assunto);
  }
  return { ok: true, sequencia: s.id, para: email, enviados };
}
