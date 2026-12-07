<div align="center">

# Véxora Suite

** Plataforma SaaS modular, multiempresa e multissetor — 100% web.**

![CI](https://github.com/franceliopro/vexorasuite/actions/workflows/validate.yml/badge.svg)
![Tailwind](https://img.shields.io/badge/Tailwind-4.3.5-38bdf8)
![Multi-tenant](https://img.shields.io/badge/multi--tenant-sim-8b5cf6)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0.2-3178c6)

</div>

---

## 🧩 Módulos

> Núcleo multi-tenant com isolamento por empresa, perfis e permissões.

- **📥 Atendimento (Inbox)** — conversas, canais (WhatsApp/Instagram/e-mail), filas, departamentos e atendentes.
- **🤝 CRM** — pipeline em etapas (kanban), cartões, ordem e movimentação; visão mobile de uma etapa por vez.
- **🤖 Automação / Chatbot** — fluxos visuais, gatilhos e integrações.
- **🧠 Agentes de IA** — agentes configuráveis (perfil, acesso, modelos, voz, skills).
- **📈 Growth / Marketing** — campanhas, conteúdo e pesquisa.
- **🎨 Criação (Véxora Studio)** — briefing → agentes → prévia → aprovação → `.zip`.
- **🌐 Sites / HUB** — pedidos, preview, aprovação, versão e auditoria.
- **💸 Tráfego Pago** — campanhas Meta/Google/TikTok com hierarquia (Campanha → Conjunto/Grupo → Anúncio) e integração Zernio Ads.
- **💰 Financeiro** — Asaas/Stripe/InfinitePay, cobranças e conciliação.
- **🏫 Sistemas verticais** — Escola de Música, Escola com provas/notas, e outros reaproveitando CRM/agenda/financeiro.
- **⭐ Avaliações** — coleta de estrelas com auditoria da empresa e convite ao Google (compliant).

---

## 🏗️ Arquitetura

Monorepo (pnpm + Turborepo), **apenas web**:

```
apps/
  web/              # App web/PWA (Next.js) — superfície principal
  studio/           # Estúdio de criação independente (Next.js)
  api/              # Backend NestJS (módulos, Prisma, workers)
  telephony/        # Telefonia (fase futura)
packages/
  database/         # Schema/Prisma compartilhado
  shared-types/     # Tipos compartilhados
sites/              # Restante pendente de migração (alto-araguaia, institucional, _template); sites de clientes vivem no repo vexora-sites
infra/              # SearXNG, Speaches, etc.
```

- **Frontend:** Next.js + Tailwind **4.3.5** (temas claro/escuro/híbrido), PWA instalável.
- **Backend:** NestJS + Prisma + Postgres + Redis.
- **Entrega:** Docker Compose (Dokploy/Traefik).

---

## 📚 Documentação

- Estado atual e prioridades: `docs/implementation-status.md`
- Arquitetura do monorepo: `docs/architecture.md`
- ADR de telefonia (DeskVoice): `docs/adr/0001-deskvoice-telephony.md`
- Regras de contexto e permissões: `docs/platform-and-client-contexts.md`

---

## ✅ Status

- Núcleo multi-tenant, CRM, Inbox, Automação, Agentes de IA, Financeiro e Sites em evolução.
- **Nenhuma publicação, domínio ativo ou integração é afirmada sem evidência no ar.**

---

<div align="center">
<sub>Feito para a Véxora Suite · multiempresa · multissetor · multicanal · web.</sub>
</div>