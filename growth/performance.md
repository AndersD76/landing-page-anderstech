# Performance no celular — antes e depois (13 a 15/12/2026)

Alvo (frente F): Lighthouse mobile Performance ≥ 90, LCP < 2,5 s, CLS < 0,1,
INP < 200 ms em `/`, `/contratar`, `/ead/curso/iso-9001-2015-interpretacao` e um post.

## Como foi medido

Servidor local com o banco trocado por PGlite e os 4 cursos reais gravados
(`test/integracao/semeia-cursos.mjs`), na branch `gi/ef-organico-performance`:

```bash
PORT=3995 DATABASE_URL=postgres://u:p@127.0.0.1:1/perf MAPA_AUTOCOMPLETE=false \
  node --import ./test/integracao/registra.mjs --import ./test/integracao/semeia-cursos.mjs server.js
```

1. **Lighthouse 13.8.0** (já estava no cache do npx), perfil mobile padrão
   (throttling simulado: 4G lento e CPU 4x), 3 rodadas por página, mediana. Direto no
   servidor ele falha com `NO_NAVSTART` (mesmo achado do recon em produção): rodou por um
   proxy local que só tira `cross-origin-opener-policy`, `origin-agent-cluster`,
   `cross-origin-resource-policy` e `cross-origin-embedder-policy`.
2. **Playwright** (`node scripts/medir-performance.mjs http://127.0.0.1:3995 3`):
   throttling aplicado via CDP (CPU 4x, 150 ms de RTT, 1,6 Mbit/s), 375 px, sem cache.
   LCP e CLS por `PerformanceObserver`, TBT pela soma das long tasks, e **INP
   aproximado** pela maior entrada `event` com `interactionId` depois de um toque
   (menu na home e no post, FAQ/accordion no curso, campo em `/contratar`).

Servidor local não tem a latência do Railway: TTFB medido no recon em produção foi de
0,28 a 0,42 s; o LCP real é o daqui somado a isso. Lighthouse de laboratório não mede INP.

## Lighthouse mobile (mediana de 3)

| Página | Perf. antes | Perf. depois | LCP antes → depois | CLS antes → depois | TBT antes → depois | Peso antes → depois |
|---|---|---|---|---|---|---|
| / | 0,98 | 0,99 | 1,03 s → 1,02 s | 0 → 0 | 160 → 97 ms | 177 → 177 KB |
| /contratar | 0,99 | 0,99 | 0,76 s → 0,76 s | 0,062 → 0,062 | 79 → 76 ms | 165 → 165 KB |
| /ead/curso/iso-9001-2015-interpretacao | 1,00 | 1,00 | 0,66 s → 0,65 s | 0 → 0 | 46 → 56 ms | **1.369 → 121 KB** |
| /blog/auditoria-interna-iso-9001-passo-a-passo | 1,00 | 1,00 | 0,92 s → 0,91 s | 0 → 0 | 15 → 13 ms | 158 → 158 KB |

SEO = 1,00 nas quatro e também em /iso-9001, /pbqp-h, /unio, nos 3 comparativos e
artigos novos, em /pbqp-h/construtoras/rs/passo-fundo e /glossario/nao-conformidade
(uma rodada cada, 15/12/2026). Todas com Performance 1,00.

## Playwright, 375 px, CPU 4x + 4G lento (mediana de 3)

| Página | LCP antes → depois | CLS | TBT antes → depois | INP aprox. antes → depois | load antes → depois |
|---|---|---|---|---|---|
| / | 2,03 → 1,77 s | 0 | 198 → 261 ms | 104 → 56 ms | 2,4 → 2,2 s |
| /contratar | 1,44 → 1,38 s | 0 | 185 → 159 ms | sem evento ≥ 16 ms | 1,7 → 1,6 s |
| /ead/curso/iso-9001-2015-interpretacao | 0,78 → 0,83 s | 0 | 0 → 0 ms | 88 → 64 ms | **2,9 → 1,1 s** |
| /blog/auditoria-interna-iso-9001-passo-a-passo | 1,62 → 1,34 s | 0 | 262 → 153 ms | 56 → 48 ms | 1,7 → 1,4 s |

A variação de LCP e TBT entre rodadas nesta máquina é de 100 a 300 ms; as mudanças
de verdade são as de peso e de load do curso. **Todas as páginas ficam dentro do alvo
antes e depois** (Performance ≥ 0,94 em toda rodada, LCP < 2,1 s, CLS < 0,1, INP < 110 ms).

## O que mudou

| Mudança | Onde | Efeito medido |
|---|---|---|
| Vídeo da HeyGen atrás de uma fachada de clique (botão no mesmo 16:9; o iframe só nasce no clique) | `ead/render.js` | Curso: 1.369 → 121 KB no load; load 2,9 → 1,1 s; nenhuma requisição a `*.heygen.com` antes do clique (captura `ef-curso-video-*.png`) |
| Fotos da home em WebP (q75, máx. 800 px), gerado pelo `sharp` que já era devDependency | `scripts/optimize-images.mjs`, `index.html` (só `src`) | 295 → 130 KB nas 5 fotos (abaixo da dobra, lazy: não muda o LCP, muda o peso de quem rola a página) |
| `styles.css`, `app.js` e `telemetry-client.js` pedidos com `?v=<hash do conteúdo>` em todo HTML servido | `inject.js` | 46 páginas pediam `/styles.css` sem versão (7 dias + revalidação; até 7 dias de CSS velho depois de deploy) |
| Estático com `?v=` responde `max-age=31536000, immutable` | `server.js` | Visita repetida não revalida CSS/JS; sem `?v=` continua 7 dias |
| Arquivos da raiz servidos com `root` | `server.js` | `/robots.txt` e `/styles.css` davam 404 quando o app rodava de pasta com ponto no caminho |

Testes: `test/performance.test.js` (fachada sem iframe, `?v=` igual ao hash, cabeçalho
imutável) e `test/seo-tecnico.test.js` (toda imagem de `/assets` existe e tem
width/height).

## O que foi conferido e ficou como estava

- **Fontes**: woff2 locais, `font-display: swap`, preload das 3 principais, cache de 1
  ano. O CLS de 0,062 em `/contratar` é a troca da Space Mono 700 no cartão
  "1 Serviço" (Lighthouse: "Web font loaded"). Fica abaixo de 0,1; resolver pediria
  preload de mais uma fonte em toda página ou `font-display: optional`, que muda o
  visual. Não mexido.
- **CSS crítico inline**: não. O LCP já é de 0,65 a 1,0 s em laboratório e inline exigiria
  passo de build (regra do projeto: sem build).
- **cal.com**: só aparece como link (`<a href>`) na home, em 4 posts e na calculadora; nenhuma página carrega script ou iframe do cal.com (grep em 15/12/2026), então já é "só no clique".
- **Logos**: PNG com paleta ganha do WebP (medição do próprio `optimize-images.mjs`).

## Pendências fora desta frente

- Em 375 px a nav compartilhada passa da tela (`.nav-cta` termina em 396 px; o
  rodapé `.footer-bot .fl` em 462 px), em todas as páginas, inclusive a home. É CSS da
  nav/rodapé (`styles.css`), que a frente B está reescrevendo junto com a home.
