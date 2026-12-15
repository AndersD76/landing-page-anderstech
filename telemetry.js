// ── Adaptador de telemetria ──────────────────────────────────────────────────
// O serviço central de telemetria ainda não está no ar. Este módulo é a única
// porta de saída de evento do site: hoje ele grava em telemetry_events (Neon
// deste repo), no mesmo schema do serviço central. Quando o central subir, a
// troca acontece SÓ na função `entregar()` — o resto do site não muda.
//
// TROCA FUTURA (documentada no HANDOFF):
//   1. definir TELEMETRY_ENDPOINT e TELEMETRY_KEY no Railway;
//   2. em `entregar()`, trocar o INSERT por POST no endpoint, com a mesma
//      lista de eventos normalizados que a função já recebe;
//   3. migrar o histórico com o INSERT ... SELECT de migrations/009_telemetria.sql.
// O contrato HTTP do serviço central não foi definido ainda — por isso NÃO há
// implementação chutada aqui. A função recebe os eventos já normalizados e
// validados; falta só o transporte.

import crypto from 'crypto';

export const APP = 'anderstech';

// Nomes literais. Evento fora desta lista é descartado — nome divergente é a
// forma mais barata de inutilizar uma base de eventos.
export const EVENTOS = new Set([
  'page_view',
  'cta_view',
  'cta_whatsapp_click',
  'form_submit',
  'case_view',
  'artifact_scan',
  'identify',
  // Iscas e funil orgânico (18/11/2026, pedido do Anders). Propriedades
  // obrigatórias em props: page_type, cluster, consulta_alvo, isca_id
  // (organico/taxonomia.js). Ver CLAUDE.md, regra 6.
  'isca_vista',
  'isca_iniciada',
  'isca_concluida',
  'lead_capturado',
  'cta_produto_clicado',
  // Gravado só pelo servidor, no webhook do Asaas (ead/asaas.js, RECUSAS), desde
  // 12/12/2026: sem ele o funil não tinha pagamento recusado. props: produto, motivo.
  'pagamento_recusado',
  // Funil do EAD (13/12/2026), ver EVENTOS_SERVIDOR abaixo.
  'signup',
  'activation',
  'paywall_view',
  'checkout_started',
  'purchase',
  'cancel',
]);

// Funil do EAD e da consultoria (13/12/2026). Só o servidor grava estes nomes:
// POST /api/telemetry descarta, então nenhum navegador fabrica cadastro, compra ou
// reembolso. Quem está logado no EAD não conta como visita (regra 7), e o funil
// do curso acontece justamente logado: medir no servidor é o que dá número
// inteiro, sem cookie, com person_id derivado do e-mail (nunca o e-mail).
//   signup            conta de aluno criada (ead/routes.js, register)
//   activation        1ª aula concluída pelo aluno, em qualquer curso
//   paywall_view      oferta do curso vista no fim da aula grátis (player)
//   checkout_started  pedido do EAD criado; props.valor em R$ (a conversão
//                     de negócio continua em `conversoes`, growth/conversoes.js)
//   cancel            pedido de reembolso da garantia de 7 dias; props.valor em R$
//   purchase          reservado e NUNCA gravado aqui: a compra é a linha
//                     payment_succeeded de `conversoes`, só pelo webhook conferido.
//                     O painel (growth/funil.js) lê de lá; gravar aqui duplicaria.
// subscription_renewed não existe: não há assinatura (curso avulso, consultoria
// parcelada é a mesma venda).
export const EVENTOS_SERVIDOR = new Set(['signup', 'activation', 'paywall_view', 'checkout_started', 'purchase', 'cancel']);

// Flag própria, independente do NODE_ENV que liga o GA4: a telemetria roda em
// dev E em produção. O gate de consentimento (LGPD) é aplicado no cliente,
// antes de qualquer envio — ver telemetry-client.js. Exceção desde 05/12/2026:
// o page_view sai sem depender do aviso (contagem de visitas sem cookie e sem
// dado pessoal: só a página e um número aleatório da aba).
export const ATIVA = process.env.TELEMETRY_ENABLED !== 'false';

