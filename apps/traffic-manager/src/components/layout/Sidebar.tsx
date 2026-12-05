'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Target,
  Bot,
  Users,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Zap,
  MessageSquare,
  Instagram,
  ShoppingBag,
  Shield,
  Bell,
  Moon,
  Sun,
} from 'lucide-react';
import { View, viewConfig } from '@/lib/views';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  currentView: View;
  onViewChange: (view: View) => void;
  views: View[];
  viewConfig: Record<View, { label: string; icon: string; href: string }>;
  tenant?: { id: string; name: string; logo?: string } | null;
}

const icons: Record<string, React.ComponentType<{ className?: string }>> = {
  'layout-dashboard': LayoutDashboard,
  target: Target,
  bot: Bot,
  users: Users,
  'bar-chart-3': BarChart3,
  settings: Settings,
  sparkles: Sparkles,
  zap: Zap,
  'message-square': MessageSquare,
  instagram: Instagram,
  'shopping-bag': ShoppingBag,
  shield: Shield,
  bell: Bell,
  moon: Moon,
  sun: Sun,
};

export function Sidebar({
  open,
  onClose,
  currentView,
  onViewChange,
  views,
  viewConfig,
  tenant,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();

  const navigationItems = [
    { key: 'overview', label: 'Visão Geral', icon: 'layout-dashboard', href: '/traffic' },
    { key: 'campaigns', label: 'Campanhas', icon: 'target', href: '/traffic/campaigns' },
    { key: 'automations', label: 'Automações Instagram', icon: 'bot', href: '/traffic/automations', badge: 'Novo' },
    { key: 'contacts', label: 'Contatos & Leads', icon: 'users', href: '/traffic/contacts' },
    { key: 'analytics', label: 'Analytics Avançado', icon: 'bar-chart-3', href: '/traffic/analytics' },
    { key: 'settings', label: 'Configurações', icon: 'settings', href: '/traffic/settings' },
  ];

  const platformItems = [
    { label: 'Meta Ads', icon: 'instagram', color: 'platform-meta' },
    { label: 'Google Ads', icon: 'shopping-bag', color: 'platform-google' },
    { label: 'TikTok Ads', icon: 'zap', color: 'platform-tiktok' },
  ];

  return (
    <aside
      className={`
        fixed left-0 top-0 h-screen z-50 bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800
        transition-all duration-300 ease-in-out
        ${open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        ${collapsed ? 'w-20' : 'w-64'}
      `}
      aria-label="Navegação principal"
    >
      <div className="flex flex-col h-full">
        {/* Logo & Tenant */}
        <div className="flex items-center justify-between h-16 px-4 border-b border-gray-200 dark:border-gray-800">
          {!collapsed && (
            <button onClick={() => onViewChange('overview')} className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-gradient-primary flex items-center justify-center">
                <Zap className="w-5 h-5 text-white" />
              </div>
              <span className="font-bold text-xl text-gray-900 dark:text-white">Véxora Traffic</span>
            </button>
          )}
          {collapsed && (
            <button onClick={() => onViewChange('overview')} className="flex justify-center">
              <div className="w-8 h-8 rounded-xl bg-gradient-primary flex items-center justify-center">
                <Zap className="w-5 h-5 text-white" />
              </div>
            </button>
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 transition-colors"
            aria-label={collapsed ? 'Expandir sidebar' : 'Colapsar sidebar'}
          >
            {collapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
          </button>
        </div>

        {/* Tenant Info */}
        {!collapsed && tenant && (
          <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-gradient-primary flex items-center justify-center text-white text-sm font-medium">
                {tenant.name.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{tenant.name}</p>
                <p className="text-xs text-gray-500">Plano: Pro</p>
              </div>
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Menu principal">
          {navigationItems.map((item) => {
            const Icon = icons[item.icon] ?? LayoutDashboard;
            const isActive = currentView === item.key;
            const href = viewConfig[item.key as View]?.href || item.href;

            return (
              <button
                key={item.key}
                onClick={() => { onViewChange(item.key as View); onClose(); }}
                className={`
                  flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200
                  ${isActive
                    ? 'bg-gradient-primary text-white shadow-lg'
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white'}
                  ${collapsed ? 'justify-center' : ''}
                `}
                aria-current={isActive ? 'page' : undefined}
                title={collapsed ? item.label : undefined}
              >
                <Icon className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
                {!collapsed && (
                  <>
                    <span>{item.label}</span>
                    {item.badge && (
                      <span className="ml-auto px-2 py-0.5 text-xs font-bold text-purple-600 bg-purple-100 dark:bg-purple-900/30 dark:text-purple-400 rounded-full">
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </nav>

        {/* Platform Status */}
        {!collapsed && (
          <div className="px-3 py-4 border-t border-gray-200 dark:border-gray-800">
            <p className="px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
              Plataformas Conectadas
            </p>
            <div className="space-y-2">
              {platformItems.map((platform) => (
                <div
                  key={platform.label}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  <span
                    className={`w-2 h-2 rounded-full ${platform.color} flex-shrink-0`}
                    aria-hidden="true"
                  />
                  <span className="text-sm text-gray-700 dark:text-gray-300 truncate">{platform.label}</span>
                  <span className="ml-auto w-2 h-2 rounded-full bg-green-500" aria-label={`${platform.label} conectada`} />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Bottom Actions */}
        <div className="p-3 border-t border-gray-200 dark:border-gray-800">
          {!collapsed ? (
            <div className="space-y-2">
              <button className="btn btn-outline w-full justify-start gap-3">
                <Bell className="w-5 h-5" />
                <span>Notificações</span>
                <span className="ml-auto badge badge-primary">3</span>
              </button>
              <button className="btn btn-ghost w-full justify-start gap-3 text-gray-600 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400">
                <Shield className="w-5 h-5" />
                <span>Segurança</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2 items-center">
              <button className="btn btn-ghost btn-icon" aria-label="Notificações">
                <Bell className="w-5 h-5" />
              </button>
              <button className="btn btn-ghost btn-icon text-gray-600 dark:text-gray-400 hover:text-red-600" aria-label="Segurança">
                <Shield className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}