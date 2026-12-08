# Deploy da Véxora Suite no Dokploy

## Escopo

Este stack publica a Véxora Suite em um ambiente separado. Ele não deve compartilhar banco, volumes, chaves, sessões ou domínio com a Véxora Matriz ou com a operação oficial da Rastreabem.

O arquivo de implantação é o `docker-compose.yml` da raiz. O deploy deve usar Compose; os Dockerfiles individuais são usados pelo próprio Compose e pelo CI.

### Payload CMS do Alto Araguaia Imóveis (decisão de 24/11/2026, supersedida)

> Payload e Directus foram removidos do núcleo em 2026-12-07; não há CMS para implantar. O texto abaixo é histórico.

O CMS PHP/MySQL com editor visual estilo Elementor foi **descartado**: era um
protótipo incompleto, publicava em `/p/<slug>` e nunca substituiu o site em `/`.
Não há ponte a implementar.

O módulo dinâmico do Alto Araguaia Imóveis usa **Payload CMS self-hosted** em
projeto Dokploy separado do stack Véxora, com banco e volumes próprios. Ele é a
fonte da verdade de imóveis, usuários, permissões, submissões e mídia. Um hook
grava o snapshot como arquivos `src/content/properties/*.md` no GitHub; o Astro
lê essa coleção no build e o Cloudflare Pages publica o HTML estático. Nenhuma
credencial de produção deve ser copiada para outro projeto.

A instância é única, com papéis e **usuários ilimitados**. Não existe licença
por assento. A antiga regra de isolamento rígido por cliente foi retirada a
pedido do proprietário. Detalhes em `docs/sites-stack-hibrido.md` e
`docs/payload-substitui-directus.md`.

Nenhuma instância Payload foi configurada até 24/11/2026; este é o desenho
pretendido, não uma implantação confirmada.

### Documenso (decisão de 25/11/2026, supersedida em 07/12/2026)

> A assinatura de contratos de matrícula passou a ser a **assinatura própria da Véxora**
> (canvas com posições do contratante e do contratado, nome cursivo ou desenho,
> token por signatário, PDF final com hash e trilha de auditoria; assinatura
> eletrônica simples, sem certificado ICP-Brasil). Nenhum fluxo novo depende do
> Documenso. A stack abaixo fica apenas como legado para exportar/concluir
> envelopes antigos, se existirem em produção: não implantar para uso novo e
> desligar/exportar após confirmar que não há envelope ativo. O webhook legado
> continua aceito com segredo. O texto seguinte é histórico.

A assinatura eletrônica usava **Documenso Community (AGPL-3.0)** em projeto Dokploy
separado, com banco, volume, domínio e segredos próprios. A imagem oficial é usada
sem fork e sem modificação. O Compose fica em `infra/documenso/compose.yml` e as
instruções em `infra/documenso/DOKPLOY.md`.

Nenhuma credencial, token ou certificado entra no Git ou no chat: o token de API
é criado dentro do Documenso quando a integração existir e guardado somente no
cofre do Dokploy. Um envelope criado com `200` está pendente, não assinado; a
existência deste Compose não prova deploy nem funcionamento da integração.

### Escolas (decisão de 26/11/2026)

O futuro serviço escolar será um projeto Dokploy **separado**, com Postgres e volume próprios. O contrato inicial é o vínculo `tenantId + provider + externalCustomerId`, gravado em `tenant_links` com unicidade por essa tríade. O Compose fica em `infra/schools/docker-compose.yml` e as instruções em `infra/schools/DOKPLOY.md`.

Este slice entrega apenas contrato e infraestrutura: não há alunos, turmas, matrículas, API ou deploy. A existência do Compose não prova deploy nem funcionamento da integração.

### Telefonia (reabertura aprovada em 26/11/2026)

Telefonia/SMS e chamadas ao vivo com IA voltam ao escopo em fatias reversíveis, em projeto Dokploy **separado**, com Postgres e volume próprios. O Compose fica em `infra/telephony/docker-compose.yml`, o Dockerfile em `apps/telephony/Dockerfile` e as instruções em `infra/telephony/DOKPLOY.md`. O padrão é `TELEPHONY_MODE=simulation`: nenhuma chamada, mensagem ou IA é executada pelo endpoint nesta fatia. A existência do Compose não prova deploy, ligação realizada, gravação obtida nem integração com operadora.

