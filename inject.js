// ── Shared HTML injection (analytics, nav, footer, breadcrumbs) ──
// Extraido de server.js para evitar dependencia circular com ead/routes.js

import { PROMO, promoAtiva } from './promo.js';
import { EMPRESA, waOrigem } from './config/empresa.js';
import { TERMOS_BY_SLUG } from './glossario/terms.js';
import { casesPublicados, depoimentosPublicados, readoutPublicado } from './config/prova.js';
import { classificarRota, iscaDoCluster } from './organico/taxonomia.js';
import { blocoIsca, barraIscaCelular } from './organico/iscas.js';
import { blocoCursos, origemCurso } from './ead/catalogo.js';
import { tabelaServicosHtml, servicosJsonLd, textoPartida, TEXTO_VALOR_HORA } from './consultoria/preco.js';
import { blocoPrecoERelacionados } from './organico/relacionados.js';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// ── Versão dos estáticos pelo conteúdo (13/12/2026) ──
// 46 páginas pediam /styles.css sem versão: cache de 7 dias com revalidação e, depois
// de um deploy, até 7 dias de CSS velho para quem já visitou. A home pedia
// styles.css?v=5, número trocado à mão. Agora todo HTML servido pede
// <arquivo>?v=<hash do conteúdo>, e o servidor responde ?v= como imutável (1 ano).
// Mudou o arquivo, muda o hash no próximo boot (o deploy reinicia o processo).
const ESTATICOS = ['styles.css', 'app.js', 'telemetry-client.js'];
const VERSAO = Object.fromEntries(ESTATICOS.map((f) => {
  try { return [f, createHash('sha1').update(readFileSync(new URL('./' + f, import.meta.url))).digest('hex').slice(0, 8)]; }
  catch { return [f, '0']; }
}));
const RE_ESTATICO = /(href|src)="\/?(styles\.css|app\.js|telemetry-client\.js)(?:\?v=[^"]*)?"/g;
export { VERSAO as VERSAO_ESTATICOS };

// ── Google Analytics 4 (gtag.js) ──
const GTAG_HTML = '<script async src=`https://www.googletagmanager.com/gtag/js?id=${EMPRESA.ga4}`></script>'
  + '<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag("js",new Date());gtag("config","'+EMPRESA.ga4+'");</script>';

// ── GA4: todo clique em link wa.me vira evento "contact" ──
const WA_TRACK_HTML = '<script>document.addEventListener("click",function(e){'
  + 'var a=e.target&&e.target.closest?e.target.closest(\'a[href*="wa.me"]\'):null;if(!a)return;'
  + 'if(typeof gtag==="function")gtag("event","contact",{method:"whatsapp",event_category:"engagement",event_label:location.pathname});'
  + 'if(typeof plausible==="function")plausible("whatsapp_click",{props:{path:location.pathname}});'
  + '});</'
  + 'script>';

// ── SSR nav/footer for sub-pages ──
const NAV_HTML = '<header class="nav solid" style="position:sticky;top:0;z-index:80"><div class="wrap"><div class="nav-inner">'
  + '<a href="/" class="brand" aria-label="Anders Tech">'
  + '<img src="/assets/logo-horizontal-transparent-1x.png" srcset="/assets/logo-horizontal-transparent-1x.png 1x, /assets/logo-horizontal-transparent-2x.png 2x" alt="Anders Tech" width="192" height="90" decoding="async" style="height:80px;width:auto;object-fit:contain"></a>'
  + '<nav class="nav-links" aria-label="Principal">'
  + '<a href="/#para-quem">Para quem é</a><a href="/#como-funciona">Como funciona</a><a href="/#servicos">Serviços</a><a href="/#faq">Dúvidas</a><a href="/precos">Preços</a><a href="/blog">Conteúdo</a><a href="/#contato">Contato</a></nav>'
  // 13/12/2026: o botão vermelho do menu levava ao formulário ("Agendar Conversa")
  // e competia com o WhatsApp, que é a conversão do site (CLAUDE.md, §1). O href
  // com a origem da página entra em injectShared (__WA_HREF__).
  + '<div class="nav-cta"><a href="/portal" class="btn btn-out" style="padding:10px 18px;font-size:13px"><span>Portal</span></a><a href="__WA_HREF__" target="_blank" rel="noopener" data-at-local="nav" class="btn btn-red"><span>WhatsApp</span></a>'
  + '<button class="nav-toggle" id="navToggle" aria-label="Abrir menu" aria-expanded="false">'
  + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg></button>'
  + '</div></div></div></header>'
  + '<nav class="mobile-menu" id="mobileMenu" aria-label="Menu móvel">'
  + '<a href="/#para-quem"><i>01</i> Para quem é</a>'
  + '<a href="/#como-funciona"><i>02</i> Como funciona</a>'
  + '<a href="/#servicos"><i>03</i> Serviços</a>'
  + '<a href="/#faq"><i>04</i> Dúvidas</a>'
  + '<a href="/#sobre"><i>05</i> Sobre</a>'
  + '<a href="/blog"><i>06</i> Conteúdo</a>'
  + '<a href="/iso-9001"><i>07</i> ISO 9001</a>'
  + '<a href="/pbqp-h"><i>08</i> PBQP-H</a>'
  + '<a href="/servicos"><i>09</i> Serviços</a>'
  + '<a href="/unio"><i>10</i> Unio (Sebrae)</a>'
  + '<a href="/ead/cursos"><i>11</i> Cursos EAD</a>'
  + '<a href="/precos"><i>12</i> Preços</a>'
  + '<a href="/#contato"><i>13</i> Contato</a>'
  + '<a href="__WA_HREF__" target="_blank" rel="noopener" data-at-local="menu-mobile" class="btn btn-red btn-lg"><span>Falar no WhatsApp</span></a></nav>'
  + '<script>!function(){var t=document.getElementById("navToggle"),m=document.getElementById("mobileMenu");if(t&&m){t.addEventListener("click",function(){var o=m.classList.toggle("open");t.setAttribute("aria-expanded",String(o));document.body.style.overflow=o?"hidden":""});m.querySelectorAll("a").forEach(function(a){a.addEventListener("click",function(){m.classList.remove("open");t.setAttribute("aria-expanded","false");document.body.style.overflow=""})})}}()</script>';
