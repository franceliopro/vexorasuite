'use client';

import { useState, useEffect } from 'react';
import { trafficApi } from '@/lib/api';
import {
  Plus,
  Search,
  Filter,
  Target,
  DollarSign,
  TrendingUp,
  Eye,
  Edit,
  Trash2,
  Play,
  Pause,
  MoreVertical,
  Minus,
  ChevronDown,
  RefreshCw,
  Download,
  ExternalLink,
  Instagram,
  Chrome,
  Music,
  ShoppingBag,
} from 'lucide-react';

interface Campaign {
  id: string;
  name: string;
  platform: 'META' | 'GOOGLE' | 'TIKTOK' | 'INSTAGRAM';
  status: 'ACTIVE' | 'PAUSED' | 'DRAFT' | 'PENDING_REVIEW' | 'REJECTED' | 'COMPLETED' | 'ERROR';
  objective: string;
  spend: number;
  budget: number;
  budgetType: 'DAILY' | 'LIFETIME';
  impressions: number;
  clicks: number;
  conversions: number;
  roas: number;
  cpa: number;
  ctr: number;
  startDate: string;
  endDate?: string;
  externalId?: string;
}

const mockCampaigns: Campaign[] = [
  {
    id: '1',
    name: 'Black Friday 2024 - Prospecting',
    platform: 'META',
    status: 'ACTIVE',
    objective: 'CONVERSIONS',
    spend: 4500,
    budget: 200,
    budgetType: 'DAILY',
    impressions: 125000,
    clicks: 2100,
    conversions: 67,
    roas: 4.2,
    cpa: 67.16,
    ctr: 1.68,
    startDate: '2024-11-01',
    endDate: '2024-11-30',
    externalId: '120330000123456789',
  },
  {
    id: '2',
    name: 'Google Search - Marca',
    platform: 'GOOGLE',
    status: 'ACTIVE',
    objective: 'CONVERSIONS',
    spend: 3200,
    budget: 150,
    budgetType: 'DAILY',
    impressions: 89000,
    clicks: 4680,
    conversions: 89,
    roas: 5.8,
    cpa: 35.96,
    ctr: 5.26,
    startDate: '2024-10-15',
    externalId: '1234567890',
  },
  {
    id: '3',
    name: 'TikTok Spark Ads - Produto X',
    platform: 'TIKTOK',
    status: 'ACTIVE',
    objective: 'TRAFFIC',
    spend: 2100,
    budget: 100,
    budgetType: 'DAILY',
    impressions: 189000,
    clicks: 2835,
    conversions: 34,
    roas: 3.1,
    cpa: 61.76,
    ctr: 1.5,
    startDate: '2024-11-10',
    endDate: '2024-12-10',
    externalId: '734567890123456789',
  },
  {
    id: '4',
    name: 'Instagram Reels - Retargeting',
    platform: 'INSTAGRAM',
    status: 'PAUSED',
    objective: 'CONVERSIONS',
    spend: 1800,
    budget: 80,
    budgetType: 'DAILY',
    impressions: 56000,
    clicks: 1120,
    conversions: 42,
    roas: 4.5,
    cpa: 42.86,
    ctr: 2.0,
    startDate: '2024-11-05',
    endDate: '2024-11-25',
    externalId: '987654321098765432',
  },
  {
    id: '5',
    name: 'Meta Advantage+ Shopping',
    platform: 'META',
    status: 'ACTIVE',
    objective: 'CATALOG_SALES',
    spend: 5600,
    budget: 250,
    budgetType: 'DAILY',
    impressions: 245000,
    clicks: 4900,
    conversions: 112,
    roas: 3.8,
    cpa: 50.00,
    ctr: 2.0,
    startDate: '2024-10-01',
    externalId: '111222333444555666',
  },
  {
    id: '6',
    name: 'YouTube Shorts - Awareness',
    platform: 'GOOGLE',
    status: 'DRAFT',
    objective: 'BRAND_AWARENESS',
    spend: 0,
    budget: 300,
    budgetType: 'DAILY',
    impressions: 0,
    clicks: 0,
    conversions: 0,
    roas: 0,
    cpa: 0,
    ctr: 0,
    startDate: '2024-12-01',
    endDate: '2024-12-31',
  },
];

