'use client';

import { useState, useEffect } from 'react';
import { trafficApi } from '@/lib/api';
import {
  Search,
  Filter,
  User,
  MessageSquare,
  Phone,
  Mail,
  MapPin,
  Star,
  Tag,
  MoreVertical,
  Eye,
  Edit,
  Trash2,
  Send,
  Share2,
  Download,
  RefreshCw,
  ChevronDown,
  X,
  CheckCircle,
  Clock,
  Zap,
  Heart,
  UserPlus,
  UserCheck,
  Shield,
  AlertTriangle,
} from 'lucide-react';

interface Contact {
  id: string;
  instagramUserId: string;
  username: string;
  fullName: string;
  profilePicUrl?: string;
  isVerified: boolean;
  followerCount: number;
  followingCount: number;
  mediaCount: number;
  biography?: string;
  tags: string[];
  customFields: Record<string, any>;
  sourceAutomationId?: string;
  sourceCampaignId?: string;
  totalComments: number;
  totalDmSent: number;
  totalDmReceived: number;
  lastInteractionAt?: string;
  dmOptIn: boolean;
  whatsappNumber?: string;
  whatsappOptIn: boolean;
  telegramUserId?: string;
  rating?: number;
  ratingComment?: string;
  createdAt: string;
}

const mockContacts: Contact[] = [
  {
    id: '1',
    instagramUserId: '17841400000000001',
    username: 'joao.silva',
    fullName: 'João Silva',
    profilePicUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=joao',
    isVerified: false,
    followerCount: 1240,
    followingCount: 890,
    mediaCount: 156,
    biography: 'Empreendedor digital | Apaixonado por marketing 🚀',
    tags: ['lead-quente', 'black-friday', 'produto-x'],
    customFields: { interesse: 'Marketing Digital', cidade: 'São Paulo' },
    sourceAutomationId: '1',
    sourceCampaignId: '1',
    totalComments: 12,
    totalDmSent: 8,
    totalDmReceived: 5,
    lastInteractionAt: '2024-12-04T14:30:00Z',
    dmOptIn: true,
    whatsappNumber: '5511999998888',
    whatsappOptIn: true,
    telegramUserId: '',
    rating: 5,
    ratingComment: 'Atendimento excelente! Respondeu super rápido.',
    createdAt: '2024-11-15T10:00:00Z',
  },
  {
    id: '2',
    instagramUserId: '17841400000000002',
    username: 'maria.santos',
    fullName: 'Maria Santos',
    profilePicUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=maria',
    isVerified: true,
    followerCount: 15600,
    followingCount: 1200,
    mediaCount: 890,
    biography: 'CEO @StartupTech | Mentora de mulheres na tech 💜',
    tags: ['influencer', 'vip', 'parceria'],
    customFields: { empresa: 'StartupTech', cargo: 'CEO' },
    sourceAutomationId: '2',
    sourceCampaignId: '2',
    totalComments: 3,
    totalDmSent: 2,
    totalDmReceived: 1,
    lastInteractionAt: '2024-12-04T12:15:00Z',
    dmOptIn: true,
    whatsappNumber: '5511888887777',
    whatsappOptIn: true,
    telegramUserId: 'maria_santos_tech',
    rating: 4,
    ratingComment: 'Bom, mas demorou um pouco para responder.',
    createdAt: '2024-11-20T14:00:00Z',
  },
  {
    id: '3',
    instagramUserId: '17841400000000003',
    username: 'pedro.costa',
    fullName: 'Pedro Costa',
    profilePicUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=pedro',
    isVerified: false,
    followerCount: 340,
    followingCount: 560,
    mediaCount: 45,
    biography: 'Estudante de marketing | Quero aprender tráfego pago',
    tags: ['lead-frio', 'estudante', 'curso'],
    customFields: { interesse: 'Curso Tráfego', origem: 'Reels' },
    sourceAutomationId: '3',
    sourceCampaignId: '3',
    totalComments: 25,
    totalDmSent: 15,
    totalDmReceived: 8,
    lastInteractionAt: '2024-12-03T18:45:00Z',
    dmOptIn: true,
    whatsappNumber: '5511777776666',
    whatsappOptIn: false,
    telegramUserId: '',
    rating: 0,
    ratingComment: '',
    createdAt: '2024-11-25T16:00:00Z',
  },
  {
    id: '4',
    instagramUserId: '17841400000000004',
    username: 'ana.oliveira',
    fullName: 'Ana Oliveira',
    profilePicUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=ana',
    isVerified: false,
    followerCount: 890,
    followingCount: 1100,
    mediaCount: 234,
    biography: 'Dona de casa | Amo cozinhar e decorar 🏠✨',
    tags: ['cliente', 'recorrente', 'decoracao'],
    customFields: { ltv: 1250, ultima_compra: '2024-11-28' },
    sourceAutomationId: '1',
    sourceCampaignId: '1',
    totalComments: 8,
    totalDmSent: 12,
    totalDmReceived: 6,
    lastInteractionAt: '2024-12-04T09:20:00Z',
    dmOptIn: true,
    whatsappNumber: '5511666665555',
    whatsappOptIn: true,
    telegramUserId: '',
    rating: 5,
    ratingComment: 'Amo os produtos! Sempre compro aqui.',
    createdAt: '2024-10-15T11:00:00Z',
  },
  {
    id: '5',
    instagramUserId: '17841400000000005',
    username: 'carlos.eduardo',
    fullName: 'Carlos Eduardo',
    profilePicUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=carlos',
    isVerified: false,
    followerCount: 2100,
    followingCount: 1800,
    mediaCount: 567,
    biography: 'Personal Trainer | Treino online e presencial 💪',
    tags: ['lead-morno', 'fitness', 'parceria-potencial'],
    customFields: { nicho: 'Fitness', local: 'Rio de Janeiro' },
    sourceAutomationId: '4',
    sourceCampaignId: '4',
    totalComments: 5,
    totalDmSent: 3,
    totalDmReceived: 2,
    lastInteractionAt: '2024-12-02T20:10:00Z',
    dmOptIn: true,
    whatsappNumber: '5521999998888',
    whatsappOptIn: true,
    telegramUserId: 'carlos_fit',
    rating: 0,
    ratingComment: '',
    createdAt: '2024-11-28T10:00:00Z',
  },
  {
    id: '6',
    instagramUserId: '17841400000000006',
    username: 'lucia.ferreira',
    fullName: 'Lúcia Ferreira',
    profilePicUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=lucia',
    isVerified: false,
    followerCount: 450,
    followingCount: 670,
    mediaCount: 89,
    biography: 'Aposentada | Aproveitando a vida 🌸',
    tags: ['lead-frio', 'idoso', 'saude'],
    customFields: { idade: 68, interesse: 'Suplementos' },
    sourceAutomationId: '3',
    sourceCampaignId: '3',
    totalComments: 2,
    totalDmSent: 1,
    totalDmReceived: 0,
    lastInteractionAt: '2024-11-30T14:00:00Z',
    dmOptIn: false,
    whatsappNumber: '',
    whatsappOptIn: false,
    telegramUserId: '',
    rating: 0,
    ratingComment: '',
    createdAt: '2024-11-29T15:00:00Z',
  },
];

