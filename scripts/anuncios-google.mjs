// Gera growth/distribution/anuncios-google.csv (15/12/2026): campanha de Pesquisa
// pronta para IMPORTAR no Google Ads Editor, nunca criada na conta. Tudo sai
// pausado. Os textos só dizem o que o site sustenta (preço na hora no /contratar,
// R$ 180/h na regra pública, 300 km de Passo Fundo, Unio com cupom, 1ª aula
// grátis do EAD); o Google corta título acima de 30 caracteres e descrição acima
// de 90, então o script recusa gerar se algum passar (test/distribuicao.test.js
// confere o CSV commitado).
// Uso: node scripts/anuncios-google.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const SITE = 'https://anderstech.net';
const url = (caminho, campanha) => `${SITE}${caminho}${caminho.includes('?') ? '&' : '?'}utm_source=google&utm_medium=cpc&utm_campaign=${campanha}`;

// Orçamento e lance: SUGESTÃO para o dono decidir (anuncios-google.md).
export const CAMPANHAS = [
  {
    nome: 'AT | Pesquisa | Consultoria RS', utm: 'pesquisa-consultoria-rs', orcamento: '30.00', lance: 'Maximize clicks', local: 'Rio Grande do Sul, Brazil',
    negativas: ['curso', 'gratis', 'grátis', 'emprego', 'vaga', 'salário', 'estágio', 'pdf', 'apostila', 'download', 'modelo', 'iso 14001', 'iso 45001', 'haccp', 'appcc', 'bpf', 'boas práticas de fabricação', 'iso 22000', 'iatf'],
    grupos: [
      {
        nome: 'Consultoria ISO 9001', caminho: '/iso-9001', path: ['iso-9001', 'rs'],
        palavras: [['consultoria iso 9001', 'Exact'], ['consultoria iso 9001', 'Phrase'], ['implantação iso 9001', 'Phrase'], ['implantar iso 9001', 'Phrase'], ['consultoria iso 9001 passo fundo', 'Phrase'], ['consultoria iso 9001 caxias do sul', 'Phrase'], ['consultoria iso 9001 erechim', 'Phrase'], ['consultoria iso 9001 rs', 'Phrase'], ['empresa para implantar iso 9001', 'Phrase']],
        titulos: ['Consultoria ISO 9001 no RS', 'Implantação da ISO 9001', 'Preço Calculado na Hora', 'Atendimento Presencial no RS', 'Até 300 km de Passo Fundo', 'Credenciada na Unio do Sebrae', 'Pix, Cartão ou Boleto em 12x', 'Fale com o Consultor', 'ISO 9001 para a Indústria', 'Prepare-se para a ISO 2026', 'Consultoria em Passo Fundo'],
        descricoes: ['Escolha o serviço, informe porte e cidade e veja o preço da consultoria na hora no site.', 'Consultoria de Passo Fundo/RS. Presencial a até 300 km, com o deslocamento no preço.', 'Contrate direto ou pela Unio do Sebrae, com cupom conforme o critério do Sebrae.', 'Prefere conversar antes? O WhatsApp está na página. A regra de preço é pública.'],
      },
      {
        nome: 'PBQP-H Construtoras', caminho: '/pbqp-h', path: ['pbqp-h', 'construtora'],
        palavras: [['consultoria pbqp-h', 'Exact'], ['consultoria pbqp-h', 'Phrase'], ['pbqp-h construtora', 'Phrase'], ['qualificação pbqp-h', 'Phrase'], ['certificação pbqp-h', 'Phrase'], ['implantação pbqp-h', 'Phrase'], ['pbqp-h nível b', 'Phrase'], ['pbqp-h nível a', 'Phrase'], ['siac pbqp-h', 'Phrase']],
        titulos: ['Consultoria PBQP-H no RS', 'PBQP-H para Construtoras', 'Nível B e Nível A do SiAC', 'Preço Calculado na Hora', 'Até 300 km de Passo Fundo', 'Financiamento da Caixa', 'Minha Casa Minha Vida', 'Credenciada na Unio do Sebrae', 'Fale com o Consultor', 'Pix, Cartão ou Boleto em 12x'],
        descricoes: ['A Caixa exige PBQP-H para financiamento à produção. Qualifique a construtora no SiAC.', 'Implantação do nível B ao nível A do SiAC, com acompanhamento nos dois ciclos.', 'Veja o preço na hora pelo porte e pela cidade. Presencial a até 300 km de Passo Fundo.', 'Contrate direto ou pela Unio do Sebrae. Dúvidas? O WhatsApp está na página.'],
      },
      {
        nome: 'Transição ISO 9001:2026', caminho: '/transicao-iso-9001-2026', path: ['iso-9001', '2026'],
        palavras: [['iso 9001 2026', 'Phrase'], ['iso 9001:2026', 'Phrase'], ['transição iso 9001 2026', 'Phrase'], ['nova iso 9001', 'Phrase'], ['revisão iso 9001', 'Phrase'], ['o que muda na iso 9001 2026', 'Phrase']],
        titulos: ['Transição para a ISO 9001:2026', 'Diagnóstico Grátis em 10 Itens', 'Resultado na Hora', 'Prazo Final: 30/09/2029', 'O Que Muda, Item a Item', 'Sem Cadastro Para Ver', 'Consultoria ISO 9001 no RS', 'Calendário da Global ACI'],
        descricoes: ['10 perguntas sobre o que mudou na ISO 9001:2026. Veja na hora o que falta no seu sistema.', 'Certificados pela versão 2015 perdem a validade em 30/09/2029. Planeje a transição já.', 'Liderança, riscos e oportunidades, mudanças e análise crítica: o que ajustar em cada um.', 'Grátis e sem cadastro para ver o resultado. Precisa de ajuda? Fale com o consultor.'],
      },
      {
        nome: 'Auditoria Interna', caminho: '/contratar?servico=auditoria-interna', path: ['auditoria', 'interna'],
        palavras: [['auditoria interna iso 9001', 'Phrase'], ['auditoria interna pbqp-h', 'Phrase'], ['contratar auditoria interna', 'Phrase'], ['empresa de auditoria interna iso', 'Phrase'], ['auditor interno terceirizado', 'Phrase']],
        titulos: ['Auditoria Interna ISO 9001', 'Auditoria Interna do PBQP-H', 'Preço Calculado na Hora', 'Até 300 km de Passo Fundo', 'Pix, Cartão ou Boleto em 12x', 'Contrate Online', 'Fale com o Consultor', 'Auditor de Fora da Empresa'],
        descricoes: ['Auditoria interna da ISO 9001 ou do PBQP-H. Veja o preço na hora pelo porte e cidade.', 'Atendimento presencial a até 300 km de Passo Fundo, com o deslocamento já no preço.', 'Aceite o contrato e pague no site por Pix, cartão ou boleto. Dúvidas? Chame no WhatsApp.'],
      },
    ],
  },
  {
    nome: 'AT | Pesquisa | Cursos EAD Brasil', utm: 'pesquisa-cursos-ead', orcamento: '20.00', lance: 'Maximize clicks', local: 'Brazil',
    negativas: ['consultoria', 'emprego', 'vaga', 'salário', 'estágio', 'pdf', 'apostila', 'download', 'senai', 'iso 14001', 'iso 45001', 'haccp', 'appcc', 'bpf', 'iatf', 'presencial'],
    grupos: [
      {
        nome: 'Curso ISO 9001', caminho: '/ead/curso/iso-9001-2015-interpretacao', path: ['curso', 'iso-9001'],
        palavras: [['curso iso 9001 online', 'Phrase'], ['curso iso 9001', 'Exact'], ['curso interpretação iso 9001', 'Phrase'], ['curso iso 9001 com certificado', 'Phrase'], ['curso iso 9001 2026', 'Phrase']],
        titulos: ['Curso de ISO 9001 Online', '1ª Aula Grátis', 'Com Certificado', 'Inclui a ISO 9001:2026', 'Requisito por Requisito', 'Exemplos da Indústria', 'Garantia de 7 Dias', 'Estude no Seu Ritmo'],
        descricoes: ['Cada requisito da ISO 9001 explicado com exemplos da indústria. A 1ª aula é grátis.', 'Inclui o módulo da ISO 9001:2026 e da transição até 30/09/2029. Com certificado.', 'Crie a conta e assista à 1ª aula na hora. Garantia de 7 dias pedida em Meus cursos.'],
      },
      {
        nome: 'Curso Auditor Interno', caminho: '/ead/curso/auditor-interno-iso-9001', path: ['curso', 'auditor'],
        palavras: [['curso auditor interno iso 9001', 'Phrase'], ['formação auditor interno iso 9001', 'Phrase'], ['curso auditor interno online', 'Phrase'], ['curso auditoria interna iso 9001', 'Phrase']],
        titulos: ['Curso de Auditor Interno', 'Auditor Interno ISO 9001', '1ª Aula Grátis', 'Com Certificado', 'Base na ISO 19011:2018', 'Online, no Seu Ritmo', 'Garantia de 7 Dias'],
        descricoes: ['Planeje, conduza e relate auditorias internas com base na ISO 19011:2018. Certificado.', 'Crie a conta e faça a 1ª aula grátis na hora. Garantia de 7 dias pedida em Meus cursos.'],
      },
      {
        nome: 'Curso 5S', caminho: '/ead/curso/5s-pratica-industrial', path: ['curso', '5s'],
        palavras: [['curso 5s online', 'Phrase'], ['curso 5s com certificado', 'Phrase'], ['curso 5s', 'Exact'], ['treinamento 5s online', 'Phrase']],
        titulos: ['Curso de 5S Online', '5S na Prática Industrial', '1ª Aula Grátis', 'Com Certificado', 'Implante e Sustente o 5S', 'Garantia de 7 Dias'],
        descricoes: ['Implante e sustente o 5S na fábrica, com método e auditorias de manutenção.', 'Crie a conta e faça a 1ª aula grátis na hora. Certificado ao concluir o curso.'],
      },
    ],
  },
];

