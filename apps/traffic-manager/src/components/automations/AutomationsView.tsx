'use client';

import { useState, useEffect } from 'react';
import {
  Plus,
  Search,
  Filter,
  Bot,
  MessageSquare,
  Send,
  Users,
  Zap,
  Play,
  Pause,
  Edit,
  Trash2,
  MoreVertical,
  Eye,
  Copy,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Clock,
  RefreshCw,
  Download,
  Settings,
  Layers,
  Target,
  Heart,
  Star,
  Share2,
  Link2,
  UserPlus,
  UserCheck,
  Clock as ClockIcon,
  Repeat,
  ArrowRight,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';

interface Automation {
  id: string;
  name: string;
  description?: string;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED' | 'ERROR';
  triggerType: string;
  triggerConfig: Record<string, any>;
  actions: AutomationAction[];
  isRetroactive: boolean;
  retroactiveHours: number;
  followToUnlock: boolean;
  maxActionsPerHour: number;
  cooldownMinutes: number;
  workingHours?: Record<string, any>;
  stats: {
    totalTriggered: number;
    totalExecuted: number;
    totalFailed: number;
    lastExecutedAt?: string;
  };
  createdAt: string;
  updatedAt: string;
}

interface AutomationAction {
  type: string;
  config: Record<string, any>;
  delay: number; // seconds
  order: number;
}

const actionLabels: Record<string, string> = {
  REPLY_COMMENT: 'Responder Comentário',
  SEND_DM: 'Enviar DM Simples',
  SEND_DM_WITH_BUTTON: 'Enviar DM com Botão',
  SEND_DM_WITH_MEDIA: 'Enviar DM com Mídia',
  FOLLOW_USER: 'Seguir Usuário',
  UNFOLLOW_USER: 'Deixar de Seguir',
  LIKE_COMMENT: 'Curtir Comentário',
  HIDE_COMMENT: 'Ocultar Comentário',
  DELETE_COMMENT: 'Excluir Comentário',
  SEND_WHATSAPP_LINK: 'Enviar Link WhatsApp',
  SEND_TELEGRAM_LINK: 'Enviar Link Telegram',
  ASSIGN_AGENT: 'Atribuir Atendente',
  SEND_FOLLOW_UP: 'Follow-up Automático',
  REQUEST_RATING: 'Solicitar Avaliação',
  AUTO_REPLY_FAQ: 'Auto-resposta FAQ',
};

const mockAutomations: Automation[] = [
  {
    id: '1',
    name: 'Auto-resposta Comentários Reels - Produto X',
    description: 'Responde automaticamente comentários nos Reels do produto principal com link de compra no DM',
    status: 'ACTIVE',
    triggerType: 'COMMENT_REEL',
    triggerConfig: {
      postIds: ['reel_123', 'reel_456'],
      keywords: ['preço', 'valor', 'comprar', 'link', 'site', 'onde'],
      excludeKeywords: ['spam', 'fake', 'golpe'],
      requireFollow: true,
    },
    actions: [
      { type: 'REPLY_COMMENT', config: { text: 'Oi! 👋 Obrigado pelo interesse! Enviando o link no seu direct...' }, delay: 0, order: 1 },
      { type: 'SEND_DM_WITH_BUTTON', config: { text: 'Aqui está o link para comprar! 🛍️', buttonText: 'Comprar Agora', buttonUrl: 'https://lojaproduto.com/produto-x', imageUrl: 'https://cdn.exemplo.com/produto-x.jpg' }, delay: 2, order: 2 },
      { type: 'SEND_FOLLOW_UP', config: { text: 'Ainda com dúvidas? Responda este direct que te ajudo! 😊', delayHours: 2 }, delay: 7200, order: 3 },
    ],
    isRetroactive: true,
    retroactiveHours: 24,
    followToUnlock: true,
    maxActionsPerHour: 100,
    cooldownMinutes: 1,
    workingHours: { enabled: true, timezone: 'America/Sao_Paulo', schedule: [{ day: 1, start: '08:00', end: '22:00' }] },
    stats: { totalTriggered: 1247, totalExecuted: 1198, totalFailed: 49, lastExecutedAt: '2024-12-04T14:32:00Z' },
    createdAt: '2024-11-15T10:00:00Z',
    updatedAt: '2024-12-04T14:32:00Z',
  },
  {
    id: '2',
    name: 'Boas-vindas Novos Seguidores + Cupom',
    description: 'Envia mensagem de boas-vindas com cupom de 10% para novos seguidores',
    status: 'ACTIVE',
    triggerType: 'NEW_FOLLOWER',
    triggerConfig: {},
    actions: [
      { type: 'SEND_DM', config: { text: 'Seja bem-vindo! 🎉 Use o cupom BEMVINDO10 e ganhe 10% OFF na primeira compra!' }, delay: 0, order: 1 },
      { type: 'FOLLOW_USER', config: {}, delay: 1, order: 2 },
    ],
    isRetroactive: false,
    retroactiveHours: 0,
    followToUnlock: false,
    maxActionsPerHour: 50,
    cooldownMinutes: 5,
    workingHours: { enabled: true, timezone: 'America/Sao_Paulo', schedule: [{ day: 1, start: '09:00', end: '18:00' }] },
    stats: { totalTriggered: 342, totalExecuted: 338, totalFailed: 4, lastExecutedAt: '2024-12-04T13:15:00Z' },
    createdAt: '2024-11-20T14:00:00Z',
    updatedAt: '2024-12-04T13:15:00Z',
  },
  {
    id: '3',
    name: 'Automação Live - Black Friday',
    description: 'Responde comentários durante a live e envia link de oferta exclusiva no DM',
    status: 'PAUSED',
    triggerType: 'COMMENT_LIVE',
    triggerConfig: {
      liveVideoId: 'live_789',
      keywords: ['quero', 'comprar', 'link', 'oferta', 'promoção'],
    },
    actions: [
      { type: 'REPLY_COMMENT', config: { text: '🔥 Oferta exclusiva da live! Enviando no seu direct...' }, delay: 0, order: 1 },
      { type: 'SEND_DM_WITH_MEDIA', config: { text: 'Aqui seu link exclusivo da live! ⚡', mediaUrl: 'https://cdn.exemplo.com/live-oferta.jpg', buttonText: 'Garantir Oferta', buttonUrl: 'https://loja.com/live-blackfriday' }, delay: 1, order: 2 },
    ],
    isRetroactive: true,
    retroactiveHours: 2,
    followToUnlock: false,
    maxActionsPerHour: 200,
    cooldownMinutes: 0,
    workingHours: { enabled: false },
    stats: { totalTriggered: 567, totalExecuted: 534, totalFailed: 33, lastExecutedAt: '2024-11-29T20:45:00Z' },
    createdAt: '2024-11-25T16:00:00Z',
    updatedAt: '2024-11-29T20:45:00Z',
  },
  {
    id: '4',
    name: 'Autoatendimento FAQ no Direct',
    description: 'Responde dúvidas frequentes automaticamente e encaminha para humano se necessário',
    status: 'ACTIVE',
    triggerType: 'DM_RECEIVED',
    triggerConfig: {
      keywords: {
        'horário': 'Nosso horário: Seg-Sex 9h-18h, Sáb 9h-13h 🕐',
        'entrega': 'Entregamos para todo Brasil! Frete grátis acima de R$ 199 📦',
        'troca': 'Trocas em até 30 dias, sem custo! Basta responder este direct 🔄',
        'pagamento': 'Aceitamos PIX, cartão (até 12x) e boleto 💳',
      },
      fallbackAction: 'ASSIGN_AGENT',
    },
    actions: [
      { type: 'AUTO_REPLY_FAQ', config: {}, delay: 0, order: 1 },
    ],
    isRetroactive: false,
    retroactiveHours: 0,
    followToUnlock: false,
    maxActionsPerHour: 200,
    cooldownMinutes: 0,
    workingHours: { enabled: true, timezone: 'America/Sao_Paulo', schedule: [{ day: 1, start: '00:00', end: '23:59' }] },
    stats: { totalTriggered: 892, totalExecuted: 856, totalFailed: 36, lastExecutedAt: '2024-12-04T14:28:00Z' },
    createdAt: '2024-11-10T11:00:00Z',
    updatedAt: '2024-12-04T14:28:00Z',
  },
  {
    id: '5',
    name: 'Follow-to-Unlock - Ebook Grátis',
    description: 'Entrega ebook gratuito após usuário seguir o perfil',
    status: 'DRAFT',
    triggerType: 'COMMENT_POST',
    triggerConfig: {
      postIds: ['post_ebook_123'],
      keywords: ['quero', 'ebook', 'grátis', 'gratis', 'baixar', 'download'],
    },
    actions: [
      { type: 'REPLY_COMMENT', config: { text: 'Quase lá! 👋 Para receber o ebook grátis, só precisa seguir nosso perfil. Já enviamos no direct!' }, delay: 0, order: 1 },
      { type: 'SEND_DM_WITH_MEDIA', config: { text: 'Aqui está seu ebook! 📚', mediaUrl: 'https://cdn.exemplo.com/ebook-marketing.pdf' }, delay: 2, order: 2 },
      { type: 'FOLLOW_USER', config: {}, delay: 1, order: 3 },
    ],
    isRetroactive: false,
    retroactiveHours: 0,
    followToUnlock: true,
    maxActionsPerHour: 30,
    cooldownMinutes: 10,
    workingHours: { enabled: false },
    stats: { totalTriggered: 0, totalExecuted: 0, totalFailed: 0 },
    createdAt: '2024-12-01T09:00:00Z',
    updatedAt: '2024-12-01T09:00:00Z',
  },
];

const triggerTypes = [
  { value: 'COMMENT_POST', label: 'Comentário em Post', icon: MessageSquare },
  { value: 'COMMENT_REEL', label: 'Comentário em Reels', icon: Video },
  { value: 'COMMENT_STORY', label: 'Resposta no Story', icon: Image },
  { value: 'COMMENT_REMIX', label: 'Comentário em Remix', icon: Music },
  { value: 'COMMENT_LIVE', label: 'Comentário na Live', icon: Radio },
  { value: 'NEW_FOLLOWER', label: 'Novo Seguidor', icon: UserPlus },
  { value: 'DM_RECEIVED', label: 'DM Recebida', icon: Send },
  { value: 'MENTION', label: 'Menção (@)', icon: AtSign },
  { value: 'STORY_REPLY', label: 'Resposta no Story', icon: Reply },
  { value: 'REACTION', label: 'Reação (coração, fogo, etc)', icon: Heart },
];

import { Video, Image, Music, Radio, AtSign, Reply, X } from 'lucide-react';

const actionTypes = [
  { value: 'REPLY_COMMENT', label: 'Responder Comentário', icon: MessageSquare },
  { value: 'SEND_DM', label: 'Enviar DM Simples', icon: Send },
  { value: 'SEND_DM_WITH_BUTTON', label: 'Enviar DM com Botão', icon: Link2 },
  { value: 'SEND_DM_WITH_MEDIA', label: 'Enviar DM com Imagem/Vídeo', icon: Image },
  { value: 'FOLLOW_USER', label: 'Seguir Usuário', icon: UserPlus },
  { value: 'UNFOLLOW_USER', label: 'Deixar de Seguir', icon: UserCheck },
  { value: 'LIKE_COMMENT', label: 'Curtir Comentário', icon: Heart },
  { value: 'HIDE_COMMENT', label: 'Ocultar Comentário', icon: Eye },
  { value: 'DELETE_COMMENT', label: 'Excluir Comentário', icon: Trash2 },
  { value: 'SEND_WHATSAPP_LINK', label: 'Enviar Link WhatsApp', icon: Share2 },
  { value: 'SEND_TELEGRAM_LINK', label: 'Enviar Link Telegram', icon: Send },
  { value: 'ASSIGN_AGENT', label: 'Atribuir para Atendente', icon: Users },
  { value: 'SEND_FOLLOW_UP', label: 'Follow-up Automático', icon: Repeat },
  { value: 'REQUEST_RATING', label: 'Solicitar Avaliação (1-5★)', icon: Star },
  { value: 'AUTO_REPLY_FAQ', label: 'Auto-resposta FAQ', icon: Bot },
];

export function AutomationsView({ tenantId }: { tenantId?: string }) {
  const [automations, setAutomations] = useState<Automation[]>(mockAutomations);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [triggerFilter, setTriggerFilter] = useState<string>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingAutomation, setEditingAutomation] = useState<Automation | null>(null);
  const [activeTab, setActiveTab] = useState<'list' | 'builder'>('list');
  const [builderStep, setBuilderStep] = useState<1 | 2 | 3>(1);
  const [newAutomation, setNewAutomation] = useState<Partial<Automation>>({
    name: '',
    description: '',
    triggerType: 'COMMENT_REEL',
    triggerConfig: {},
    actions: [],
    isRetroactive: false,
    retroactiveHours: 24,
    followToUnlock: false,
    maxActionsPerHour: 100,
    cooldownMinutes: 1,
    workingHours: { enabled: false },
  });

  const filteredAutomations = automations.filter(a => {
    if (searchQuery && !a.name.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    if (triggerFilter !== 'all' && a.triggerType !== triggerFilter) return false;
    return true;
  });

  const statusConfig = {
    ACTIVE: { label: 'Ativa', class: 'badge-success', icon: Play },
    PAUSED: { label: 'Pausada', class: 'badge-warning', icon: Pause },
    DRAFT: { label: 'Rascunho', class: 'badge-gray', icon: Edit },
    ARCHIVED: { label: 'Arquivada', class: 'badge-purple', icon: Archive },
    ERROR: { label: 'Erro', class: 'badge-danger', icon: AlertTriangle },
  };

  const triggerLabels: Record<string, string> = {
    COMMENT_POST: 'Comentário em Post',
    COMMENT_REEL: 'Comentário em Reels',
    COMMENT_STORY: 'Resposta no Story',
    COMMENT_REMIX: 'Comentário em Remix',
    COMMENT_LIVE: 'Comentário na Live',
    NEW_FOLLOWER: 'Novo Seguidor',
    DM_RECEIVED: 'DM Recebida',
    MENTION: 'Menção (@)',
    STORY_REPLY: 'Resposta no Story',
    REACTION: 'Reação',
  };

  const actionLabels: Record<string, string> = {
    REPLY_COMMENT: 'Responder Comentário',
    SEND_DM: 'Enviar DM Simples',
    SEND_DM_WITH_BUTTON: 'Enviar DM com Botão',
    SEND_DM_WITH_MEDIA: 'Enviar DM com Mídia',
    FOLLOW_USER: 'Seguir Usuário',
    UNFOLLOW_USER: 'Deixar de Seguir',
    LIKE_COMMENT: 'Curtir Comentário',
    HIDE_COMMENT: 'Ocultar Comentário',
    DELETE_COMMENT: 'Excluir Comentário',
    SEND_WHATSAPP_LINK: 'Enviar Link WhatsApp',
    SEND_TELEGRAM_LINK: 'Enviar Link Telegram',
    ASSIGN_AGENT: 'Atribuir Atendente',
    SEND_FOLLOW_UP: 'Follow-up Automático',
    REQUEST_RATING: 'Solicitar Avaliação',
    AUTO_REPLY_FAQ: 'Auto-resposta FAQ',
  };

  const handleStatusChange = (automation: Automation, newStatus: Automation['status']) => {
    setAutomations(prev => prev.map(a => a.id === automation.id ? { ...a, status: newStatus, updatedAt: new Date().toISOString() } : a));
  };

  const handleDuplicate = (automation: Automation) => {
    const copy = { ...automation, id: Date.now().toString(), name: `${automation.name} (Cópia)`, status: 'DRAFT' as const, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    setAutomations(prev => [copy, ...prev]);
  };

  const handleDelete = (id: string) => {
    if (confirm('Tem certeza que deseja excluir esta automação?')) {
      setAutomations(prev => prev.filter(a => a.id !== id));
    }
  };

  const formatNumber = (n: number) => new Intl.NumberFormat('pt-BR').format(n);

  if (activeTab === 'builder') {
    return (
      <AutomationBuilder
        step={builderStep}
        setStep={setBuilderStep}
        automation={newAutomation}
        setAutomation={setNewAutomation}
        onCancel={() => { setActiveTab('list'); setBuilderStep(1); setNewAutomation({ name: '', description: '', triggerType: 'COMMENT_REEL', triggerConfig: {}, actions: [], isRetroactive: false, retroactiveHours: 24, followToUnlock: false, maxActionsPerHour: 100, cooldownMinutes: 1, workingHours: { enabled: false } }); }}
        onSave={() => {
          const automation: Automation = {
            id: Date.now().toString(),
            name: newAutomation.name || 'Nova Automação',
            description: newAutomation.description,
            status: 'DRAFT',
            triggerType: newAutomation.triggerType || 'COMMENT_REEL',
            triggerConfig: newAutomation.triggerConfig || {},
            actions: newAutomation.actions || [],
            isRetroactive: newAutomation.isRetroactive || false,
            retroactiveHours: newAutomation.retroactiveHours || 24,
            followToUnlock: newAutomation.followToUnlock || false,
            maxActionsPerHour: newAutomation.maxActionsPerHour || 100,
            cooldownMinutes: newAutomation.cooldownMinutes || 1,
            workingHours: newAutomation.workingHours || { enabled: false },
            stats: { totalTriggered: 0, totalExecuted: 0, totalFailed: 0 },
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          setAutomations(prev => [automation, ...prev]);
          setActiveTab('list');
          setBuilderStep(1);
          setNewAutomation({ name: '', description: '', triggerType: 'COMMENT_REEL', triggerConfig: {}, actions: [], isRetroactive: false, retroactiveHours: 24, followToUnlock: false, maxActionsPerHour: 100, cooldownMinutes: 1, workingHours: { enabled: false } });
        }}
        triggerTypes={triggerTypes}
        actionTypes={actionTypes}
      />
    );
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Automações Instagram</h2>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Responda comentários, envie DMs, gerencie lives e converta seguidores em clientes 24/7
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button className="btn btn-outline btn-sm">
            <RefreshCw className="w-4 h-4" />
            Sincronizar
          </button>
          <button className="btn btn-outline btn-sm">
            <Download className="w-4 h-4" />
            Relatórios
          </button>
          <button className="btn btn-primary" onClick={() => { setActiveTab('builder'); setBuilderStep(1); }}>
            <Plus className="w-4 h-4" />
            Nova Automação
          </button>
        </div>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Automações Ativas', value: automations.filter(a => a.status === 'ACTIVE').length, icon: Bot, color: 'text-blue-600', bg: 'bg-blue-100 dark:bg-blue-900/30' },
          { label: 'Execuções (24h)', value: formatNumber(automations.reduce((sum, a) => sum + a.stats.totalExecuted, 0)), icon: Zap, color: 'text-yellow-600', bg: 'bg-yellow-100 dark:bg-yellow-900/30' },
          { label: 'Taxa de Sucesso', value: automations.reduce((sum, a) => sum + a.stats.totalExecuted, 0) > 0 ? ((automations.reduce((sum, a) => sum + a.stats.totalExecuted, 0) / automations.reduce((sum, a) => sum + a.stats.totalTriggered, 0)) * 100).toFixed(1) + '%' : '0%', icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-100 dark:bg-green-900/30' },
          { label: 'Leads Gerados', value: formatNumber(automations.reduce((sum, a) => sum + Math.floor(a.stats.totalExecuted * 0.15), 0)), icon: Users, color: 'text-purple-600', bg: 'bg-purple-100 dark:bg-purple-900/30' },
        ].map((stat, i) => (
          <div key={i} className="card p-4 card-hover-lift">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">{stat.label}</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{stat.value}</p>
              </div>
              <div className={`p-3 rounded-xl ${stat.bg}`}>
                <stat.icon className="w-5 h-5" style={{ color: stat.color.replace('text-', '') }} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar automação por nome..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input pl-10"
            />
          </div>
          <div className="flex items-center gap-2">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input w-auto">
              <option value="all">Todos Status</option>
              <option value="ACTIVE">Ativas</option>
              <option value="PAUSED">Pausadas</option>
              <option value="DRAFT">Rascunho</option>
              <option value="ARCHIVED">Arquivadas</option>
              <option value="ERROR">Com Erro</option>
            </select>
            <select value={triggerFilter} onChange={(e) => setTriggerFilter(e.target.value)} className="input w-auto">
              <option value="all">Todos Gatilhos</option>
              {triggerTypes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Automations List */}
      <div className="card overflow-hidden">
        {filteredAutomations.length === 0 ? (
          <div className="p-12 text-center">
            <Bot className="w-16 h-16 text-gray-300 dark:text-gray-600 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">Nenhuma automação encontrada</h3>
            <p className="text-gray-500 dark:text-gray-400 mb-6">Crie sua primeira automação para começar a converter seguidores em clientes</p>
            <button className="btn btn-primary" onClick={() => { setActiveTab('builder'); setBuilderStep(1); }}>
              <Plus className="w-4 h-4" />
              Criar Automação
            </button>
          </div>
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-gray-800">
            {filteredAutomations.map((automation) => {
              const status = statusConfig[automation.status];
              const StatusIcon = status.icon;
              const trigger = triggerTypes.find(t => t.value === automation.triggerType);
              const TriggerIcon = trigger?.icon;

              return (
                <div key={automation.id} className="p-6 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div className="flex items-start gap-4 flex-1 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-pink-500 to-purple-600 flex items-center justify-center flex-shrink-0">
                        <Bot className="w-6 h-6 text-white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3 flex-wrap">
                          <h3 className="font-semibold text-gray-900 dark:text-white truncate">{automation.name}</h3>
                          <span className={`badge ${status.class} flex items-center gap-1`}>
                            <StatusIcon className="w-3 h-3" />
                            {status.label}
                          </span>
                          <span className="badge badge-purple flex items-center gap-1">
                            {TriggerIcon ? <TriggerIcon className="w-3 h-3" /> : null}
                            {trigger?.label || automation.triggerType}
                          </span>
                          {automation.followToUnlock && (
                            <span className="badge badge-pink flex items-center gap-1">
                              <UserCheck className="w-3 h-3" />
                              Follow-to-Unlock
                            </span>
                          )}
                          {automation.isRetroactive && (
                            <span className="badge badge-orange flex items-center gap-1">
                              <ClockIcon className="w-3 h-3" />
                              Retroativo {automation.retroactiveHours}h
                            </span>
                          )}
                        </div>
                        {automation.description && (
                          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 line-clamp-1">{automation.description}</p>
                        )}
                        <div className="flex flex-wrap gap-4 mt-3 text-sm text-gray-500">
                          <span className="flex items-center gap-1">
                            <Zap className="w-3.5 h-3.5" />
                            {formatNumber(automation.stats.totalExecuted)} executadas
                          </span>
                          <span className="flex items-center gap-1">
                            <CheckCircle className="w-3.5 h-3.5 text-green-500" />
                            {automation.stats.totalTriggered > 0 ? ((automation.stats.totalExecuted / automation.stats.totalTriggered) * 100).toFixed(1) : 0}% sucesso
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            Última: {automation.stats.lastExecutedAt ? new Date(automation.stats.lastExecutedAt).toLocaleString('pt-BR') : 'Nunca'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditingAutomation(automation)} aria-label="Ver detalhes">
                        <Eye className="w-4 h-4" />
                      </button>
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => handleDuplicate(automation)} aria-label="Duplicar">
                        <Copy className="w-4 h-4" />
                      </button>
                      <div className="relative">
                        <button className="btn btn-ghost btn-icon btn-sm" aria-label="Mais opções">
                          <MoreVertical className="w-4 h-4" />
                        </button>
                        <div className="dropdown">
                          <button className="dropdown-item flex items-center gap-2" onClick={() => handleStatusChange(automation, automation.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')}>
                            {automation.status === 'ACTIVE' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                            {automation.status === 'ACTIVE' ? 'Pausar' : 'Ativar'}
                          </button>
                          <button className="dropdown-item flex items-center gap-2" onClick={() => setEditingAutomation(automation)}>
                            <Edit className="w-4 h-4" />
                            Editar
                          </button>
                          <button className="dropdown-item flex items-center gap-2" onClick={() => handleDuplicate(automation)}>
                            <Copy className="w-4 h-4" />
                            Duplicar
                          </button>
                          <div className="dropdown-divider" />
                          <button className="dropdown-item flex items-center gap-2" onClick={() => {}}>
                            <Settings className="w-4 h-4" />
                            Configurações Avançadas
                          </button>
                          <button className="dropdown-item flex items-center gap-2 danger" onClick={() => handleDelete(automation.id)}>
                            <Trash2 className="w-4 h-4" />
                            Excluir
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Actions Preview */}
                  <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-800">
                    <div className="flex items-center gap-2 text-xs text-gray-500 mb-2">
                      <span className="font-medium text-gray-700 dark:text-gray-300">Fluxo:</span>
                      {automation.actions.map((action, i) => (
                        <span key={i} className="flex items-center gap-1 px-2 py-0.5 bg-gray-100 dark:bg-gray-800 rounded">
                          {action.order}. {actionLabels[action.type] || action.type}
                          {i < automation.actions.length - 1 && <ChevronRight className="w-3 h-3" />}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

import { Archive } from 'lucide-react';

// Automation Builder Component
function AutomationBuilder({
  step,
  setStep,
  automation,
  setAutomation,
  onCancel,
  onSave,
  triggerTypes,
  actionTypes,
}: any) {
  const [selectedTrigger, setSelectedTrigger] = useState(automation.triggerType);
  const [actions, setActions] = useState<AutomationAction[]>(automation.actions || []);

  const handleNext = () => {
    if (step === 1 && !automation.name) {
      alert('Digite um nome para a automação');
      return;
    }
    if (step === 2 && actions.length === 0) {
      alert('Adicione pelo menos uma ação');
      return;
    }
    setStep(step + 1);
  };

  const handleBack = () => setStep(step - 1);

  const addAction = (type: string) => {
    const config: Record<string, any> = {};
    if (type === 'REPLY_COMMENT') config.text = 'Obrigado pelo comentário! 👋';
    if (type === 'SEND_DM') config.text = 'Oi! Aqui está o que você pediu 😊';
    if (type === 'SEND_DM_WITH_BUTTON') { config.text = 'Clique no botão abaixo!'; config.buttonText = 'Comprar'; config.buttonUrl = 'https://seusite.com'; }
    if (type === 'SEND_DM_WITH_MEDIA') { config.text = 'Veja isso!'; config.mediaUrl = ''; }
    if (type === 'SEND_FOLLOW_UP') { config.text = 'Ainda com dúvidas?'; config.delayHours = 2; }
    if (type === 'REQUEST_RATING') { config.text = 'Como foi seu atendimento? ⭐'; }

    const newAction: AutomationAction = {
      type,
      config,
      delay: type === 'SEND_FOLLOW_UP' ? 7200 : 2,
      order: actions.length + 1,
    };
    setActions([...actions, newAction]);
    setAutomation((prev: any) => ({ ...prev, actions: [...actions, newAction] }));
  };

  const removeAction = (index: number) => {
    const newActions = actions.filter((_, i) => i !== index).map((a, i) => ({ ...a, order: i + 1 }));
    setActions(newActions);
    setAutomation((prev: any) => ({ ...prev, actions: newActions }));
  };

  const updateActionConfig = (index: number, config: Record<string, any>) => {
    const newActions = [...actions];
    newActions[index] = { ...(newActions[index] as any), config } as any;
    setActions(newActions);
    setAutomation((prev: any) => ({ ...prev, actions: newActions }));
  };

  if (step === 1) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="overlay" onClick={onCancel} />
        <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto animate-scaleIn">
          <div className="p-6 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between sticky top-0 bg-white dark:bg-gray-900 z-10">
            <div className="flex items-center gap-4">
              <button onClick={onCancel} className="btn btn-ghost btn-icon"><X className="w-5 h-5" /></button>
              <div>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white">Nova Automação</h3>
                <p className="text-sm text-gray-500">Passo 1 de 3: Configuração Básica</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge badge-primary">1</span>
              <span className="badge badge-gray">2</span>
              <span className="badge badge-gray">3</span>
            </div>
          </div>

          <form className="p-6 space-y-6" onSubmit={(e) => { e.preventDefault(); handleNext(); }}>
            <div>
              <label className="label">Nome da Automação *</label>
              <input type="text" className="input" placeholder="Ex: Auto-resposta Comentários Reels - Produto X" value={automation.name} onChange={(e) => setAutomation({...automation, name: e.target.value})} required />
            </div>

            <div>
              <label className="label">Descrição</label>
              <textarea className="input min-h-[80px]" placeholder="Descreva o que esta automação faz..." value={automation.description} onChange={(e) => setAutomation({...automation, description: e.target.value})} />
            </div>

            <div>
              <label className="label">Gatilho (Trigger) *</label>
              <p className="text-sm text-gray-500 mt-1 mb-3">O que vai iniciar esta automação?</p>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {triggerTypes.map((trigger: any) => {
                  const Icon = trigger.icon;
                  const isSelected = selectedTrigger === trigger.value;
                  return (
                    <button
                      key={trigger.value}
                      type="button"
                      onClick={() => { setSelectedTrigger(trigger.value); setAutomation((prev: any) => ({...prev, triggerType: trigger.value, triggerConfig: {} })); }}
                      className={`p-4 rounded-xl border-2 text-left transition-all ${isSelected ? 'border-pink-500 bg-pink-50 dark:bg-pink-900/20' : 'border-gray-200 dark:border-gray-700 hover:border-pink-300'}`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${isSelected ? 'bg-pink-500' : 'bg-gray-100 dark:bg-gray-800'}`}>
                          <Icon className={`w-5 h-5 ${isSelected ? 'text-white' : 'text-gray-600 dark:text-gray-400'}`} />
                        </div>
                        <span className="font-medium text-gray-900 dark:text-white">{trigger.label}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Trigger Config based on type */}
            <div className="space-y-4">
              {selectedTrigger === 'COMMENT_REEL' || selectedTrigger === 'COMMENT_POST' || selectedTrigger === 'COMMENT_LIVE' ? (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="label">IDs dos Posts/Reels/Lives (opcional)</label>
                      <input type="text" className="input" placeholder="post_123, reel_456 (separados por vírgula)" />
                      <p className="text-xs text-gray-500 mt-1">Deixe em branco para monitorar todos</p>
                    </div>
                    <div>
                      <label className="label">Palavras-chave para ativar</label>
                      <input type="text" className="input" placeholder="preço, comprar, link, valor, como faço" />
                    </div>
                  </div>
                  <div>
                    <label className="label flex items-center gap-2">
                      <input type="checkbox" className="w-4 h-4 rounded border-gray-300 text-pink-600 focus:ring-pink-500" />
                      Excluir comentários com estas palavras (spam, fake, golpe, etc)
                    </label>
                  </div>
                </>
              ) : selectedTrigger === 'DM_RECEIVED' ? (
                <div>
                  <label className="label">Configuração de Auto-resposta (FAQ)</label>
                  <p className="text-sm text-gray-500 mb-3">Defina palavras-chave e respostas automáticas</p>
                  <div className="space-y-2">
                    {[
                      { keyword: 'horário', response: 'Nosso horário: Seg-Sex 9h-18h, Sáb 9h-13h 🕐' },
                      { keyword: 'entrega', response: 'Entregamos para todo Brasil! Frete grátis acima de R$ 199 📦' },
                      { keyword: 'troca', response: 'Trocas em até 30 dias, sem custo! Basta responder este direct 🔄' },
                      { keyword: 'pagamento', response: 'Aceitamos PIX, cartão (até 12x) e boleto 💳' },
                    ].map((faq, i) => (
                      <div key={i} className="flex gap-2">
                        <input type="text" className="input w-1/3" placeholder="Palavra-chave" defaultValue={faq.keyword} />
                        <input type="text" className="input flex-1" placeholder="Resposta automática" defaultValue={faq.response} />
                      </div>
                    ))}
                  </div>
                </div>
              ) : selectedTrigger === 'NEW_FOLLOWER' ? (
                <div className="p-4 bg-green-50 dark:bg-green-900/20 rounded-xl border border-green-200 dark:border-green-800">
                  <p className="text-green-800 dark:text-green-200">Esta automação será disparada automaticamente para cada novo seguidor.</p>
                </div>
              ) : (
                <div className="p-4 bg-gray-50 dark:bg-gray-800 rounded-xl">
                  <p className="text-gray-600 dark:text-gray-400">Configurações específicas para {triggerTypes.find((t: any) => t.value === selectedTrigger)?.label} serão adicionadas aqui.</p>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-gray-200 dark:border-gray-800 flex justify-end gap-3">
              <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Próximo: Ações <ChevronRight className="w-4 h-4" /></button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (step === 2) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="overlay" onClick={onCancel} />
        <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto animate-scaleIn">
          <div className="p-6 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between sticky top-0 bg-white dark:bg-gray-900 z-10">
            <div className="flex items-center gap-4">
              <button onClick={handleBack} className="btn btn-ghost btn-icon"><ChevronDown className="w-5 h-5 rotate-180" /></button>
              <div>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white">Definir Ações</h3>
                <p className="text-sm text-gray-500">Passo 2 de 3: O que a automação vai fazer?</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge badge-success">1</span>
              <span className="badge badge-primary">2</span>
              <span className="badge badge-gray">3</span>
            </div>
          </div>

          <div className="p-6">
            {/* Available Actions */}
            <div className="mb-6">
              <h4 className="font-medium text-gray-900 dark:text-white mb-3">Adicionar Ação</h4>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {actionTypes.map((action: any) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.value}
                      type="button"
                      onClick={() => addAction(action.value)}
                      className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 hover:border-pink-300 hover:bg-pink-50 dark:hover:bg-pink-900/20 text-left transition-all"
                    >
                      <div className="flex items-center gap-2">
                        <div className="p-2 rounded-lg bg-pink-100 dark:bg-pink-900/30">
                          <Icon className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                        </div>
                        <span className="text-sm font-medium text-gray-900 dark:text-white">{action.label}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Configured Actions */}
            <div>
              <h4 className="font-medium text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                Ações Configuradas ({actions.length})
                {actions.length > 0 && <span className="badge badge-primary">{actions.reduce((sum, a) => sum + a.delay, 0)}s total</span>}
              </h4>

              {actions.length === 0 ? (
                <div className="text-center py-12 border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
                  <Bot className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
                  <p className="text-gray-500 dark:text-gray-400">Nenhuma ação configurada. Adicione ações acima.</p>
                </div>
              ) : (
                <div className="space-y-3 automation-flow">
                  {actions.map((action, index) => {
                    const ActionIcon = actionTypes.find((t: any) => t.value === action.type)?.icon;
                    return (
                      <div key={index} className="automation-step">
                        <div className="flex items-start gap-3 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-700">
                          <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-pink-100 dark:bg-pink-900/30 flex items-center justify-center">
                            <ActionIcon className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-gray-900 dark:text-white">{actionLabels[action.type] || action.type}</span>
                              <button onClick={() => removeAction(index)} className="btn btn-ghost btn-icon btn-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                            <p className="text-sm text-gray-500 mt-1">Delay: {action.delay}s | Ordem: {action.order}</p>

                            {/* Action Config */}
                            <div className="mt-3 space-y-2">
                              {action.type === 'REPLY_COMMENT' && (
                                <textarea className="input min-h-[60px]" placeholder="Texto da resposta..." value={action.config.text} onChange={(e) => updateActionConfig(index, {...action.config, text: e.target.value})} />
                              )}
                              {action.type === 'SEND_DM' && (
                                <textarea className="input min-h-[60px]" placeholder="Texto da DM..." value={action.config.text} onChange={(e) => updateActionConfig(index, {...action.config, text: e.target.value})} />
                              )}
                              {action.type === 'SEND_DM_WITH_BUTTON' && (
                                <div className="space-y-2">
                                  <textarea className="input min-h-[60px]" placeholder="Texto da DM..." value={action.config.text} onChange={(e) => updateActionConfig(index, {...action.config, text: e.target.value})} />
                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                    <input className="input" placeholder="Texto do botão" value={action.config.buttonText} onChange={(e) => updateActionConfig(index, {...action.config, buttonText: e.target.value})} />
                                    <input className="input" placeholder="URL do botão" value={action.config.buttonUrl} onChange={(e) => updateActionConfig(index, {...action.config, buttonUrl: e.target.value})} />
                                    <input className="input" placeholder="URL da imagem (opcional)" value={action.config.imageUrl} onChange={(e) => updateActionConfig(index, {...action.config, imageUrl: e.target.value})} />
                                  </div>
                                </div>
                              )}
                              {action.type === 'SEND_DM_WITH_MEDIA' && (
                                <div className="space-y-2">
                                  <textarea className="input min-h-[60px]" placeholder="Texto da DM..." value={action.config.text} onChange={(e) => updateActionConfig(index, {...action.config, text: e.target.value})} />
                                  <input className="input" placeholder="URL da imagem/vídeo" value={action.config.mediaUrl} onChange={(e) => updateActionConfig(index, {...action.config, mediaUrl: e.target.value})} />
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    <input className="input" placeholder="Texto do botão (opcional)" value={action.config.buttonText} onChange={(e) => updateActionConfig(index, {...action.config, buttonText: e.target.value})} />
                                    <input className="input" placeholder="URL do botão (opcional)" value={action.config.buttonUrl} onChange={(e) => updateActionConfig(index, {...action.config, buttonUrl: e.target.value})} />
                                  </div>
                                </div>
                              )}
                              {action.type === 'SEND_FOLLOW_UP' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  <textarea className="input min-h-[60px]" placeholder="Texto do follow-up..." value={action.config.text} onChange={(e) => updateActionConfig(index, {...action.config, text: e.target.value})} />
                                  <input type="number" className="input" placeholder="Delay em horas" value={action.config.delayHours} onChange={(e) => updateActionConfig(index, {...action.config, delayHours: parseInt(e.target.value)})} />
                                </div>
                              )}
                              {action.type === 'REQUEST_RATING' && (
                                <textarea className="input min-h-[60px]" placeholder="Texto solicitando avaliação..." value={action.config.text} onChange={(e) => updateActionConfig(index, {...action.config, text: e.target.value})} />
                              )}
                              {action.type === 'ASSIGN_AGENT' && (
                                <select className="input" value={action.config.agentId} onChange={(e) => updateActionConfig(index, {...action.config, agentId: e.target.value})}>
                                  <option value="">Selecionar atendente</option>
                                  <option value="agent_1">João Silva</option>
                                  <option value="agent_2">Maria Santos</option>
                                  <option value="team_1">Equipe Vendas</option>
                                  <option value="team_2">Equipe Suporte</option>
                                </select>
                              )}
                              {action.type === 'SEND_WHATSAPP_LINK' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  <textarea className="input min-h-[60px]" placeholder="Texto da mensagem..." value={action.config.text} onChange={(e) => updateActionConfig(index, {...action.config, text: e.target.value})} />
                                  <input className="input" placeholder="Número WhatsApp (5511999999999)" value={action.config.phone} onChange={(e) => updateActionConfig(index, {...action.config, phone: e.target.value})} />
                                  <input className="input" placeholder="Mensagem pré-preenchida" value={action.config.message} onChange={(e) => updateActionConfig(index, {...action.config, message: e.target.value})} />
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                        {index < actions.length - 1 && (
                          <div className="flex items-center justify-center text-gray-400 my-1">
                            <ArrowRight className="w-5 h-5" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="p-6 border-t border-gray-200 dark:border-gray-800 flex justify-between">
            <button type="button" className="btn btn-secondary" onClick={handleBack}><ChevronDown className="w-4 h-4 rotate-180" /> Voltar</button>
            <button type="button" className="btn btn-primary" onClick={handleNext} disabled={actions.length === 0}>Próximo: Configurações <ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      </div>
    );
  }

  if (step === 3) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="overlay" onClick={onCancel} />
        <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto animate-scaleIn">
          <div className="p-6 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between sticky top-0 bg-white dark:bg-gray-900 z-10">
            <div className="flex items-center gap-4">
              <button onClick={handleBack} className="btn btn-ghost btn-icon"><ChevronDown className="w-5 h-5 rotate-180" /></button>
              <div>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white">Configurações Avançadas</h3>
                <p className="text-sm text-gray-500">Passo 3 de 3: Ajuste fino</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge badge-success">1</span>
              <span className="badge badge-success">2</span>
              <span className="badge badge-primary">3</span>
            </div>
          </div>

          <form className="p-6 space-y-6" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
            <div className="space-y-4">
              <h4 className="font-medium text-gray-900 dark:text-white">Resposta Retroativa (Único no Mercado!)</h4>
              <p className="text-sm text-gray-500">Responda automaticamente comentários feitos nas últimas 24h e recupere contatos que ficaram sem resposta.</p>
              <label className="label flex items-center gap-3 cursor-pointer">
                <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" checked={automation.isRetroactive} onChange={(e) => setAutomation({...automation, isRetroactive: e.target.checked})} />
                <span>Ativar resposta retroativa</span>
              </label>
              {automation.isRetroactive && (
                <div className="ml-8 space-y-2">
                  <label className="label">Horas retroativas</label>
                  <input type="number" className="input w-auto" min="1" max="168" value={automation.retroactiveHours} onChange={(e) => setAutomation({...automation, retroactiveHours: parseInt(e.target.value)})} />
                </div>
              )}
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900 dark:text-white">Follow-to-Unlock (Pedir para Seguir)</h4>
              <p className="text-sm text-gray-500">Peça gentilmente que a pessoa siga seu perfil antes de receber o conteúdo — mais seguidores reais e engajados.</p>
              <label className="label flex items-center gap-3 cursor-pointer">
                <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" checked={automation.followToUnlock} onChange={(e) => setAutomation({...automation, followToUnlock: e.target.checked})} />
                <span>Ativar Follow-to-Unlock</span>
              </label>
              {automation.followToUnlock && (
                <div className="ml-8 space-y-2">
                  <label className="label">Mensagem de solicitação de follow</label>
                  <textarea className="input min-h-[60px]" placeholder="Siga nosso perfil para receber o conteúdo! 👋" />
                </div>
              )}
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900 dark:text-white">Mensagem de Alta Conversão (Follow-up)</h4>
              <p className="text-sm text-gray-500">Segunda mensagem automática que retoma o contato no momento certo e aumenta em até 2x as chances de conversão.</p>
              <label className="label flex items-center gap-3 cursor-pointer">
                <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" />
                <span>Enviar follow-up automático</span>
              </label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="label">Texto do follow-up</label>
                  <textarea className="input min-h-[60px]" placeholder="Ainda com dúvidas? Responda aqui que te ajudo! 😊" />
                </div>
                <div>
                  <label className="label">Intervalo (horas)</label>
                  <input type="number" className="input w-auto" min="1" max="6" value="2" />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900 dark:text-white">Limites de Taxa</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="label">Máx. ações por hora</label>
                  <input type="number" className="input w-auto" value={automation.maxActionsPerHour} onChange={(e) => setAutomation({...automation, maxActionsPerHour: parseInt(e.target.value)})} />
                </div>
                <div>
                  <label className="label">Cooldown entre ações (min)</label>
                  <input type="number" className="input w-auto" value={automation.cooldownMinutes} onChange={(e) => setAutomation({...automation, cooldownMinutes: parseInt(e.target.value)})} />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900 dark:text-white">Horário de Funcionamento</h4>
              <label className="label flex items-center gap-3 cursor-pointer">
                <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" checked={automation.workingHours?.enabled} />
                <span>Ativar horário comercial</span>
              </label>
              <div className="ml-8 space-y-2">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <select className="input"><option value="America/Sao_Paulo">America/Sao_Paulo</option><option value="UTC">UTC</option></select>
                  <input type="time" className="input" defaultValue="08:00" />
                  <input type="time" className="input" defaultValue="22:00" />
                </div>
                <p className="text-sm text-gray-500">Fuso horário | Início | Fim</p>
              </div>
            </div>

            <div className="pt-4 border-t border-gray-200 dark:border-gray-800 flex justify-end gap-3">
              <button type="button" className="btn btn-secondary" onClick={handleBack}><ChevronDown className="w-4 h-4 rotate-180" /> Voltar</button>
              <button type="submit" className="btn btn-primary btn-lg">
                <CheckCircle className="w-4 h-4" />
                Criar Automação
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return null;
}