## Serviços do perfil padrão

- `web`: Next.js na porta interna 3000.
- `api`: NestJS na porta interna 3001, com `/api/health`.
- `webhook-worker`: entrega assíncrona de webhooks e limpeza de eventos realtime.
- `scheduler-worker`: jobs periódicos, áudio, saúde de canais, cadências e reconciliações.
- `postgres`: PostgreSQL privado, persistido em `postgres_data`.
- `redis`: contador compartilhado de rate limit e cache operacional, persistido em `redis_data`.
- `waha`: gateway WhatsApp privado, persistido em `waha_sessions`.

Os serviços `speaches`, `pgadmin` e seus instaladores pertencem a perfis opcionais. Não os publique por padrão. Habilite `local-ai` apenas quando houver memória/CPU reservadas; habilite `maintenance` somente durante uma janela administrativa para o pgAdmin.

## Configuração obrigatória no Dokploy

Cadastre os valores reais no secret store do Dokploy, nunca no Git:

- `POSTGRES_PASSWORD`
- `JWT_ACCESS_SECRET`
- `PGADMIN_DEFAULT_EMAIL` e `PGADMIN_DEFAULT_PASSWORD` apenas se o perfil `maintenance` for habilitado
- `CORS_ORIGINS` com a origem HTTPS exata da web
- `NEXT_PUBLIC_APP_URL`, `PUBLIC_APP_URL`, `WEB_PUBLIC_URL` e `API_PUBLIC_URL` com as URLs públicas corretas
- `WEBHOOK_ENCRYPTION_KEY` para manter estáveis os segredos armazenados dos webhooks
- `INTEGRATION_ENCRYPTION_KEY` e `GOOGLE_TOKEN_ENCRYPTION_KEY` quando integrações armazenadas forem usadas
- `WAHA_API_KEY` se o gateway exigir autenticação
- `ZERNIO_API_KEY` e `ZERNIO_WEBHOOK_SECRET` quando o canal Zernio estiver ativo
- chaves de IA somente quando o provedor correspondente for habilitado

O `.env.example` contém os nomes e valores de desenvolvimento. Não copie valores de exemplo para produção.

## Valores operacionais importantes

- `TRUST_PROXY=1` quando houver um único Traefik/Dokploy na frente da API; use `0` se a API estiver diretamente exposta.
- `RATE_LIMIT_ENABLED=true` e os limites de rate limit devem ser ajustados conforme o tráfego.
- `WAHA_IMAGE` e `WHATSAPP_DEFAULT_ENGINE` são configuráveis pelo ambiente e chegam ao serviço WAHA.
- `SCHEDULER_MODE=worker`; o scheduler dedicado é o proprietário dos jobs periódicos.
- Não publique as portas de PostgreSQL, Redis, WAHA ou SearXNG. O Compose usa `expose` e a rede interna.

## Referência de variáveis do Compose

Gerada a partir de `docker-compose.yml`; confira o arquivo se algo divergir. **Obrigatória** significa que o Compose recusa subir sem o valor. Os demais itens têm padrão ou são opcionais (vazio desativa a integração correspondente).

### Aplicação e segurança

| Variável | Situação | Padrão |
|---|---|---|
| `API_PUBLIC_URL` | Opcional | `https://api.vexorasuite.com.br` |
| `CORS_ORIGINS` | Opcional | `https://app.vexorasuite.com.br` |
| `INTEGRATION_ENCRYPTION_KEY` | Opcional | vazio |
| `JWT_ACCESS_SECRET` | **Obrigatória** | — |
| `NEXT_PUBLIC_APP_URL` | Opcional | `https://app.vexorasuite.com.br` |
| `PUBLIC_APP_URL` | Opcional | `https://app.vexorasuite.com.br` |
| `TRUST_PROXY` | Opcional | `1` |
| `WEB_PUBLIC_URL` | Opcional | `https://app.vexorasuite.com.br` |