// Robô não é visita. Os que não executam JS nunca chegam aqui; este filtro pega
// os que executam (navegador headless, Lighthouse, pré-visualização de link,
// agentes de IA) e quem posta direto com biblioteca HTTP. "cubot" é marca de
// celular Android: sem a exceção, o /bot/ contava gente como robô.
const ROBO_UA = /(?<!cu)bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|facebookcatalog|meta-externalagent|google-|-google|googleother|(chatgpt|claude|perplexity|mistralai)-user|anthropic|bytespider|ia_archiver|ptst\/|gtmetrix|pingdom|uptime|phantomjs|curl\/|wget|python|httpx|aiohttp|go-http-client|java\/|okhttp|axios|node-fetch|undici|libwww|scrapy|postman/i;

/** Agente sem user-agent também conta como robô: navegador de gente sempre manda. */
export function ehRobo(ua) {
  const u = String(ua || '').trim();
  return !u || u === 'node' || ROBO_UA.test(u);
}

const MAX_LOTE = 20;           // eventos por requisição
const MAX_TEXTO = 200;         // caracteres por campo de texto
const MAX_PROPS_BYTES = 4096;  // props serializada
const JANELA_TS_MS = 24 * 60 * 60 * 1000;

// Chaves que nunca podem entrar em props: telemetria não é lugar de PII. O dado
// de contato já vive em `leads`, com base legal própria.
const CHAVES_PII = /^(email|e_?mail|telefone|phone|celular|whatsapp|cpf|cnpj|nome|name|senha|password|token)$/i;

function texto(v, max = MAX_TEXTO) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

// person_id é derivado, nunca o contato em claro: o mesmo e-mail sempre gera o
// mesmo id, o que permite costurar a jornada sem guardar PII na tabela.
export function personId(valor) {
  const norm = String(valor || '').trim().toLowerCase().replace(/[\s()-]/g, '');
  if (!norm) return null;
  return crypto.createHash('sha256').update('anderstech:' + norm).digest('hex').slice(0, 32);
}

function limparProps(props) {
  if (!props || typeof props !== 'object' || Array.isArray(props)) return {};
  const limpo = {};
  for (const [k, v] of Object.entries(props)) {
    if (CHAVES_PII.test(k)) continue;
    if (v === null || v === undefined) continue;
    if (typeof v === 'string') { const t = texto(v); if (t) limpo[k] = t; }
    else if (typeof v === 'number' && Number.isFinite(v)) limpo[k] = v;
    else if (typeof v === 'boolean') limpo[k] = v;
  }
  let json = JSON.stringify(limpo);
  if (json.length > MAX_PROPS_BYTES) return { _truncado: true };
  return limpo;
}

// Caminho público que termina num identificador de pessoa: o código do
// certificado abre a página com o nome do aluno, e a origem legível da página
// (inject.js, origemDe) repete o código. Grava só o tipo de página. As outras
// rotas com segredo (/parceiro/<token>, /sair/<token>) já chegam sem ele.
const ROTAS_COM_ID = [[/^\/ead\/certificado\/[^/]+$/, '/ead/certificado', 'Certificado']];
function semIdentificador(props) {
  for (const [re, rota, rotulo] of ROTAS_COM_ID) {
    if (typeof props.path === 'string' && re.test(props.path)) return { ...props, path: rota, origem: rotulo };
  }
  return props;
}

// Relógio do cliente não é confiável: aceita o ts enviado (preserva a ORDEM dos
// eventos de um lote que só foi despachado depois do consentimento), mas rejeita
// futuro e passado remoto, que só poluiriam a série temporal.
function carimbo(ts) {
  const agora = Date.now();
  const t = ts ? Date.parse(ts) : NaN;
  if (!Number.isFinite(t) || t > agora + 60_000 || t < agora - JANELA_TS_MS) {
    return new Date(agora).toISOString();
  }
  return new Date(t).toISOString();
}

export function normalizar(bruto) {
  if (!bruto || typeof bruto !== 'object') return null;
  const event = texto(bruto.event, 60);
  if (!event || !EVENTOS.has(event)) return null;

  const anonymous_id = /^[A-Za-z0-9_-]{8,64}$/.test(String(bruto.anonymous_id || ''))
    ? String(bruto.anonymous_id)
    : null;

  // Mesmo formato do anonymous_id, mesma desconfiança: id fora do padrão é
  // descartado em vez de gravado como lixo que quebra o GROUP BY.
  const session_id = /^[A-Za-z0-9_-]{8,64}$/.test(String(bruto.session_id || ''))
    ? String(bruto.session_id)
    : null;

  return {
    // page_view sai na hora em que a página abre (não espera consentimento):
    // o relógio do servidor é o certo. Com o do cliente, celular com hora
    // errada jogava a visita para o dia anterior na contagem diária.
    ts: event === 'page_view' ? new Date().toISOString() : carimbo(bruto.ts),
    app: APP,
    event,
    anonymous_id,
    session_id,
    person_id: bruto.email || bruto.telefone ? personId(bruto.email || bruto.telefone) : null,
    utm_source: texto(bruto.utm_source, 120),
    utm_medium: texto(bruto.utm_medium, 120),
    utm_campaign: texto(bruto.utm_campaign, 120),
    utm_content: texto(bruto.utm_content, 120),
    props: semIdentificador(limparProps(bruto.props)),
  };
}

