// ── SSR das páginas públicas do EAD ──────────────────────────────────────────
// As duas páginas de produto eram 100% JavaScript: o Google via "Carregando
// cursos..." e "Carregando curso...". São quatro produtos de R$ 197 a R$ 497
// invisíveis para busca — e a própria página de detalhe já tinha meta e
// JSON-LD prontos do servidor, mas nenhum conteúdo no corpo.
//
// A grade (/ead/cursos) usa as mesmas classes do template em JS de cursos.html,
// que a redesenha com o estado de quem está logado. A página do curso, desde
// 08/12/2026, sai inteira daqui — inclusive o estado de quem está logado — e o
// script de curso-detail.html não a redesenha mais: o redesenho no navegador já
// apagou a aula grátis, a garantia e a FAQ uma vez (01/12/2026).

import { CURSOS, tituloDeBusca, origemCurso, precoAnterior, MIN_ALUNOS_PROVA } from './catalogo.js';
import { duracaoIso, resumoDoCurso } from './aula-gratis.js';
import { EMPRESA, waOrigem } from '../config/empresa.js';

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

/** Porta de entrada da 1ª aula grátis: cria a conta (ou entra) e abre a aula no player. */
export const linkComecar = (slug) => `/ead/curso/${slug}/comecar`;

/** "1 modelo" / "3 modelos": as contagens saem do banco e podem ser 1. */
export const qtd = (n, um, varios) => `${n} ${Number(n) === 1 ? um : varios}`;

/** Grade de /ead/cursos. `promo` liga o preço gratuito de lançamento. */
export function renderGrade(cursos, promo = false) {
  if (!cursos.length) return '<p class="loading">Cursos em breve!</p>';

  return cursos.map((c, i) => {
    const preco = promo
      ? `<div><span class="price-was">${moeda(c.preco)}</span><span class="price-free">Grátis</span></div>`
      : `<div>${precoAnterior(c) ? `<span class="price-original">${moeda(precoAnterior(c))}</span>` : ''}<span class="price">${moeda(c.preco)}</span></div>`;

    const botao = promo
      ? `<a href="/ead/checkout/${esc(c.slug)}" class="btn-ver" style="background:var(--green)">Acessar grátis</a>`
      : `<a href="/ead/curso/${esc(c.slug)}" class="btn-ver">Ver detalhes</a>`;

    return `<div class="course-card">
<div class="thumb">${promo ? '<span class="promo-tag">Grátis</span>' : ''}${ICONES[i] || ''}</div>
<div class="body">
<h2><a href="/ead/curso/${esc(c.slug)}" style="color:inherit;text-decoration:none">${esc(c.titulo)}</a></h2>
<div class="meta"><span>${esc(c.carga_horaria)}</span><span>${c.total_modulos} módulos</span><span>${c.total_aulas} aulas</span></div>
<p class="desc">${esc(String(c.subtitulo || c.descricao || '').slice(0, 160))}</p>
${promo ? '' : `<p class="free-note"><a href="${linkComecar(esc(c.slug))}" data-cta-produto="ead-grade-aula-gratis-${esc(c.slug)}">Fazer a 1ª aula grátis</a> com a conta de aluno</p>`}
<div class="bottom">${preco}${botao}</div>
</div></div>`;
  }).join('');
}

// ── Página do curso (/ead/curso/<slug>) ──────────────────────────────────────
// 08/12/2026, ação "páginas dos cursos": a página tinha título genérico, não
// dizia como é o certificado nem a avaliação, e o "Para quem é" e o preço de
// tabela só apareciam depois do JavaScript. Tudo que ela afirma sai do banco
// (curso, módulos e aulas) ou da regra no código (nota mínima de 70% em
// ead/routes.js, garantia em ead/garantia.js).

// Vídeo de apresentação (HeyGen) por curso; os outros entram quando gerados.
export const VIDEOS = {
  'iso-9001-2015-interpretacao': 'https://app.heygen.com/embeds/3d98a061aade4f3fb91158e803a98c05',
  'auditor-interno-iso-9001': 'https://app.heygen.com/embeds/bfae7cc3d70f4df09d3e53d4b42a35b0',
};

export const NOTA_MINIMA = 70; // mesma regra de POST /ead/api/quiz/:slug/submit

const semPreRequisito = (p) => !p || /^nenhum/i.test(String(p).trim());

