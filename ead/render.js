// ── SSR das páginas públicas do EAD ──────────────────────────────────────────
// As duas páginas de produto eram 100% JavaScript: o Google via "Carregando
// cursos..." e "Carregando curso...". São quatro produtos de R$ 197 a R$ 497
// invisíveis para busca — e a própria página de detalhe já tinha meta e
// JSON-LD prontos do servidor, mas nenhum conteúdo no corpo.
//
// O HTML daqui usa EXATAMENTE as mesmas classes do template em JS. O script da
// página continua rodando e sobrescreve este conteúdo quando carrega, para
// mostrar o estado de quem está logado (matriculado, acesso ao player). Para o
// robô e para quem tem JS lento, o conteúdo já está no primeiro byte.

const ICONES = ['9001', 'AUD', 'P+I', '5S'];

export function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function moeda(v) {
  const n = Number(v || 0);
  return 'R$ ' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Grade de /ead/cursos. `promo` liga o preço gratuito de lançamento. */
export function renderGrade(cursos, promo = false) {
  if (!cursos.length) return '<p class="loading">Cursos em breve!</p>';

  return cursos.map((c, i) => {
    const preco = promo
      ? `<div><span class="price-was">${moeda(c.preco)}</span><span class="price-free">Grátis</span></div>`
      : `<div>${c.preco_original ? `<span class="price-original">${moeda(c.preco_original)}</span>` : ''}<span class="price">${moeda(c.preco)}</span></div>`;

    const botao = promo
      ? `<a href="/ead/checkout/${esc(c.slug)}" class="btn-ver" style="background:var(--green)">Acessar grátis</a>`
      : `<a href="/ead/curso/${esc(c.slug)}" class="btn-ver">Ver detalhes</a>`;

    return `<div class="course-card">
<div class="thumb">${promo ? '<span class="promo-tag">Grátis</span>' : ''}${ICONES[i] || ''}</div>
<div class="body">
<h2><a href="/ead/curso/${esc(c.slug)}" style="color:inherit;text-decoration:none">${esc(c.titulo)}</a></h2>
<div class="meta"><span>${esc(c.carga_horaria)}</span><span>${c.total_modulos} módulos</span><span>${c.total_aulas} aulas</span></div>
<p class="desc">${esc(String(c.subtitulo || c.descricao || '').slice(0, 160))}</p>
<div class="bottom">${preco}${botao}</div>
</div></div>`;
  }).join('');
}

/** Corpo visível de /ead/curso/<slug>. `modulos` = [{titulo, aulas:[{titulo, duracao}]}]. */
export function renderDetalhe(c, modulos = [], promo = false) {
  const totalAulas = modulos.reduce((s, m) => s + (m.aulas?.length || 0), 0);

  const ctaTopo = promo
    ? `<span class="price-was">${moeda(c.preco)}</span><span class="price-free">Grátis</span><a href="/ead/checkout/${esc(c.slug)}" class="btn-free">Matricular grátis</a>`
    : `${c.preco_original ? `<span class="price-old">${moeda(c.preco_original)}</span>` : ''}<span class="price">${moeda(c.preco)}</span><a href="/ead/checkout/${esc(c.slug)}" class="btn-buy">Comprar agora</a>`
      + `<a href="/ead/curso/${esc(c.slug)}/aula-gratis" class="btn-aula-gratis" style="margin-left:12px;color:#fff;text-decoration:underline;font-weight:600">Assistir à 1ª aula grátis</a>`;

  // "Pagamento seguro via Mercado Pago" era texto morto: o Mercado Pago saiu do
  // projeto e o checkout é Asaas, com Pix, cartão e boleto (a aba de boleto
  // voltou em 18/11/2026 — antes disso o texto prometia boleto sem fluxo).
  const ctaRodape = promo
    ? `<div class="cta-card"><div class="cta-card-badge">Lançamento — acesso gratuito</div>
<div class="cta-card-prices"><span class="price-was-dark">${moeda(c.preco)}</span><span class="price-free-lg">Grátis</span></div>
<a href="/ead/checkout/${esc(c.slug)}" class="btn-free btn-free-lg">Matricular grátis agora</a>
<p class="cta-card-sub">Acesso vitalício. Sem cartão. Sem compromisso.</p></div>`
    : `<div class="cta-card cta-card-paid">${c.preco_original ? `<div class="price-was-dark">${moeda(c.preco_original)}</div>` : ''}
<div class="price-lg">${moeda(c.preco)}</div>
<a href="/ead/checkout/${esc(c.slug)}" class="btn-buy btn-buy-lg">Comprar agora</a>
<p class="cta-card-sub">Pagamento via Pix, cartão ou boleto. Certificado incluso.</p>
<p class="cta-card-sub" data-garantia>${esc(TEXTO_GARANTIA)}</p>
<p class="cta-card-sub"><a href="/ead/curso/${esc(c.slug)}/aula-gratis">Assistir à 1ª aula grátis, sem cadastro</a></p></div>`;

  const ementa = modulos.map((m, i) => {
    const aulas = (m.aulas || []).map((l) =>
      `<div class="lesson-item"><span>${esc(l.titulo)}${l.entregavel_titulo ? `<span class="tpl">${esc(l.entregavel_titulo)}</span>` : ''}</span><span class="dur">${esc(l.duracao || '')}</span></div>`
    ).join('');
    return `<div class="module-accordion">
<div class="module-header${i === 0 ? ' open' : ''}" data-accordion>
<h3>Módulo ${i + 1}: ${esc(m.titulo)}</h3>
<span class="count">${(m.aulas || []).length} aulas</span>
<svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
</div>
<div class="module-lessons${i === 0 ? ' show' : ''}">${aulas}</div></div>`;
  }).join('');

  return `<section class="hero-course"><div class="wrap">
<div class="breadcrumb"><a href="/ead/cursos">Cursos</a> / ${esc(c.titulo)}</div>
<h1>${esc(c.titulo)}</h1>
<p class="sub">${esc(c.subtitulo || '')}</p>
<div class="meta"><span>${esc(c.carga_horaria)}</span><span>${modulos.length} módulos</span><span>${totalAulas} aulas</span><span>Certificado incluso</span></div>
<div class="cta-row">${ctaTopo}</div>
</div></section>
<div class="wrap">
<section class="content-section">
<h2>O que você vai aprender</h2>
<p style="font-size:15px;line-height:1.7;color:var(--mute);margin-bottom:28px">${esc(c.objetivo || c.descricao || '')}</p>
${c.publico ? `<div style="margin-bottom:16px"><b style="font-size:14px">Para quem é:</b> <span style="font-size:14px;color:var(--mute)">${esc(c.publico)}</span></div>` : ''}
${c.prerequisito ? `<div style="margin-bottom:28px"><b style="font-size:14px">Pré-requisito:</b> <span style="font-size:14px;color:var(--mute)">${esc(c.prerequisito)}</span></div>` : ''}
</section>
<section class="content-section"><h2>Conteúdo do curso</h2>${ementa}</section>
${promo ? '' : faqCursoHtml()}
<section class="content-section" style="text-align:center;padding:40px 0 48px">${ctaRodape}</section>
</div>`;
}

// ── Aula grátis e garantia (01/12/2026) ─────────────────────────────────────
// O curso inteiro ficava atrás do pagamento: ninguém provava antes de comprar (0
// checkout em 30 dias). A 1ª aula de cada curso fica aberta, sem cadastro, em
// /ead/curso/<slug>/aula-gratis, com o botão de compra no fim. Garantia de 7 dias com
// reembolso pelo próprio aluno (ead/garantia.js).
export const TEXTO_GARANTIA = 'Garantia de 7 dias: se não gostar, peça o reembolso em "Meus cursos" e o valor volta pelo mesmo meio de pagamento.';

const FAQ_CURSO = [
  ['Posso ver uma aula antes de comprar?', 'Sim. A primeira aula de cada curso é aberta, sem cadastro: use o botão "Assistir à 1ª aula grátis".'],
  ['Como recebo o acesso?', 'Logo depois da confirmação do pagamento o curso aparece em "Meus cursos". No Pix e no cartão é na hora; no boleto, depois da compensação.'],
  ['Por quanto tempo tenho acesso?', 'O acesso é vitalício, com as atualizações do conteúdo.'],
  ['Tem certificado?', 'Sim. Ao concluir as aulas e a avaliação final, o certificado sai em PDF, com código de verificação.'],
  ['Quais as formas de pagamento?', 'Pix, cartão de crédito ou boleto, pelo Asaas.'],
  ['E se eu não gostar?', 'Você tem 7 dias de garantia: peça o reembolso em "Meus cursos" e o valor volta pelo mesmo meio de pagamento, sem precisar justificar.'],
];

export function faqCursoHtml() {
  return `<section class="content-section" id="faqCurso"><h2>Perguntas frequentes</h2>${FAQ_CURSO.map(([p, r]) =>
    `<details style="border:1px solid #e5e7eb;padding:12px 16px;margin-bottom:8px;background:#fff"><summary style="font-weight:600;cursor:pointer">${esc(p)}</summary><p style="margin-top:8px;color:var(--mute);line-height:1.6">${esc(r)}</p></details>`).join('')}</section>`;
}

export function faqCursoJsonLd() {
  return JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: FAQ_CURSO.map(([p, r]) => ({ '@type': 'Question', name: p, acceptedAnswer: { '@type': 'Answer', text: r } })) });
}