const tagColors = [
  'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
  'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
  'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400',
  'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-400',
];

export function ContactsView({ tenantId }: { tenantId?: string }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [filteredContacts, setFilteredContacts] = useState<Contact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [optInFilter, setOptInFilter] = useState<string>('all');
  const [ratingFilter, setRatingFilter] = useState<string>('all');
  const [sortConfig, setSortConfig] = useState<{ key: keyof Contact; direction: 'asc' | 'desc' }>({ key: 'lastInteractionAt', direction: 'desc' });
  const [selectedContacts, setSelectedContacts] = useState<string[]>([]);
  const [showDetailModal, setShowDetailModal] = useState<Contact | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [showTagModal, setShowTagModal] = useState<string[]>([]);

  const loadContacts = async () => {
    try {
      const res: any = await trafficApi.contacts.list({ page: 1, limit: 100 });
      const data = Array.isArray(res) ? res : res?.contacts || [];
      setContacts(data);
    } catch (error) {
      console.error('Falha ao carregar contatos', error);
      setContacts([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadContacts();
  }, []);

  useEffect(() => {
    let result = [...contacts];

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      result = result.filter(c =>
        c.username.toLowerCase().includes(query) ||
        c.fullName.toLowerCase().includes(query) ||
        c.instagramUserId.includes(query) ||
        c.whatsappNumber?.includes(query)
      );
    }

    if (tagFilter !== 'all') {
      result = result.filter(c => c.tags.includes(tagFilter));
    }

    if (optInFilter !== 'all') {
      if (optInFilter === 'dm') result = result.filter(c => c.dmOptIn);
      if (optInFilter === 'whatsapp') result = result.filter(c => c.whatsappOptIn);
      if (optInFilter === 'no-dm') result = result.filter(c => !c.dmOptIn);
    }

    if (ratingFilter !== 'all') {
      if (ratingFilter === 'rated') result = result.filter(c => c.rating && c.rating > 0);
      if (ratingFilter === 'unrated') result = result.filter(c => !c.rating || c.rating === 0);
      if (ratingFilter === '5') result = result.filter(c => c.rating === 5);
      if (ratingFilter === '4') result = result.filter(c => c.rating === 4);
      if (ratingFilter === 'low') result = result.filter(c => c.rating && c.rating <= 3);
    }

    result.sort((a, b) => {
      const aVal = a[sortConfig.key];
      const bVal = b[sortConfig.key];
      if (aVal == null && bVal == null) return 0;
      if (aVal == null) return 1;
      if (bVal == null) return -1;
      if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

    setFilteredContacts(result);
  }, [contacts, searchQuery, tagFilter, optInFilter, ratingFilter, sortConfig]);

  const allTags = [...new Set(contacts.flatMap(c => c.tags))].sort();

  const handleSort = (key: keyof Contact) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const toggleSelect = (id: string) => {
    setSelectedContacts(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const toggleSelectAll = () => {
    if (selectedContacts.length === filteredContacts.length) {
      setSelectedContacts([]);
    } else {
      setSelectedContacts(filteredContacts.map(c => c.id));
    }
  };

  const bulkAddTag = () => {
    if (selectedContacts.length === 0) return;
    const tag = prompt('Digite a tag para adicionar:');
    if (tag) {
      setContacts(prev => prev.map(c =>
        selectedContacts.includes(c.id) ? { ...c, tags: [...new Set([...c.tags, tag])] } : c
      ));
      setSelectedContacts([]);
    }
  };

  const bulkRemoveTag = () => {
    if (selectedContacts.length === 0) return;
    const tag = prompt('Digite a tag para remover:');
    if (tag) {
      setContacts(prev => prev.map(c =>
        selectedContacts.includes(c.id) ? { ...c, tags: c.tags.filter(t => t !== tag) } : c
      ));
      setSelectedContacts([]);
    }
  };

  const bulkSendDM = () => {
    if (selectedContacts.length === 0) return;
    const message = prompt('Digite a mensagem para enviar:');
    if (message) {
      alert(`DM enviada para ${selectedContacts.length} contatos!`);
      setSelectedContacts([]);
    }
  };

  const bulkExportWhatsApp = () => {
    const withWhatsApp = filteredContacts.filter(c => c.whatsappNumber);
    if (withWhatsApp.length === 0) {
      alert('Nenhum contato com WhatsApp cadastrado');
      return;
    }
    const csv = ['Nome,Username,WhatsApp,Tags'].concat(
      withWhatsApp.map(c => `"${c.fullName}","@${c.username}","${c.whatsappNumber}","${c.tags.join(';')}"`)
    ).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `contatos-whatsapp-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  const formatNumber = (n: number) => new Intl.NumberFormat('pt-BR').format(n);
  const formatDate = (dateStr?: string) => dateStr ? new Date(dateStr).toLocaleString('pt-BR') : 'Nunca';

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Contatos & Leads Instagram</h2>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Gerencie seus contatos, leads e histórico de interações
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button className="btn btn-outline btn-sm">
            <RefreshCw className="w-4 h-4" />
            Sincronizar
          </button>
          <button className="btn btn-outline btn-sm">
            <Download className="w-4 h-4" />
            Exportar CSV
          </button>
          {selectedContacts.length > 0 && (
            <div className="flex items-center gap-2 bg-blue-50 dark:bg-blue-900/20 rounded-xl px-3 py-2 border border-blue-200 dark:border-blue-800">
              <span className="text-sm font-medium text-blue-700 dark:text-blue-300">
                {selectedContacts.length} selecionados
              </span>
              <button className="btn btn-ghost btn-sm text-blue-700 dark:text-blue-300" onClick={bulkAddTag}>
                <Tag className="w-3.5 h-3.5" /> Tag
              </button>
              <button className="btn btn-ghost btn-sm text-blue-700 dark:text-blue-300" onClick={bulkSendDM}>
                <Send className="w-3.5 h-3.5" /> DM
              </button>
              <button className="btn btn-ghost btn-sm text-blue-700 dark:text-blue-300" onClick={bulkExportWhatsApp}>
                <Phone className="w-3.5 h-3.5" /> WhatsApp
              </button>
              <button className="btn btn-ghost btn-sm text-gray-500" onClick={() => setSelectedContacts([])}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          { label: 'Total Contatos', value: contacts.length, icon: Users, color: 'text-blue-600', bg: 'bg-blue-100 dark:bg-blue-900/30' },
          { label: 'Opt-in DM', value: contacts.filter(c => c.dmOptIn).length, icon: MessageSquare, color: 'text-green-600', bg: 'bg-green-100 dark:bg-green-900/30' },
          { label: 'Com WhatsApp', value: contacts.filter(c => c.whatsappOptIn).length, icon: Phone, color: 'text-purple-600', bg: 'bg-purple-100 dark:bg-purple-900/30' },
          { label: 'Avaliados (5★)', value: contacts.filter(c => c.rating === 5).length, icon: Star, color: 'text-yellow-600', bg: 'bg-yellow-100 dark:bg-yellow-900/30' },
          { label: 'Leads Quentes', value: contacts.filter(c => c.tags.includes('lead-quente')).length, icon: Zap, color: 'text-orange-600', bg: 'bg-orange-100 dark:bg-orange-900/30' },
        ].map((stat, i) => (
          <div key={i} className="card p-4">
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
              placeholder="Buscar por @username, nome, telefone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input pl-10"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className="input w-auto min-w-[150px]">
              <option value="all">Todas Tags</option>
              {allTags.map(tag => <option key={tag} value={tag}>#{tag}</option>)}
            </select>
            <select value={optInFilter} onChange={(e) => setOptInFilter(e.target.value)} className="input w-auto">
              <option value="all">Opt-in</option>
              <option value="dm">DM Ativo</option>
              <option value="whatsapp">WhatsApp Ativo</option>
              <option value="no-dm">DM Inativo</option>
            </select>
            <select value={ratingFilter} onChange={(e) => setRatingFilter(e.target.value)} className="input w-auto">
              <option value="all">Avaliação</option>
              <option value="rated">Avaliados</option>
              <option value="unrated">Não Avaliados</option>
              <option value="5">5 Estrelas</option>
              <option value="4">4 Estrelas</option>
              <option value="low">1-3 Estrelas</option>
            </select>
            <button className="btn btn-outline btn-sm">
              <Filter className="w-4 h-4" />
              Avançados
            </button>
          </div>
        </div>
      </div>

      {/* Contacts Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                {[
                  { key: 'select', label: '', sortable: false, width: '40px' },
                  { key: 'profile', label: 'Contato', sortable: false },
                  { key: 'stats', label: 'Engajamento', sortable: false },
                  { key: 'tags', label: 'Tags', sortable: false },
                  { key: 'optins', label: 'Permissões', sortable: false },
                  { key: 'rating', label: 'Avaliação', sortable: true },
                  { key: 'source', label: 'Origem', sortable: false },
                  { key: 'lastInteraction', label: 'Última Interação', sortable: true },
                  { key: 'actions', label: 'Ações', sortable: false, width: '120px' },
                ].map((col) => (
                  <th
                    key={col.key}
                    style={{ width: col.width }}
                    className={col.sortable ? 'cursor-pointer hover:bg-gray-200 dark:hover:bg-gray-700' : ''}
                    onClick={() => col.sortable && handleSort(col.key as keyof Contact)}
                  >
                    {col.key === 'select' ? (
                      <input
                        type="checkbox"
                        checked={selectedContacts.length === filteredContacts.length && filteredContacts.length > 0}
                        onChange={toggleSelectAll}
                        className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                    ) : (
                      <div className="flex items-center gap-1">
                        {col.label}
                        {col.sortable && sortConfig.key === col.key && (
                          sortConfig.direction === 'asc' ? <ChevronDown className="w-4 h-4" /> : <ChevronDown className="w-4 h-4 rotate-180" />
                        )}
                      </div>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredContacts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-12 text-gray-500">
                    Nenhum contato encontrado
                  </td>
                </tr>
              ) : (
                filteredContacts.map((contact) => (
                  <tr key={contact.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedContacts.includes(contact.id)}
                        onChange={() => toggleSelect(contact.id)}
                        className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                    </td>
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="relative w-10 h-10 flex-shrink-0">
                          <img
                            src={contact.profilePicUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${contact.username}`}
                            alt={contact.username}
                            className="w-10 h-10 rounded-full object-cover border border-gray-200 dark:border-gray-700"
                          />
                          {contact.isVerified && (
                            <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-blue-500 text-white rounded-full flex items-center justify-center text-xs">
                              <CheckCircle className="w-3 h-3" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-gray-900 dark:text-white truncate max-w-xs">{contact.fullName}</span>
                            <span className="text-sm text-gray-500">@{contact.username}</span>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-gray-500 mt-0.5">
                            <span className="flex items-center gap-1">
                              <UserPlus className="w-3 h-3" />
                              {formatNumber(contact.followerCount)}
                            </span>
                            <span className="flex items-center gap-1">
                              <MessageSquare className="w-3 h-3" />
                              {contact.totalComments} comentários
                            </span>
                            {contact.biography && (
                              <span className="truncate max-w-md" title={contact.biography}>{contact.biography}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="text-sm text-gray-600 dark:text-gray-400">
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="p-2 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
                          <p className="font-bold text-gray-900 dark:text-white">{formatNumber(contact.totalComments)}</p>
                          <p className="text-xs text-gray-500">Comentários</p>
                        </div>
                        <div className="p-2 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
                          <p className="font-bold text-blue-600 dark:text-blue-400">{formatNumber(contact.totalDmSent)}</p>
                          <p className="text-xs text-gray-500">DMs Enviadas</p>
                        </div>
                        <div className="p-2 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
                          <p className="font-bold text-green-600 dark:text-green-400">{formatNumber(contact.totalDmReceived)}</p>
                          <p className="text-xs text-gray-500">DMs Recebidas</p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {contact.tags.slice(0, 4).map((tag, i) => (
                          <span
                            key={i}
                            className={`badge text-xs px-2 py-0.5 ${tagColors[i % tagColors.length]}`}
                          >
                            #{tag}
                          </span>
                        ))}
                        {contact.tags.length > 4 && (
                          <span className="badge badge-gray text-xs">+{contact.tags.length - 4}</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <button
                          className={`p-2 rounded-lg transition-colors ${contact.dmOptIn ? 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400' : 'bg-gray-100 dark:bg-gray-800 text-gray-400'}`}
                          title={contact.dmOptIn ? 'DM Opt-in ativo' : 'DM Opt-in inativo'}
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>
                        <button
                          className={`p-2 rounded-lg transition-colors ${contact.whatsappOptIn ? 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400' : 'bg-gray-100 dark:bg-gray-800 text-gray-400'}`}
                          title={contact.whatsappOptIn ? 'WhatsApp Opt-in ativo' : 'WhatsApp Opt-in inativo'}
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        {contact.telegramUserId && (
                          <button className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400" title="Telegram conectado">
                            <Send className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td>
                      {contact.rating && contact.rating > 0 ? (
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map(star => (
                            <Star
                              key={star}
                              className={`w-4 h-4 ${star <= (contact.rating ?? 0) ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300 dark:text-gray-600'}`}
                            />
                          ))}
                          <span className="text-sm font-medium text-gray-900 dark:text-white ml-1">{contact.rating}.0</span>
                        </div>
                      ) : (
                        <span className="text-gray-400 text-sm">—</span>
                      )}
                    </td>
                    <td className="text-sm text-gray-500">
                      {contact.sourceAutomationId && (
                        <span className="badge badge-purple">Auto #{contact.sourceAutomationId}</span>
                      )}
                      {contact.sourceCampaignId && (
                        <span className="badge badge-blue ml-1">Camp #{contact.sourceCampaignId}</span>
                      )}
                    </td>
                    <td className="text-sm text-gray-500 whitespace-nowrap">
                      {formatDate(contact.lastInteractionAt)}
                    </td>
                    <td>
                      <div className="flex items-center gap-1">
                        <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setShowDetailModal(contact)} aria-label="Ver detalhes">
                          <Eye className="w-4 h-4" />
                        </button>
                        <div className="relative">
                          <button className="btn btn-ghost btn-icon btn-sm" aria-label="Mais opções" onClick={() => setOpenMenu(openMenu === contact.id ? null : contact.id)}>
                            <MoreVertical className="w-4 h-4" />
                          </button>
                          {openMenu === contact.id && <div className="fixed inset-0 z-40" onClick={() => setOpenMenu(null)} />}
                          {openMenu === contact.id && <div className="dropdown">
                            <button className="dropdown-item flex items-center gap-2" onClick={() => { setShowDetailModal(contact); setOpenMenu(null); }}>
                              <Eye className="w-4 h-4" />
                              Ver Conversa
                            </button>
                            <button className="dropdown-item flex items-center gap-2" onClick={() => {}}>
                              <Edit className="w-4 h-4" />
                              Editar Tags
                            </button>
                            <button className="dropdown-item flex items-center gap-2" onClick={() => {}}>
                              <Send className="w-4 h-4" />
                              Enviar DM
                            </button>
                            <button className="dropdown-item flex items-center gap-2" onClick={() => {}}>
                              <Phone className="w-4 h-4" />
                              Abrir WhatsApp
                            </button>
                            <button className="dropdown-item flex items-center gap-2" onClick={() => {}}>
                              <Star className="w-4 h-4" />
                              Solicitar Avaliação
                            </button>
                            <div className="dropdown-divider" />
                            <button className="dropdown-item flex items-center gap-2 danger" onClick={() => {}}>
                              <Trash2 className="w-4 h-4" />
                              Excluir
                            </button>
                          </div>}
                        </div>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between">
          <p className="text-sm text-gray-500">
            Mostrando {filteredContacts.length} de {contacts.length} contatos
          </p>
          <div className="flex items-center gap-2">
            <button className="btn btn-outline btn-sm" disabled>Anterior</button>
            <button className="btn btn-outline btn-sm" disabled>Próxima</button>
          </div>
        </div>
      </div>

      {/* Contact Detail Modal */}
      {showDetailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="overlay" onClick={() => setShowDetailModal(null)} />
          <div className="relative z-[60] bg-white dark:bg-gray-900 rounded-2xl shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto animate-scaleIn">
            <div className="p-6 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between sticky top-0 bg-white dark:bg-gray-900 z-10">
              <div className="flex items-center gap-4">
                <img src={showDetailModal.profilePicUrl} alt={showDetailModal.username} className="w-12 h-12 rounded-full" />
                <div>
                  <h3 className="text-xl font-bold text-gray-900 dark:text-white">{showDetailModal.fullName}</h3>
                  <p className="text-gray-500">@{showDetailModal.username} • ID: {showDetailModal.instagramUserId}</p>
                </div>
              </div>
              <button onClick={() => setShowDetailModal(null)} className="btn btn-ghost btn-icon"><X className="w-5 h-5" /></button>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-2 space-y-6">
                  <div className="card p-6">
                    <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                      <MessageSquare className="w-5 h-5 text-blue-600" />
                      Histórico de Conversa
                    </h4>
                    <div className="space-y-4 max-h-96 overflow-y-auto">
                      {[
                        { from: 'Bot', text: 'Oi! 👋 Obrigado pelo interesse! Enviando o link no seu direct...', time: '14:30', type: 'outbound' },
                        { from: 'Bot', text: 'Aqui está o link para comprar! 🛍️', time: '14:30', type: 'outbound', button: 'Comprar Agora' },
                        { from: showDetailModal.username, text: 'Qual o prazo de entrega?', time: '14:32', type: 'inbound' },
                        { from: 'Bot (FAQ)', text: 'Entregamos para todo Brasil! Frete grátis acima de R$ 199 📦', time: '14:32', type: 'outbound' },
                        { from: showDetailModal.username, text: 'Perfeito! Vou comprar agora.', time: '14:33', type: 'inbound' },
                        { from: 'Bot', text: 'Ainda com dúvidas? Responda este direct que te ajudo! 😊', time: '16:33', type: 'outbound' },
                      ].map((msg, i) => (
                        <div key={i} className={`flex ${msg.type === 'outbound' ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[70%] p-3 rounded-2xl ${msg.type === 'outbound' ? 'bg-blue-100 dark:bg-blue-900/30 rounded-tr-none' : 'bg-gray-100 dark:bg-gray-800 rounded-tl-none'}`}>
                            <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">{msg.from}</p>
                            <p className="text-sm text-gray-900 dark:text-white">{msg.text}</p>
                            {msg.button && (
                              <button className="mt-2 px-3 py-1 bg-blue-600 text-white text-xs rounded-full">{msg.button}</button>
                            )}
                            <p className="text-xs text-gray-400 mt-1 text-right">{msg.time}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="card p-6">
                    <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                      <Star className="w-5 h-5 text-yellow-500" />
                      Avaliação & Google Reviews
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="label">Avaliação (1-5)</label>
                        <div className="flex items-center gap-2">
                          {[1, 2, 3, 4, 5].map(star => (
                            <button
                              key={star}
                              className={`p-1 rounded ${(showDetailModal.rating ?? 0) >= star ? 'text-yellow-400' : 'text-gray-300 dark:text-gray-600'} hover:scale-110 transition-transform`}
                            >
                              <Star className={`w-6 h-6 ${(showDetailModal.rating ?? 0) >= star ? 'fill-current' : ''}`} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="label">Comentário</label>
                        <textarea className="input min-h-[80px]" placeholder="Comentário sobre o atendimento..." defaultValue={showDetailModal.ratingComment} />
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500" checked={showDetailModal.rating === 5} />
                        <span className="text-sm text-gray-700 dark:text-gray-300">Enviar para Google Reviews (apenas 5★)</span>
                      </label>
                      <button className="btn btn-primary">
                        <Send className="w-4 h-4" />
                        Enviar Avaliação
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="card p-6">
                    <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Informações do Perfil</h4>
                    <div className="space-y-3">
                      <div className="flex justify-between">
                        <span className="text-gray-500">Seguidores</span>
                        <span className="font-medium">{formatNumber(showDetailModal.followerCount)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">Seguindo</span>
                        <span className="font-medium">{formatNumber(showDetailModal.followingCount)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">Posts</span>
                        <span className="font-medium">{formatNumber(showDetailModal.mediaCount)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">Verificado</span>
                        <span className="font-medium">{showDetailModal.isVerified ? 'Sim' : 'Não'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">Bio</span>
                        <span className="font-medium truncate max-w-[150px]">{showDetailModal.biography || '—'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="card p-6">
                    <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Engajamento</h4>
                    <div className="space-y-3">
                      <div className="flex justify-between">
                        <span className="text-gray-500">Comentários</span>
                        <span className="font-medium">{formatNumber(showDetailModal.totalComments)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">DMs Enviadas</span>
                        <span className="font-medium text-blue-600">{formatNumber(showDetailModal.totalDmSent)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">DMs Recebidas</span>
                        <span className="font-medium text-green-600">{formatNumber(showDetailModal.totalDmReceived)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">Última Interação</span>
                        <span className="font-medium">{formatDate(showDetailModal.lastInteractionAt)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="card p-6">
                    <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Canais Externos</h4>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <MessageSquare className="w-5 h-5 text-gray-400" />
                          <span className="text-gray-500">DM Instagram</span>
                        </div>
                        <span className={`badge ${showDetailModal.dmOptIn ? 'badge-success' : 'badge-gray'}`}>
                          {showDetailModal.dmOptIn ? 'Ativo' : 'Inativo'}
                        </span>
                      </div>
                      {showDetailModal.whatsappNumber && (
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Phone className="w-5 h-5 text-green-500" />
                            <span className="text-gray-500">WhatsApp</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm">{showDetailModal.whatsappNumber}</span>
                            <span className={`badge ${showDetailModal.whatsappOptIn ? 'badge-success' : 'badge-gray'}`}>
                              {showDetailModal.whatsappOptIn ? 'Opt-in' : 'Sem opt-in'}
                            </span>
                          </div>
                        </div>
                      )}
                      {showDetailModal.telegramUserId && (
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Send className="w-5 h-5 text-blue-500" />
                            <span className="text-gray-500">Telegram</span>
                          </div>
                          <span className="font-mono text-sm">@{showDetailModal.telegramUserId}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="card p-6">
                    <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Tags</h4>
                    <div className="flex flex-wrap gap-2">
                      {showDetailModal.tags.map((tag, i) => (
                        <span key={i} className={`badge ${tagColors[i % tagColors.length]}`}>
                          #{tag}
                        </span>
                      ))}
                    </div>
                    <button className="btn btn-outline btn-sm mt-3 w-full">
                      <Tag className="w-3.5 h-3.5" />
                      Gerenciar Tags
                    </button>
                  </div>

                  <div className="card p-6">
                    <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Campos Personalizados</h4>
                    <div className="space-y-2">
                      {Object.entries(showDetailModal.customFields).map(([key, value]) => (
                        <div key={key} className="flex justify-between text-sm">
                          <span className="text-gray-500 capitalize">{key.replace('_', ' ')}</span>
                          <span className="font-medium">{value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { Users } from 'lucide-react';