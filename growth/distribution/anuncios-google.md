# Google Ads — campanha de Pesquisa pronta para importar

**Status: não ativado.** Nada foi criado na conta do Google Ads. O arquivo
`anuncios-google.csv` é para importar no **Google Ads Editor** e já entra com tudo **pausado**
(campanha, grupos, palavras e anúncios). Texto de marketing: [REVISAR] antes de ativar.

O CSV é gerado por `node scripts/anuncios-google.mjs` (fonte única dos textos). O script recusa
gerar se um título passar de 30 caracteres, uma descrição de 90 ou um caminho de 15, e o
`test/distribuicao.test.js` confere o CSV commitado.

## Antes de ativar (dono)

1. **Valor do GA4:** os eventos `contact` e `generate_lead` têm valor padrão de US$ 1 gravado pela
   interface do GA4 (CLAUDE.md, "Métricas e buscadores"). **Não importe conversões do GA4 com
   valor** no Google Ads antes de tirar isso.
2. **Orçamento e lance são sugestão**, não decisão: R$ 30/dia na consultoria e R$ 20/dia nos
   cursos, lance "Maximizar cliques". Com poucas conversões na conta, "Maximizar conversões" não
   tem dado para aprender; troque depois de umas 30 conversões no mês. Quem decide o valor é o dono.
3. **Localização da campanha de consultoria:** o CSV usa "Rio Grande do Sul". Os anúncios dizem
   "Até 300 km de Passo Fundo", então o certo é trocar, no Editor, por **raio de 300 km em torno de
   Passo Fundo** (Pelotas e o extremo sul ficam fora do atendimento). A de cursos é Brasil inteiro.
4. Conferir que `/contratar` está ligado em produção (ele desliga sozinho se faltar dado da
   CONTRATADA em `config/empresa.js`): três grupos mandam para lá ou citam o preço na hora.

## Estrutura

### Campanha 1 — `AT | Pesquisa | Consultoria RS`

| Grupo | Página de destino | Palavras-chave (correspondência) |
|---|---|---|
| Consultoria ISO 9001 | `/iso-9001` | consultoria iso 9001 [exata e frase], implantação iso 9001, implantar iso 9001, consultoria iso 9001 passo fundo / caxias do sul / erechim / rs, empresa para implantar iso 9001 |
| PBQP-H Construtoras | `/pbqp-h` | consultoria pbqp-h [exata e frase], pbqp-h construtora, qualificação / certificação / implantação pbqp-h, pbqp-h nível b, pbqp-h nível a, siac pbqp-h |
| Transição ISO 9001:2026 | `/transicao-iso-9001-2026` | iso 9001 2026, iso 9001:2026, transição iso 9001 2026, nova iso 9001, revisão iso 9001, o que muda na iso 9001 2026 |
| Auditoria Interna | `/contratar?servico=auditoria-interna` | auditoria interna iso 9001, auditoria interna pbqp-h, contratar auditoria interna, empresa de auditoria interna iso, auditor interno terceirizado |

Negativas da campanha (frase): curso, gratis, grátis, emprego, vaga, salário, estágio, pdf,
apostila, download, modelo, iso 14001, iso 45001, haccp, appcc, bpf, boas práticas de fabricação,
iso 22000, iatf. As normas negativadas estão **fora do portfólio** (CLAUDE.md, 18/11/2026).

### Campanha 2 — `AT | Pesquisa | Cursos EAD Brasil`

| Grupo | Página de destino | Palavras-chave |
|---|---|---|
| Curso ISO 9001 | `/ead/curso/iso-9001-2015-interpretacao` | curso iso 9001 online, curso iso 9001 [exata], curso interpretação iso 9001, curso iso 9001 com certificado, curso iso 9001 2026 |
| Curso Auditor Interno | `/ead/curso/auditor-interno-iso-9001` | curso auditor interno iso 9001, formação auditor interno iso 9001, curso auditor interno online, curso auditoria interna iso 9001 |
| Curso 5S | `/ead/curso/5s-pratica-industrial` | curso 5s online, curso 5s com certificado, curso 5s [exata], treinamento 5s online |

Negativas: consultoria, emprego, vaga, salário, estágio, pdf, apostila, download, senai,
iso 14001, iso 45001, haccp, appcc, bpf, iatf, presencial.

## Anúncios (responsivos)

Um anúncio responsivo por grupo, com 6 a 11 títulos e 2 a 4 descrições. Todos os textos estão no
CSV; de onde vem cada afirmação:

| Afirmação no anúncio | Onde o site sustenta |
|---|---|
| "Preço calculado na hora", "Contrate online" | `/contratar` (calculadora pública) |
| "Pix, cartão ou boleto em 12x" | descrição do `/contratar` |
| "Até 300 km de Passo Fundo", "deslocamento no preço" | FAQ do `/contratar` |
| "Credenciada na Unio do Sebrae", "cupom conforme o critério do Sebrae" | `/unio` |
| "Nível B e nível A do SiAC", "Financiamento da Caixa", "Minha Casa Minha Vida" | `/pbqp-h` |
| "Prazo final: 30/09/2029", "Diagnóstico grátis em 10 itens", "Sem cadastro para ver" | `/transicao-iso-9001-2026` e `/iso-9001-2026` (fonte Global ACI) |
| "1ª aula grátis", "Com certificado", "Garantia de 7 dias" | páginas dos cursos, `ead/aula-gratis.js`, `ead/garantia.js` |
| "Inclui a ISO 9001:2026" | descrição do curso no banco (`ead/catalogo.js`, campo `destaque`) |
| "Base na ISO 19011:2018" | resumo do curso de auditor interno (`ead/catalogo.js`) |

Sem preço "a partir de" nos anúncios: o preço depende de porte e cidade e o anúncio não teria
como ser verdadeiro para todo mundo.

## Medição

- Final URL com `utm_source=google&utm_medium=cpc&utm_campaign=pesquisa-consultoria-rs` ou
  `pesquisa-cursos-ead`: a atribuição do site (`growth/atribuicao.js`) grava a origem no lead e na
  venda, e o painel `/admin/crescimento` mostra visitas por origem (`utm_source`) e leads,
  checkouts e pagamentos por canal.
- Ative também a **marcação automática (gclid)** na conta; o site já guarda o `gclid` para o envio
  de conversões offline (`growth/conversoes.js`).
- Conversão principal da campanha de consultoria: clique no WhatsApp (`contact`) e compra no
  `/contratar` (`purchase`). Da de cursos: `purchase`.

## Como importar (2 minutos)

1. Google Ads Editor → baixar a conta → **Conta > Importar > Do arquivo** → escolher
   `anuncios-google.csv`.
2. Revisar as mudanças propostas (tudo vem pausado) → **Manter mudanças**.
3. Trocar a localização da campanha de consultoria por raio de 300 km de Passo Fundo.
4. Só publicar (**Postar**) quando decidir o orçamento. Publicar com tudo pausado não gasta nada.
