# Meta Ads (Instagram e Facebook) — públicos, criativos e textos

**Status: não ativado.** Nada foi criado no Gerenciador de Anúncios da Meta. Texto de
marketing: [REVISAR] antes de ativar.

## Antes de qualquer campanha (dono)

- **O site não tem pixel da Meta** (conferido em `inject.js` e `index.html`, 15/12/2026). Sem ele,
  não existe público de remarketing de visitante nem otimização por conversão no site. Instalar o
  pixel exige: entrar no aviso de cookies como categoria própria (LGPD, regra 7 do CLAUDE.md:
  nada dispara antes do "sim"), abrir o domínio da Meta na CSP do `helmet` e atualizar a política de
  privacidade. Até lá, use o objetivo **Tráfego** ou **Mensagens (WhatsApp)**, não "Vendas".
- **Orçamento é decisão do dono.** Sugestão para teste: um conjunto por vez, R$ 20/dia por 7 dias,
  e só segue o que trouxer conversa no WhatsApp com origem.
- A conversão que vale (CLAUDE.md): clique no WhatsApp com origem rastreada. Por isso o objetivo
  recomendado para consultoria é **Mensagens → WhatsApp**, com a mensagem pré-preenchida que
  identifica a origem.

## Públicos

| # | Público | Segmentação | Para quê |
|---|---|---|---|
| P1 | Construtoras do raio de atendimento | Local: raio de 300 km de Passo Fundo (pega Porto Alegre, Caxias do Sul, Bento Gonçalves, Erechim e Lajeado, as cidades do raio com mais construtoras qualificadas no SiAC). Idade 28–65. Interesses: construção civil, incorporação imobiliária, engenharia civil, Minha Casa Minha Vida. Cargos (quando disponível): sócio, diretor, engenheiro civil | PBQP-H |
| P2 | Indústria do raio de atendimento | Mesmo raio. Interesses: gestão da qualidade, ISO 9001, engenharia de produção, manufatura enxuta, metalurgia. Cargos: gerente de qualidade, gerente industrial, diretor | ISO 9001 e transição 2026 |
| P3 | Profissionais da qualidade (Brasil) | Brasil. Interesses: ISO 9001, gestão da qualidade, auditoria, engenharia de produção. Idade 22–55 | Cursos EAD (1ª aula grátis) |
| P4 | Envolvimento com o Instagram da Anders Tech | Público personalizado: quem interagiu com o perfil nos últimos 90 dias (não precisa de pixel) | Lembrete do diagnóstico e da Unio |

Excluir em todos: quem já curte a página (para P1–P3, evita pagar por quem já chega de graça).

## Criativos e textos

### C1 — PBQP-H, "três portas" (P1)
- **Formato:** carrossel 1:1, 4 cartões (capa + Caixa + MCMV + licitação), fundo navy, diamante vermelho.
- **Texto principal:** Construtora sem PBQP-H fica de fora do financiamento à produção da Caixa,
  do Minha Casa Minha Vida e das licitações de habitação que pedem a qualificação. A qualificação
  no SiAC tem dois níveis, B e A, e dá para começar pelo B. Atendemos presencialmente a até 300 km
  de Passo Fundo.
- **Título:** PBQP-H para construtoras do RS
- **Botão:** Enviar mensagem (WhatsApp)
- **Mensagem pré-preenchida:** "Olá! Vim pelo anúncio do Instagram sobre PBQP-H"
- **Destino alternativo (Tráfego):** `https://anderstech.net/pbqp-h?utm_source=meta&utm_medium=paid_social&utm_campaign=pbqph-tres-portas`

### C2 — ISO 9001:2026, prazo (P2)
- **Formato:** imagem 4:5 com a linha do tempo (16/09/2026 → 31/03/2028 → 30/09/2029).
- **Texto principal:** A ISO 9001:2026 saiu em 16/09/2026. Certificados pela versão 2015 perdem a
  validade em 30/09/2029, e a transição vai cair numa auditoria que já está no seu calendário.
  Veja em 10 perguntas quanto falta no seu sistema. Resultado na hora, grátis, sem cadastro para ver.
- **Título:** Quanto falta para a ISO 9001:2026?
- **Botão:** Saiba mais
- **Destino:** `https://anderstech.net/transicao-iso-9001-2026?utm_source=meta&utm_medium=paid_social&utm_campaign=iso2026-diagnostico`

### C3 — Preço na hora (P1 e P2)
- **Formato:** vídeo 9:16 de 15 s, gravação de tela da calculadora do `/contratar` (exemplo
  genérico, sem nome de empresa), legenda queimada.
- **Texto principal:** Quanto custa uma consultoria de ISO 9001 ou PBQP-H? No nosso site o preço
  sai na hora, pelo porte e pela cidade da empresa, com o deslocamento incluído. A regra é pública.
  Prefere conversar? Chame no WhatsApp.
- **Título:** Preço da consultoria na hora
- **Botão:** Enviar mensagem (WhatsApp)
- **Mensagem pré-preenchida:** "Olá! Vim pelo anúncio do Instagram do preço na hora"

### C4 — Curso de ISO 9001, 1ª aula grátis (P3)
- **Formato:** vídeo 9:16 de 20 s com um trecho real da 1ª aula + tela de cadastro.
- **Texto principal:** Curso online de interpretação da ISO 9001, requisito por requisito, com
  exemplos da indústria e certificado. Inclui o módulo da ISO 9001:2026. A 1ª aula é grátis: crie a
  conta e assista na hora. Garantia de 7 dias.
- **Título:** Curso de ISO 9001 — 1ª aula grátis
- **Botão:** Inscreva-se
- **Destino:** `https://anderstech.net/ead/curso/iso-9001-2015-interpretacao/comecar?utm_source=meta&utm_medium=paid_social&utm_campaign=ead-iso9001-aula-gratis`

### C5 — Unio (P4)
- **Formato:** imagem 1:1, fluxo em 3 caixas (empresa → Unio → consultoria).
- **Texto principal:** Dá para contratar consultoria credenciada pela Unio, a plataforma do Sebrae,
  com cupom de desconto conforme o critério do Sebrae. A Anders Tech tem 13 serviços credenciados.
  Veja como acessar e quem pode usar.
- **Título:** Consultoria pela Unio do Sebrae
- **Botão:** Saiba mais
- **Destino:** `https://anderstech.net/unio?utm_source=meta&utm_medium=paid_social&utm_campaign=unio-como-usar`
- Não usar logotipo do Sebrae nem dizer percentual de desconto.

## Regras de corte (as mesmas da mídia paga, `growth/regras.js`)

O app já tem a regra escrita antes do primeiro real gasto; os tetos ali são estimativa até o dono
validar. Aplicar igual na Meta, contando "lead" como conversa no WhatsApp com origem:

- **Dia 3:** CTR abaixo de 1% com 1.000 impressões ou mais → trocar o criativo; gasto de 2× o
  custo por lead máximo sem nenhum lead → pausar o conjunto.
- **Dia 7:** custo por lead acima de 1,5× o máximo → pausar; 40 cliques sem nenhum lead → pausar
  (o problema é a página ou a oferta, não o público).
- **Dia 14:** custo por lead até 0,7× o máximo com 5 leads ou mais → aumentar 20 a 30% da verba.
- Frequência acima de 3 em 7 dias no P4 (público pequeno) → pausar.
