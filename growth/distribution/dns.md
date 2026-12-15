# DNS do e-mail de anderstech.net (SPF, DKIM, DMARC)

Status: só leitura. Nenhum registro foi alterado.

Consulta feita em **15/12/2026, 17:07 (Brasília)** com o próprio checador do app
(`conferirDnsEmail({ forcar: true })` em `organico/jobs.js`, que usa
`dns.promises.resolveTxt`), conferida com `nslookup` no DNS público do Google (8.8.8.8).
O mesmo checador roda todo dia na rotina diária (depois das 3h) e o resultado aparece
no painel `/admin/crescimento`, no bloco "DNS do e-mail". Faltando registro, vira
anotação de alerta no painel orgânico.

## Resultado

| Registro | Host consultado | Situação | Valor encontrado |
|---|---|---|---|
| DKIM do Resend | `resend._domainkey.anderstech.net` | ok | `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC9xCnIjEsU…` (chave pública RSA) |
| SPF do subdomínio de envio (Resend) | `send.anderstech.net` | ok | `v=spf1 include:amazonses.com ~all` |
| SPF da raiz (caixa da Hostinger) | `anderstech.net` | ok | `v=spf1 include:_spf.mail.hostinger.com ~all` |
| DMARC | `_dmarc.anderstech.net` | ok, política `none` | `v=DMARC1; p=none` |

MX, consultado junto:

| Host | MX |
|---|---|
| `anderstech.net` | `mx1.hostinger.com` (5), `mx2.hostinger.com` (10). Só Hostinger, como o CLAUDE.md pede |
| `send.anderstech.net` | `feedback-smtp.sa-east-1.amazonses.com` (10), o retorno de bounce do Resend |

## Leitura

- Os quatro registros que o Resend e a caixa da Hostinger precisam estão publicados.
  O problema de agosto a 20/11/2026 (TXT `resend._domainkey` sumido, nenhum e-mail
  saía) não está acontecendo hoje.
- O DMARC está em **monitoramento** (`p=none`): o Gmail e o Outlook aceitam, mas
  ninguém recebe relatório porque não há `rua=`. Com `p=none`, um terceiro pode mandar
  e-mail se passando por `@anderstech.net` e o provedor não bloqueia.

## O que o dono pode fazer (opcional, não é urgente)

Endurecer o DMARC em duas etapas, no painel de DNS da Hostinger, registro TXT `_dmarc`:

1. Agora: `v=DMARC1; p=none; rua=mailto:<um e-mail que você lê>` e esperar 2 a 4
   semanas olhando os relatórios (chegam em XML; o próprio Gmail agrupa).
2. Se os relatórios só mostrarem Resend e Hostinger passando: trocar para
   `v=DMARC1; p=quarantine; rua=mailto:<o mesmo e-mail>`.

O checador do app aceita qualquer política: ele só alerta se o registro sumir.
