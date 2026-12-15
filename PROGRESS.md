# Operação faturamento — progresso

Branch: `growth/integration`. Início: 13/12/2026.

## Linha de base (produção, antes desta operação)

| Métrica | 30 dias | 90 dias |
|---|---|---|
| Visitas (page_view, telemetria própria) | 100 | — |
| Impressões de CTA (cta_view) | 108 | — |
| Cliques no WhatsApp | 2 | — |
| Cliques em oferta de produto | 2 | — |
| Cliques do Google (Search Console, 28 dias) | ~50 | — |
| Leads (formulário, isca, WhatsApp) | — | 5 |
| Cadastros de aluno EAD (total) | 7 | 7 |
| Pedidos de curso aprovados | 12, todos a R$ 0 (promo de lançamento) | 12 |
| Pedidos de consultoria pelo site | 0 | 0 |
| Receita pelo site | R$ 0 | R$ 0 |

A receita real vem de contratos fechados por conversa (indústrias de ISO 9001, contratos de 2027),
fora do site.

**Maior gargalo:** falta de visitante com intenção de compra chegando à oferta certa. Quase todo o
tráfego do Google é nacional e cai nas páginas da ISO 9001:2026, que até 13/12 só ofereciam
consultoria presencial no RS; quem chega não tem o que comprar nem caminho curto até o pagamento.

## Decisões

- 13/12 — A oferta das páginas de conteúdo passa a ser o curso do assunto com a 1ª aula grátis
  (b6e1812); a consultoria vira link secundário. Motivo: tráfego nacional, consultoria só até 300 km.
- 13/12 — "Comprar agora" sem conta vai ao cadastro (3 campos) e volta ao pagamento (b052ded).
- 13/12 — Prospecção fria de construtoras continua desligada (decisão do dono em 13/12).
- 13/12 — Nada de assinatura: o modelo é curso avulso e consultoria por hora. Critérios de
  recorrência (renovação, dunning de assinatura, pausa, plano anual) são avaliados como
  "não se aplica" quando não houver equivalente real.
- 13/12 — Página de preços: 3 opções reais (curso online com preço do banco, consultoria por hora
  R$ 180/h no /contratar, consultoria recorrente por proposta no WhatsApp). Plano anual não existe e
  não será inventado: preço novo é decisão do dono.
- 13/12 — E-mails novos de marketing (onboarding, fim da aula grátis, reconquista) saem com flag
  própria DESLIGADA. Transacionais ligados a uma compra que a pessoa iniciou (cartão recusado,
  parcela vencida, 3º lembrete do checkout) seguem a REGUA_ATIVA, que já está ligada.
- 13/12 — Anúncios Meta/Google: só arquivos de campanha em `growth/distribution/`, nada criado
  nas contas. Posts, roteiros e parceiros: material pronto em arquivo, nada publicado nem enviado.
- 13/12 — Teste de compra: Asaas e Resend simulados (só existe chave de produção do Asaas).
- 13/12 — Implementação em 5 frentes paralelas (worktrees) + QA que reprova: pagamento (A),
  oferta (B), ativação e medição (C/H), orgânico e performance (E/F), recuperação e
  distribuição (D/G).

- 15/12 — Revisão da decisão de 13/12: em produção a REGUA_ATIVA está `true`, então os e-mails
  novos de recuperação de pagamento (checkout 72 h, cartão recusado, parcela vencida) ganharam
  flag própria `EMAIL_RECUPERACAO_PAGAMENTO`, desligada (7706fc3). Nenhum e-mail novo sai sem o dono.
- 15/12 — Backup do banco antes do deploy: branch Neon `backup-antes-growth-2026-12-15`
  (`br-flat-violet-apym55s4`, sem compute), tirado do `production` às 20:38 UTC. A migração 028
  reescreve texto de aula; as outras só acrescentam coluna ou tabela.

## Checklist das frentes

Toda frente passou por QA que reprova (worktree própria) e pelo branch integrado.

- [x] **A — Pagamento** (cff1060 · 32f62cf · eed3650 · 4927e08 · 18148c6 · 9398eed · b1d4502 · 99b2ad4):
  webhook à prova de falha + reconciliação a cada 10 min, volta ao site com status real, purchase
  1x com valor, parcelas do curso (até 6x) e da consultoria, recibo. Evidência: `compra-sandbox`,
  `compra-reconciliacao`, `test:e2e-compra` (Playwright 1440/375), capturas `a-pagamento-*`.
- [x] **B — Oferta e preços** (53dabab · 6e7c890 · f5600a2 · 04477f3 · 59a17f5 · 0dc5775 · 750b7a6 ·
  341bcc7 · 2ab63e6 · 25ffb84 · 52cf490 · 2ad04a1): `/precos`, home honesta, página do curso sem
  preço "de" falso, depoimento só moderado, título A/B desligado. Evidência: `test/oferta.test.js`,
  `oferta.mjs`, capturas `b-*`.
- [x] **C/H — Ativação e medição** (5dcdb9f · 541f3b3 · b7e3b97 · 48b75f7 · 0b26fac · d1a0b3e · 9c0de8a ·
  732a954 · a9b022b · 2df60ed): cadastro de 2 campos + link de acesso, "Caso real" inventado fora,
  primeiros passos, eventos do funil só do servidor, `/admin/growth`. Evidência: `ativacao.mjs`,
  `painel-funil.mjs`, `test:telas`, capturas `ativacao-*`.
- [x] **D — Recuperação** (1d1d8c7 · 44e8363 · a35671a · db5198f · a1c0979 · 26f4cf7 · 7706fc3):
  sequências com flag própria DESLIGADA, prévia e envio de teste no painel, troca antes do
  reembolso, indicação do aluno. Evidência: `test/sequencias.test.js`, `retencao.mjs`.
- [x] **E — SEO** (43873ec · f1d9e41 · a208201 · 9dd34a5 · 22d22a1 · d8e10b6): `growth/keywords.md`
  (50 termos), 3 artigos + 3 comparativos, bloco "Próximo passo". Evidência: `links-seo.mjs`
  (732 URLs, 0 em 404, 342 páginas com SEO técnico ok), `test/seo-tecnico.test.js`.
- [x] **F — Performance** (13d98ae · 194fbf0 · bd4b103 · 8afda84): WebP, estáticos versionados por
  hash com cache imutável, vídeo só no clique. Evidência: `growth/performance.md`, `test/performance.test.js`.
- [x] **G — Distribuição** (80bceb7 · 5514c4c · 1fe7618 · 3de92eb · ff674b0 · 7179332): tudo em
  `growth/distribution/`, nada publicado, enviado nem ativado. Evidência: `test/distribuicao.test.js`.
- [x] **Integração** (8431f4f · 208cfb9 · 13fac29 · 99eea01 · 2cb443d): `npm test` 259/259,
  `test:integracao` exit 0 (10 arquivos), `test:telas` e `test:e2e-compra` ok, smoke local
  1440/375 ok (capturas `integrado-*`).
