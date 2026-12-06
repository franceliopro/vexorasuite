# ADR 0001 — Avaliação do DeskVoice (telefonia + agentes de IA) para a Véxora

- **Status:** Proposto
- **Data:** 2026-12-06
- **Contexto:** Roadmap da Véxora inclui telefonia e RCS. Dois candidatos open source foram identificados: **DeskVoice** (MIT) e **AstraCalls** (AGPL-3.0). Este ADR avalia o **DeskVoice** (prioridade 1) e recomenda como adotá-lo.
- **Fonte:** `DeskLabs-OpenSource/DeskVoice` — README, ARCHITECTURE.md, package.json (consulta em 2026-12-06).

## 1. Resumo executivo
O DeskVoice é uma **central telefônica open source operada por agentes de IA**, self-hosted, em TypeScript/Node 22 + Next.js, com **Asterisk** na borda SIP e **Postgres**. Licença **MIT** (permissiva). Multi-organização (`withOrg`), segredos cifrados (AES-256-GCM), serviços internos isolados. **Recomendação:** adotar como **base do módulo de telefonia** da Véxora em fase de PoC, rodando como **serviço independente** (sidecar) e integrando por **webhooks/MCP/API**, sem acoplar ao monólito.

## 2. Arquitetura (resumo)
```
tronco SIP (operadora) → Asterisk (borda) → apps/voice (ARI + AudioSocket)
   → motor de voz (Gemini Live / OpenAI Realtime / pipeline STT+cérebro+TTS)
   → ferramentas (avisar humano, aprovação, transferir, webhook, WhatsApp)
   → Postgres (eventos + fila LISTEN/NOTIFY) → apps/routines (pós-chamada)
   → apps/panel (Next.js: painel + API) publicado pelo Caddy
```
- **Processos:** `apps/voice`, `apps/routines`, `apps/panel` + Asterisk + Postgres.
- **Pacotes:** `packages/core` (banco, migrations, `withOrg`, eventos, fila, cifra), `packages/voice-engine` (simulado/gemini-live/openai-realtime), `packages/tools` (ferramentas por pasta).
- **Extensões:** MCP servers (ferramentas), webhooks (`call.report`, idempotência), conectores (WhatsApp por QR via WAHA, ligação por WhatsApp via WaCalls).
- **Operação:** instalador Docker (Caddy como entrada única), atualização/backup/restauração pela tela.

## 3. Maturidade (o que está provado)
- **Provado em instalação real:** instalação/atualização/backup/restauração numa VPS; conversa por voz com **OpenAI Realtime** (contribuidor fez ligações reais); custo conferido com a fatura.
- **Provado em simulação:** fluxo completo da chamada, aprovação humana, transferência, tarefas pós-chamada, pipeline.
- **Aguardando prova real:** receber ligação por tronco de operadora, Gemini Live em ligação real, muitos recursos de tela/WhatsApp.
- **Comunidade:** ~194★ / 50 forks, versões desde 11/11/2026, projeto **jovem**, porém **ativo** e **documentação honesta** (separa “provado / experimental / plano”).
- **Requisitos:** VPS Ubuntu 22.04+ (Docker), domínio (opcional), tronco SIP, chave de IA (Gemini/OpenAI). Uso ~380 MiB RAM parado, ~2,7 GB disco (medido 0.3.0).

## 4. Segurança
- Segredos cifrados em repouso (AES-256-GCM).
- ARI/AudioSocket/Postgres **nunca** expostos (só rede interna); Caddy responde 404 na rota do agente de atualização.
- Isolamento por organização (`withOrg`) com teste de isolamento por tabela.
- Portas públicas: 80/443 (painel/API), 5060 (SIP), faixa RTP (UDP).

## 5. Fit na Véxora
- **Multi-tenant:** já é multi-organização — alinha ao modelo tenant-scoped.
- **Agentes de IA:** reaproveita o conceito de agentes/skills que estamos modelando no Studio.
- **Integração:** rodar como serviço independente (ex.: `apps/telephony` ou sidecar), provisionar por organização, integrar via **webhooks** (`call.report`) e **MCP**, e SSO com a Véxora.
- **Licença:** MIT — sem restrição para produto proprietário.

## 6. Riscos
- Projeto **jovem** e sem prova de ligação real por operadora em vários recursos.
- Complexidade operacional (Asterisk/SIP/RTP) e viés de **instalação single-VPS**; escala a validar.
- Dependência de provedores de voz (custo por minuto) e de conectores não oficiais (WhatsApp).

## 7. Decisão
- **Adotar o DeskVoice como base do módulo de telefonia** (fase PoC), como **serviço independente**, integrado por webhooks/MCP/API.
- **AstraCalls (AGPL-3.0)** fica para avaliação separada (WhatsApp voz/vídeo), com cautela jurídica.
- Próximos passos: PoC em VPS de teste, validar tronco SIP + OpenAI Realtime, mapear `call.report`/MCP para o tenant, e definir SSO.

## 8. Consequências
- Ganho rápido de telefonia+IA com licença livre.
- Necessidade de operar um serviço extra (Asterisk) e de validar maturidade antes de produção.
- ADR 0002 cobrirá a integração detalhada (contratos de webhook, provisionamento por tenant, SSO) e a avaliação do AstraCalls.

## 9. Questões em aberto
- Estratégia de multi-tenant (uma instância multi-org vs. instância por cliente).
- Fonte de verdade dos agentes (Véxora) e sincronização com o DeskVoice.
- SLAs de provedores de voz e custo por minuto.