const COLUNAS = ['Campaign', 'Campaign Type', 'Campaign Status', 'Budget', 'Budget type', 'Bid Strategy Type', 'Networks', 'Languages', 'Location', 'Ad Group', 'Ad Group Status', 'Keyword', 'Criterion Type', 'Status', 'Ad type', 'Final URL',
  ...Array.from({ length: 15 }, (_, i) => `Headline ${i + 1}`), ...Array.from({ length: 4 }, (_, i) => `Description ${i + 1}`), 'Path 1', 'Path 2'];

export function linhas() {
  const out = [];
  const erros = [];
  for (const c of CAMPANHAS) {
    out.push({ Campaign: c.nome, 'Campaign Type': 'Search', 'Campaign Status': 'Paused', Budget: c.orcamento, 'Budget type': 'Daily', 'Bid Strategy Type': c.lance, Networks: 'Google search', Languages: 'pt' });
    out.push({ Campaign: c.nome, Location: c.local });
    for (const n of c.negativas) out.push({ Campaign: c.nome, Keyword: n, 'Criterion Type': 'Negative Phrase' });
    for (const g of c.grupos) {
      out.push({ Campaign: c.nome, 'Ad Group': g.nome, 'Ad Group Status': 'Paused' });
      for (const [k, t] of g.palavras) out.push({ Campaign: c.nome, 'Ad Group': g.nome, Keyword: k, 'Criterion Type': t, Status: 'Paused' });
      const ad = { Campaign: c.nome, 'Ad Group': g.nome, Status: 'Paused', 'Ad type': 'Responsive search ad', 'Final URL': url(g.caminho, c.utm), 'Path 1': g.path[0], 'Path 2': g.path[1] };
      if (g.titulos.length < 3 || g.titulos.length > 15) erros.push(`${g.nome}: ${g.titulos.length} títulos (3 a 15)`);
      if (g.descricoes.length < 2 || g.descricoes.length > 4) erros.push(`${g.nome}: ${g.descricoes.length} descrições (2 a 4)`);
      g.titulos.forEach((t, i) => { if (t.length > 30) erros.push(`título com ${t.length}: ${t}`); ad[`Headline ${i + 1}`] = t; });
      g.descricoes.forEach((d, i) => { if (d.length > 90) erros.push(`descrição com ${d.length}: ${d}`); ad[`Description ${i + 1}`] = d; });
      for (const p of g.path) if (p.length > 15) erros.push(`caminho com ${p.length}: ${p}`);
      out.push(ad);
    }
  }
  if (erros.length) throw new Error('Anúncio fora do limite do Google:\n' + erros.join('\n'));
  return out;
}

const csvCampo = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function gerarCsv() {
  return [COLUNAS.join(','), ...linhas().map(l => COLUNAS.map(c => csvCampo(l[c])).join(','))].join('\r\n') + '\r\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const destino = join(raiz, 'growth', 'distribution', 'anuncios-google.csv');
  // BOM: o Ads Editor no Windows lê acento certo com ele.
  writeFileSync(destino, '\uFEFF' + gerarCsv(), 'utf8');
  console.log('gerado', destino, linhas().length, 'linhas');
}