/** Meta description: termo de busca, números do banco, aula grátis e preço. */
export function descricaoDeBusca(c, resumo, promo = false) {
  if (promo) return String(c.subtitulo || c.objetivo || c.descricao || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 158);
  const tema = CURSOS[c.slug]?.tema || c.titulo;
  const detalhes = [resumo.total_aulas ? `${resumo.total_aulas} aulas` : null, c.carga_horaria || null,
    resumo.modelos ? `${qtd(resumo.modelos, 'modelo', 'modelos')} para baixar` : null].filter(Boolean).join(', ');
  const base = `Curso online de ${tema} com certificado${detalhes ? ': ' + detalhes : ''}. 1ª aula grátis com a conta de aluno.`;
  let d = `${base} ${moeda(c.preco)}.`;
  if (d.length > 158) d = base;
  if (d.length > 158) d = d.slice(0, 157).replace(/\s+\S*$/, '') + '…';
  return d;
}

/**
 * Perguntas da página: as do curso (duração, pré-requisito, preço) e as gerais.
 * 13/12/2026: a página respondia prazo, acesso e reembolso, mas não as outras
 * objeções de quem vai pagar: quem ensina, o que o preço inclui, a quem pedir
 * ajuda, se o cartão fica com o site e a nota fiscal. Toda resposta descreve o
 * que o código faz hoje (checkout no Asaas, garantia em ead/garantia.js).
 */
export function faqDoCurso(c, resumo) {
  const itens = [];
  if (c?.carga_horaria) {
    itens.push(['Quanto tempo dura o curso?', `A carga horária é de ${c.carga_horaria}${resumo?.total_aulas ? `, em ${resumo.total_aulas} aulas divididas em ${resumo.total_modulos} módulos` : ''}. O curso é online: você faz no seu ritmo, sem data marcada.`]);
  }
  if (c && 'prerequisito' in c) {
    itens.push(['Preciso de conhecimento prévio?', semPreRequisito(c.prerequisito)
      ? 'Não. O curso não tem pré-requisito.'
      : `Recomendado: ${String(c.prerequisito).replace(/\.$/, '')}.`]);
  }
  if (c && c.preco != null) {
    const conteudo = [resumo?.total_aulas ? qtd(resumo.total_aulas, 'aula', 'aulas') : 'as aulas',
      resumo?.modelos ? `${qtd(resumo.modelos, 'modelo', 'modelos')} para baixar` : null, 'a avaliação final', 'o certificado'].filter(Boolean);
    itens.push(['Quanto custa e o que está incluído?', `${moeda(c.preco)}, pago uma vez só (não é assinatura). Inclui ${conteudo.slice(0, -1).join(', ')} e ${conteudo[conteudo.length - 1]}, com acesso vitalício. Antes de pagar dá para fazer a 1ª aula grátis; depois de pagar, ainda vale a garantia de 7 dias.`]);
  }
  // A objeção "funciona para mim?" tem resposta mesmo sem o campo publico no banco
  // (QA, 15/12/2026): sem ele, a resposta não inventa perfil e aponta a 1ª aula
  // grátis, que é o jeito real de conferir antes de pagar.
  if (c?.publico) itens.push(['Para quem é o curso?', String(c.publico).replace(/\.$/, '') + '.']);
  else if (c?.titulo) itens.push(['Para quem é o curso?', `Para quem quer estudar ${c.titulo} no próprio ritmo. Se não tiver certeza de que serve para você, faça a 1ª aula grátis antes de comprar: ela abre com a conta de aluno, sem pagamento.`]);
  return [...itens, ...FAQ_CURSO];
}

/** Course + Offer (schema.org) da página do curso, gerado do banco. */
export function schemaCurso(c, modulos, siteUrl, descricao) {
  const url = `${siteUrl}/ead/curso/${c.slug}`;
  const carga = duracaoIso(c.carga_horaria);
  const s = {
    '@context': 'https://schema.org', '@type': 'Course',
    name: c.titulo, description: descricao, url, inLanguage: 'pt-BR',
    provider: { '@type': 'Organization', name: 'Anders Tech', url: siteUrl },
    isAccessibleForFree: false,
    educationalCredentialAwarded: 'Certificado de conclusão',
    offers: {
      '@type': 'Offer', price: Number(c.preco).toFixed(2), priceCurrency: 'BRL',
      availability: 'https://schema.org/InStock', url, category: 'Paid',
    },
    // O Google exige courseWorkload em duração ISO 8601 ("PT12H"); o banco
    // guarda texto livre ("12h", "16 horas"), que antes ia cru e era inválido.
    hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'Online', ...(carga ? { courseWorkload: carga } : {}) },
  };
  if (modulos?.length) {
    s.syllabusSections = modulos.map(m => ({ '@type': 'Syllabus', name: m.titulo, ...(m.descricao ? { description: m.descricao } : {}) }));
  }
  if (c.objetivo) s.teaches = c.objetivo;
  if (!semPreRequisito(c.prerequisito)) s.coursePrerequisites = c.prerequisito;
  return s;
}