/** CSS do conteúdo da aula, tirado do próprio player (as duas telas não divergem). */
export function cssDaAula(playerHtml) {
  const linhas = String(playerHtml).split('\n');
  const root = linhas.find(l => l.startsWith(':root{')) || '';
  return root + '\n' + linhas.filter(l => l.includes('.lesson-body')).join('\n');
}

const SCRIPT_AULA = `<script>document.querySelectorAll('.lesson-body .acc-trigger').forEach(function(t){t.addEventListener('click',function(){t.classList.toggle('open')})});
document.querySelectorAll('.lesson-body .checklist li').forEach(function(li){li.addEventListener('click',function(){li.classList.toggle('checked')})});
document.querySelectorAll('.lesson-body .quiz-inline').forEach(function(q){var c=q.dataset.correct,fb=q.querySelector('.qi-feedback');q.querySelectorAll('.qi-option').forEach(function(o){o.addEventListener('click',function(){if(q.classList.contains('answered'))return;q.classList.add('answered');q.querySelectorAll('.qi-option').forEach(function(x){x.classList.add('disabled')});if(o.dataset.key===c){o.classList.add('correct');if(fb){fb.className='qi-feedback show ok';fb.textContent=q.dataset.fbOk||'Correto!'}}else{o.classList.add('wrong');var ce=q.querySelector('[data-key="'+c+'"]');if(ce)ce.classList.add('correct');if(fb){fb.className='qi-feedback show nok';fb.textContent=q.dataset.fbNok||'Resposta incorreta. Veja a opção destacada.'}}})})});</script>`;