const platformIcons = {
  META: Instagram,
  GOOGLE: Chrome,
  TIKTOK: Music,
  INSTAGRAM: Instagram,
};

const platformColors = {
  META: 'bg-blue-600',
  GOOGLE: 'bg-blue-500',
  TIKTOK: 'bg-gray-900',
  INSTAGRAM: 'bg-pink-600',
};

const platformLabels = {
  META: 'Meta',
  GOOGLE: 'Google',
  TIKTOK: 'TikTok',
  INSTAGRAM: 'Instagram',
};

const statusConfig = {
  ACTIVE: { label: 'Ativa', class: 'badge-success', icon: Play },
  PAUSED: { label: 'Pausada', class: 'badge-warning', icon: Pause },
  DRAFT: { label: 'Rascunho', class: 'badge-gray', icon: Edit },
  PENDING_REVIEW: { label: 'Em Análise', class: 'badge-primary', icon: Clock },
  REJECTED: { label: 'Rejeitada', class: 'badge-danger', icon: AlertCircle },
  COMPLETED: { label: 'Concluída', class: 'badge-purple', icon: CheckCircle },
  ERROR: { label: 'Erro', class: 'badge-danger', icon: AlertTriangle },
};

import { Clock, CheckCircle, AlertCircle, AlertTriangle, Send } from 'lucide-react';

