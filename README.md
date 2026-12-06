<div align="center">

<img src="./apps/shell/src-tauri/icons/vexora-icon.svg" alt="Véxora Suite" width="110" />

# Véxora Suite

** Plataforma SaaS modular, multiempresa e multissetor — pronta para desktop, web e mobile.**

![CI](https://github.com/franceliopro/vexorasuite/actions/workflows/validate.yml/badge.svg)
![Desktop](https://github.com/franceliopro/vexorasuite/actions/workflows/tauri-shell.yml/badge.svg)
![Tailwind](https://img.shields.io/badge/Tailwind-4.3.5-38bdf8)
![Multi-tenant](https://img.shields.io/badge/multi--tenant-sim-8b5cf6)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0.2-3178c6)
![Platforms](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20Android%20%7C%20iOS-3b82f6)

</div>

---

## 📦 Downloads

Instaladores gerados automaticamente pelo CI e publicados no Release **[latest](https://github.com/franceliopro/vexorasuite/releases/tag/latest)** (seção **Releases** da página inicial do repositório).

| Plataforma | Formato | Download |
|---|---|---|
| 🪟 Windows | `.exe` (NSIS) | [Baixar](https://github.com/franceliopro/vexorasuite/releases/tag/latest) |
| 🍎 macOS | `.dmg` | [Baixar](https://github.com/franceliopro/vexorasuite/releases/tag/latest) |
| 🐧 Ubuntu / Debian / derivados | `.deb` | [Baixar](https://github.com/franceliopro/vexorasuite/releases/tag/latest) |
| 🎩 Fedora / RHEL | `.rpm` | [Baixar](https://github.com/franceliopro/vexorasuite/releases/tag/latest) |
| 🐧 ArchLinux / portátil | `.AppImage` | [Baixar](https://github.com/franceliopro/vexorasuite/releases/tag/latest) |
| 🤖 Android | `.apk` | [Baixar](https://github.com/franceliopro/vexorasuite/releases/tag/latest) |
| 🍏 iOS | `.ipa` (não assinado) | [Baixar](https://github.com/franceliopro/vexorasuite/releases/tag/latest) |

> 🔄 O Release `latest` é **rolling**: ao rodar o workflow, os instaladores são substituídos pela versão nova.
>
> 🛠️ Para gerar/publicar: **GitHub Actions → “Tauri v2 shell” → “Run workflow” (workflow_dispatch)**.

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

Monorepo (pnpm + Turborepo):

```
apps/
  web/              # App web/PWA (Next.js) — superfície principal
  traffic-manager/  # App independente de Tráfego Pago (Next.js)
  api/              # Backend NestJS (módulos, Prisma, workers)
  shell/            # Shell desktop/mobile (Tauri v2)
  telephony/        # Telefonia (fase futura)
packages/
  database/         # Schema/Prisma compartilhado
  shared-types/     # Tipos compartilhados
sites/              # Sites públicos (Astro/Next)
infra/              # SearXNG, Speaches, etc.
```

- **Frontend:** Next.js + Tailwind **4.3.5** (temas claro/escuro/híbrido).
- **Backend:** NestJS + Prisma + Postgres + Redis.
- **Desktop/Mobile:** Tauri v2 (Windows/macOS/Linux/Android/iOS).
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
- Instaladores multiplataforma via CI (Release `latest`).
- **Nenhuma publicação, domínio ativo ou integração é afirmada sem evidência no ar.**

---

<div align="center">
<sub>Feito para a Véxora Suite · multiempresa · multissetor · multicanal.</sub>
</div>