/** Página completa da 1ª aula aberta. `aula.conteudo` é HTML nosso (seed do curso). */
export function renderAulaGratis(c, aula, totalAulas, css, siteUrl = 'https://anderstech.net') {
  const url = `${siteUrl}/ead/curso/${c.slug}/aula-gratis`;
  const titulo = `${aula.titulo}: aula grátis do curso ${c.titulo} | Anders Tech`;
  const desc = `Assista grátis, sem cadastro, à 1ª aula do curso ${c.titulo}. Se gostar, continue com as outras ${Math.max(totalAulas - 1, 0)} aulas e o certificado.`.slice(0, 158);
  const cta = `<div class="ag-cta"><b>Gostou? Continue o curso completo</b>
<p>Mais ${Math.max(totalAulas - 1, 0)} aulas, modelos para baixar, avaliação final e certificado.</p>
<div class="ag-preco">${c.preco_original ? `<s>${moeda(c.preco_original)}</s> ` : ''}${moeda(c.preco)}</div>
<a class="ag-btn" href="/ead/checkout/${esc(c.slug)}" data-cta-produto="ead-aula-gratis-${esc(c.slug)}">Comprar o curso</a>
<p class="ag-mini">Pix, cartão ou boleto. ${esc(TEXTO_GARANTIA)}</p>
<p class="ag-mini"><a href="/ead/curso/${esc(c.slug)}">Ver o conteúdo completo do curso</a></p></div>`;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(titulo)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${siteUrl}/assets/og-image.png">
<link rel="stylesheet" href="/styles.css"><link rel="icon" href="/assets/favicon.png" type="image/png">
<style>${css}
.ag-hero{background:#0b1730;color:#fff;padding:clamp(32px,6vw,56px) 16px}.ag-hero .w,.ag-main{max-width:860px;margin:0 auto}
.ag-hero h1{color:#fff;font-size:clamp(1.5rem,4vw,2.2rem);line-height:1.2;margin:8px 0}.ag-hero p,.ag-hero a{color:#b9c8e4}
.ag-main{padding:24px 16px 64px}.ag-cta{background:#0b1730;color:#fff;padding:24px;margin:36px 0 0;text-align:center}
.ag-cta b{font-size:1.2rem}.ag-cta p{color:#b9c8e4;margin:8px 0}.ag-preco{font-size:2rem;font-weight:700;margin:10px 0}.ag-preco s{font-size:1rem;color:#b9c8e4;font-weight:400}
.ag-btn{display:inline-block;background:#FE0000;color:#fff;padding:14px 28px;font-weight:700;text-decoration:none}.ag-mini{font-size:.85rem}.ag-mini a{color:#fff}</style>
</head><body><div id="shared-nav"></div><main>
<section class="ag-hero"><div class="w"><nav style="font-size:.85rem"><a href="/ead/cursos">Cursos</a> › <a href="/ead/curso/${esc(c.slug)}">${esc(c.titulo)}</a> › Aula grátis</nav>
<h1>${esc(aula.titulo)}</h1><p>1ª aula do curso <b style="color:#fff">${esc(c.titulo)}</b>, aberta sem cadastro${aula.duracao ? ` · ${esc(aula.duracao)}` : ''}.</p></div></section>
<div class="ag-main"><article class="lesson-body">${aula.conteudo || ''}</article>${cta}</div>
</main><div id="shared-footer"></div>${SCRIPT_AULA}</body></html>`;
}

/** Troca o placeholder de carregamento pelo HTML pronto. */
export function injetar(html, placeholder, conteudo) {
  if (!html.includes(placeholder)) return html;
  return html.replace(placeholder, conteudo);
}

/**
 * JSON-LD ItemList dos cursos, gerado do banco.
 * O bloco em cursos.html tinha os preços escritos à mão (397, 497, 297, 197).
 * Enquanto batem com o banco, tudo bem; no dia em que o Anders mudar um preço,
 * o dado estruturado passa a contradizer o que a página mostra — e dado
 * estruturado divergente do conteúdo visível rende ação manual do Google.
 */
export function schemaCursos(cursos, siteUrl = 'https://anderstech.net') {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Cursos de Qualidade e ISO 9001',
    description: 'Cursos online de ISO 9001:2015, Auditor Interno, Gestão de Processos e 5S com templates prontos e certificado.',
    url: `${siteUrl}/ead/cursos`,
    numberOfItems: cursos.length,
    itemListElement: cursos.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Course',
        name: c.titulo,
        description: String(c.subtitulo || c.descricao || '').slice(0, 300),
        url: `${siteUrl}/ead/curso/${c.slug}`,
        provider: { '@type': 'Organization', name: 'Anders Tech', url: siteUrl },
        inLanguage: 'pt-BR',
        isAccessibleForFree: false,
        offers: {
          '@type': 'Offer',
          price: Number(c.preco).toFixed(2),
          priceCurrency: 'BRL',
          availability: 'https://schema.org/InStock',
          url: `${siteUrl}/ead/curso/${c.slug}`,
        },
      },
    })),
  };
}
