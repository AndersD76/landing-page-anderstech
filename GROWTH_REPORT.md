# Operação faturamento — relatório final

Período: 13 a 15/12/2026. No ar desde 15/12/2026, commit
[8c63aa2](https://github.com/AndersD76/landing-page-anderstech/commit/8c63aa2).
Decisões, uma por linha: `PROGRESS.md`.

## 1. Linha de base × o que mudou

| Ponto do funil | Antes (13/12) | Agora (15/12) |
|---|---|---|
| Receita pelo site (30 dias) | R$ 0 | Medir: compra paga aparece em `/admin/growth` |
| Página de preços | não existia (`/precos` respondia 404) | `/precos`: curso, consultoria por hora (R$ 180/h) e recorrente lado a lado |
| Cadastro de aluno | 3 campos, com senha obrigatória | 2 campos (nome e e-mail), volta ao checkout; entrada por link no e-mail, senha opcional |
| Parcelamento do curso | só à vista | até 6x sem juros no cartão (parcela mínima R$ 50), Pix e boleto |
| Pagamento aprovado sem webhook | acesso não liberava | liberado em menos de 10 s pela consulta ao Asaas, mais reconciliação a cada 10 min |
| Evento `purchase` no GA4 | sem valor | 1 por pedido, com valor e `transaction_id` |
| Fim da aula grátis | "Pagamento à vista" | oferta com próxima aula, preço, parcelas e garantia |
| Conteúdo inventado | "Caso real" com empresas e pessoas reais em 90 aulas | 0 aulas com "Caso real" (conferido no banco de produção) |
| Links internos | 301 de preço caindo em 404 | 732 URLs rastreadas, 0 em 404 |
| Fotos da home | 295 KB | 130 KB (WebP); CSS/JS com cache imutável por hash |
| Funil | não havia | `/admin/growth`: visita → cadastro → ativação → paywall → checkout → compra |
| Reembolso | direto | oferece troca de curso ou WhatsApp antes; o reembolso continua a um clique (CDC) |

Antes, em 30 dias, havia 100 visitas, 2 cliques no WhatsApp e 12 pedidos de curso, todos a R$ 0
(promoção de lançamento).

## 2. Checklist com commits

Commits: `https://github.com/AndersD76/landing-page-anderstech/commit/<hash>`.

- [x] **A — Pagamento**: [cff1060](https://github.com/AndersD76/landing-page-anderstech/commit/cff1060) webhook à prova de falha e parcelas · [32f62cf](https://github.com/AndersD76/landing-page-anderstech/commit/32f62cf) volta ao site com status real e purchase com valor · [eed3650](https://github.com/AndersD76/landing-page-anderstech/commit/eed3650) aba Pagamentos · testes [18148c6](https://github.com/AndersD76/landing-page-anderstech/commit/18148c6), [9398eed](https://github.com/AndersD76/landing-page-anderstech/commit/9398eed), [b1d4502](https://github.com/AndersD76/landing-page-anderstech/commit/b1d4502), [99b2ad4](https://github.com/AndersD76/landing-page-anderstech/commit/99b2ad4)
- [x] **B — Oferta e preços**: [0dc5775](https://github.com/AndersD76/landing-page-anderstech/commit/0dc5775) `/precos` · [59a17f5](https://github.com/AndersD76/landing-page-anderstech/commit/59a17f5) home · [f5600a2](https://github.com/AndersD76/landing-page-anderstech/commit/f5600a2) página do curso sem preço "de" falso · [04477f3](https://github.com/AndersD76/landing-page-anderstech/commit/04477f3) título A/B (desligado) · teste [750b7a6](https://github.com/AndersD76/landing-page-anderstech/commit/750b7a6)
- [x] **C — Ativação**: [48b75f7](https://github.com/AndersD76/landing-page-anderstech/commit/48b75f7) cadastro de 2 campos · [0b26fac](https://github.com/AndersD76/landing-page-anderstech/commit/0b26fac) oferta no fim da aula grátis · [d1a0b3e](https://github.com/AndersD76/landing-page-anderstech/commit/d1a0b3e) primeiros passos · [5dcdb9f](https://github.com/AndersD76/landing-page-anderstech/commit/5dcdb9f) fim do "Caso real" · testes [732a954](https://github.com/AndersD76/landing-page-anderstech/commit/732a954), [a9b022b](https://github.com/AndersD76/landing-page-anderstech/commit/a9b022b)
- [x] **D — Recuperação (desligada)**: [a35671a](https://github.com/AndersD76/landing-page-anderstech/commit/a35671a) sequências com flag própria · [7706fc3](https://github.com/AndersD76/landing-page-anderstech/commit/7706fc3) e-mails novos de pagamento com flag própria · [db5198f](https://github.com/AndersD76/landing-page-anderstech/commit/db5198f) troca antes do reembolso · [a1c0979](https://github.com/AndersD76/landing-page-anderstech/commit/a1c0979) indicação do aluno
- [x] **E — SEO**: [f1d9e41](https://github.com/AndersD76/landing-page-anderstech/commit/f1d9e41) `growth/keywords.md` (50 termos) · [a208201](https://github.com/AndersD76/landing-page-anderstech/commit/a208201) 3 artigos + 3 comparativos · [9dd34a5](https://github.com/AndersD76/landing-page-anderstech/commit/9dd34a5) bloco "Próximo passo" · [43873ec](https://github.com/AndersD76/landing-page-anderstech/commit/43873ec) 301 que caía em 404 · teste [22d22a1](https://github.com/AndersD76/landing-page-anderstech/commit/22d22a1)
- [x] **F — Performance**: [194fbf0](https://github.com/AndersD76/landing-page-anderstech/commit/194fbf0) WebP · [bd4b103](https://github.com/AndersD76/landing-page-anderstech/commit/bd4b103) vídeo só no clique e estáticos versionados · [8afda84](https://github.com/AndersD76/landing-page-anderstech/commit/8afda84) medição (`growth/performance.md`)
- [x] **G — Distribuição (nada ativado)**: [ff674b0](https://github.com/AndersD76/landing-page-anderstech/commit/ff674b0) Google Ads pausado em arquivo · [7179332](https://github.com/AndersD76/landing-page-anderstech/commit/7179332) Meta em arquivo · [5514c4c](https://github.com/AndersD76/landing-page-anderstech/commit/5514c4c) posts e roteiros · [3de92eb](https://github.com/AndersD76/landing-page-anderstech/commit/3de92eb) parceiros · [80bceb7](https://github.com/AndersD76/landing-page-anderstech/commit/80bceb7) DNS do e-mail
- [x] **H — Medição**: [b7e3b97](https://github.com/AndersD76/landing-page-anderstech/commit/b7e3b97) eventos do funil gravados pelo servidor · [9c0de8a](https://github.com/AndersD76/landing-page-anderstech/commit/9c0de8a) `/admin/growth`
- [x] **Integração**: [8431f4f](https://github.com/AndersD76/landing-page-anderstech/commit/8431f4f) · [208cfb9](https://github.com/AndersD76/landing-page-anderstech/commit/208cfb9) · [13fac29](https://github.com/AndersD76/landing-page-anderstech/commit/13fac29) · [99eea01](https://github.com/AndersD76/landing-page-anderstech/commit/99eea01)

Prova antes do deploy:
- `npm test`: 259/259.
- `npm run test:integracao`: exit 0, 10 arquivos.
- `test:telas` e `test:e2e-compra`: ok (Playwright, 1440 e 375).
- Capturas em `growth/screenshots/`.

Regras cumpridas:
- Nenhum anúncio ativado e nenhum real gasto.
- Nenhum preço de cliente atual mudou.
- Nenhuma mensagem nova a usuário real.
- Asaas e Resend simulados nos testes; a chave de produção não entra em teste.

## 3. O que foi para produção

- **Backup antes do deploy**: branch Neon `backup-antes-growth-2026-12-15` (`br-flat-violet-apym55s4`, sem compute).
- **Deploy**: Railway `39ff1e12`, commit 8c63aa2, SUCCESS, `nodejs_22`. Migrações 025 a 030 aplicadas; `/healthz` responde `{"status":"ok","db":true}`.
- **Banco de produção depois**: 90 aulas, 0 com "Caso real", 0 vazias, 30 migrações registradas.
- **Smoke em produção (Playwright, 1440 e 375)**: SMOKE OK. Passaram: home 200 com WhatsApp e sem rolagem lateral; `/precos` 200 com R$ 180/h; `/contratar` 200; cadastro com 2 campos; checkout sem conta → cadastro de compra; página do curso 200; nenhum erro de JavaScript. Capturas: `growth/screenshots/prod-*`.
- **Antes do deploy**, o mesmo smoke falhava em `/precos` (404). Rollback não foi necessário.
- **Rollback, se um dia precisar**: o código volta pelo Railway ("Redeploy" do deploy de 8d32ad2); o banco volta pelo branch de backup.

## 4. Pendente para o dono

Cada item leva cerca de 1 minuto. Nenhum é obrigatório: o site vende como está.

1. **Ligar os e-mails de recuperação de pagamento** (checkout em 72 h, cartão recusado, parcela vencida).
   1. Abra `/admin/crescimento` e leia a prévia no bloco "Sequências de e-mail".
   2. Railway → serviço `landing-page-anderstech` → Variables → `EMAIL_RECUPERACAO_PAGAMENTO` = `true`.
   3. Salve.
2. **Ligar as sequências de marketing do EAD** (boas-vindas em 7 e-mails, 2º e 3º e-mail da aula grátis, reconquista).
   1. No mesmo bloco do painel, use "Enviar a sequência de teste" para o seu e-mail.
   2. No Railway, ponha `true` em `EAD_EMAIL_ONBOARDING`, `EAD_EMAIL_AULA_GRATIS_SEQ` e/ou `EMAIL_RECONQUISTA`.
3. **Começar o teste A/B do título da home**: no Railway, `TITULO_AB` = `true`. O placar por título aparece em `/admin/crescimento`.
4. **Aprovar depoimento de aluno**: em `/admin/crescimento` → "Depoimentos de alunos", clique em Aprovar ou Recusar. Nada vai ao ar sem esse clique.
5. **Recompensa por indicação**: hoje a tela diz que não há recompensa. Se quiser dar desconto ou cupom, diga qual, e a tela e a regra mudam juntas.
6. **Anúncios (opcional, custa dinheiro)**: Google Ads → Ferramentas → Importação → `growth/distribution/anuncios-google.csv`. A campanha entra pausada e só gasta se você ativar. Meta: `growth/distribution/anuncios-meta.md`.
7. **DMARC (opcional)**: na Hostinger → DNS → TXT `_dmarc`, troque para `v=DMARC1; p=none; rua=mailto:<seu e-mail>`. Os passos seguintes estão em `growth/distribution/dns.md`.

## 5. Metas

A base é pequena (100 visitas e 2 cliques no WhatsApp em 30 dias). As metas medem se o caminho
até o pagamento passou a funcionar, não volume.

| Meta | 7 dias (até 22/12) | 30 dias (até 14/01/2027) |
|---|---|---|
| Visitas contadas (`page_view` sem cookie) | 30 | 150 |
| Cadastros de aluno | 3 | 15 |
| Ativação (1ª aula concluída) | 1 | 6 |
| Checkouts abertos | 1 | 5 |
| Cursos pagos (valor > R$ 0) | 0–1 | 2 |
| Cliques no WhatsApp com origem | 2 | 8 |
| Receita pelo site | — | ≥ R$ 400 |

Onde medir: `/admin/growth` (funil) e `/admin/crescimento` (visitas, WhatsApp, receita).
Se em 30 dias houver checkout e nenhuma compra, o gargalo é preço ou confiança, não tráfego.
Nesse caso o próximo passo é o depoimento real (item 4) e a recompensa de indicação (item 5).