/** <title> e o que vai no <head> da página do curso. */
export function headDoCurso(c, modulos, siteUrl, promo = false) {
  const resumo = resumoDoCurso(modulos);
  const url = `${siteUrl}/ead/curso/${c.slug}`;
  const titulo = tituloDeBusca(c);
  const desc = descricaoDeBusca(c, resumo, promo);
  const migalhas = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Início', item: siteUrl },
      { '@type': 'ListItem', position: 2, name: 'Cursos', item: `${siteUrl}/ead/cursos` },
      { '@type': 'ListItem', position: 3, name: c.titulo, item: url },
    ],
  };
  const head = `<meta name="description" content="${esc(desc)}">`
    + `<link rel="canonical" href="${url}">`
    + '<meta property="og:type" content="website">'
    + '<meta property="og:site_name" content="Anders Tech">'
    + `<meta property="og:title" content="${esc(titulo)}">`
    + `<meta property="og:description" content="${esc(desc)}">`
    + `<meta property="og:url" content="${url}">`
    + `<meta property="og:image" content="${siteUrl}/assets/og-image.png">`
    + '<meta name="twitter:card" content="summary_large_image">'
    + `<script type="application/ld+json">${JSON.stringify(schemaCurso(c, modulos, siteUrl, desc))}</script>`
    + `<script type="application/ld+json">${JSON.stringify(migalhas)}</script>`
    + (promo ? '' : `<script type="application/ld+json">${faqCursoJsonLd(faqDoCurso(c, resumo))}</script>`);
  return { titulo, head };
}

/**
 * Corpo visível de /ead/curso/<slug>.
 * `modulos` = [{titulo, descricao, aulas:[{titulo, duracao, entregavel_titulo}]}], na ordem do curso.
 * `estado` = { matriculado } de quem está logado (a página não é cacheada).
 */
