// Teste A/B do título da home (13/12/2026).
//
// Por quê: o título do hero nunca foi medido, e é a primeira coisa que decide se a
// pessoa rola a página ou sai. Com TITULO_AB=true no ambiente, cada carregamento da
// home sorteia uma das variações abaixo NO SERVIDOR (sem piscar o título e sem
// cookie: o número da variação vai no próprio HTML, em data-titulo-ab). O
// telemetry-client lê esse atributo e põe props.titulo_var no page_view e no clique
// do WhatsApp; o painel /admin/crescimento mostra os cliques por variação.
//
// Desligado (padrão), a home sai exatamente como está no index.html.
//
// Regra 3 (nada inventado): nenhum título promete prazo, percentual ou resultado.
// Todos repetem fatos que a própria página já sustenta (público, método, preço).
// v0 é o título atual, o controle do teste.

import { TEXTO_VALOR_HORA } from '../consultoria/preco.js';

export const TITULOS_HOME = Object.freeze([
  {
    id: 'v0', texto: 'Sua certificação ISO 9001 sem parar a fábrica',
    html: '<span class="blk">Sua certificação</span><span class="blk"><em>ISO 9001</em></span><span class="blk" style="white-space:nowrap">sem <span class="red">parar a fábrica</span></span>',
  },
  {
    id: 'v1', texto: 'ISO 9001 e PBQP-H para indústria e construtora do RS',
    html: '<span class="blk"><em>ISO 9001</em> e PBQP-H</span><span class="blk">para indústria e</span><span class="blk">construtora <span class="red">do RS</span></span>',
  },
  {
    id: 'v2', texto: 'ISO 9001 implantada com a sua equipe',
    html: '<span class="blk"><em>ISO 9001</em></span><span class="blk">implantada com</span><span class="blk"><span class="red">a sua equipe</span></span>',
  },
  {
    id: 'v3', texto: `Consultoria ISO 9001 com preço na tela: ${TEXTO_VALOR_HORA} por hora`,
    html: `<span class="blk">Consultoria</span><span class="blk"><em>ISO 9001</em></span><span class="blk" style="white-space:nowrap"><span class="red">${TEXTO_VALOR_HORA}/h</span>, na tela</span>`,
  },
  {
    id: 'v4', texto: 'Da primeira conversa à auditoria da ISO 9001',
    html: '<span class="blk">Da primeira conversa</span><span class="blk">à auditoria da</span><span class="blk"><em>ISO 9001</em></span>',
  },
]);

const POR_ID = new Map(TITULOS_HOME.map((t) => [t.id, t]));

export function tituloAbAtivo(env = process.env) {
  return env.TITULO_AB === 'true';
}

/** Sorteia uma variação (rand injetável para teste). */
export function sortearTitulo(rand = Math.random) {
  const i = Math.min(TITULOS_HOME.length - 1, Math.floor(rand() * TITULOS_HOME.length));
  return TITULOS_HOME[i];
}

/** Texto legível de uma variação (painel). */
export function textoDoTitulo(id) {
  return POR_ID.get(id)?.texto || null;
}

// O h1 da home nasce com data-titulo-home="v0" (index.html): é a âncora da troca.
const RE_H1 = /<h1 data-titulo-home="v0">[\s\S]*?<\/h1>/;

/**
 * Troca o h1 da home pela variação e marca data-titulo-ab, que o telemetry-client
 * lê. Sem a âncora (index.html mudou), devolve o HTML intacto: o teste para,
 * a página não quebra.
 */
export function aplicarTitulo(html, variacao) {
  if (!variacao || !RE_H1.test(html)) return html;
  return html.replace(RE_H1, `<h1 data-titulo-home="v0" data-titulo-ab="${variacao.id}">${variacao.html}</h1>`);
}