export function CampaignsView({ tenantId }: { tenantId?: string }) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [filteredCampaigns, setFilteredCampaigns] = useState<Campaign[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [sortConfig, setSortConfig] = useState<{ key: keyof Campaign; direction: 'asc' | 'desc' }>({ key: 'spend', direction: 'desc' });
  const [isLoading, setIsLoading] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [creatives, setCreatives] = useState<any[]>([]);
  const [selectedCreatives, setSelectedCreatives] = useState<string[]>([]);
  useEffect(() => {
    trafficApi.creatives
      .list()
      .then((res: any) => setCreatives(Array.isArray(res) ? res : res?.items || []))
      .catch(() => {});
  }, []);
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null);

  type AdCreativeDraft = { id: string; name: string; format: 'IMAGE' | 'VIDEO' | 'CAROUSEL'; headline: string; text: string; mediaUrl: string };
  type AdSetDraft = { id: string; name: string; budget: number; bidStrategy: string; ageMin: number; ageMax: number; genders: string; locations: string; interests: string; keywords: string; ads: AdCreativeDraft[] };
  const HIERARCHY: Record<Campaign['platform'], { adSet: string; ad: string; stages: string[]; keywords: boolean }> = {
    META: { adSet: 'Conjunto de Anúncios', ad: 'Anúncio (Criativo)', stages: ['Campanha', 'Conjunto de Anúncios', 'Anúncio'], keywords: false },
    INSTAGRAM: { adSet: 'Conjunto de Anúncios', ad: 'Anúncio (Criativo)', stages: ['Campanha', 'Conjunto de Anúncios', 'Anúncio'], keywords: false },
    GOOGLE: { adSet: 'Grupo de Anúncios', ad: 'Anúncio', stages: ['Campanha', 'Grupo de Anúncios', 'Anúncio'], keywords: true },
    TIKTOK: { adSet: 'Grupo de Anúncios', ad: 'Anúncio', stages: ['Campanha', 'Grupo de Anúncios', 'Anúncio'], keywords: false },
  };
  const [platform, setPlatform] = useState<Campaign['platform']>(editingCampaign?.platform || 'META');
  const hier = HIERARCHY[platform] || HIERARCHY.META;
  const [adSets, setAdSets] = useState<AdSetDraft[]>([]);
  const uid = () => Math.random().toString(36).slice(2, 9);
  const addAdSet = () => setAdSets(prev => [...prev, { id: uid(), name: '', budget: 0, bidStrategy: 'LOWEST_COST', ageMin: 18, ageMax: 65, genders: 'all', locations: '', interests: '', keywords: '', ads: [] }]);
  const updateSet = (id: string, patch: Partial<AdSetDraft>) => setAdSets(prev => prev.map(s => s.id === id ? { ...s, ...patch } : s));
  const removeSet = (id: string) => setAdSets(prev => prev.filter(s => s.id !== id));
  const addAd = (setId: string) => setAdSets(prev => prev.map(s => s.id === setId ? { ...s, ads: [...s.ads, { id: uid(), name: '', format: 'IMAGE', headline: '', text: '', mediaUrl: '' }] } : s));
  const updateAd = (setId: string, adId: string, patch: Partial<AdCreativeDraft>) => setAdSets(prev => prev.map(s => s.id === setId ? { ...s, ads: s.ads.map(a => a.id === adId ? { ...a, ...patch } : a) } : s));
  const removeAd = (setId: string, adId: string) => setAdSets(prev => prev.map(s => s.id === setId ? { ...s, ads: s.ads.filter(a => a.id !== adId) } : s));

  const mapCampaign = (c: any): Campaign => {
    const latest = Array.isArray(c?.insights) && c.insights[0] ? c.insights[0] : {};
    const spend = Number(latest.spend ?? 0);
    const impressions = Number(latest.impressions ?? 0);
    const clicks = Number(latest.clicks ?? 0);
    const conversions = Number(latest.conversions ?? 0);
    const revenue = Number(latest.conversionValue ?? 0);
    return {
      id: String(c.id),
      name: String(c.name ?? ''),
      platform: (c.platform ?? 'META') as Campaign['platform'],
      status: (c.status ?? 'DRAFT') as Campaign['status'],
      objective: String(c.objective ?? ''),
      spend,
      budget: Number(c.budgetAmount ?? 0),
      budgetType: (c.budgetType ?? 'DAILY') as Campaign['budgetType'],
      impressions,
      clicks,
      conversions,
      roas: spend > 0 ? revenue / spend : 0,
      cpa: conversions > 0 ? spend / conversions : 0,
      ctr: impressions > 0 ? (clicks / impressions) * 100 : 0,
      startDate: c.startDate ? String(c.startDate).slice(0, 10) : '',
      endDate: c.endDate ? String(c.endDate).slice(0, 10) : undefined,
      externalId: c.externalId ?? undefined,
    };
  };

  const load = async () => {
    setIsLoading(true);
    try {
      const res: any = await trafficApi.campaigns.list({ page: 1, limit: 100 });
      const items = Array.isArray(res?.campaigns) ? res.campaigns : Array.isArray(res) ? res : [];
      setCampaigns(items.map(mapCampaign));
    } catch (error) {
      console.error('Falha ao carregar campanhas', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let result = [...campaigns];

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      result = result.filter(c =>
        c.name.toLowerCase().includes(query) ||
        c.externalId?.toLowerCase().includes(query)
      );
    }

    if (statusFilter !== 'all') {
      result = result.filter(c => c.status === statusFilter);
    }

    if (platformFilter !== 'all') {
      result = result.filter(c => c.platform === platformFilter);
    }

    result.sort((a, b) => {
      const aVal: any = a[sortConfig.key];
      const bVal: any = b[sortConfig.key];
      if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

    setFilteredCampaigns(result);
  }, [campaigns, searchQuery, statusFilter, platformFilter, sortConfig]);

  const handleSort = (key: keyof Campaign) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const handleStatusChange = async (campaign: Campaign, newStatus: Campaign['status']) => {
    try {
      if (newStatus === 'ACTIVE' || newStatus === 'PAUSED') {
        await trafficApi.campaigns.toggleStatus(campaign.id, newStatus);
      }
      await load();
    } catch (error) {
      console.error('Falha ao alterar status', error);
    }
  };

  const handleDelete = async (id: string) => {
    if (confirm('Tem certeza que deseja excluir esta campanha?')) {
      try {
        await trafficApi.campaigns.delete(id);
        await load();
      } catch (error) {
        console.error('Falha ao excluir campanha', error);
      }
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  const formatNumber = (value: number) => {
    return new Intl.NumberFormat('pt-BR').format(value);
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Campanhas de Tráfego</h2>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Gerencie campanhas no Meta Ads, Google Ads e TikTok Ads
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button className="btn btn-outline btn-sm">
            <RefreshCw className="w-4 h-4" />
            Sincronizar
          </button>
          <button className="btn btn-outline btn-sm">
            <Download className="w-4 h-4" />
            Exportar
          </button>
          <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
            <Plus className="w-4 h-4" />
            Nova Campanha
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="card p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por nome, ID externo..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input pl-10"
            />
          </div>
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input w-auto"
            >
              <option value="all">Todos os Status</option>
              <option value="ACTIVE">Ativas</option>
              <option value="PAUSED">Pausadas</option>
              <option value="DRAFT">Rascunho</option>
              <option value="PENDING_REVIEW">Em Análise</option>
              <option value="REJECTED">Rejeitadas</option>
              <option value="COMPLETED">Concluídas</option>
            </select>
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="input w-auto"
            >
              <option value="all">Todas Plataformas</option>
              <option value="META">Meta</option>
              <option value="GOOGLE">Google</option>
              <option value="TIKTOK">TikTok</option>
              <option value="INSTAGRAM">Instagram</option>
            </select>
            <button className="btn btn-outline btn-sm">
              <Filter className="w-4 h-4" />
              Filtros Avançados
            </button>
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Campanhas Ativas', value: campaigns.filter(c => c.status === 'ACTIVE').length, icon: Target, color: 'text-green-600' },
          { label: 'Gasto Total', value: formatCurrency(campaigns.reduce((sum, c) => sum + c.spend, 0)), icon: DollarSign, color: 'text-blue-600' },
          { label: 'Conversões Totais', value: formatNumber(campaigns.reduce((sum, c) => sum + c.conversions, 0)), icon: TrendingUp, color: 'text-purple-600' },
          { label: 'ROAS Médio', value: campaigns.length > 0 ? (campaigns.reduce((sum, c) => sum + c.roas, 0) / campaigns.filter(c => c.roas > 0).length).toFixed(2) + 'x' : '0x', icon: TrendingUp, color: 'text-orange-600' },
        ].map((stat, i) => (
          <div key={i} className="card p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">{stat.label}</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{stat.value}</p>
              </div>
              <div className={`p-3 rounded-xl bg-opacity-10 ${stat.color.replace('text-', 'bg-').replace('600', '100')}`}>
                <stat.icon className="w-5 h-5" style={{ color: stat.color.replace('text-', '') }} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Campaigns Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                {[
                  { key: 'name', label: 'Campanha' },
                  { key: 'platform', label: 'Plataforma' },
                  { key: 'objective', label: 'Objetivo' },
                  { key: 'status', label: 'Status' },
                  { key: 'spend', label: 'Gasto' },
                  { key: 'budget', label: 'Orçamento' },
                  { key: 'impressions', label: 'Impressões' },
                  { key: 'clicks', label: 'Cliques' },
                  { key: 'conversions', label: 'Conversões' },
                  { key: 'roas', label: 'ROAS' },
                  { key: 'cpa', label: 'CPA' },
                  { key: 'ctr', label: 'CTR' },
                  { key: 'actions', label: 'Ações', sortable: false },
                ].map((col) => (
                  <th
                    key={col.key}
                    className={col.sortable !== false ? 'cursor-pointer hover:bg-gray-200 dark:hover:bg-gray-700' : ''}
                    onClick={() => col.sortable !== false && handleSort(col.key as keyof Campaign)}
                  >
                    <div className="flex items-center gap-1">
                      {col.label}
                      {col.sortable !== false && sortConfig.key === col.key && (
                        sortConfig.direction === 'asc' ? <ChevronDown className="w-4 h-4" /> : <ChevronDown className="w-4 h-4 rotate-180" />
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredCampaigns.length === 0 ? (
                <tr>
                  <td colSpan={13} className="text-center py-12 text-gray-500">
                    Nenhuma campanha encontrada
                  </td>
                </tr>
              ) : (
                filteredCampaigns.map((campaign) => {
                  const PlatformIcon = platformIcons[campaign.platform];
                  const status = statusConfig[campaign.status];
                  const StatusIcon = status.icon;

                  return (
                    <tr key={campaign.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                      <td className="font-medium text-gray-900 dark:text-white">
                        <div className="flex items-center gap-2">
                          <PlatformIcon className={`w-4 h-4 ${platformColors[campaign.platform]} text-white`} />
                          <span className="truncate max-w-xs">{campaign.name}</span>
                        </div>
                        {campaign.externalId && (
                          <p className="text-xs text-gray-400 mt-0.5 font-mono">{campaign.externalId}</p>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${platformColors[campaign.platform].replace('bg-', 'badge-').replace('600', '')} text-white`}>
                          {platformLabels[campaign.platform]}
                        </span>
                      </td>
                      <td className="text-sm text-gray-600 dark:text-gray-400">{campaign.objective.replace('_', ' ')}</td>
                      <td>
                        <span className={`badge ${status.class} flex items-center gap-1`}>
                          <StatusIcon className="w-3 h-3" />
                          {status.label}
                        </span>
                      </td>
                      <td className="font-medium text-gray-900 dark:text-white">{formatCurrency(campaign.spend)}</td>
                      <td className="text-sm text-gray-600 dark:text-gray-400">
                        {formatCurrency(campaign.budget)}/{campaign.budgetType === 'DAILY' ? 'dia' : 'total'}
                      </td>
                      <td className="text-sm text-gray-600 dark:text-gray-400">{formatNumber(campaign.impressions)}</td>
                      <td className="text-sm text-gray-600 dark:text-gray-400">{formatNumber(campaign.clicks)}</td>
                      <td className="font-medium text-green-600 dark:text-green-400">{formatNumber(campaign.conversions)}</td>
                      <td className="font-bold text-purple-600 dark:text-purple-400">{campaign.roas.toFixed(2)}x</td>
                      <td className="text-sm text-gray-600 dark:text-gray-400">{formatCurrency(campaign.cpa)}</td>
                      <td className="text-sm text-gray-600 dark:text-gray-400">{campaign.ctr.toFixed(2)}%</td>
                      <td>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setEditingCampaign(campaign)}
                            className="btn btn-ghost btn-icon btn-sm p-1.5"
                            aria-label="Editar campanha"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <div className="relative">
                            <button
                              className="btn btn-ghost btn-icon btn-sm p-1.5"
                              aria-label="Mais opções"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>
                            <div className="dropdown">
                              <button
                                className="dropdown-item flex items-center gap-2"
                                onClick={() => handleStatusChange(campaign, campaign.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')}
                              >
                                {campaign.status === 'ACTIVE' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                                {campaign.status === 'ACTIVE' ? 'Pausar' : 'Ativar'}
                              </button>
                              <button
                                className="dropdown-item flex items-center gap-2"
                                onClick={() => setEditingCampaign(campaign)}
                              >
                                <Edit className="w-4 h-4" />
                                Editar
                              </button>
                              <button
                                className="dropdown-item flex items-center gap-2"
                                onClick={() => window.open(`/traffic/campaigns/${campaign.id}`, '_blank')}
                              >
                                <ExternalLink className="w-4 h-4" />
                                Ver Detalhes
                              </button>
                              <div className="dropdown-divider" />
                              <button
                                className="dropdown-item flex items-center gap-2 danger"
                                onClick={() => handleDelete(campaign.id)}
                              >
                                <Trash2 className="w-4 h-4" />
                                Excluir
                              </button>
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between">
          <p className="text-sm text-gray-500">
            Mostrando {filteredCampaigns.length} de {campaigns.length} campanhas
          </p>
          <div className="flex items-center gap-2">
            <button className="btn btn-outline btn-sm" disabled>Anterior</button>
            <button className="btn btn-outline btn-sm" disabled>Próxima</button>
          </div>
        </div>
      </div>

      {/* Create/Edit Modal */}
      {(showCreateModal || editingCampaign) && (
        <div className="fixed bottom-4 right-4 z-[60] w-full max-w-2xl px-2">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                {editingCampaign ? 'Editar Campanha' : 'Nova Campanha'}
              </h3>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => setMinimized(v => !v)} className="btn btn-ghost btn-icon" aria-label={minimized ? 'Restaurar' : 'Minimizar'}>
                  <Minus className="w-5 h-5" />
                </button>
                <button type="button" onClick={() => { setShowCreateModal(false); setEditingCampaign(null); setMinimized(false); }} className="btn btn-ghost btn-icon" aria-label="Fechar">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            {!minimized && (
            <form className="p-6 space-y-6" onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const payload: any = {
                name: String(fd.get('name') ?? ''),
                platform,
                objective: String(fd.get('objective') ?? 'CONVERSIONS'),
                budgetType: String(fd.get('budgetType') ?? 'DAILY'),
                budgetAmount: Number(fd.get('budget') ?? 0),
                startDate: String(fd.get('startDate') || new Date().toISOString().slice(0, 10)),
                endDate: fd.get('endDate') ? String(fd.get('endDate')) : undefined,
                externalAccountId: fd.get('externalId') ? String(fd.get('externalId')) : undefined,
                creativeIds: selectedCreatives,
                adSets: adSets.map(s => ({
                  name: s.name,
                  budget: s.budget,
                  ageMin: s.ageMin,
                  ageMax: s.ageMax,
                  genders: s.genders,
                  locations: s.locations,
                  interests: s.interests,
                  ads: s.ads.map(a => ({ name: a.name, format: a.format, headline: a.headline, text: a.text, mediaUrl: a.mediaUrl })),
                })),
              };
              try {
                await trafficApi.campaigns.create(payload);
                setShowCreateModal(false);
                setEditingCampaign(null);
                setAdSets([]);
                await load();
              } catch (error) {
                console.error('Falha ao criar campanha', error);
              }
            }}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="label">Nome da Campanha</label>
                  <input type="text" name="name" className="input" placeholder="Ex: Black Friday 2024 - Prospecting" defaultValue={editingCampaign?.name} required />
                </div>
                <div>
                  <label className="label">Plataforma</label>
                  <select className="input" value={platform} onChange={e => setPlatform(e.target.value as Campaign['platform'])}>
                    <option value="META">Meta Ads (Facebook/Instagram)</option>
                    <option value="GOOGLE">Google Ads</option>
                    <option value="TIKTOK">TikTok Ads</option>
                    <option value="INSTAGRAM">Instagram Ads (Direto)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="label">Objetivo</label>
                  <select className="input" name="objective" defaultValue={editingCampaign?.objective}>
                    <option value="CONVERSIONS">Conversões</option>
                    <option value="TRAFFIC">Tráfego</option>
                    <option value="BRAND_AWARENESS">Reconhecimento de Marca</option>
                    <option value="REACH">Alcance</option>
                    <option value="ENGAGEMENT">Engajamento</option>
                    <option value="VIDEO_VIEWS">Visualizações de Vídeo</option>
                    <option value="LEAD_GENERATION">Geração de Leads</option>
                    <option value="MESSAGES">Mensagens</option>
                    <option value="CATALOG_SALES">Vendas do Catálogo</option>
                    <option value="STORE_VISITS">Visitas à Loja</option>
                  </select>
                </div>
                <div>
                  <label className="label">Status</label>
                  <select className="input" name="status" defaultValue={editingCampaign?.status}>
                    <option value="DRAFT">Rascunho</option>
                    <option value="PENDING_REVIEW">Enviar para Análise</option>
                    <option value="ACTIVE">Ativa</option>
                    <option value="PAUSED">Pausada</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="label">Orçamento Diário (R$)</label>
                  <input type="number" step="0.01" name="budget" className="input" placeholder="200" defaultValue={editingCampaign?.budget} />
                </div>
                <div>
                  <label className="label">Tipo de Orçamento</label>
                  <select className="input" name="budgetType" defaultValue={editingCampaign?.budgetType}>
                    <option value="DAILY">Diário</option>
                    <option value="LIFETIME">Vitalício</option>
                  </select>
                </div>
                <div>
                  <label className="label">Data de Início</label>
                  <input type="date" name="startDate" className="input" defaultValue={editingCampaign?.startDate} />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="label">Data de Término (opcional)</label>
                  <input type="date" name="endDate" className="input" defaultValue={editingCampaign?.endDate} />
                </div>
                <div>
                  <label className="label">ID da Conta de Anúncios (opcional)</label>
                  <input type="text" name="externalId" className="input" placeholder="act_123456789" defaultValue={editingCampaign?.externalId} />
                </div>
              </div>
              <div className="pt-4 border-t border-gray-200 dark:border-gray-800">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h4 className="font-semibold text-gray-900 dark:text-white">{hier.adSet}</h4>
                    <p className="text-xs text-gray-500">Campanha → {hier.adSet} → {hier.ad}</p>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={addAdSet}>
                    <Plus className="w-4 h-4" /> {hier.adSet === 'Grupo de Anúncios' ? 'Grupo' : 'Conjunto'}
                  </button>
                </div>
                <div className="space-y-4">
                  {adSets.map((set, si) => (
                    <div key={set.id} className="border border-gray-200 dark:border-gray-700 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <strong className="text-sm text-gray-900 dark:text-white">{hier.adSet} {si + 1}</strong>
                        <button type="button" className="btn btn-ghost btn-sm text-red-600" onClick={() => removeSet(set.id)}>
                          <Trash2 className="w-4 h-4" /> Remover
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div><label className="label">Nome do {hier.adSet}</label><input className="input" value={set.name} onChange={e => updateSet(set.id, { name: e.target.value })} placeholder={platform === 'GOOGLE' || platform === 'TIKTOK' ? 'Ex: Grupo de Anúncios 1' : 'Ex: Público Lookalike 1%'} /></div>
                        <div><label className="label">Orçamento (R$)</label><input type="number" step="0.01" className="input" value={set.budget} onChange={e => updateSet(set.id, { budget: Number(e.target.value) })} /></div>
                        <div><label className="label">Idade Mín</label><input type="number" className="input" value={set.ageMin} onChange={e => updateSet(set.id, { ageMin: Number(e.target.value) })} /></div>
                        <div><label className="label">Idade Máx</label><input type="number" className="input" value={set.ageMax} onChange={e => updateSet(set.id, { ageMax: Number(e.target.value) })} /></div>
                        <div><label className="label">Gêneros</label><select className="input" value={set.genders} onChange={e => updateSet(set.id, { genders: e.target.value })}><option value="all">Todos</option><option value="male">Masculino</option><option value="female">Feminino</option></select></div>
                        <div><label className="label">Estratégia de Lance</label><select className="input" value={set.bidStrategy} onChange={e => updateSet(set.id, { bidStrategy: e.target.value })}><option value="LOWEST_COST">Menor custo</option><option value="COST_CAP">Teto de custo</option><option value="ROAS">ROAS alvo</option></select></div>
                        <div className="md:col-span-2"><label className="label">Localizações</label><input className="input" value={set.locations} onChange={e => updateSet(set.id, { locations: e.target.value })} placeholder="Ex: Brasil, São Paulo" /></div>
                        <div className="md:col-span-2"><label className="label">Interesses</label><input className="input" value={set.interests} onChange={e => updateSet(set.id, { interests: e.target.value })} placeholder="Ex: Moda, Fitness" /></div>
                        {hier.keywords && <div className="md:col-span-2"><label className="label">Palavras-chave</label><input className="input" value={set.keywords} onChange={e => updateSet(set.id, { keywords: e.target.value })} placeholder="Ex: tênis, corrida, fitness" /></div>}
                      </div>
                      <div className="pt-3 border-t border-gray-100 dark:border-gray-800">
                        <div className="flex items-center justify-between mb-2">
                          <h5 className="font-medium text-sm text-gray-900 dark:text-white">{hier.ad}</h5>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => addAd(set.id)}>
                            <Plus className="w-4 h-4" /> Anúncio
                          </button>
                        </div>
                        <div className="space-y-3">
                          {set.ads.map((ad, ai) => (
                            <div key={ad.id} className="border-l-2 border-blue-400 pl-3 space-y-2">
                              <div className="flex items-center justify-between">
                                <strong className="text-xs text-gray-700 dark:text-gray-300">Anúncio {ai + 1}</strong>
                                <button type="button" className="btn btn-ghost btn-sm text-red-600" onClick={() => removeAd(set.id, ad.id)}>
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                <div><label className="label">Nome</label><input className="input" value={ad.name} onChange={e => updateAd(set.id, ad.id, { name: e.target.value })} /></div>
                                <div><label className="label">Formato</label><select className="input" value={ad.format} onChange={e => updateAd(set.id, ad.id, { format: e.target.value as AdCreativeDraft['format'] })}><option value="IMAGE">Imagem</option><option value="VIDEO">Vídeo</option><option value="CAROUSEL">Carrossel</option></select></div>
                                <div className="md:col-span-2"><label className="label">Título</label><input className="input" value={ad.headline} onChange={e => updateAd(set.id, ad.id, { headline: e.target.value })} /></div>
                                <div className="md:col-span-2"><label className="label">Texto</label><textarea className="input" rows={2} value={ad.text} onChange={e => updateAd(set.id, ad.id, { text: e.target.value })} /></div>
                                <div className="md:col-span-2"><label className="label">URL da Mídia</label><input className="input" value={ad.mediaUrl} onChange={e => updateAd(set.id, ad.id, { mediaUrl: e.target.value })} placeholder="https://..." /></div>
                              </div>
                            </div>
                          ))}
                          {set.ads.length === 0 && <p className="text-xs text-gray-400">Nenhum anúncio neste {hier.adSet}.</p>}
                        </div>
                      </div>
                    </div>
                  ))}
                  {adSets.length === 0 && <p className="text-xs text-gray-400">Nenhum {hier.adSet}. Clique em “{hier.adSet === 'Grupo de Anúncios' ? 'Grupo' : 'Conjunto'}” para adicionar.</p>}
                </div>
              </div>
              <div className="pt-4 border-t border-gray-200 dark:border-gray-800">
                <h4 className="font-semibold text-sm text-gray-900 dark:text-white mb-2">Criativos do acervo</h4>
                {creatives.length === 0 ? (
                  <p className="text-xs text-gray-400">Nenhum criativo no acervo (crie no Studio).</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                    {creatives.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 rounded-lg border border-gray-200 p-2 dark:border-gray-700">
                        <input
                          type="checkbox"
                          checked={selectedCreatives.includes(c.id)}
                          onChange={(e) => setSelectedCreatives((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)))}
                        />
                        <span className="truncate text-xs text-gray-700 dark:text-gray-300">{c.name || c.storageUrl}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <div className="pt-4 border-t border-gray-200 dark:border-gray-800 flex justify-end gap-3">
                <button type="button" className="btn btn-secondary" onClick={() => { setShowCreateModal(false); setEditingCampaign(null); }}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingCampaign ? 'Salvar Alterações' : 'Criar Campanha'}
                </button>
              </div>
            </form>)}
          </div>
        </div>
      )}
    </div>
  );
}

import { X } from 'lucide-react';