export function renderDetalhe(c, modulos = [], promo = false, estado = {}) {
  const r = resumoDoCurso(modulos);
  const slug = esc(c.slug);
  const aula1 = modulos.flatMap(m => m.aulas || [])[0] || null;
  const matriculado = !!estado.matriculado;
  const acessar = `<a href="/ead/player/${slug}" class="btn-enrolled">Acessar curso</a>`;
  const de = precoAnterior(c);
  const precoTopo = `${de ? `<span class="price-old">${moeda(de)}</span>` : ''}<span class="price">${moeda(c.preco)}</span>`;
  // Dúvida antes de pagar vai ao WhatsApp com a origem do curso (o EAD não tinha
  // nenhum link de WhatsApp até 13/12/2026). Link de texto: não compete com o
  // "Comprar agora", que é o botão da página.
  const duvida = `<a href="${esc(waOrigem('/ead/curso/' + c.slug, origemCurso(c.slug)))}" target="_blank" rel="noopener" data-at-local="curso-duvida" class="link-duvida">Dúvida antes de comprar? Fale no WhatsApp</a>`;

  const ctaTopo = matriculado ? acessar : promo
    ? `<span class="price-was">${moeda(c.preco)}</span><span class="price-free">Grátis</span><a href="/ead/checkout/${slug}" class="btn-free">Matricular grátis</a>`
    : `${precoTopo}<a href="/ead/checkout/${slug}" class="btn-buy" data-cta-produto="ead-curso-comprar-${slug}">Comprar agora</a>`
      + `<a href="${linkComecar(slug)}" class="btn-aula-gratis" data-cta-produto="ead-curso-aula-gratis-${slug}">Fazer a 1ª aula grátis</a>`;

  // "Pagamento seguro via Mercado Pago" era texto morto: o Mercado Pago saiu do
  // projeto e o checkout é Asaas, com Pix, cartão e boleto (a aba de boleto
  // voltou em 18/11/2026 — antes disso o texto prometia boleto sem fluxo).
  const ctaRodape = matriculado
    ? `<div class="cta-card cta-card-paid"><p style="margin-bottom:16px">Você já tem acesso a este curso.</p>${acessar}</div>`
    : promo
      ? `<div class="cta-card"><div class="cta-card-badge">Lançamento — acesso gratuito</div>
<div class="cta-card-prices"><span class="price-was-dark">${moeda(c.preco)}</span><span class="price-free-lg">Grátis</span></div>
<a href="/ead/checkout/${slug}" class="btn-free btn-free-lg">Matricular grátis agora</a>
<p class="cta-card-sub">Acesso vitalício. Sem cartão. Sem compromisso.</p></div>`
      : `<div class="cta-card cta-card-paid">${de ? `<div class="price-was-dark">${moeda(de)}</div>` : ''}
<div class="price-lg">${moeda(c.preco)}</div>
<a href="/ead/checkout/${slug}" class="btn-buy btn-buy-lg" data-cta-produto="ead-curso-comprar-rodape-${slug}">Comprar agora</a>
<p class="cta-card-sub garantia-perto" data-garantia>${esc(TEXTO_GARANTIA)}</p>
<p class="cta-card-sub">Pagamento via Pix, cartão ou boleto. Certificado incluso.</p>
<p class="cta-card-sub"><a href="${linkComecar(slug)}" data-cta-produto="ead-curso-aula-gratis-rodape-${slug}">Fazer a 1ª aula grátis antes de comprar</a></p>
<p class="cta-card-sub">${duvida}</p></div>`;

  let primeira = true;
  const ementa = modulos.map((m, i) => {
    const aulas = (m.aulas || []).map((l) => {
      const gratis = primeira && !promo ? '<span class="tag-free">Grátis com a conta</span>' : '';
      primeira = false;
      return `<div class="lesson-item"><span>${esc(l.titulo)}${gratis}${l.entregavel_titulo ? `<span class="tpl">${esc(l.entregavel_titulo)}</span>` : ''}</span><span class="dur">${esc(l.duracao || '')}</span></div>`;
    }).join('');
    return `<div class="module-accordion">
<div class="module-header${i === 0 ? ' open' : ''}" data-accordion>
<h3>Módulo ${i + 1}: ${esc(m.titulo)}</h3>
<span class="count">${(m.aulas || []).length} aulas</span>
<svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
</div>
<div class="module-lessons${i === 0 ? ' show' : ''}">${m.descricao ? `<p class="mod-desc">${esc(m.descricao)}</p>` : ''}${aulas}</div></div>`;
  }).join('');

  // Fachada de clique (13/12/2026): o iframe da HeyGen baixava de 0,6 a 1,2 MB
  // (imagem, sprite, i18next, player) no load do celular, mesmo com loading=lazy,
  // e a página sem ele pesa uns 150 KB. Agora o vídeo só carrega quando a pessoa
  // pede. O .video-frame já reserva 16:9, então a troca não mexe no layout.
  // addEventListener e não onclick: a CSP tem script-src-attr 'none'.
  const video = VIDEOS[c.slug]
    ? `<section class="content-section"><h2>Conheça o curso em 40 segundos</h2><div class="video-frame">`
      + `<button type="button" class="video-facade" data-video-src="${VIDEOS[c.slug]}" data-video-title="Apresentação do curso ${esc(c.titulo)}" aria-label="Assistir à apresentação do curso ${esc(c.titulo)}" style="position:absolute;inset:0;width:100%;height:100%;border:0;cursor:pointer;background:#0b1730;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font:600 16px/1.3 inherit">`
      + `<span aria-hidden="true" style="width:46px;height:46px;background:#FE0000;transform:rotate(45deg);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(-45deg);margin-left:4px;width:0;height:0;border-left:14px solid #fff;border-top:9px solid transparent;border-bottom:9px solid transparent"></span></span>`
      + `<span>Assistir à apresentação</span></button></div>`
      + `<script>document.querySelectorAll('.video-facade').forEach(function(b){b.addEventListener('click',function(){var f=document.createElement('iframe');f.src=b.getAttribute('data-video-src');f.title=b.getAttribute('data-video-title');f.setAttribute('frameborder','0');f.setAttribute('allow','encrypted-media; fullscreen; autoplay');f.setAttribute('allowfullscreen','');b.replaceWith(f);});});</script></section>`
    : '';

  const aulasTxt = `${qtd(r.total_aulas, 'aula', 'aulas')} em ${qtd(r.total_modulos, 'módulo', 'módulos')}, com exercícios dentro das aulas${r.modelos ? ` e ${qtd(r.modelos, 'modelo', 'modelos')} para baixar` : ''}`;
  const fatos = [
    ['Carga horária', c.carga_horaria],
    ['Formato', 'Online, no seu ritmo, sem data marcada. Acesso vitalício.'],
    ['Aulas', r.total_aulas ? aulasTxt : null],
    ['Avaliação', `Avaliação final; aprovação com ${NOTA_MINIMA}% de acertos.`],
    ['Certificado', 'De conclusão, em PDF, com código de verificação.'],
    ['Preço', promo ? null : `${moeda(c.preco)}, no Pix, cartão ou boleto. Garantia de 7 dias.`],
  ].filter(([, v]) => v).map(([k, v]) => `<div class="fact"><b>${k}</b><span>${esc(v)}</span></div>`).join('');

  const caixaAulaGratis = (promo || matriculado || !aula1) ? '' : `<section class="content-section free-box" id="aula-gratis">
<h2>Comece pela 1ª aula, grátis</h2>
<p>A 1ª aula, <b>${esc(aula1.titulo)}</b>${aula1.duracao ? ` (${esc(aula1.duracao)})` : ''}, abre no ambiente do curso assim que você cria a conta de aluno: só nome, e-mail e senha.${aula1.entregavel_titulo ? ` Inclui o modelo "${esc(aula1.entregavel_titulo)}" para baixar.` : ''} No fim da aula você vê como continuar; as outras aulas liberam com a compra.</p>
<div class="free-actions"><a href="${linkComecar(slug)}" class="btn-buy" data-cta-produto="ead-curso-aula-gratis-caixa-${slug}">Criar conta e fazer a 1ª aula</a>
<a href="/ead/curso/${slug}/aula-gratis" class="link-previa">Ler o começo da aula</a></div></section>`;

  // Prova social só real (regra 3): o número de alunos vem do banco e só aparece a
  // partir de MIN_ALUNOS_PROVA; depoimento só o que o aluno certificado escreveu,
  // autorizou publicar e o dono aprovou no painel (ead/depoimentos.js).
  const prova = estado.prova || {};
  const alunos = Number(prova.alunos) || 0;
  const provaTopo = alunos >= MIN_ALUNOS_PROVA ? `<p class="prova-alunos">${alunos} pessoas já se matricularam neste curso.</p>` : '';
  const depoimentos = (prova.depoimentos || []).filter(d => d && d.texto && d.nome);
  const blocoDepoimentos = depoimentos.length ? `<section class="content-section" id="depoimentos"><h2>Quem concluiu o curso</h2>
<div class="depo-lista">${depoimentos.map(d => `<figure class="depo"><blockquote>${esc(d.texto)}</blockquote><figcaption><b>${esc(d.nome)}</b> · aluno certificado${d.mes ? ` em ${esc(d.mes)}` : ''}</figcaption></figure>`).join('')}</div>
<p class="depo-nota">Textos escritos por alunos que concluíram o curso e passaram na avaliação final, publicados com autorização de cada um.</p></section>` : '';

  // Quem ensina: a página não dizia quem está por trás do curso (teste do cliente
  // cético, 13/12/2026). Mesmos fatos da seção "Sobre" da home.
  const quemEnsina = `<section class="content-section" id="quem-ensina"><h2>Quem está por trás do curso</h2>
<div class="quem"><img src="/assets/FOTO_PERFIL_NOVA.jpg" alt="Daniel Anders" width="96" height="96" loading="lazy">
<p class="lead-txt"><b>Daniel Anders</b>, engenheiro eletricista e consultor desde 2004, conduz a Anders Tech, consultoria de gestão da qualidade de Passo Fundo/RS que implanta ISO 9001 e PBQP-H em indústrias e construtoras. Dúvidas sobre o curso: ${duvida.replace('Dúvida antes de comprar? Fale no WhatsApp', 'fale no WhatsApp')}.</p></div></section>`;

  const objetivo = c.objetivo ? `<p class="lead-txt">${esc(c.objetivo)}</p>` : '';
  const descricao = c.descricao && c.descricao !== c.objetivo ? `<p class="lead-txt">${esc(c.descricao)}</p>` : '';

  return `<section class="hero-course"><div class="wrap">
<div class="breadcrumb"><a href="/ead/cursos">Cursos</a> / ${esc(c.titulo)}</div>
<p class="kicker">Curso online com certificado</p>
<h1>${esc(c.titulo)}</h1>
<p class="sub">${esc(c.subtitulo || '')}</p>
${CURSOS[c.slug] && CURSOS[c.slug].destaque ? `<p class="sub" style="font-weight:700">${esc(CURSOS[c.slug].destaque)}</p>` : ''}
<div class="meta"><span>${esc(c.carga_horaria)}</span><span>${qtd(r.total_modulos, 'módulo', 'módulos')}</span><span>${qtd(r.total_aulas, 'aula', 'aulas')}</span>${r.modelos ? `<span>${qtd(r.modelos, 'modelo', 'modelos')} para baixar</span>` : ''}<span>Certificado incluso</span></div>
<div class="cta-row">${ctaTopo}</div>
${matriculado || promo ? '' : `<p class="garantia-topo" data-garantia>${esc(TEXTO_GARANTIA)}</p>
<p class="sub" style="font-size:14px;margin-top:6px">Pix, cartão ou boleto · pagamento único · acesso vitalício · certificado em PDF · ${duvida}</p>`}
${provaTopo}
</div></section>
<div class="wrap">
${video}
<section class="content-section">
<h2>O que você vai aprender</h2>
${objetivo}${descricao}
${c.publico ? `<div class="info-line"><b>Para quem é:</b> <span>${esc(c.publico)}</span></div>` : ''}
${c.prerequisito ? `<div class="info-line"><b>Pré-requisito:</b> <span>${esc(c.prerequisito)}</span></div>` : ''}
</section>
<section class="content-section"><h2>Como funciona</h2><div class="facts">${fatos}</div></section>
${caixaAulaGratis}
<section class="content-section"><h2>Conteúdo programático</h2>${ementa}</section>
<section class="content-section"><h2>Certificado</h2>
<p class="lead-txt">Ao concluir as aulas e passar na avaliação final (${NOTA_MINIMA}% de acertos), o certificado de conclusão sai em PDF, com o seu nome, o nome do curso${c.carga_horaria ? `, a carga horária de ${esc(c.carga_horaria)}` : ''} e um código de verificação. O PDF traz o endereço onde qualquer pessoa confere o código. É certificado de curso livre: comprova o estudo, mas não é credenciamento de auditor.</p></section>
${quemEnsina}
${blocoDepoimentos}
${promo ? '' : faqCursoHtml(faqDoCurso(c, r))}
<section class="content-section" style="text-align:center;padding:40px 0 48px">${ctaRodape}</section>
</div>
${CSS_OFERTA_CURSO}`;
}