const FOOTER_HTML = '<footer class="footer"><div class="wrap footer-big">'
  + '<div class="fb-word">anders<b>tech</b></div>'
  + '<div class="fb-tag">GESTÃO COM TECNOLOGIA · QUALIDADE &amp; CONFORMIDADE PARA A INDÚSTRIA</div>'
  + '<p class="fb-desc">Consultoria de qualidade e conformidade para a indústria. Diagnóstico baseado em dados — método de engenharia.</p>'
  + '<div class="fb-cnpj">CNPJ '+EMPRESA.cnpj+'</div></div>'
  + '<div class="wrap footer-grid">'
  + '<div class="footer-col"><h3>Navegação</h3><ul>'
  + '<li><a href="/#servicos">Serviços</a></li><li><a href="/precos">Preços</a></li><li><a href="/#sobre">Sobre</a></li>'
  + '<li><a href="/blog">Conteúdo</a></li><li><a href="/#contato">Contato</a></li>'
  + '<li><a href="/ead/cursos">Cursos EAD</a></li><li><a href="/glossario">Glossário da Qualidade</a></li><li><a href="/iso-9001-2026">ISO 9001:2026: o que muda</a></li><li><a href="/transicao-iso-9001-2026">Diagnóstico de transição 2026</a></li><li><a href="/calculadora-roi-certificacao">Calculadora ROI</a></li><li><a href="/checklist-iso-9001">Checklist ISO 9001</a></li><li><a href="/quanto-custa-certificacao-iso">Quanto custa a ISO 9001</a></li></ul></div>'
  // As 161 paginas de PBQP-H penduravam num unico link, em pages/pbqp-h.html:
  // profundidade 4 a partir de um site que o Google mal visita. No rodape elas
  // ficam a um clique de QUALQUER pagina, inclusive da home.
  + '<div class="footer-col"><h3>Dados públicos</h3><ul>'
  + '<li><a href="/pbqp-h/construtoras">Construtoras com PBQP-H por cidade</a></li>'
  + '<li><a href="/pbqp-h/certificadoras">Certificadoras do PBQP-H</a></li>'
  + '<li><a href="/pbqp-h/construtoras/rs">PBQP-H no Rio Grande do Sul</a></li>'
  + '<li><a href="/pbqp-h/construtoras/sc">PBQP-H em Santa Catarina</a></li>'
  + '<li><a href="/pbqp-h/construtoras/pr">PBQP-H no Paraná</a></li>'
  + '<li><a href="/pbqp-h/construtoras/sp">PBQP-H em São Paulo</a></li></ul></div>'
  + '<div class="footer-col"><h3>Regiões</h3><ul>'
  + '<li><a href="/consultoria-iso-9001-passo-fundo">Passo Fundo</a></li>'
  + '<li><a href="/consultoria-iso-9001-erechim">Erechim</a></li>'
  + '<li><a href="/consultoria-iso-9001-caxias-do-sul">Caxias do Sul</a></li>'
  + '<li><a href="/consultoria-iso-9001-porto-alegre">Porto Alegre</a></li>'
  + '<li><a href="/consultoria-iso-9001-bento-goncalves">Bento Gonçalves</a></li>'
  + '<li><a href="/consultoria-iso-9001-carazinho">Carazinho</a></li>'
  + '<li><a href="/consultoria-iso-9001-marau">Marau</a></li></ul></div>'
  + '<div class="footer-col"><h3>Contato</h3><ul class="footer-contact"><li>'+EMPRESA.cidades+'</li><li>'+EMPRESA.email+'</li></ul>'
  + '<a href="https://andersdev.com.br" target="_blank" rel="noopener" class="footer-cross">Software sob medida → andersdev.com.br</a></div></div>'
  + '<div class="wrap footer-bot"><p>© 2026 ANDERS TECH · TODOS OS DIREITOS RESERVADOS</p>'
  + '<div class="fl"><a href="/termos-de-uso">Termos</a><a href="/politica-de-privacidade">Privacidade</a>'
  + '<a href="https://anderstech.net"><b>anderstech.net</b></a><a href="https://andersdev.com.br" target="_blank" rel="noopener">andersdev.com.br</a></div></div></footer>';
// O href sai do servidor com a origem da página (waOrigem): antes era "Oi, vim
// pelo site" e só o JavaScript trocava pela origem; sem JS a origem se perdia.
const WA_FAB = '<a href="__WA_HREF__" target="_blank" rel="noopener" class="wa-fab" data-at-local="fab" aria-label="Falar no WhatsApp" style="position:fixed;right:28px;bottom:28px;z-index:85;width:58px;height:58px;background:#25D366;display:grid;place-items:center;color:#fff;box-shadow:0 14px 32px rgba(37,211,102,.42);border-radius:50%">'
  + '<svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><path d="M.057 24l1.687-6.163a11.867 11.867 0 0 1-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.82 11.82 0 0 1 8.413 3.488 11.82 11.82 0 0 1 3.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 0 1-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884a9.86 9.86 0 0 0 1.51 5.26l-.999 3.648 3.978-1.207z"/></svg></a>';

