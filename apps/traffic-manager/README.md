# Traffic Manager - Véxora Suite

Sistema completo de gestão de tráfego pago e automação Instagram para a Véxora Suite.

## 🚀 Funcionalidades

### 📊 Dashboard de Tráfego Unificado
- **Multi-plataforma**: Meta Ads, Google Ads, TikTok Ads, Instagram Ads
- **Métricas em tempo real**: Gasto, impressões, cliques, conversões, ROAS, CPA, CTR
- **Gráficos interativos**: Série temporal, funil de conversão, comparação entre plataformas
- **Análise de coorte**: Retenção de clientes e LTV
- **Modelos de atribuição**: Last-click, First-click, Linear, Time-decay, Data-driven

### 🎯 Gestão de Campanhas
- Criação e edição de campanhas em todas as plataformas
- Sincronização bidirecional com APIs oficiais
- Orçamentos diários/vitalícios com controle de gastos
- Segmentação avançada (interesses, comportamentos, audiências personalizadas)
- Status: Rascunho, Em Análise, Ativa, Pausada, Concluída, Rejeitada

### 🤖 Automação Instagram (Estilo InstaNinja)
- **Resposta automática de comentários**: Posts, Reels, Stories, Remixes, Lives
- **Envio de link no Direct**: Com botão, texto e imagem
- **DM automática**: No comentário ou interação
- **Automação em Lives**: Responde e entrega link no momento da compra
- **Boas-vindas automática**: Para novos seguidores
- **Respostas retroativas (24h)**: Único no mercado - recupera contatos sem resposta
- **Follow-to-Unlock**: Pede para seguir antes de entregar conteúdo
- **Mensagem de alta conversão**: Follow-up automático (1min a 6h) - aumenta 2x conversão
- **Autoatendimento no Direct**: FAQ inteligente + escala para humano
- **Direcionamento WhatsApp/Telegram**: Leva para canais de venda

### 📱 Gestão de Contatos & Leads
- CRM completo de contatos Instagram
- Tags, campos personalizados, segmentação
- Histórico de conversas unificado
- Opt-in DM/WhatsApp/Telegram
- Exportação para WhatsApp/CSV

### ⭐ Sistema de Avaliações & Google Reviews
- Solicitação automática de nota (1-5 estrelas) pós-atendimento
- **Filtro empresarial**: Empresa decide quais vão para o Google
- Apenas 5★ com comentário mínimo vão para Google Reviews
- Aprovação manual opcional antes de enviar
- Tracking completo: submetido, aprovado, publicado, rejeitado

### 🔗 Integrações
- **Meta Ads API**: Campanhas, insights, leads, webhooks
- **Google Ads API**: Campanhas, conversões, relatórios
- **TikTok Marketing API**: Campanhas, criativos, métricas
- **Instagram Graph API**: Comentários, DMs, Stories, Lives, Menções
- **Zernio**: WhatsApp/Instagram unificado (webhooks)
- **Webhooks personalizados**: Para integrações externas

## 🛠 Stack Tecnológica

- **Frontend**: Next.js 15 + React 19 + TypeScript
- **Backend**: NestJS + Prisma + PostgreSQL
- **Charts**: Recharts + Chart.js
- **State**: Zustand + React Query
- **Styling**: Tailwind CSS + CSS Variables (temas)
- **Monorepo**: Turborepo + pnpm

## 📦 Estrutura do Projeto

```
apps/traffic-manager/
├── src/
│   ├── app/                    # Next.js App Router pages
│   ├── components/
│   │   ├── layout/            # Sidebar, Header
│   │   ├── dashboard/         # DashboardOverview
│   │   ├── campaigns/         # CampaignsView
│   │   ├── automations/       # AutomationsView (builder visual)
│   │   ├── contacts/          # ContactsView
│   │   ├── analytics/         # AnalyticsView
│   │   └── settings/          # SettingsView
│   ├── lib/
│   │   └── api.ts             # API client
│   └── hooks/
│       └── useAuth.ts         # Auth integration
├── prisma/
│   └── schema.prisma          # Schema compartilhado
├── package.json
├── tsconfig.json
├── next.config.js
├── Dockerfile
└── .env.example
```

## 🚀 Como Rodar

### Desenvolvimento Local

```bash
# Na raiz do monorepo Véxora
cd apps/traffic-manager

# Instalar dependências
pnpm install

# Gerar Prisma Client
pnpm db:generate

# Rodar migrações
pnpm db:migrate

# Iniciar dev server
pnpm dev
```

Acesse: http://localhost:3001

### Produção (Docker)