// Estilo dos blocos de oferta da página do curso (garantia, dúvida, quem ensina,
// depoimentos). Vai junto do HTML porque curso-detail.html não carrega styles.css.
const CSS_OFERTA_CURSO = '<style>'
  + '.hero-course .garantia-topo{margin-top:14px;font-size:15px;color:#fff;background:rgba(22,163,74,.18);border-left:3px solid #16a34a;padding:8px 12px;max-width:640px;line-height:1.5}'
  + '.hero-course .sub a.link-duvida{color:#fff;text-decoration:underline}'
  + '.hero-course .prova-alunos{margin-top:10px;font-size:14px;color:rgba(255,255,255,.8)}'
  + '.cta-card .garantia-perto{font-weight:600;color:#15803d}'
  + 'a.link-duvida{color:#0b1730;font-weight:600}'
  + '.quem{display:flex;gap:18px;align-items:flex-start}.quem img{border-radius:50%;object-fit:cover;flex:none}'
  + '.depo-lista{display:grid;gap:14px}.depo{background:#fff;border-left:3px solid #c5383c;padding:14px 18px;margin:0}'
  + '.depo blockquote{margin:0 0 8px;line-height:1.6}.depo figcaption{font-size:13px;color:#6b7280}.depo-nota{font-size:13px;color:#6b7280;margin-top:10px}'
  + '@media(max-width:600px){.quem{flex-direction:column}}'
  + '</style>';