// ── Sticky CTA mobile ──
// 13/12/2026: o botão grande da barra era "Agendar diagnóstico gratuito" → /#contato,
// e no /contratar tirava da página quem estava comprando. Agora o botão grande é o
// WhatsApp com a origem (CTA dominante); o formulário continua no rodapé da home.
const STICKY_CTA = '<div class="sticky-cta" id="stickyCta">'
  + '<a class="sc-main" data-at-local="sticky" href="__WA_HREF__" target="_blank" rel="noopener">'
  + '<svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M.057 24l1.687-6.163a11.867 11.867 0 0 1-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.82 11.82 0 0 1 8.413 3.488 11.82 11.82 0 0 1 3.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 0 1-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884a9.86 9.86 0 0 0 1.51 5.26l-.999 3.648 3.978-1.207z"/></svg><span>__STICKY_TEXTO__</span></a></div>'
  + '<style>.sticky-cta{display:none}@media(max-width:760px){body{padding-bottom:70px}.wa-fab{display:none!important}'
  + '.sticky-cta{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:84;gap:10px;align-items:stretch;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:#0b1730;box-shadow:0 -8px 28px rgba(11,23,48,.35)}'
  + '.sticky-cta .sc-main{flex:1;display:flex;gap:8px;align-items:center;justify-content:center;background:#1f9d55;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 8px}}</style>'
  + '<script>!function(){var b=document.getElementById("stickyCta");if(!b)return;b.addEventListener("click",function(e){if(!e.target.closest("a"))return;'
  + 'if(typeof gtag==="function")gtag("event","contact_whatsapp",{event_category:"engagement",event_label:"sticky_mobile"});'
  + 'if(typeof plausible==="function")plausible("whatsapp_sticky")})}()</'
  + 'script>';

// O estilo vai junto: as telas do EAD (curso, cadastro, player, "Meus cursos") não
// carregam /styles.css, e o link aparecia solto no topo da página (visto em 08/12/2026).
const SKIP_LINK = '<style>.skip-link{position:absolute;top:-100%;left:16px;z-index:200;background:#0b1730;color:#fff;padding:12px 24px;font-size:.8125rem;transition:top .2s}.skip-link:focus{top:12px}</style>'
  + '<a href="#main-content" class="skip-link">Pular para o conteúdo</a>';

const BREADCRUMB_LABELS = {
  blog: 'Conteúdo',
  'quanto-custa-certificacao-iso-9001': 'Quanto custa a certificação ISO 9001?',
  'pbqp-h-o-que-e-para-que-serve': 'PBQP-H: o que é e para que serve?',
  'iso-9001-vale-a-pena-para-metalurgica': 'ISO 9001 vale a pena para metalúrgica?',
  'como-reduzir-retrabalho-na-producao': 'Como reduzir retrabalho na produção',
  'consultoria-iso-9001-passo-fundo': 'Consultoria ISO 9001 em Passo Fundo',
  'consultoria-iso-9001-erechim': 'Consultoria ISO 9001 em Erechim',
  'consultoria-iso-9001-caxias-do-sul': 'Consultoria ISO 9001 em Caxias do Sul',
  'consultoria-iso-9001-porto-alegre': 'Consultoria ISO 9001 em Porto Alegre',
  'consultoria-iso-9001-bento-goncalves': 'Consultoria ISO 9001 em Bento Gonçalves',
  'iso-9001-metalurgica': 'ISO 9001 para Metalúrgicas',
  'iso-9001-cooperativa-agricola': 'ISO 9001 para Cooperativas Agrícolas',
  'iso-9001-construtora': 'ISO 9001 para Construtoras',
  'pbqp-h-construtora-residencial': 'PBQP-H para Construtora Residencial',
  'pbqp-h-construtora-grande-porte': 'PBQP-H para Construtora Grande Porte',
  'iso-9001-vale-a-pena': 'ISO 9001 vale a pena?',
  'quanto-custa-certificacao-iso': 'Quanto custa a certificação ISO?',
  'quanto-tempo-implantar-iso-9001': 'Quanto tempo leva para implantar a ISO 9001?',
  'diferenca-iso-9001-vs-bpm': 'ISO 9001 vs BPM',
  'calculadora-roi-certificacao': 'Calculadora ROI da Certificação',
  'checklist-iso-9001': 'Checklist ISO 9001',
  'consultoria-iso-9001-carazinho': 'Consultoria ISO 9001 em Carazinho',
  'consultoria-iso-9001-marau': 'Consultoria ISO 9001 em Marau',
  'o-que-e-iso-9001': 'O que é ISO 9001?',
  'como-conseguir-certificacao-iso-9001': 'Como conseguir a certificação ISO 9001',
  'iso-9001-para-industrias': 'ISO 9001 para indústrias',
  'erros-certificacao-iso-9001': '5 erros na certificação ISO 9001',
  // Artigos e comparativos de 13/12/2026
  'auditoria-interna-iso-9001-passo-a-passo': 'Auditoria interna da ISO 9001: passo a passo',
  'analise-critica-pela-direcao-iso-9001': 'Análise crítica pela direção na ISO 9001',
  'indicadores-de-desempenho-iso-9001': 'Indicadores de desempenho na ISO 9001',
  'curso-iso-9001-ou-consultoria': 'Curso online de ISO 9001 ou consultoria',
  'fazer-iso-9001-sozinho-ou-com-consultoria': 'ISO 9001 sozinho ou com consultoria',
  'auditoria-interna-propria-ou-terceirizada': 'Auditoria interna própria ou terceirizada',
  'ead': 'Cursos EAD',
  'glossario': 'Glossário da Qualidade',
  'quanto-custa-auditoria-interna': 'Quanto custa a auditoria interna?',
  'contratar': 'Contratar consultoria',
  'precos': 'Preços',
  'contrato-consultoria': 'Contrato de consultoria',
  'seja-parceiro': 'Seja parceiro',
  'iso-9001-2026': 'ISO 9001:2026',
  'transicao-iso-9001-2026': 'Diagnóstico de transição ISO 9001:2026',
  'parceiro': 'Painel do parceiro',
  'quanto-custa-pbqp-h': 'Quanto custa o PBQP-H?',
  'iso-9001': 'ISO 9001',
  'pbqp-h': 'PBQP-H',
  'unio': 'Unio',
  'servicos': 'Serviços',
  'cases': 'Cases',
  'pbqp-h': 'PBQP-H',
  'construtoras': 'Construtoras qualificadas',
  'certificadoras': 'Certificadoras',
};

