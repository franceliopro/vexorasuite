export type View = 'overview' | 'campaigns' | 'automations' | 'contacts' | 'analytics' | 'settings';

export const viewConfig: Record<View, { label: string; icon: string; href: string }> = {
  overview: { label: 'Visão Geral', icon: 'layout-dashboard', href: '/traffic' },
  campaigns: { label: 'Campanhas', icon: 'target', href: '/traffic/campaigns' },
  automations: { label: 'Automações', icon: 'bot', href: '/traffic/automations' },
  contacts: { label: 'Contatos', icon: 'users', href: '/traffic/contacts' },
  analytics: { label: 'Analytics', icon: 'bar-chart-3', href: '/traffic/analytics' },
  settings: { label: 'Configurações', icon: 'settings', href: '/traffic/settings' },
};