// ── Aula grátis e garantia ───────────────────────────────────────────────────
// 01/12/2026: o curso inteiro ficava atrás do pagamento e ninguém provava antes
// de comprar; a 1ª aula abriu numa página pública, sem cadastro. 08/12/2026:
// a aula inteira passa a abrir no ambiente do curso, com a conta de aluno
// (ead/aula-gratis.js); a página pública mostra o começo da aula e leva ao
// cadastro. Garantia de 7 dias com reembolso pelo próprio aluno (ead/garantia.js).
export const TEXTO_GARANTIA = 'Garantia de 7 dias: se não gostar, peça o reembolso em "Meus cursos" e o valor volta pelo mesmo meio de pagamento.';

const FAQ_CURSO = [
  ['Posso ver uma aula antes de comprar?', 'Sim. A 1ª aula de cada curso é grátis: crie a conta de aluno (nome, e-mail e senha) e ela abre no ambiente do curso, com os exercícios. As outras aulas liberam com a compra.'],
  ['Como recebo o acesso?', 'Logo depois da confirmação do pagamento o curso aparece em "Meus cursos". No Pix e no cartão é na hora; no boleto, depois da compensação.'],
  ['Por quanto tempo tenho acesso?', 'O acesso é vitalício, com as atualizações do conteúdo.'],
  ['Tem certificado?', `Sim. Ao concluir as aulas e passar na avaliação final (${NOTA_MINIMA}% de acertos), o certificado sai em PDF, com código de verificação.`],
  ['Quais as formas de pagamento?', 'Pix, cartão de crédito ou boleto, pelo Asaas.'],
  ['E se eu não gostar?', 'Você tem 7 dias de garantia: peça o reembolso em "Meus cursos" e o valor volta pelo mesmo meio de pagamento, sem precisar justificar.'],
  // REVISAR: as cinco abaixo entraram em 13/12/2026 (teste do cliente cético).
  ['Quem está por trás do curso?', `A Anders Tech, consultoria de gestão da qualidade de Passo Fundo/RS (CNPJ ${EMPRESA.cnpj}), conduzida por Daniel Anders, engenheiro eletricista e consultor desde 2004, que implanta ISO 9001 e PBQP-H em indústrias e construtoras.`],
  ['Tenho a quem perguntar se travar?', `Sim. Dúvida sobre o conteúdo, o acesso ou o pagamento vai pelo WhatsApp ${EMPRESA.whatsappFormatado}, em horário comercial.`],
  ['O pagamento é seguro? Meu cartão fica com vocês?', 'O pagamento é processado pelo Asaas, plataforma de cobrança usada pela Anders Tech. No cartão e no boleto você paga na página segura do Asaas: o site da Anders Tech não recebe nem guarda o número do cartão. Seus dados são tratados conforme a Política de Privacidade.'],
  ['O certificado me habilita como auditor?', 'Não. É um certificado de conclusão de curso livre, com código de verificação. Ele comprova o estudo, mas não é credenciamento de auditor por organismo acreditado.'],
  // NOTA: a resposta da nota fiscal só promete o canal (WhatsApp). Não existe
  // emissão automática de NFS-e para o EAD no código; se o dono ligar a emissão
  // pelo Asaas, a resposta muda para "sai sozinha depois do pagamento".
  ['Emite nota fiscal?', `A venda é da Anders Consultoria em Gestão Empresarial Ltda (CNPJ ${EMPRESA.cnpj}). Para receber a nota fiscal da compra, peça pelo WhatsApp ${EMPRESA.whatsappFormatado} informando o e-mail usado na compra.`],
];