### Banco

| Variável | Situação | Padrão |
|---|---|---|
| `POSTGRES_DB` | Opcional | `vexorasuite` |
| `POSTGRES_PASSWORD` | **Obrigatória** | — |
| `POSTGRES_USER` | Opcional | `vexora` |

### E-mail

| Variável | Situação | Padrão |
|---|---|---|
| `MAIL_FROM` | Opcional | vazio |
| `MAIL_FROM_NAME` | Opcional | `Vexora Suite` |
| `MAIL_HOST` | Opcional | vazio |
| `MAIL_PASSWORD` | Opcional | vazio |
| `MAIL_PORT` | Opcional | `587` |
| `MAIL_REPLY_TO` | Opcional | vazio |
| `MAIL_SECURE` | Opcional | vazio |
| `MAIL_SERVICE` | Opcional | vazio |
| `MAIL_TRANSPORT` | Opcional | vazio |
| `MAIL_USER` | Opcional | vazio |

### Google

| Variável | Situação | Padrão |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Opcional | vazio |
| `GOOGLE_CLIENT_SECRET` | Opcional | vazio |
| `GOOGLE_MAPS_API_KEY` | Opcional | vazio |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | Opcional | vazio |

### IA local

| Variável | Situação | Padrão |
|---|---|---|
| `LOCAL_TTS_VOICE` | Opcional | `pf_dora` |
| `LOCAL_VOICE_URL` | Opcional | vazio |

### Meta

| Variável | Situação | Padrão |
|---|---|---|
| `META_APP_ID` | Opcional | vazio |
| `META_APP_SECRET` | Opcional | vazio |
| `META_OAUTH_REDIRECT_URI` | Opcional | vazio |
| `META_WEBHOOK_APP_SECRET` | Opcional | vazio |
| `META_WEBHOOK_VERIFY_TOKEN` | Opcional | vazio |

### Provedores de IA

| Variável | Situação | Padrão |
|---|---|---|
| `OPENAI_API_KEY` | Opcional | vazio |
| `ANTHROPIC_API_KEY` | Opcional | vazio |
| `MODEL_API_KEY` | Opcional (Muse via Meta Model API) | vazio |
| `OPENROUTER_API_KEY` | Opcional | vazio |

### Rate limit

| Variável | Situação | Padrão |
|---|---|---|
| `RATE_LIMIT_AUTH_AUX_PER_MIN` | Opcional | `60` |
| `RATE_LIMIT_AUTH_PER_MIN` | Opcional | `10` |
| `RATE_LIMIT_ENABLED` | Opcional | `true` |
| `RATE_LIMIT_READ_PER_MIN` | Opcional | `900` |
| `RATE_LIMIT_UPLOAD_PER_MIN` | Opcional | `60` |
| `RATE_LIMIT_WRITE_PER_MIN` | Opcional | `240` |

### Sessões

| Variável | Situação | Padrão |
|---|---|---|
| `AUTH_ACCESS_TTL_SECONDS` | Opcional | `1800` |
| `AUTH_REFRESH_TTL_DAYS` | Opcional | `30` |

### Tempo real e jobs

| Variável | Situação | Padrão |
|---|---|---|
| `REALTIME_EVENT_RETENTION_DAYS` | Opcional | `7` |
| `REALTIME_POLL_MS` | Opcional | `5000` |
| `SCHEDULER_MODE` | Opcional | `worker` |
| `WEBHOOK_ENCRYPTION_KEY` | **Obrigatória** | — |
| `WEBHOOK_WORKER_BATCH_SIZE` | Opcional | `25` |
| `WEBHOOK_WORKER_INTERVAL_MS` | Opcional | `2000` |

### WhatsApp (WAHA)