function buildBreadcrumbSchema(urlPath) {
  const parts = urlPath.replace(/^\/|\/$/g, '').split('/').filter(Boolean);
  if (!parts.length) return '';
  const items = [{ '@type': 'ListItem', position: 1, name: 'Início', item: 'https://anderstech.net' }];
  let pos = 2;
  if (parts[0] === 'blog' && parts.length > 1) {
    items.push({ '@type': 'ListItem', position: pos++, name: 'Conteúdo', item: 'https://anderstech.net/blog' });
    items.push({ '@type': 'ListItem', position: pos, name: BREADCRUMB_LABELS[parts[1]] || parts[1] });
  } else if (parts[0] === 'glossario' && parts.length > 1) {
    items.push({ '@type': 'ListItem', position: pos++, name: 'Glossário da Qualidade', item: 'https://anderstech.net/glossario' });
    items.push({ '@type': 'ListItem', position: pos, name: (TERMOS_BY_SLUG.get(parts[1]) || {}).termo || parts[1] });
  } else if (parts[0] === 'cases' && parts.length > 1) {
    items.push({ '@type': 'ListItem', position: pos++, name: 'Cases', item: 'https://anderstech.net/cases' });
    items.push({ '@type': 'ListItem', position: pos, name: BREADCRUMB_LABELS[parts[1]] || parts[1].replace(/-/g, ' ') });
  } else {
    items.push({ '@type': 'ListItem', position: pos, name: BREADCRUMB_LABELS[parts[0]] || parts[0] });
  }
  return '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items }) + '</script>';
}

// #50: o GA4 era injetado sempre — cada teste local registrava lead falso na
// propriedade de producao. #72: e gravava cookie antes de qualquer escolha.
const IS_PROD = process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT === 'production';

// #72 + FASE 1: o banner era o unico gate de consentimento e so era injetado em
// producao — em dev nenhuma escolha existia, entao a telemetria (que roda nos
// dois ambientes, por flag propria) nao teria como respeitar a LGPD localmente.
// Agora sao duas pecas: o CONSENTIMENTO vai sempre; o GA4 so em producao.
// Ambos leem a mesma chave, e o banner avisa quem estiver ouvindo via evento
// "at:consent" — e assim que telemetry-client.js despeja a fila que segurou.
// 18/11/2026: consentimento GRANULAR. Antes era um sim/não só de análise; para
// devolver venda ao Google/Microsoft/Meta é preciso um segundo consentimento,
// de marketing, separado e nunca pré-marcado. Duas chaves:
//   at_cookie_consent — análise (GA4 + telemetria própria), igual a antes
//   at_consent_mkt    — marketing (identificador de clique de anúncio no
//                        cookie at_attr e envio de conversão às plataformas)
const CONSENT_JS = '<script>(function(){var K="at_cookie_consent",M="at_consent_mkt";'
  + 'function aviso(n,v){try{dispatchEvent(new CustomEvent(n,{detail:v}))}catch(e){}}'
  + 'function le(k){try{return localStorage.getItem(k)}catch(e){return null}}'
  + 'function g(a,m){if(typeof gtag!=="function")return;var u={};'
  + 'if(a!==null)u.analytics_storage=a==="1"?"granted":"denied";'
  + 'if(m!==null){var x=m==="1"?"granted":"denied";u.ad_storage=x;u.ad_user_data=x;u.ad_personalization=x}'
  + 'gtag("consent","update",u)}'
  + 'window.atConsent={ler:function(){return le(K)},lerMkt:function(){return le(M)},'
  + 'gravar:function(v,m){try{localStorage.setItem(K,v);if(m!==undefined)localStorage.setItem(M,m)}catch(e){}'
  + 'g(v,m===undefined?null:m);if(v==="1"&&window.atCarregaGa)atCarregaGa();aviso("at:consent",v==="1"?"sim":"nao");'
  + 'if(m!==undefined)aviso("at:consent-mkt",m==="1"?"sim":"nao")}};'
  + 'var a=le(K),m=le(M);if(a==="1"||m==="1")g(a,m);'
  + '})()</' + 'script>';

// 19/11/2026: o gtag.js só carrega depois do "sim" para análise (modo básico
// do Consent Mode). Medido com navegador em produção, o modo avançado de antes
// fazia três coisas erradas: mandava page_view sem cookie (gcs=G100) antes da
// escolha, contra a regra 7 do CLAUDE.md; não reenviava nada ao aceitar, então
// a página de entrada (a que traz a origem "google / organic") se perdia; e a
// sessão nascia na 2ª página, com o próprio site de referência, contada como
// Direct. Resultado: 4 usuários no GA4 contra 19 cliques no Search Console em
// 28 dias. Agora o config roda no aceite, na página atual, com o referrer
// original, e a atualização de marketing entra ANTES do config (a 2ª página
// saía com anúncio negado, gcs=G101, mesmo com "Aceitar todos").
const GA4_JS = '<script>'
  + 'window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}'
  + 'gtag("consent","default",{analytics_storage:"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});'
  + 'window.atCarregaGa=function(){if(window.atGaOn)return;window.atGaOn=1;'
  + 'gtag("js",new Date());gtag("config","'+EMPRESA.ga4+'");'
  + 'var s=document.createElement("script");s.async=1;s.src="https://www.googletagmanager.com/gtag/js?id='+EMPRESA.ga4+'";document.head.appendChild(s)};'
  + 'try{if(localStorage.getItem("at_cookie_consent")==="1"){var u={analytics_storage:"granted"};'
  + 'if(localStorage.getItem("at_consent_mkt")==="1"){u.ad_storage="granted";u.ad_user_data="granted";u.ad_personalization="granted"}'
  + 'gtag("consent","update",u);atCarregaGa()}}catch(e){}'
  + '</'+'script>';

