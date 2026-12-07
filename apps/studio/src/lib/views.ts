export type View = 'overview' | 'campaigns' | 'automations' | 'contacts' | 'analytics' | 'settings';

export const viewConfig: Record<View, { label: string; icon: string; href: string }> = {
  overview: { label: 'Visão Geral', icon: 'layout-dashboard', href: '/studio/overview' },
  campaigns: { label: 'Campanhas', icon: 'target', href: '/studio/campaigns' },
  automations: { label: 'Automações', icon: 'bot', href: '/studio/automations' },
  contacts: { label: 'Contatos', icon: 'users', href: '/studio/contacts' },
  analytics: { label: 'Analytics', icon: 'bar-chart-3', href: '/studio/analytics' },
  settings: { label: 'Configurações', icon: 'settings', href: '/studio/settings' },
};