| Variável | Situação | Padrão |
|---|---|---|
| `WAHA_API_KEY` | Opcional | vazio |
| `WAHA_BASE_URL` | Opcional | `http://waha:3000` |
| `WAHA_EVENTS_DOWNLOAD_MEDIA` | Opcional | `true` |
| `WAHA_GOWS_DEVICE_HISTORY_SYNC_FULL_SYNC_DAYS_LIMIT` | Opcional | `0` |
| `WAHA_GOWS_DEVICE_HISTORY_SYNC_FULL_SYNC_SIZE_MB_LIMIT` | Opcional | `1` |
| `WAHA_GOWS_DEVICE_HISTORY_SYNC_INITIAL_SYNC_MAX_MESSAGES_PER_CHAT` | Opcional | `0` |
| `WAHA_GOWS_DEVICE_HISTORY_SYNC_RECENT_SYNC_DAYS_LIMIT` | Opcional | `0` |
| `WAHA_GOWS_DEVICE_HISTORY_SYNC_STORAGE_QUOTA_MB` | Opcional | `1` |
| `WAHA_GOWS_DEVICE_REQUIRE_FULL_SYNC` | Opcional | `false` |
| `WAHA_IMAGE` | Opcional | `devlikeapro/waha:gows` |
| `WAHA_MEDIA_STORAGE` | Opcional | `LOCAL` |
| `WHATSAPP_DEFAULT_ENGINE` | Opcional | `GOWS` |
| `WHATSAPP_FILES_LIFETIME` | Opcional | `600` |

### Zernio

| Variável | Situação | Padrão |
|---|---|---|
| `ZERNIO_API_KEY` | Opcional | vazio |
| `ZERNIO_WEBHOOK_SECRET` | Opcional | vazio |

### pgAdmin (perfil maintenance)

| Variável | Situação | Padrão |
|---|---|---|
| `PGADMIN_DEFAULT_EMAIL` | **Obrigatória** | — |
| `PGADMIN_DEFAULT_PASSWORD` | **Obrigatória** | — |

## Ordem segura de publicação

1. Criar um projeto novo no Dokploy apontando para a branch aprovada.
2. Selecionar Docker Compose e a raiz do repositório como contexto.
3. Configurar os secrets antes do primeiro deploy.
4. Criar volumes novos e exclusivos para este ambiente.
5. Configurar DNS e TLS para a web e, se necessário, para a API.
6. Fazer o primeiro deploy e aguardar os healthchecks de PostgreSQL, Redis, API e Web.
7. Confirmar `https://<api>/api/health` e a home da web.
8. Conferir os logs dos workers: devem indicar inicialização, não loop de reinício.
9. Validar login, refresh de sessão, uma conversa de teste e uma entrega de webhook.
10. Só depois liberar tráfego real ou alterar DNS de produção.

## Diagnóstico rápido

- API unhealthy: conferir `POSTGRES_PASSWORD`, migrations, `DATABASE_URL` gerada e logs de `api`.
- Web aguardando API: conferir o healthcheck `/api/health` e a origem pública.
- Rate limit inconsistente: conferir `REDIS_URL` e `TRUST_PROXY`.
- Mensagens WhatsApp sem mídia: conferir `WAHA_EVENTS_DOWNLOAD_MEDIA`, volume e `WHATSAPP_FILES_LIFETIME`.
- Intelligence parada: conferir logs de `scheduler-worker`, estado `engineStatus` das mensagens e conectividade com o provedor configurado.
- Webhook em retry: conferir o status da entrega, o motivo resumido do worker e se o destino HTTPS resolve para rede pública.

## Limite atual da integração Hostinger/Dokploy

A consulta automatizada ao projeto Docker do VPS identificado como `srv1.nexorasuite.com` retornou:

`[VPS:2044] Currently installed operating system does not support Docker Manager.`

Esse retorno impede confirmar o estado dos serviços pelo endpoint da Hostinger; não é evidência de que o Compose esteja falhando. A confirmação final exige acesso funcional ao painel/API do Dokploy ou execução direta no host.

## Isolamento e rollback

- Nunca reutilizar volumes de outro ambiente.
- Nunca trocar secrets de criptografia sem plano de re-encriptação.
- Fazer backup do PostgreSQL antes de migrations.
- Em falha de deploy, retornar à imagem/commit anterior mantendo volumes intactos e coletar os logs antes de qualquer limpeza.