```bash
# Build
docker build -t vexora/traffic-manager -f apps/traffic-manager/Dockerfile .

# Run
docker run -p 3001:3001 \
  -e NEXT_PUBLIC_API_URL=https://api.vexorasuite.com.br \
  -e DATABASE_URL=postgresql://... \
  vexora/traffic-manager
```

### Deploy no Dokploy

O app está configurado para deploy automático via Dokploy:

1. Conecte o repositório GitHub
2. Configure as variáveis de ambiente no Dokploy:
   - `NEXT_PUBLIC_API_URL`
   - `DATABASE_URL` (compartilhada com API principal)
   - `NEXT_PUBLIC_APP_URL`
3. O Dokploy detecta o `Dockerfile` e faz deploy automático
4. Configure domínio: `traffic.vexorasuite.com.br`

## 🔧 Variáveis de Ambiente

| Variável | Descrição | Obrigatória |
|----------|-----------|-------------|
| `NEXT_PUBLIC_API_URL` | URL da API NestJS | Sim |
| `NEXT_PUBLIC_APP_URL` | URL pública do Traffic Manager | Sim |
| `DATABASE_URL` | PostgreSQL connection string | Sim |

## 📚 API Endpoints

### Campanhas
- `GET /api/traffic/campaigns` - Listar com filtros
- `POST /api/traffic/campaigns` - Criar
- `GET /api/traffic/campaigns/:id` - Detalhes
- `PUT /api/traffic/campaigns/:id` - Atualizar
- `PUT /api/traffic/campaigns/:id/status` - Ativar/Pausar
- `POST /api/traffic/campaigns/:id/sync` - Sincronizar
- `DELETE /api/traffic/campaigns/:id` - Excluir
- `GET /api/traffic/campaigns/dashboard` - Stats do dashboard

### Insights/Analytics
- `GET /api/traffic/insights/timeseries` - Série temporal
- `GET /api/traffic/insights/platform-comparison` - Comparativo plataformas
- `GET /api/traffic/insights/funnel` - Funil de conversão
- `GET /api/traffic/insights/cohort` - Análise de coorte
- `GET /api/traffic/insights/attribution` - Modelos de atribuição
- `GET /api/traffic/insights/automations` - Performance automações

### Integrações
- `GET /api/traffic/integrations` - Listar
- `GET /api/traffic/integrations/:platform` - Obter config
- `PUT /api/traffic/integrations/:platform` - Criar/Atualizar
- `POST /api/traffic/integrations/:platform/test` - Testar conexão
- `DELETE /api/traffic/integrations/:platform` - Remover

### Automações Instagram
- `GET /api/instagram/automations` - Listar
- `POST /api/instagram/automations` - Criar
- `GET /api/instagram/automations/:id` - Detalhes
- `PUT /api/instagram/automations/:id` - Atualizar
- `PUT /api/instagram/automations/:id/status` - Alterar status
- `POST /api/instagram/automations/:id/duplicate` - Duplicar
- `DELETE /api/instagram/automations/:id` - Excluir
- `GET /api/instagram/automations/stats` - Estatísticas

### Webhooks
- `POST /api/traffic/webhooks/zernio` - Zernio (WhatsApp/Instagram)
- `GET/POST /api/traffic/webhooks/instagram` - Instagram Graph API
- `POST /api/traffic/webhooks/meta/ads` - Meta Ads
- `POST /api/traffic/webhooks/google/ads` - Google Ads
- `POST /api/traffic/webhooks/tiktok/ads` - TikTok Ads

## 🎨 Temas e Design

- **Design System**: Cores CSS Variables com suporte a light/dark mode
- **Componentes**: Botões, Cards, Tabelas, Modais, Dropdowns, Tooltips
- **Gráficos**: Paleta de cores consistente (Meta=Azul, Google=Multicolor, TikTok=Preto, Instagram=Rosa)
- **Animações**: Fade, Slide, Scale, Pulse, Shimmer
- **Responsivo**: Mobile-first, breakpoints 640/768/1024/1280

## 🔐 Segurança

- Autenticação JWT compartilhada com Véxora Suite
- Criptografia AES-256-GCM para tokens de API
- Rate limiting por tenant
- Validação de assinatura HMAC nos webhooks
- CORS configurado para domínios Véxora

## 📈 Roadmap

- [ ] Criativos dinâmicos (DCO)
- [ ] Regras de otimização automática (ROAS target, CPA max)
- [ ] Relatórios agendados por email/WhatsApp
- [ ] Integração com CRM externos (HubSpot, Pipedrive)
- [ ] IA para sugestão de criativos e segmentação
- [ ] Multi-account Google Ads (MCC)
- [ ] API pública para parceiros

## 📄 Licença

Proprietário - Véxora Suite