export function faqCursoHtml(itens = FAQ_CURSO) {
  return `<section class="content-section" id="faqCurso"><h2>Perguntas frequentes</h2>${itens.map(([p, r]) =>
    `<details style="border:1px solid #e5e7eb;padding:12px 16px;margin-bottom:8px;background:#fff"><summary style="font-weight:600;cursor:pointer">${esc(p)}</summary><p style="margin-top:8px;color:var(--mute);line-height:1.6">${esc(r)}</p></details>`).join('')}</section>`;
}

export function faqCursoJsonLd(itens = FAQ_CURSO) {
  return JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: itens.map(([p, r]) => ({ '@type': 'Question', name: p, acceptedAnswer: { '@type': 'Answer', text: r } })) });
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

const textoPuro = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Começo da aula para a página pública: a introdução (até o 1º subtítulo; se
 * ela for curta, até o 2º) e a lista dos tópicos. O resto abre com a conta.
 */
export function previaDaAula(conteudo) {
  const html = String(conteudo || '').replace(/^\s*<h2[^>]*>[\s\S]*?<\/h2>\s*/i, '');
  const partes = html.split(/(?=<h3[\s>])/i);
  let previa;
  if (partes.length > 1) {
    previa = partes[0];
    if (textoPuro(previa).length < 300) previa += partes[1];
  } else {
    previa = html.split(/(?<=<\/p>)/i).slice(0, 3).join('');
  }
  const topicos = (html.match(/<h3[^>]*>[\s\S]*?<\/h3>/gi) || []).map(textoPuro).filter(t => t.length > 3 && t.length < 90);
  return { previa, topicos, cortada: previa.length < html.length };
}