export function normalizarLote(lista) {
  if (!Array.isArray(lista)) return [];
  return lista.slice(0, MAX_LOTE).map(normalizar).filter(Boolean);
}

// ── Ponto único de saída ─────────────────────────────────────────────────────
// Recebe eventos já normalizados. Trocar o corpo daqui = trocar de adaptador.
async function entregar(sql, eventos) {
  if (!sql) {
    // Dev sem DATABASE_URL: não silencia, para o evento aparecer no terminal e
    // dar para conferir ordem e UTM sem banco nenhum.
    for (const e of eventos) {
      console.log(`[telemetria] ${e.event} anon=${e.anonymous_id || '-'} utm=${e.utm_source || '-'}/${e.utm_medium || '-'} props=${JSON.stringify(e.props)}`);
    }
    return eventos.length;
  }
  for (const e of eventos) {
    await sql`
      INSERT INTO telemetry_events (ts, app, event, anonymous_id, session_id, person_id, utm_source, utm_medium, utm_campaign, utm_content, props)
      VALUES (${e.ts}, ${e.app}, ${e.event}, ${e.anonymous_id}, ${e.session_id}, ${e.person_id}, ${e.utm_source}, ${e.utm_medium}, ${e.utm_campaign}, ${e.utm_content}, ${JSON.stringify(e.props)}::jsonb)
    `;
  }
  return eventos.length;
}

// Costura anônimo → identificado: quando a pessoa se identifica, os eventos que
// ela já tinha gerado como anônima ganham o person_id retroativamente. Sem isso
// o funil sempre começa no formulário, nunca na primeira visita.
async function vincularPessoa(sql, anonymousId, pid) {
  if (!sql || !anonymousId || !pid) return 0;
  const r = await sql`
    UPDATE telemetry_events SET person_id = ${pid}
    WHERE anonymous_id = ${anonymousId} AND person_id IS NULL
  `;
  return r.count ?? 0;
}

/**
 * Eventos que entram. `logado`: aluno do EAD ou usuário do portal com sessão
 * aberta — navegação de quem já é cliente não é visita, então o page_view dele
 * não entra na contagem (os demais eventos seguem como antes).
 */
export function eventosAceitos(brutos, { logado = false, servidor = false } = {}) {
  let eventos = normalizarLote(brutos);
  if (!servidor) eventos = eventos.filter(e => !EVENTOS_SERVIDOR.has(e.event));
  return logado ? eventos.filter(e => e.event !== 'page_view') : eventos;
}

export async function registrar(sql, brutos, opcoes = {}) {
  if (!ATIVA) return { gravados: 0, desativada: true };
  const eventos = eventosAceitos(brutos, opcoes);
  if (!eventos.length) return { gravados: 0 };

  const gravados = await entregar(sql, eventos);

  const ident = eventos.find(e => e.event === 'identify' && e.person_id);
  if (ident) await vincularPessoa(sql, ident.anonymous_id, ident.person_id);

  return { gravados };
}

/**
 * Evento do funil gravado pelo servidor (EVENTOS_SERVIDOR). `email` vira só o
 * person_id (hash); props passa pela mesma limpeza de PII. Nunca lança: falha de
 * medição não pode derrubar cadastro, aula ou pedido.
 */
export async function registrarDoServidor(sql, evento, props = {}, { email = null } = {}) {
  if (!EVENTOS_SERVIDOR.has(evento) || evento === 'purchase') return { gravados: 0 };
  try {
    return await registrar(sql, [{ event: evento, email: email || undefined, props }], { servidor: true });
  } catch (err) {
    console.error(`[telemetria] ${evento}:`, err.message);
    return { gravados: 0 };
  }
}
