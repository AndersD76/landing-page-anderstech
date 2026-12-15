# Teste do cliente cético (frente B, 13–15/12/2026)

Percorri `/`, `/precos`, `/contratar` e `/ead/curso/auditor-interno-iso-9001` no Playwright
(1440 px e 375 px, servidor local sobre PGlite com os 4 cursos semeados) fazendo as perguntas
de quem desconfia antes de pagar. Capturas: `growth/screenshots/b-<tela>-<largura>.png`.

## O que mudou para responder

| Objeção | Onde estava sem resposta | O que mudou |
|---|---|---|
| "Quanto custa?" | Home dizia "não existe preço de tabela"; `/contratar` só mostrava preço depois do JavaScript | FAQ e JSON-LD da home com R$ 180/h e preço de partida; bloco "Como contratar"; tabela "a partir de" no `/contratar` gerada no servidor de `consultoria/preco.js`; página `/precos` |
| "E se eu me arrepender?" | Garantia só no FAQ do fim do `/contratar` | Cláusula 9 ao lado do botão "Contratar e pagar", no bloco de oferta da home e em cada cartão do `/precos`; garantia de 7 dias ao lado do "Comprar agora" do curso |
| "Esses números são de verdade?" | Readout da home com 18 meses / 25.000 mensagens / 400% sem fonte no repositório | Seção trocada por "O que você ganha", sem número (`test/oferta.test.js` barra a volta) |
| "Esse desconto é real?" | Preço "de" riscado (R$ 597/797/497/347) que nunca foi praticado | Preço "de" só para curso listado em `PRECO_ANTERIOR_PRATICADO` (hoje nenhum), na página, na API e no e-mail |
| "Quem está por trás do curso?" | Página do curso não dizia | Seção "Quem está por trás do curso" e pergunta no FAQ |
| "Tenho a quem perguntar?" | EAD sem nenhum link de WhatsApp | Botão flutuante com origem em `/ead/cursos`, `/ead/curso/*`, `/ead/checkout/*`; "Dúvida antes de comprar?" no topo e no rodapé de compra |
| "Meu cartão fica com vocês?" | Sem resposta | FAQ do curso, do `/contratar` e do `/precos`: o pagamento é no Asaas, o site não guarda o cartão |
| "Emite nota fiscal?" | Sem resposta | Consultoria: cláusula 4 (NF após cada pagamento). Curso: pedido pelo WhatsApp (não há emissão automática no código) |
| "Por que pedem CPF e CNPJ?" | Sem resposta | FAQ do `/contratar`: CNPJ no contrato, na NF e na cobrança; CPF de quem aceita em nome da empresa (cláusula 10) |
| "Vocês garantem a certificação?" | Sem resposta direta | FAQ da home e do `/contratar`: não, quem certifica é o organismo (cláusula 8) |
| "O certificado do curso me habilita como auditor?" | Sem resposta | FAQ e texto do certificado: curso livre, não é credenciamento |
| "Tem assinatura/plano anual?" | Sem resposta | FAQ do `/precos`: não; curso é pagamento único; a única mensalidade é a manutenção de 6 ou 12 meses |
| "Alguém já fez o curso?" | Nada | Contagem de matrículas a partir de 20 (do banco) e depoimentos de aluno certificado, só depois de aprovados no painel |
| Celular: "cadê o preço?" | Tabela do `/contratar` com rolagem lateral escondia o preço; título da home cortava "fábrica" | Tabela vira lista abaixo de 600 px; título quebra a linha |

## O que ficou sem resposta (depende do dono)

1. **Nenhum case ou depoimento de cliente de consultoria.** `config/prova.js` está vazio de
   propósito: só entra com autorização escrita do cliente. A home mostra "Ver cases no
   WhatsApp", que é honesto mas não convence quem não quer conversar.
2. **"Quantas empresas vocês já certificaram?"** Não há número com fonte no repositório.
   Não inventei.
3. **"Mais escolhido"** no `/precos`: sem dado de vendas, o selo diz "Recomendado para
   indústria do RS". Trocar só quando houver vendas que sustentem.
4. **Vídeo do curso com marca d'água "HeyGen"** (avatar gerado). Quem desconfia percebe.
5. **Pagamento do `/contratar` desligado** ("em fase final de liberação") até o CPF de quem
   assina estar no Railway (`CONTRATADA_CPF`, HANDOFF 11.7). A tabela de preços e o WhatsApp
   funcionam; o botão de pagar, não.
6. **Nota fiscal do curso online** sai só por pedido no WhatsApp; não há emissão automática.