/** Página pública da 1ª aula: o começo da aula e a porta para a aula inteira. */
export function renderAulaGratis(c, aula, totalAulas, css, siteUrl = 'https://anderstech.net') {
  const slug = esc(c.slug);
  const url = `${siteUrl}/ead/curso/${c.slug}/aula-gratis`;
  const titulo = `${aula.titulo}: aula grátis do curso ${c.titulo} | Anders Tech`;
  const desc = `Comece grátis o curso ${c.titulo}: leia o começo da 1ª aula e continue no ambiente do curso com a conta de aluno.`.slice(0, 158);
  const { previa, topicos, cortada } = previaDaAula(aula.conteudo);
  const temExercicio = /quiz-inline/.test(String(aula.conteudo || ''));
  const extras = [temExercicio ? 'os exercícios' : null, aula.entregavel_titulo ? `o modelo "${esc(aula.entregavel_titulo)}" para baixar` : null].filter(Boolean);
  const porta = `<div class="ag-gate"><b class="ag-gate-t">${cortada ? 'Continue esta aula, grátis' : 'Faça esta aula no ambiente do curso'}</b>
<p>Crie a conta de aluno (nome, e-mail e senha) e a aula inteira abre no ambiente do curso${extras.length ? ', com ' + extras.join(' e ') : ''}. Seu progresso fica salvo.</p>
${topicos.length ? `<p class="ag-nesta">Nesta aula:</p><ul class="ag-topicos">${topicos.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
<a class="ag-btn" href="${linkComecar(slug)}" data-cta-produto="ead-aula-gratis-conta-${slug}">Criar conta e continuar a aula</a>
<p class="ag-mini2">Já tem conta? <a href="/ead/login?redirect=${encodeURIComponent('/ead/player/' + c.slug)}">Entrar</a></p></div>`;
  const cta = `<div class="ag-cta"><b>Quer o curso completo?</b>
<p>Mais ${Math.max(totalAulas - 1, 0)} aulas, modelos para baixar, avaliação final e certificado.</p>
<div class="ag-preco">${precoAnterior(c) ? `<s>${moeda(precoAnterior(c))}</s> ` : ''}${moeda(c.preco)}</div>
<a class="ag-btn" href="/ead/checkout/${slug}" data-cta-produto="ead-aula-gratis-${slug}">Comprar o curso</a>
<p class="ag-mini">Pix, cartão ou boleto. ${esc(TEXTO_GARANTIA)}</p>
<p class="ag-mini"><a href="/ead/curso/${slug}">Ver o conteúdo programático do curso</a></p></div>`;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(titulo)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${siteUrl}/assets/og-image.png">
<link rel="stylesheet" href="/styles.css"><link rel="icon" href="/assets/favicon.png" type="image/png">
<style>${css}
.ag-hero{background:#0b1730;color:#fff;padding:clamp(32px,6vw,56px) 16px}.ag-hero .w,.ag-main{max-width:860px;margin:0 auto}
.ag-hero h1{color:#fff;font-size:clamp(1.5rem,4vw,2.2rem);line-height:1.2;margin:8px 0}.ag-hero p,.ag-hero a{color:#b9c8e4}
.ag-main{padding:24px 16px 64px}.ag-cta{background:#0b1730;color:#fff;padding:24px;margin:36px 0 0;text-align:center}
.ag-cta b{font-size:1.2rem}.ag-cta p{color:#b9c8e4;margin:8px 0}.ag-preco{font-size:2rem;font-weight:700;margin:10px 0}.ag-preco s{font-size:1rem;color:#b9c8e4;font-weight:400}
.ag-btn{display:inline-block;background:#FE0000;color:#fff;padding:14px 28px;font-weight:700;text-decoration:none}.ag-mini{font-size:.85rem}.ag-mini a{color:#fff}
.ag-previa{position:relative}.ag-previa.cortada::after{content:'';position:absolute;left:0;right:0;bottom:0;height:90px;background:linear-gradient(rgba(255,255,255,0),#fff)}
.ag-gate{border:2px solid #0b1730;background:#fff;padding:24px;margin:8px 0 0}.ag-gate-t{display:block;font-size:1.25rem;color:#0b1730;margin-bottom:8px}
.ag-gate p{color:#2d3748;line-height:1.6;margin:0 0 10px}.ag-nesta{font-weight:700;margin-top:14px!important}.ag-topicos{margin:0 0 18px 20px;color:#2d3748;line-height:1.6}
.ag-mini2{font-size:.9rem;margin-top:12px!important}.ag-mini2 a{color:#0b1730;font-weight:700}</style>
</head><body><div id="shared-nav"></div><main>
<section class="ag-hero"><div class="w"><nav style="font-size:.85rem"><a href="/ead/cursos">Cursos</a> › <a href="/ead/curso/${slug}">${esc(c.titulo)}</a> › Aula grátis</nav>
<h1>${esc(aula.titulo)}</h1><p>1ª aula do curso <b style="color:#fff">${esc(c.titulo)}</b>, grátis com a conta de aluno${aula.duracao ? ` · ${esc(aula.duracao)}` : ''}.</p></div></section>
<div class="ag-main"><article class="lesson-body ag-previa${cortada ? ' cortada' : ''}">${previa}</article>${porta}${cta}</div>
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

// ── /precos: coluna dos cursos (13/12/2026) ──────────────────────────────────
// Preço de cada curso vem do banco, como na grade de /ead/cursos. Sem preço "de":
// só o valor cobrado hoje (ou "Grátis" enquanto a promoção estiver ativa).
export function precosCursosHtml(cursos = [], promo = false) {
  if (!cursos.length) {
    return '<p class="pr-vazio">Os preços dos cursos estão em <a href="/ead/cursos">Cursos online</a>.</p>';
  }
  const linhas = cursos.map((c) => `<li><a href="/ead/curso/${esc(c.slug)}" data-cta-produto="precos-curso-${esc(c.slug)}">${esc(c.titulo)}</a>`
    + `<span class="pr-valor">${promo ? 'Grátis' : moeda(c.preco)}</span>`
    + `${c.carga_horaria ? `<small>${esc(c.carga_horaria)}</small>` : ''}</li>`).join('');
  return `<ul class="pr-cursos">${linhas}</ul>`;
}

/** Ofertas dos cursos para o OfferCatalog do /precos (preço real do banco). */
export function ofertasCursos(cursos = [], promo = false, siteUrl = 'https://anderstech.net') {
  return cursos.map((c) => ({
    '@type': 'Offer',
    url: `${siteUrl}/ead/curso/${c.slug}`,
    price: promo ? '0.00' : Number(c.preco).toFixed(2),
    priceCurrency: 'BRL',
    availability: 'https://schema.org/InStock',
    itemOffered: { '@type': 'Course', name: c.titulo, provider: { '@type': 'Organization', name: 'Anders Tech', url: siteUrl } },
  }));
}
