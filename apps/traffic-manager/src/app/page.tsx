'use client';

import { useState } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { DashboardOverview } from '@/components/dashboard/DashboardOverview';
import { CampaignsView } from '@/components/campaigns/CampaignsView';
import { AutomationsView } from '@/components/automations/AutomationsView';
import { ContactsView } from '@/components/contacts/ContactsView';
import { AnalyticsView } from '@/components/analytics/AnalyticsView';
import { SettingsView } from '@/components/settings/SettingsView';
import { useAuth } from '@/hooks/useAuth';

type View = 'overview' | 'campaigns' | 'automations' | 'contacts' | 'analytics' | 'settings';

const viewConfig: Record<View, { label: string; icon: string; href: string }> = {
  overview: { label: 'Visão Geral', icon: 'layout-dashboard', href: '/traffic' },
  campaigns: { label: 'Campanhas', icon: 'target', href: '/traffic/campaigns' },
  automations: { label: 'Automações', icon: 'bot', href: '/traffic/automations' },
  contacts: { label: 'Contatos', icon: 'users', href: '/traffic/contacts' },
  analytics: { label: 'Analytics', icon: 'bar-chart-3', href: '/traffic/analytics' },
  settings: { label: 'Configurações', icon: 'settings', href: '/traffic/settings' },
};

export default function TrafficManagerPage() {
  const [currentView, setCurrentView] = useState<View>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const { user, tenant } = useAuth();

  const views: View[] = ['overview', 'campaigns', 'automations', 'contacts', 'analytics', 'settings'];

  const renderView = () => {
    switch (currentView) {
      case 'overview':
        return <DashboardOverview tenantId={tenant?.id} />;
      case 'campaigns':
        return <CampaignsView tenantId={tenant?.id} />;
      case 'automations':
        return <AutomationsView tenantId={tenant?.id} />;
      case 'contacts':
        return <ContactsView tenantId={tenant?.id} />;
      case 'analytics':
        return <AnalyticsView tenantId={tenant?.id} />;
      case 'settings':
        return <SettingsView tenantId={tenant?.id} />;
      default:
        return <DashboardOverview tenantId={tenant?.id} />;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        currentView={currentView}
        onViewChange={setCurrentView}
        views={views}
        viewConfig={viewConfig}
        tenant={tenant}
      />

      <div className={`lg:pl-64 transition-all duration-300 ${sidebarOpen ? 'pl-64' : 'pl-0'}`}>
        <Header
          currentView={currentView}
          viewConfig={viewConfig}
          onMenuClick={() => setSidebarOpen(true)}
          user={user}
        />

        <main className="p-4 lg:p-6 lg:pb-20 animate-fadeIn">
          <div className="max-w-full mx-auto">
            {renderView()}
          </div>
        </main>
      </div>

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
    </div>
  );
}