// Três saídas com o mesmo peso visual entre "Recusar" e "Aceitar todos" (sem
// dark pattern), e "Escolher" abre as duas finalidades DESMARCADAS. Quem só
// respondeu o banner antigo (só análise) vê de novo uma vez, porque a pergunta
// de marketing é nova.
const BTN_CK = 'border:1px solid rgba(255,255,255,.4);color:#fff;padding:9px 16px;cursor:pointer;font-size:14px;background:none';
const COOKIE_BANNER = '<div id="ckBanner" role="region" aria-label="Preferências de cookies" style="display:none;position:fixed;left:0;right:0;bottom:0;z-index:90;background:#0b1730;color:#fff;padding:16px 20px;font-size:14px;line-height:1.5;box-shadow:0 -8px 28px rgba(11,23,48,.35)">'
  + '<div style="max-width:1080px;margin:0 auto;display:flex;gap:12px;align-items:center;flex-wrap:wrap">'
  + '<span style="flex:1;min-width:260px">Usamos cookies de <b>análise</b> para entender como o site é usado e, se você permitir, de <b>marketing</b> para saber quais anúncios trouxeram contato. '
  + '<a href="/politica-de-privacidade" style="color:#fff;text-decoration:underline">Política de Privacidade</a>.</span>'
  + '<button id="ckNo" style="' + BTN_CK + '">Recusar</button>'
  + '<button id="ckPick" style="' + BTN_CK + '">Escolher</button>'
  + '<button id="ckYes" style="background:#c5383c;border:none;color:#fff;padding:10px 20px;cursor:pointer;font-weight:600;font-size:14px">Aceitar todos</button>'
  + '</div>'
  + '<div id="ckOpts" style="max-width:1080px;margin:12px auto 0;display:none;gap:18px;align-items:center;flex-wrap:wrap">'
  + '<label style="cursor:pointer"><input type="checkbox" id="ckA"> Análise: estatísticas de uso do site</label>'
  + '<label style="cursor:pointer"><input type="checkbox" id="ckM"> Marketing: medir resultado de anúncios (Google, Microsoft, Meta)</label>'
  + '<button id="ckSave" style="' + BTN_CK + '">Salvar escolha</button>'
  + '</div></div>'
  + '<script>!function(){var c=window.atConsent;if(c&&c.ler()&&c.lerMkt())return;'
  + 'var b=document.getElementById("ckBanner");if(!b||!c)return;b.style.display="block";'
  + 'function fim(a,m){b.style.display="none";c.gravar(a,m)}'
  + 'document.getElementById("ckYes").onclick=function(){fim("1","1")};'
  + 'document.getElementById("ckNo").onclick=function(){fim("0","0")};'
  + 'document.getElementById("ckPick").onclick=function(){document.getElementById("ckOpts").style.display="flex"};'
  + 'document.getElementById("ckSave").onclick=function(){fim(document.getElementById("ckA").checked?"1":"0",document.getElementById("ckM").checked?"1":"0")}}()</'
  + 'script>';

// FASE 1: telemetria. Vai no <head> com defer, ANTES do app.js (que fica no fim
// do body) — app.js apaga as UTMs da URL, entao quem le depois dele nao ve a
// origem. Arquivo separado, e nao inline, para ser cacheado entre paginas.
// O arquivo fica 7 dias em cache: mudou o comportamento, sobe o ?v= (v=2 em
// 05/12/2026, contagem de visitas sem depender do aviso de cookies).
// v=3 em 13/12/2026: variação do título da home (props.titulo_var).
const TELEMETRIA_JS = '<script defer src="/telemetry-client.js?v=3"></' + 'script>';

// Origem legivel da pagina, usada na mensagem pre-preenchida do WhatsApp
// ("Olá! Vim pela página X") e nas props dos eventos. Reaproveita os rotulos
// que ja existem para o breadcrumb — uma lista so, um rotulo so por pagina.
function origemDe(urlPath) {
  if (!urlPath || urlPath === '/') return 'Home';
  const parts = urlPath.replace(/^\/|\/$/g, '').split('/').filter(Boolean);
  const chave = parts[parts.length - 1];
  // Páginas de venda do EAD: o nome do curso, não o slug ("5s pratica industrial").
  if (parts[0] === 'ead') {
    if (parts[1] === 'curso' && parts[2]) return origemCurso(parts[2]) + (parts[3] === 'aula-gratis' ? ' (aula grátis)' : parts[3] === 'depoimento' ? ' (depoimento)' : '');
    if (parts[1] === 'checkout' && parts[2] && !/^(sucesso|erro|pendente)$/.test(parts[2])) return origemCurso(parts[2], 'Checkout do curso de');
    if (parts[1] === 'cursos') return 'Cursos EAD';
  }
  if (parts[0] === 'glossario' && parts.length > 1) {
    return 'Glossário — ' + ((TERMOS_BY_SLUG.get(chave) || {}).termo || chave);
  }
  return BREADCRUMB_LABELS[chave] || chave.replace(/-/g, ' ');
}

