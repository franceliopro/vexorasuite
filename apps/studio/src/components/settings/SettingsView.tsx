'use client';

import { useState, useEffect } from 'react';
import { trafficApi } from '@/lib/api';
import { applyStudioAppearance, sanitizeHex } from '@/lib/appearance';
import {
  Instagram,
  Chrome,
  Music,
  ShoppingBag,
  Key,
  Globe,
  Bell,
  Shield,
  User,
  Palette,
  Database,
  Zap,
  Bot,
  MessageSquare,
  Star,
  Send,
  Phone,
  Mail,
  Save,
  Loader2,
  CheckCircle,
  AlertCircle,
  Eye,
  EyeOff,
  Copy,
  Plus,
  Trash2,
  TestTube,
  Wrench,
  ExternalLink,
  Clock,
  Edit,
  Target,
  Users,
  Download,
} from 'lucide-react';

interface IntegrationConfig {
  id: string;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  connected: boolean;
  config: Record<string, any>;
  lastSync?: string;
  scopes?: string[];
}

export function SettingsView({ tenantId }: { tenantId?: string }) {
  const [integrations, setIntegrations] = useState<IntegrationConfig[]>([]);
  const [loadingIntegrations, setLoadingIntegrations] = useState(false);
  const [activeTab, setActiveTab] = useState<'integrations' | 'automation' | 'webhooks' | 'team' | 'billing' | 'appearance'>('integrations');
  const [showToken, setShowToken] = useState<Record<string, boolean>>({});
  const [testingConnection, setTestingConnection] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [appearance, setAppearance] = useState<{
    primaryColor: string;
    themeMode: 'light' | 'dark';
    sidebarBackground: string;
    sidebarForeground: string;
    sidebarHover: string;
    sidebarBackgroundInDark: boolean;
  }>({
    primaryColor: '#4F46E5',
    themeMode: 'light',
    sidebarBackground: '',
    sidebarForeground: '',
    sidebarHover: '',
    sidebarBackgroundInDark: false,
  });
  const [appearanceBusy, setAppearanceBusy] = useState(false);
  const [appearanceNotice, setAppearanceNotice] = useState('');

  useEffect(() => {
    trafficApi.brand.get()
      .then((data) => {
        if (!data) return;
        const next = {
          primaryColor: data.primaryColor || '#4F46E5',
          themeMode: data.themeMode === 'dark' ? 'dark' as const : 'light' as const,
          sidebarBackground: data.sidebarBackground || '',
          sidebarForeground: data.sidebarForeground || '',
          sidebarHover: data.sidebarHover || '',
          sidebarBackgroundInDark: data.sidebarBackgroundInDark === true,
        };
        setAppearance(next);
        document.documentElement.dataset.theme = next.themeMode;
        document.documentElement.classList.toggle('dark', next.themeMode === 'dark');
        applyStudioAppearance(next, next.themeMode);
      })
      .catch(() => { /* mantém o padrão claro */ });
  }, []);

  const updateAppearance = (patch: Partial<typeof appearance>) => {
    setAppearance((current) => {
      const next = { ...current, ...patch };
      const mode = next.themeMode === 'dark' ? 'dark' : 'light';
      document.documentElement.dataset.theme = mode;
      document.documentElement.classList.toggle('dark', mode === 'dark');
      applyStudioAppearance(next, mode);
      return next;
    });
    setAppearanceNotice('');
  };

  const saveAppearance = async () => {
    setAppearanceBusy(true);
    setAppearanceNotice('');
    try {
      const saved = await trafficApi.brand.update({
        ...appearance,
        primaryColor: sanitizeHex(appearance.primaryColor) || '#4F46E5',
        sidebarBackground: sanitizeHex(appearance.sidebarBackground),
        sidebarForeground: sanitizeHex(appearance.sidebarForeground),
        sidebarHover: sanitizeHex(appearance.sidebarHover),
      });
      const next = { ...appearance, ...(saved || {}) } as typeof appearance;
      setAppearance(next);
      const mode = next.themeMode === 'dark' ? 'dark' : 'light';
      document.documentElement.dataset.theme = mode;
      document.documentElement.classList.toggle('dark', mode === 'dark');
      applyStudioAppearance(next, mode);
      setAppearanceNotice('Aparência salva para esta empresa.');
    } catch {
      setAppearanceNotice('Não foi possível salvar. Confirme sua permissão de administrador.');
    } finally {
      setAppearanceBusy(false);
    }
  };

  useEffect(() => {
    const loadIntegrations = async () => {
      setLoadingIntegrations(true);
      try {
        const res = await trafficApi.integrations.list();
        const raw = Array.isArray(res) ? res : (res?.data || res || []);
        const icons: Record<string, React.ComponentType<{ className?: string }>> = {
          meta: Instagram,
          google: Chrome,
          tiktok: Music,
          zernio: Bot,
          'instagram-graph': Instagram,
        };
        const colors: Record<string, string> = {
          meta: 'bg-blue-600',
          google: 'bg-blue-500',
          tiktok: 'bg-gray-900',
          zernio: 'bg-green-600',
          'instagram-graph': 'bg-pink-600',
        };
        const names: Record<string, string> = {
          meta: 'Meta Ads (Facebook/Instagram)',
          google: 'Google Ads',
          tiktok: 'TikTok Ads',
          zernio: 'Zernio (WhatsApp/Instagram API)',
          'instagram-graph': 'Instagram Graph API (Direto)',
        };
        setIntegrations(raw.map((p: any) => ({
          id: p.platform || p.id || '',
          name: names[p.platform || p.id] || p.platform || p.id || 'Integração',
          icon: icons[p.platform || p.id] || Zap,
          color: colors[p.platform || p.id] || 'bg-gray-600',
          connected: p.connected ?? p.status === 'active',
          config: p.config || {},
          lastSync: p.lastSync ?? p.updatedAt,
          scopes: p.scopes || [],
        })));
      } catch (e) {
        console.warn('Settings integrations unavailable', e);
        setIntegrations([]);
      } finally {
        setLoadingIntegrations(false);
      }
    };
    loadIntegrations();
  }, []);

  const tabs = [
    { id: 'integrations', label: 'Integrações', icon: Zap },
    { id: 'automation', label: 'Automação Instagram', icon: Bot },
    { id: 'webhooks', label: 'Webhooks', icon: Globe },
    { id: 'team', label: 'Equipe e Permissões', icon: User },
    { id: 'billing', label: 'Faturamento', icon: Database },
    { id: 'appearance', label: 'Aparência', icon: Palette },
  ];

  const handleTestConnection = async (integrationId: string) => {
    setTestingConnection(integrationId);
    try {
      await trafficApi.integrations.test(integrationId);
      alert(`Conexão com ${integrationId} testada com sucesso!`);
    } catch (e) {
      console.warn('Integration test failed', e);
      alert(`Falha ao testar conexão com ${integrationId}`);
    } finally {
      setTestingConnection(null);
    }
  };

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    alert('Copiado para a área de transferência!');
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Configurações</h2>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Gerencie integrações, automações, webhooks e preferências da conta
          </p>
        </div>
        <div className="flex items-center gap-3">
          {saved && <span className="text-sm text-green-600 dark:text-green-400 flex items-center gap-1"><CheckCircle className="w-4 h-4" /> Salvo!</span>}
          <button className="btn btn-primary" onClick={handleSave} disabled={saved}>
            <Save className="w-4 h-4" />
            {saved ? 'Salvo' : 'Salvar Alterações'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="card overflow-hidden">
        <div className="border-b border-gray-200 dark:border-gray-800">
          <nav className="flex overflow-x-auto" aria-label="Configurações">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  className={`flex items-center gap-2 px-6 py-4 text-sm font-medium border-b-2 transition-all whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'border-pink-500 text-pink-600 dark:text-pink-400'
                      : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:border-gray-300 dark:hover:border-gray-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Tab Content */}
        <div className="p-6">
          {/* Integrations Tab */}
          {activeTab === 'integrations' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Integrações de Plataformas de Anúncios</h3>
                <span className={`badge ${integrations.filter(i => i.connected).length > 0 ? 'badge-success' : 'badge-gray'}`}>
                  {integrations.filter(i => i.connected).length} de {integrations.length} conectadas
                </span>
              </div>

              {loadingIntegrations ? (
                <div className="flex items-center justify-center py-12">
                  <div className="spin h-6 w-6 rounded-full border-2 border-[var(--line)] border-t-[var(--primary)]" />
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {integrations.map((integration) => {
                    const Icon = integration.icon;
                    const scopes = integration.scopes || [];

                    return (
                      <div key={integration.id} className={`card p-6 border-2 ${integration.connected ? 'border-green-200 dark:border-green-800' : 'border-gray-200 dark:border-gray-700'}`}>
                        <div className="flex items-start justify-between mb-4">
                          <div className="flex items-center gap-3">
                            <div className={`p-3 rounded-xl ${integration.color} text-white`}>
                              <Icon className="w-6 h-6" />
                            </div>
                            <div>
                              <h4 className="font-semibold text-gray-900 dark:text-white">{integration.name}</h4>
                              <div className="flex items-center gap-2 mt-1">
                                <span className={`badge ${integration.connected ? 'badge-success' : 'badge-gray'}`}>
                                  {integration.connected ? 'Conectado' : 'Desconectado'}
                                </span>
                                {integration.lastSync && (
                                  <span className="text-xs text-gray-500">Última sync: {new Date(integration.lastSync).toLocaleString('pt-BR')}</span>
                                )}
                              </div>
                            </div>
                          </div>
                          {integration.connected && (
                            <button className="btn btn-ghost btn-icon btn-sm" onClick={() => handleTestConnection(integration.id)} disabled={testingConnection === integration.id}>
                              {testingConnection === integration.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wrench className="w-4 h-4" />}
                            </button>
                          )}
                        </div>

                        {integration.connected ? (
                          <div className="space-y-4">
                            <div>
                              <label className="label">ID da Conta / Identificador</label>
                              <div className="flex items-center gap-2">
                                <code className="flex-1 bg-gray-100 dark:bg-gray-800 px-3 py-2 rounded-lg text-sm font-mono">{integration.config.adAccountId || integration.config.customerId || integration.config.businessAccountId || integration.config.advertiserId || 'N/A'}</code>
                                <button className="btn btn-ghost btn-icon btn-sm" onClick={() => copyToClipboard(integration.config.adAccountId || integration.config.customerId || '')}><Copy className="w-4 h-4" /></button>
                              </div>
                            </div>

                            <div>
                              <label className="label">Access Token</label>
                              <div className="flex items-center gap-2">
                                <input
                                  type={showToken[integration.id] ? 'text' : 'password'}
                                  className="input flex-1 font-mono text-xs"
                                  value={integration.config.accessToken || integration.config.refreshToken || ''}
                                  readOnly
                                />
                                <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setShowToken(prev => ({ ...prev, [integration.id]: !prev[integration.id] }))}>
                                  {showToken[integration.id] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                                <button className="btn btn-ghost btn-icon btn-sm" onClick={() => copyToClipboard(integration.config.accessToken || integration.config.refreshToken || '')}><Copy className="w-4 h-4" /></button>
                              </div>
                              <p className="text-xs text-gray-500 mt-1">Expira em: {integration.config.tokenExpiresAt ? new Date(integration.config.tokenExpiresAt).toLocaleString('pt-BR') : 'Não informado'}</p>
                            </div>

                            {scopes.length > 0 && (
                              <div>
                                <label className="label flex items-center justify-between">
                                  Permissões (Scopes)
                                  <span className="badge badge-gray">{scopes.length}</span>
                                </label>
                                <div className="flex flex-wrap gap-1 mt-2">
                                  {scopes.map((scope, i) => (
                                    <span key={i} className="badge badge-gray text-xs px-2 py-1">{scope}</span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {integration.config.pixelIds && integration.config.pixelIds.length > 0 && (
                              <div>
                                <label className="label">Pixels Configurados</label>
                                <div className="flex flex-wrap gap-2">
                                  {integration.config.pixelIds.map((pixel: string, i: number) => (
                                    <span key={i} className="badge badge-blue text-sm">{pixel}</span>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="pt-4 border-t border-gray-200 dark:border-gray-800 flex justify-end gap-2">
                              <button className="btn btn-outline btn-sm" onClick={() => {}}><ExternalLink className="w-3.5 h-3.5" /> Gerenciar no Provedor</button>
                              <button className="btn btn-danger btn-sm" onClick={() => { if (confirm('Desconectar esta integração?')) alert('Desconectado!') }}><Trash2 className="w-3.5 h-3.5" /> Desconectar</button>
                            </div>
                          </div>
                        ) : (
                          <div className="text-center py-8">
                            <p className="text-gray-500 dark:text-gray-400 mb-4">Conecte sua conta para gerenciar campanhas e acessar dados em tempo real.</p>
                            <button className="btn btn-primary"><Plus className="w-4 h-4" /> Conectar {integration.name}</button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Add New Integration */}
                  <div className="card p-6 border-2 border-dashed border-gray-300 dark:border-gray-700">
                    <div className="text-center">
                      <Plus className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                      <h4 className="font-semibold text-gray-900 dark:text-white mb-2">Adicionar Nova Integração</h4>
                      <p className="text-gray-500 dark:text-gray-400 mb-4">Configure integrações personalizadas ou contas adicionais</p>
                      <div className="flex justify-center gap-3">
                        <button className="btn btn-outline"><Plus className="w-4 h-4" /> Meta Ads Adicional</button>
                        <button className="btn btn-outline"><Plus className="w-4 h-4" /> Google Ads Adicional</button>
                        <button className="btn btn-outline"><Plus className="w-4 h-4" /> TikTok Ads</button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Automation Tab */}
          {activeTab === 'automation' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Configurações de Automação Instagram</h3>
                <span className="badge badge-pink">Powered by Zernio + Graph API</span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* General Settings */}
                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><Bot className="w-5 h-5 text-pink-600" /> Configurações Gerais</h4>
                  <div className="space-y-4">
                    <div>
                      <label className="label flex items-center justify-between">
                        Automações Ativas
                        <span className="badge badge-primary">4 ativas</span>
                      </label>
                      <p className="text-sm text-gray-500 mt-1">Limite do plano: 10 automações simultâneas</p>
                    </div>
                    <div>
                      <label className="label">Limite Global de Ações/hora</label>
                      <input type="number" className="input w-auto" defaultValue={500} min={100} max={5000} />
                      <p className="text-sm text-gray-500 mt-1">Máximo de ações (comentários, DMs, follows) por hora em todas as automações</p>
                    </div>
                    <div>
                      <label className="label">Cooldown Padrão (minutos)</label>
                      <input type="number" className="input w-auto" defaultValue={1} min={0} max={60} />
                    </div>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Ativar respostas retroativas (últimas 24h) por padrão</span>
                    </label>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Follow-to-Unlock ativo por padrão</span>
                    </label>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Follow-up de alta conversão (2h) ativo por padrão</span>
                    </label>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" />
                      <span>Auto-curtir comentários processados</span>
                    </label>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Ocultar comentários de spam automaticamente</span>
                    </label>
                  </div>
                </div>

                {/* Working Hours */}
                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><Clock className="w-5 h-5 text-pink-600" /> Horário de Funcionamento Padrão</h4>
                  <div className="space-y-4">
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Respeitar horário comercial nas automações</span>
                    </label>
                    <div className="ml-8 space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                        <select className="input"><option value="America/Sao_Paulo">America/Sao_Paulo (BRT)</option><option value="UTC">UTC</option><option value="America/New_York">EST</option></select>
                        <input type="time" className="input" defaultValue="08:00" />
                        <input type="time" className="input" defaultValue="22:00" />
                      </div>
                      <p className="text-sm text-gray-500">Fuso horário | Início | Fim</p>
                      <div className="flex flex-wrap gap-2">
                        {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((day, i) => (
                          <label key={i} className="badge badge-primary cursor-pointer px-3 py-1">
                            <input type="checkbox" className="sr-only" defaultChecked={i < 5} />
                            {day}
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* DM Templates */}
                <div className="card p-6 lg:col-span-2">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><MessageSquare className="w-5 h-5 text-pink-600" /> Templates de Mensagem Padrão</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      { key: 'welcome', label: 'Boas-vindas (Novo Seguidor)', placeholder: 'Seja bem-vindo! 🎉 Use o cupom BEMVINDO10...' },
                      { key: 'comment_reply', label: 'Resposta Comentário', placeholder: 'Oi! 👋 Obrigado pelo interesse! Enviando link no direct...' },
                      { key: 'dm_with_button', label: 'DM com Botão', placeholder: 'Aqui está o link! 🛍️' },
                      { key: 'follow_up', label: 'Follow-up (2h)', placeholder: 'Ainda com dúvidas? Responda aqui que te ajudo! 😊' },
                      { key: 'rating_request', label: 'Solicitação Avaliação', placeholder: 'Como foi seu atendimento? ⭐ Avalie de 1 a 5!' },
                      { key: 'faq_fallback', label: 'Fallback FAQ', placeholder: 'Não entendi sua pergunta. Um atendente vai te responder em breve! 😊' },
                    ].map(t => (
                      <div key={t.key}>
                        <label className="label">{t.label}</label>
                        <textarea className="input min-h-[80px]" placeholder={t.placeholder} defaultValue={t.placeholder} />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Rate Limits */}
                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><Shield className="w-5 h-5 text-orange-600" /> Limites de Segurança</h4>
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="label">Máx. Comentários Respondidos/hora</label>
                        <input type="number" className="input w-full" defaultValue={200} />
                      </div>
                      <div>
                        <label className="label">Máx. DMs Enviadas/hora</label>
                        <input type="number" className="input w-full" defaultValue={100} />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="label">Máx. Follows/hora</label>
                        <input type="number" className="input w-full" defaultValue={50} />
                      </div>
                      <div>
                        <label className="label">Máx. Unfollows/hora</label>
                        <input type="number" className="input w-full" defaultValue={20} />
                      </div>
                    </div>
                    <div>
                      <label className="label">Delay Mínimo entre Ações (segundos)</label>
                      <input type="number" className="input w-auto" defaultValue={2} min={1} max={30} />
                    </div>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Pausar automação se limite excedido (retry automático)</span>
                    </label>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Alertar por email/webhook se erro crítico</span>
                    </label>
                  </div>
                </div>

                {/* Google Reviews Filter */}
                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><Star className="w-5 h-5 text-yellow-500" /> Filtro de Avaliações para Google</h4>
                  <p className="text-sm text-gray-500 mb-4">Configure quais avaliações de 5 estrelas são enviadas automaticamente para o Google Reviews</p>
                  <div className="space-y-4">
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Enviar apenas avaliações de 5★ para o Google</span>
                    </label>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Exigir comentário mínimo (não apenas estrelas)</span>
                    </label>
                    <div>
                      <label className="label">Tamanho mínimo do comentário (caracteres)</label>
                      <input type="number" className="input w-auto" defaultValue={10} min={0} max={500} />
                    </div>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" />
                      <span>Aprovação manual antes de enviar para Google (recomendado)</span>
                    </label>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Notificar equipe quando nova avaliação 5★ recebida</span>
                    </label>
                  </div>
                </div>

                {/* Auto-reply FAQ */}
                <div className="card p-6 lg:col-span-2">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><Bot className="w-5 h-5 text-pink-600" /> Base de Conhecimento (Auto-resposta FAQ)</h4>
                  <p className="text-sm text-gray-500 mb-4">Configure perguntas frequentes para resposta automática no Direct</p>
                  <div className="space-y-3" id="faq-list">
                    {[
                      { keyword: 'horário', response: 'Nosso horário: Seg-Sex 9h-18h, Sáb 9h-13h 🕐' },
                      { keyword: 'entrega', response: 'Entregamos para todo Brasil! Frete grátis acima de R$ 199 📦' },
                      { keyword: 'troca', response: 'Trocas em até 30 dias, sem custo! Basta responder este direct 🔄' },
                      { keyword: 'pagamento', response: 'Aceitamos PIX, cartão (até 12x) e boleto 💳' },
                      { keyword: 'rastreio', response: 'Seu código de rastreio será enviado por DM assim que o pedido for despachado 📦' },
                    ].map((faq, i) => (
                      <div key={i} className="flex gap-2 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
                        <input type="text" className="input w-1/4" placeholder="Palavra-chave" defaultValue={faq.keyword} />
                        <input type="text" className="input flex-1" placeholder="Resposta automática" defaultValue={faq.response} />
                        <button className="btn btn-ghost btn-icon btn-sm text-red-500"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    ))}
                  </div>
                  <button className="btn btn-outline mt-3"><Plus className="w-4 h-4" /> Adicionar FAQ</button>
                </div>
              </div>
            </div>
          )}

          {/* Webhooks Tab */}
          {activeTab === 'webhooks' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Configuração de Webhooks</h3>
                <button className="btn btn-primary"><Plus className="w-4 h-4" /> Novo Webhook</button>
              </div>

              <div className="card p-6">
                <h4 className="font-semibold text-gray-900 dark:text-white mb-4">URL Principal do Webhook</h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                  <div>
                    <label className="label">URL do Webhook</label>
                    <input type="url" className="input" placeholder="https://seu-dominio.com/webhooks/traffic" defaultValue="https://vexora.com/api/webhooks/traffic" />
                  </div>
                  <div>
                    <label className="label">Secret de Validação</label>
                    <div className="flex gap-2">
                      <input type="password" className="input flex-1 font-mono" defaultValue="whsec_abcdef123456..." readOnly />
                      <button className="btn btn-ghost btn-icon"><Copy className="w-4 h-4" /></button>
                      <button className="btn btn-ghost btn-icon"><Eye className="w-4 h-4" /></button>
                    </div>
                  </div>
                  <div>
                    <label className="label">Eventos Ativos</label>
                    <div className="flex flex-wrap gap-2">
                      {['campaign.created', 'campaign.updated', 'campaign.deleted', 'insights.daily', 'automation.triggered', 'automation.completed', 'contact.created', 'rating.received'].map(e => (
                        <span key={e} className="badge badge-primary text-xs">{e}</span>
                      ))}
                    </div>
                  </div>
                </div>
                <button className="btn btn-outline"><TestTube className="w-4 h-4" /> Testar Webhook</button>
              </div>

              <div className="card p-6">
                <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Webhooks por Plataforma</h4>
                <div className="space-y-4">
                  {[
                    { platform: 'Meta', events: ['ads.updated', 'lead.created', 'comment.created', 'message.received'], configured: true },
                    { platform: 'Google', events: ['campaign.performance', 'conversion.tracked'], configured: true },
                    { platform: 'TikTok', events: ['ad.performance', 'lead.created'], configured: false },
                    { platform: 'Zernio', events: ['message.received', 'comment.created', 'story.reply', 'live.comment'], configured: true },
                  ].map(p => (
                    <div key={p.platform} className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
                      <div className="flex items-center gap-4">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white ${p.platform === 'Meta' ? 'bg-blue-600' : p.platform === 'Google' ? 'bg-blue-500' : p.platform === 'TikTok' ? 'bg-gray-900' : 'bg-green-600'}`}>
                          {p.platform.charAt(0)}
                        </div>
                        <div>
                          <p className="font-medium text-gray-900 dark:text-white">{p.platform}</p>
                          <p className="text-sm text-gray-500">{p.events.length} eventos • {p.configured ? 'Configurado' : 'Não configurado'}</p>
                        </div>
                      </div>
                      <button className="btn btn-outline btn-sm">{p.configured ? 'Gerenciar' : 'Configurar'}</button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card p-6">
                <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Logs de Entrega Recentes</h4>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Timestamp</th>
                        <th>Evento</th>
                        <th>URL</th>
                        <th>Status</th>
                        <th>Tentativas</th>
                        <th>Latência</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { time: '2024-12-04 14:32:15', event: 'automation.completed', url: 'https://vexora.com/api/webhooks/traffic', status: '200 OK', retries: 1, latency: '145ms' },
                        { time: '2024-12-04 14:30:02', event: 'insights.daily', url: 'https://vexora.com/api/webhooks/traffic', status: '200 OK', retries: 1, latency: '230ms' },
                        { time: '2024-12-04 14:28:45', event: 'contact.created', url: 'https://vexora.com/api/webhooks/traffic', status: '200 OK', retries: 1, latency: '89ms' },
                        { time: '2024-12-04 14:25:10', event: 'campaign.updated', url: 'https://vexora.com/api/webhooks/traffic', status: '408 Timeout', retries: 3, latency: '30s' },
                        { time: '2024-12-04 14:20:00', event: 'message.received', url: 'https://vexora.com/api/webhooks/traffic', status: '200 OK', retries: 1, latency: '67ms' },
                      ].map((log, i) => (
                        <tr key={i}>
                          <td className="text-sm font-mono text-gray-500">{log.time}</td>
                          <td className="text-sm text-gray-900 dark:text-white">{log.event}</td>
                          <td className="text-sm text-gray-500 font-mono truncate max-w-xs">{log.url}</td>
                          <td><span className={`badge ${log.status.includes('200') ? 'badge-success' : 'badge-danger'}`}>{log.status}</span></td>
                          <td className="text-center text-sm">{log.retries}</td>
                          <td className="text-sm text-gray-500">{log.latency}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Team Tab */}
          {activeTab === 'team' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Equipe e Permissões</h3>
                <button className="btn btn-primary"><Plus className="w-4 h-4" /> Convidar Membro</button>
              </div>

              <div className="card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Membro</th>
                        <th>Função</th>
                        <th>Permissões</th>
                        <th>Último Acesso</th>
                        <th>Status</th>
                        <th>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { name: 'Francelio', email: 'francelio@vexora.com', role: 'Admin', permissions: ['Tudo'], lastAccess: 'Agora', status: 'Ativo' },
                        { name: 'João Silva', email: 'joao@empresa.com', role: 'Gerente de Tráfego', permissions: ['Campanhas', 'Analytics', 'Automações'], lastAccess: '2h atrás', status: 'Ativo' },
                        { name: 'Maria Santos', email: 'maria@empresa.com', role: 'Analista', permissions: ['Campanhas (leitura)', 'Analytics', 'Contatos'], lastAccess: '1 dia atrás', status: 'Ativo' },
                        { name: 'Pedro Costa', email: 'pedro@agencia.com', role: 'Agência Parceira', permissions: ['Campanhas', 'Relatórios'], lastAccess: '3 dias atrás', status: 'Pendente' },
                      ].map((member, i) => (
                        <tr key={i}>
                          <td>
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-gradient-primary flex items-center justify-center text-white font-medium">{member.name.charAt(0)}</div>
                              <div>
                                <p className="font-medium text-gray-900 dark:text-white">{member.name}</p>
                                <p className="text-sm text-gray-500">{member.email}</p>
                              </div>
                            </div>
                          </td>
                          <td><span className="badge badge-purple">{member.role}</span></td>
                          <td>
                            <div className="flex flex-wrap gap-1">
                              {member.permissions.map((p, i) => <span key={i} className="badge badge-gray text-xs">{p}</span>)}
                            </div>
                          </td>
                          <td className="text-sm text-gray-500">{member.lastAccess}</td>
                          <td><span className={`badge ${member.status === 'Ativo' ? 'badge-success' : 'badge-warning'}`}>{member.status}</span></td>
                          <td>
                            <button className="btn btn-ghost btn-icon btn-sm"><Edit className="w-4 h-4" /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card p-6">
                <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Funções Personalizadas</h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    { name: 'Gerente de Tráfego', perms: ['Criar/Editar Campanhas', 'Ver Analytics', 'Gerenciar Automações', 'Exportar Relatórios'] },
                    { name: 'Analista de Performance', perms: ['Ver Campanhas', 'Ver Analytics', 'Exportar Relatórios'] },
                    { name: 'Atendente de Suporte', perms: ['Ver Contatos', 'Responder DMs', 'Ver Conversas', 'Gerenciar Tags'] },
                  ].map((role, i) => (
                    <div key={i} className="card p-4 border border-gray-200 dark:border-gray-700">
                      <h5 className="font-medium text-gray-900 dark:text-white mb-3">{role.name}</h5>
                      <ul className="space-y-1 text-sm text-gray-600 dark:text-gray-400">
                        {role.perms.map((p, i) => <li key={i} className="flex items-center gap-2"><CheckCircle className="w-3.5 h-3.5 text-green-500" /> {p}</li>)}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Billing Tab */}
          {activeTab === 'billing' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Faturamento e Plano</h3>
                <span className="badge badge-success">Plano Pro Ativo</span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Plano Atual</h4>
                  <div className="bg-gradient-to-r from-pink-500 to-purple-600 rounded-2xl p-6 text-white mb-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-pink-100">Plano</p>
                        <p className="text-3xl font-bold">Pro</p>
                      </div>
                      <div className="text-right">
                        <p className="text-pink-100">Renovação</p>
                        <p className="text-xl font-bold">15/01/2025</p>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                    {[
                      { label: 'Campanhas Ativas', value: 'Ilimitadas', icon: Target },
                      { label: 'Automações', value: '10 simultâneas', icon: Bot },
                      { label: 'Contatos', value: '50.000/mês', icon: Users },
                      { label: 'API Calls', value: '100.000/dia', icon: Zap },
                    ].map((feature, i) => (
                      <div key={i} className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
                        <p className="text-sm text-gray-500">{feature.label}</p>
                        <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">{feature.value}</p>
                      </div>
                    ))}
                  </div>
                  <button className="btn btn-outline"><ExternalLink className="w-4 h-4" /> Ver Detalhes do Plano</button>
                </div>

                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Faturas Recentes</h4>
                  <div className="space-y-3">
                    {[
                      { date: '01/12/2024', amount: 'R$ 297,00', status: 'Paga', invoice: 'INV-2024-001' },
                      { date: '01/11/2024', amount: 'R$ 297,00', status: 'Paga', invoice: 'INV-2024-002' },
                      { date: '01/10/2024', amount: 'R$ 297,00', status: 'Paga', invoice: 'INV-2024-003' },
                    ].map((inv, i) => (
                      <div key={i} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
                        <div>
                          <p className="font-medium text-gray-900 dark:text-white">{inv.invoice}</p>
                          <p className="text-sm text-gray-500">{inv.date}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-gray-900 dark:text-white">{inv.amount}</p>
                          <span className="badge badge-success text-xs">{inv.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button className="btn btn-ghost btn-sm w-full mt-3">Ver Todas Faturas</button>
                </div>
              </div>

              <div className="card p-6">
                <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Método de Pagamento</h4>
                <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-8 rounded bg-gradient-to-r from-blue-600 to-blue-400 flex items-center justify-center text-white font-bold text-xs">VISA</div>
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">Cartão final 4242</p>
                      <p className="text-sm text-gray-500">Expira 12/2026</p>
                    </div>
                  </div>
                  <button className="btn btn-outline btn-sm">Atualizar</button>
                </div>
              </div>
            </div>
          )}

          {/* Appearance Tab */}
          {activeTab === 'appearance' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Aparência e Preferências</h3>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><Palette className="w-5 h-5" /> Aparência da empresa</h4>
                  <div className="space-y-4">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        className="mt-1 w-4 h-4"
                        checked={appearance.themeMode === 'dark'}
                        onChange={e => updateAppearance({ themeMode: e.target.checked ? 'dark' : 'light' })}
                      />
                      <span>
                        <span className="block font-medium text-gray-900 dark:text-white">Ativar modo escuro</span>
                        <span className="block text-sm text-gray-500 dark:text-gray-400">O claro é o padrão. Esta escolha vale só para esta empresa.</span>
                      </span>
                    </label>
                    <div>
                      <label className="label">Cor principal</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          className="w-10 h-10 rounded border border-gray-300 bg-transparent p-0"
                          value={appearance.primaryColor}
                          onChange={e => updateAppearance({ primaryColor: e.target.value.toUpperCase() })}
                          aria-label="Cor principal"
                        />
                        <input
                          type="text"
                          className="input w-32"
                          value={appearance.primaryColor}
                          maxLength={7}
                          onChange={e => updateAppearance({ primaryColor: e.target.value })}
                          aria-label="Cor principal em hexadecimal"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="label">Fundo da sidebar (modo claro)</label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="color"
                          className="w-10 h-10 rounded border border-gray-300 bg-transparent p-0"
                          value={appearance.sidebarBackground || '#FFFFFF'}
                          onChange={e => updateAppearance({ sidebarBackground: e.target.value.toUpperCase() })}
                          aria-label="Cor de fundo da sidebar"
                        />
                        <input
                          type="text"
                          className="input w-32"
                          placeholder="#FFFFFF"
                          value={appearance.sidebarBackground}
                          maxLength={7}
                          onChange={e => updateAppearance({ sidebarBackground: e.target.value.toUpperCase() })}
                          aria-label="Cor de fundo da sidebar em hexadecimal"
                        />
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => updateAppearance({ sidebarBackground: '', sidebarForeground: '', sidebarHover: '', sidebarBackgroundInDark: false })}
                        >
                          Limpar
                        </button>
                      </div>
                    </div>
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        className="mt-1 w-4 h-4"
                        checked={appearance.sidebarBackgroundInDark}
                        disabled={!appearance.sidebarBackground}
                        onChange={e => updateAppearance({ sidebarBackgroundInDark: e.target.checked })}
                      />
                      <span>
                        <span className="block font-medium text-gray-900 dark:text-white">Aplicar a cor da sidebar também no modo escuro</span>
                        <span className="block text-sm text-gray-500 dark:text-gray-400">Sem marcar, o modo escuro mantém a sidebar padrão.</span>
                      </span>
                    </label>
                    <div className="pt-4 border-t border-gray-200 dark:border-gray-800 flex flex-wrap items-center gap-3">
                      <button type="button" className="btn btn-primary" onClick={() => void saveAppearance()} disabled={appearanceBusy}>
                        {appearanceBusy ? 'Salvando…' : 'Salvar aparência'}
                      </button>
                      {appearanceNotice ? <span className="text-sm text-gray-500 dark:text-gray-400">{appearanceNotice}</span> : null}
                    </div>
                  </div>
                </div>

                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><Bell className="w-5 h-5" /> Notificações</h4>
                  <div className="space-y-3">
                    {[
                      'Notificações de campanha (aprovação, rejeição, pausa)',
                      'Alertas de gasto (limite diário atingido)',
                      'Relatórios diários por email',
                      'Novos leads de automações',
                      'Avaliações 5★ recebidas',
                      'Erros de sincronização de API',
                      'Webhooks com falha de entrega',
                    ].map((notif, i) => (
                      <label key={i} className="flex items-center gap-3 cursor-pointer">
                        <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked={i < 4} />
                        <span className="text-sm text-gray-700 dark:text-gray-300">{notif}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><Database className="w-5 h-5" /> Dados e Privacidade</h4>
                  <div className="space-y-3">
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Manter histórico de insights por 2 anos</span>
                    </label>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Anonimizar dados de contatos inativos &gt; 1 ano</span>
                    </label>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" />
                      <span>Permitir uso de dados para melhoria de modelos (anônimo)</span>
                    </label>
                    <div className="pt-4 border-t border-gray-200 dark:border-gray-800 flex gap-3">
                      <button className="btn btn-outline"><Download className="w-4 h-4" /> Exportar Meus Dados</button>
                      <button className="btn btn-danger"><Trash2 className="w-4 h-4" /> Excluir Conta</button>
                    </div>
                  </div>
                </div>

                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><Zap className="w-5 h-5" /> Performance</h4>
                  <div className="space-y-3">
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Auto-refresh de dashboards (30s)</span>
                    </label>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" defaultChecked />
                      <span>Carregamento preguiçoso de gráficos pesados</span>
                    </label>
                    <label className="label flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 rounded border-gray-300 text-pink-600 focus:ring-pink-500" />
                      <span>Modo economia de dados (menos requests)</span>
                    </label>
                    <div>
                      <label className="label">Idioma</label>
                      <select className="input w-auto">
                        <option value="pt-BR">Português (Brasil)</option>
                        <option value="en-US">English (US)</option>
                        <option value="es-ES">Español</option>
                      </select>
                    </div>
                    <div>
                      <label className="label">Fuso Horário</label>
                      <select className="input w-auto">
                        <option value="America/Sao_Paulo">America/Sao_Paulo (BRT)</option>
                        <option value="UTC">UTC</option>
                        <option value="America/New_York">America/New_York (EST)</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}