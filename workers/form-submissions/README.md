# Worker do formulário de anúncios

Entrada pública planejada do fluxo do Alto Araguaia Imóveis.

**Estado real:** Payload e Directus foram removidos em 2026-12-07 e o
processo de submissões ainda não foi implantado direito; será revisto
depois. Sem destino configurado, todo `POST /api/forms/anunciar` falha
explicitamente com `503` e orienta usar os canais oficiais de contato —
nunca finge registro nem perde o lead em silêncio. Nenhum deploy, rota,
segredo, binding KV ou domínio foi configurado por este processo.

## Contrato atual

| Situação | HTTP | Corpo |
| --- | --- | --- |
| POST (sem destino) | 503 | `{ "error": "…" }` |
| Origem não autorizada | 403 | `{ "error": "…" }` |
| Método diferente de POST/OPTIONS | 405 | `{ "error": "…" }` |

`ALLOWED_ORIGIN` continua sendo a única variável: origem do site,
configurada em `wrangler.toml`. Não configurar `DIRECTUS_*`, `PAYLOAD_*`
nem `SUBMISSIONS_PROVIDER`; variáveis antigas são ignoradas.

## Testes

```sh
node --check index.mjs
node --test test/*.test.mjs
```