function metasTelemetria(urlPath, html) {
  const rota = urlPath || '/';
  const origem = origemDe(rota).replace(/"/g, '&quot;');
  // Página do motor orgânico já traz as próprias metas at-* (cluster e consulta
  // da célula); as estáticas recebem a classificação da taxonomia.
  const temPropria = /<meta name="at-cluster"/.test(html || '');
  const c = classificarRota(rota);
  return '<meta name="at-rota" content="' + rota + '">'
    + '<meta name="at-origem" content="' + origem + '">'
    + (temPropria ? '' : '<meta name="at-page-type" content="' + c.tipo + '"><meta name="at-cluster" content="' + c.cluster + '"><meta name="at-consulta" content="' + c.consulta.replace(/"/g, '&quot;') + '">');
}

// Isca do cluster em toda página: bloco no fim do conteúdo e barra discreta no
// celular (sem pop-up que bloqueie a leitura). Páginas que já são isca, de
// checkout, legais ou internas ficam de fora; páginas do motor orgânico põem as
// próprias (meio e fim) e marcam data-isca no HTML.
const SEM_ISCA = /^\/(contratar|precos|transicao-iso-9001-2026|seja-parceiro|politica-de-privacidade|termos-de-uso|politica-editorial|iscas(\/.*)?|parceiro(\/.*)?|sair(\/.*)?|ead\/(checkout|player|meus-cursos|login|registro).*|embed\/.*)?$/;
function iscaDaPagina(urlPath, html) {
  if (!urlPath || urlPath === '/' || SEM_ISCA.test(urlPath) || /data-isca=/.test(html || '')) return { fim: '', barra: '' };
  const id = iscaDoCluster(classificarRota(urlPath).cluster);
  return { fim: '<div style="max-width:880px;margin:0 auto;padding:0 16px">' + blocoIsca(id, 'fim') + '</div>', barra: barraIscaCelular(id) };
}

// ── Prova social (FASE 2) ────────────────────────────────────────────────────
// Renderizada a partir de config/prova.js, nao escrita a mao no HTML: o que a
// pagina mostra depende de autorizacao do cliente, e autorizacao muda. Sem case
// liberado a secao NAO fica vazia nem exibe [PREENCHER] — mostra um bloco
// honesto que ainda leva ao WhatsApp.
function esc(t) {
  return String(t == null ? '' : t)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"/></svg>';

function renderCase(c, i) {
  const midia = c.imagem
    ? '<img width="800" height="533" src="' + esc(c.imagem) + '" alt="' + esc(c.cliente) + ' — ' + esc(c.servico) + '" loading="lazy">'
    : '';
  const titulo = c.slug
    ? '<h3><a href="/cases/' + esc(c.slug) + '">' + esc(c.cliente) + '</a></h3>'
    : '<h3>' + esc(c.cliente) + '</h3>';
  return '<article class="case reveal">'
    + '<div class="media" style="aspect-ratio:16/10">'
    + '<span class="case-chip">' + esc(c.servico) + '</span>'
    + '<span class="case-no">CASE — ' + String(i + 1).padStart(2, '0') + '</span>'
    + midia + '</div>'
    + '<div class="case-body">' + titulo
    + '<p>' + esc(c.problema) + '</p>'
    + '<span class="case-res">' + CHECK_SVG + ' ' + esc(c.resultado) + '</span>'
    + '</div></article>';
}

function renderDepoimento(d) {
  return '<figure class="testi reveal">'
    + (d.imagem ? '<div class="media"><img width="400" height="400" src="' + esc(d.imagem) + '" alt="" loading="lazy"></div>' : '')
    + '<div class="testi-body"><span class="qm">&ldquo;</span>'
    + '<blockquote>' + esc(d.texto) + '</blockquote>'
    + '<figcaption class="testi-auth"><span class="dmd"></span><div><b>' + esc(d.autor) + '</b> &nbsp; <span>' + esc(d.cargo) + '</span></div></figcaption>'
    + '</div></figure>';
}

function renderReadout() {
  const r = readoutPublicado();
  if (!r) return '';   // sem numero verificado, o hero simplesmente nao tem readout
  const linhas = r.metricas.map(m =>
    '<div class="readout-row">'
    + '<div class="rr-top"><span class="rr-lbl">' + esc(m.label) + '</span>'
    + '<span class="rr-num">' + esc(m.valor) + '</span></div>'
    + '<div class="rr-bar"><i data-bar="' + Number(m.barra) + '"></i></div></div>').join('');
  return '<aside class="readout reveal" aria-label="' + esc(r.rotulo) + '">'
    + '<div class="readout-h"><span>' + esc(r.rotulo) + '</span><span class="live"><i></i> ao vivo</span></div>'
    + linhas + '</aside>';
}

function renderProva() {
  const cases = casesPublicados();
  const depoimentos = depoimentosPublicados();

  if (!cases.length && !depoimentos.length) {
    // NOTA: este bloco e o que a home mostra enquanto CASES/DEPOIMENTOS estao
    // vazios — e nao um placeholder. Transforma a ausencia de case publico em
    // argumento (sigilo do cliente) e empurra para o WhatsApp, que e a conversao.
    // Duas afirmacoes aqui falam em nome do Anders: que os clientes preferem nao
    // divulgar, e que o prospect pode falar com quem ja passou pelo processo.
    // A segunda e uma promessa — se um dia deixar de ser verdade, o texto muda.
    return '<div class="prova-vazia reveal">'
      + '<p>Boa parte dos meus clientes prefere <strong>não divulgar</strong> que contratou consultoria — e eu respeito isso. '
      + 'Os cases existem, com nome, número e o antes e depois: eu mostro na conversa, e você fala direto com quem já passou pelo processo.</p>'
      + '<a href="#" data-wa data-at-local="prova" class="btn btn-red"><span>Ver cases no WhatsApp</span></a>'
      + '</div>';
  }

  return (cases.length ? '<div class="cases-grid">' + cases.map(renderCase).join('') + '</div>' : '')
    + depoimentos.map(renderDepoimento).join('');
}

// ── Fontes locais em TODAS as paginas ────────────────────────────────────────
// As 40+ paginas estaticas (blog/, pages/, ead/, portal/) carregavam a folha do
// Google Fonts no <head> proprio. Com as faces agora declaradas em styles.css
// apontando para /assets/fonts, essa folha virou requisicao de terceiro que
// bloqueia a renderizacao e nao serve para nada. Remover arquivo por arquivo
// seria editar 40+ HTMLs; aqui e uma transformacao so, idempotente.
const PRELOAD_FONTES = '<link rel="preload" href="/assets/fonts/space-grotesk-latin.woff2?v=1" as="font" type="font/woff2" crossorigin>'
  + '<link rel="preload" href="/assets/fonts/inter-latin.woff2?v=1" as="font" type="font/woff2" crossorigin>'
  + '<link rel="preload" href="/assets/fonts/space-mono-400-latin.woff2?v=1" as="font" type="font/woff2" crossorigin>';

// Pagina que nao carrega styles.css (as do EAD) nao tem @font-face nenhum: o
// preload baixava 3 woff2 que o navegador descartava, e o texto caia na fonte
// do sistema mesmo com font-family: 'Space Grotesk' no CSS da pagina. Declarar
// aqui faz o download servir para alguma coisa.
const FONT_FACE = '<style>'
  + "@font-face{font-family:'Space Grotesk';font-style:normal;font-weight:400 700;font-display:swap;src:url('/assets/fonts/space-grotesk-latin.woff2?v=1') format('woff2')}"
  + "@font-face{font-family:'Inter';font-style:normal;font-weight:400 700;font-display:swap;src:url('/assets/fonts/inter-latin.woff2?v=1') format('woff2')}"
  + "@font-face{font-family:'Space Mono';font-style:normal;font-weight:400;font-display:swap;src:url('/assets/fonts/space-mono-400-latin.woff2?v=1') format('woff2')}"
  + '</style>';

function fontesLocais(html) {
  if (html.includes('/assets/fonts/space-grotesk-latin.woff2')) return html;  // home ja tem
  const semGoogle = html
    .replace(/<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>/g, '')
    .replace(/<link[^>]*rel="dns-prefetch"[^>]*fonts[^>]*>/g, '');
  // styles.css traz o @font-face; sem ele, declara inline.
  const faces = semGoogle.includes('/styles.css') ? '' : FONT_FACE;
  return semGoogle.replace('</head>', PRELOAD_FONTES + faces + '</head>');
}

// ── Onda ISO 9001:2026 ───────────────────────────────────────────────────────
// A norma nova foi publicada em 16/09/2026 e as páginas de ISO 9001 falavam só
// da 2015. Uma faixa só, injetada aqui, liga todas elas ao pilar e à isca:
// linkagem interna sem editar 15 arquivos, e nenhuma página nova fica órfã.
const ROTAS_ISO = /^\/(iso-9001(?!-2026)[a-z0-9-]*|consultoria-iso-9001-[a-z-]+|quanto-custa-certificacao-iso|quanto-tempo-implantar-iso-9001|checklist-iso-9001|calculadora-roi-certificacao|diferenca-iso-9001-vs-bpm|servicos|contratar|blog\/(o-que-e-iso-9001|como-conseguir-certificacao-iso-9001|iso-9001-[a-z-]+|erros-certificacao-iso-9001|quanto-custa-certificacao-iso-9001)|glossario\/[a-z0-9-]+)$/;
export function faixaIso2026(urlPath) {
  if (!urlPath || !ROTAS_ISO.test(urlPath)) return '';
  return '<div role="note" style="background:#FE0000;color:#fff;text-align:center;padding:9px 16px;font-size:14px;line-height:1.45">'
    + '<b>ISO 9001:2026 publicada em 16/09/2026.</b> Certificados pela versão 2015 valem até 30/09/2029. '
    + '<a href="/iso-9001-2026" data-cta="faixa-2026" style="color:#fff;font-weight:700;text-decoration:underline">O que muda</a> · '
    + '<a href="/transicao-iso-9001-2026" data-cta="faixa-2026-isca" style="color:#fff;font-weight:700;text-decoration:underline">Diagnóstico grátis</a></div>';
}

// Páginas de venda do EAD sem o rodapé compartilhado: recebem só o botão do WhatsApp.
const SEM_FOOTER_COM_FAB = /^\/ead\/(cursos|curso\/[a-z0-9-]+|checkout\/[a-z0-9-]+)$/;

/** Link do WhatsApp com a origem desta página (código de certificado não vai junto). */
export function waDaPagina(urlPath) {
  const rota = /^\/ead\/certificado\//.test(urlPath || '') ? '/ead/certificado' : (urlPath || '/');
  return waOrigem(rota, rota === '/ead/certificado' ? 'Certificado' : origemDe(rota));
}

export function injectShared(html, urlPath) {
  // Idempotencia de schema: pagina que ja traz o proprio BreadcrumbList (as do
  // PBQP-H por municipio tem cinco niveis) nao recebe o generico de dois niveis
  // por cima — dois BreadcrumbList na mesma pagina e dado estruturado conflitante.
  const jaTemBreadcrumb = /"@type"\s*:\s*"BreadcrumbList"/.test(html);
  const breadcrumb = urlPath && !jaTemBreadcrumb ? buildBreadcrumbSchema(urlPath) : '';
  // Dois marcadores internos, ambos so para quem le o repo:
  //   REVISAR: — texto aguardando validacao do Anders (hoje: nenhum)
  //   NOTA:    — por que a decisao foi essa. Ex.: "o percentual saiu de proposito,
  //              o modelo da Unio e cupom". Existe para o proximo que mexer aqui
  //              nao recolocar o numero que a gente acabou de tirar.
  // Nenhum dos dois vai para o HTML publico: quem le o codigo-fonte da pagina
  // nao precisa ver a cozinha.
  const limpo = IS_PROD ? html.replace(/<!--\s*(?:REVISAR|NOTA):[\s\S]*?-->\s*/g, '') : html;
  const base = fontesLocais(limpo);
  const isca = iscaDaPagina(urlPath, html);
  // Páginas de serviço e de cidade indicam os cursos do assunto (ead/catalogo.js):
  // até 08/12/2026 as páginas dos cursos não recebiam link de nenhuma delas.
  const cursos = blocoCursos(urlPath);
  // As páginas de venda do EAD têm rodapé próprio, sem #shared-footer, e por isso
  // ficavam sem nenhum link de WhatsApp (0 links medidos em 13/12/2026). O botão
  // flutuante entra antes do </body>, uma vez só.
  const fabEad = SEM_FOOTER_COM_FAB.test(urlPath || '') && !/class="wa-fab"/.test(html) && !html.includes('<div id="shared-footer"></div>') ? WA_FAB : '';
  // Caminho até o preço: link de texto para /contratar e posts do mesmo assunto
  // (organico/relacionados.js). Vem antes da isca para ficar colado no conteúdo.
  const proximo = blocoPrecoERelacionados(urlPath, html);
  return base
    .replace('<div id="shared-footer"></div>', proximo + cursos + isca.fim + '<div id="shared-footer"></div>' + isca.barra)
    .replace('</head>', '<link rel="apple-touch-icon" href="/assets/favicon.png">'
      + metasTelemetria(urlPath, html) + breadcrumb
      // GA4 primeiro: define gtag() e o consent default antes de qualquer hit.
      // CONSENT_JS depois, porque conversa com gtag quando ele existe.
      + (IS_PROD ? GA4_JS + WA_TRACK_HTML : '') + CONSENT_JS + TELEMETRIA_JS + '</head>')
    .replace('<body>', '<body>' + SKIP_LINK)
    .replace('<div id="shared-nav"></div>', NAV_HTML + faixaIso2026(urlPath))
    .replace('<div id="shared-footer"></div>', FOOTER_HTML + WA_FAB + STICKY_CTA)
    .replace('<div id="shared-prova"></div>', renderProva())
    .replace('<div id="shared-readout"></div>', renderReadout())
    // #78: a home anunciava "acesso gratuito ate 29/07" com a promocao ja
    // encerrada. Agora o bloco so existe enquanto a promocao estiver ativa.
    // Banner ancorado em </body>: a home tem rodape proprio, sem #shared-footer.
    .replace('</body>', fabEad + COOKIE_BANNER + '</body>')
    // /contratar: a tabela de serviços e a oferta em JSON-LD saem do servidor, das
    // mesmas regras de consultoria/preco.js (a página só tinha preço depois do JS).
    .replace('<div id="ct-tabela-servicos"></div>', tabelaServicosHtml())
    .replace('<div id="ct-servicos-jsonld"></div>', '<script type="application/ld+json">' + JSON.stringify(servicosJsonLd()) + '</script>')
    // Botões de WhatsApp com a origem desta página, prontos sem JavaScript. Os da
    // home (data-wa, href="#") também: o app.js reescreve igual depois.
    .replace(/__WA_HREF__/g, esc(waDaPagina(urlPath)))
    .replace(/href="#"(\s+data-wa)/g, 'href="' + esc(waDaPagina(urlPath)) + '" target="_blank" rel="noopener"$1')
    // Preço de partida em texto (/contratar, /precos, home): sai de consultoria/preco.js,
    // para a página nunca divergir da calculadora. Marcador de serviço que não existe
    // quebra o teste (test/oferta.test.js), não vira texto na tela.
    .replace(/__VALOR_HORA__/g, TEXTO_VALOR_HORA)
    .replace(/__PRECO_PARTIDA_([a-z0-9-]+)__/g, (m, slug) => textoPartida(slug) || m)
    .replace(/__STICKY_TEXTO__/g, /^\/(contratar|precos)$/.test(urlPath || '') ? 'Dúvida? Fale no WhatsApp' : 'Falar no WhatsApp')
    // Seção 06 da home era HTML fixo de promoção: título "Grátis", badge em
    // cada card, preço riscado e bloco de pacote a R$ 0. Continuou anunciando
    // gratuidade depois de a promoção encerrar. Agora o servidor resolve.
    .replace(/__TREIN_TITULO__/g, promoAtiva()
      ? '4 cursos de qualidade industrial. Grátis.'
      : '4 treinamentos de qualidade industrial')
    .replace(/__TREIN_SUB__/g, promoAtiva()
      ? '88 aulas, 44h de conteúdo, templates prontos, certificado. Matricule-se agora e mantenha o acesso permanente.'
      : '88 aulas, 44h de conteúdo, templates prontos e certificado de conclusão. Acesso vitalício.')
    .replace(/__TREIN_BADGE__/g, promoAtiva()
      ? '<span class="trein-badge trein-badge-green">Grátis</span>'
      : '')
    .replace(/__TREIN_PRECO_(\d+)__/g, (_m, preco) => promoAtiva()
      ? `<span class="trein-price-old">R$ ${preco}</span><span class="trein-price trein-price-free">Grátis</span>`
      : `<span class="trein-price">R$ ${preco}</span>`)
    .replace(/__TREIN_BUNDLE__/g, promoAtiva()
      ? '<div class="trein-bundle reveal" style="border-color:rgba(22,163,74,.4);background:linear-gradient(135deg,rgba(22,163,74,.15) 0%,rgba(22,163,74,.04) 100%)">'
        + '<div class="trein-bundle-text"><span class="trein-cat" style="color:#4ade80">Oferta de lançamento</span>'
        + '<h3>Todos os 4 cursos gratuitos por tempo limitado</h3>'
        + '<p>Matricule-se agora. Acesso permanente mesmo após o fim da promoção.</p></div>'
        + '<div class="trein-bundle-price"><span class="trein-price-old">R$ 1.388</span>'
        + '<span class="trein-price" style="font-size:32px;color:#4ade80">R$ 0</span>'
        + '<a href="/ead/cursos" class="trein-bundle-btn" style="background:#16a34a">Matricular grátis &rarr;</a></div></div>'
      : '<div class="trein-bundle reveal">'
        + '<div class="trein-bundle-text"><span class="trein-cat">Formação completa</span>'
        + '<h3>Os 4 treinamentos, do requisito à auditoria</h3>'
        + '<p>88 aulas, 44h, templates e certificado em cada um. Acesso vitalício.</p></div>'
        + '<div class="trein-bundle-price">'
        + '<a href="/ead/cursos" class="trein-bundle-btn">Ver os treinamentos &rarr;</a></div></div>')
    .replace(/__PROMO_TAG__/g, promoAtiva()
      ? `<span class="tag" style="color:#16a34a">Lançamento — acesso gratuito até ${PROMO.fimCurto}</span>`
      : '')
    .replace(/__PROMO_FIM_CURTO__/g, PROMO.fimCurto)
    .replace(/__PROMO_FIM_LONGO__/g, PROMO.fimLongo)
    .replace(RE_ESTATICO, (_m, attr, f) => `${attr}="/${f}?v=${VERSAO[f]}"`);
}
