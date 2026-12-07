'use client';

import { useState, useRef, useEffect } from 'react';
import {
  Menu,
  Search,
  Bell,
  Moon,
  Sun,
  User,
  LogOut,
  Settings,
  ChevronDown,
  Plus,
  Zap,
  ExternalLink,
} from 'lucide-react';
import { View, viewConfig } from '@/lib/views';
import { trafficApi } from '@/lib/api';

interface HeaderProps {
  currentView: View;
  viewConfig: Record<View, { label: string; icon: string; href: string }>;
  onMenuClick: () => void;
  onViewChange: (view: View) => void;
  user?: { name: string; email: string; avatar?: string } | null;
}

export function Header({
  currentView,
  viewConfig,
  onMenuClick,
  onViewChange,
  user,
}: HeaderProps) {
  const [darkMode, setDarkMode] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<Array<{ type: 'campaign' | 'contact'; id: string; name: string; subtitle?: string }>>([]);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = localStorage.getItem('darkMode');
    if (saved) {
      setDarkMode(saved === 'true');
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      setDarkMode(true);
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('darkMode', darkMode.toString());
  }, [darkMode]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!searchOpen || searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    setSearchLoading(true);
    const term = searchQuery.trim();
    const timer = setTimeout(async () => {
      try {
        const [campaignRes, contactRes] = await Promise.allSettled([
          trafficApi.campaigns.list({ search: term, limit: 5 }),
          trafficApi.contacts.list({ search: term, limit: 5 }),
        ]);
        if (cancelled) return;
        const campaigns = campaignRes.status === 'fulfilled'
          ? (Array.isArray(campaignRes.value) ? campaignRes.value : campaignRes.value?.campaigns || campaignRes.value?.data || [])
          : [];
        const contacts = contactRes.status === 'fulfilled'
          ? (Array.isArray(contactRes.value) ? contactRes.value : contactRes.value?.contacts || contactRes.value?.data || [])
          : [];
        setSearchResults([
          ...campaigns.slice(0, 4).map((c: any) => ({
            type: 'campaign' as const,
            id: c.id,
            name: c.name || 'Campanha',
            subtitle: `${c.platform || 'Plataforma'} • ${c.status || '—'}`,
          })),
          ...contacts.slice(0, 4).map((c: any) => ({
            type: 'contact' as const,
            id: c.id,
            name: c.fullName || c.username || 'Contato',
            subtitle: `@${c.username || ''}`,
          })),
        ]);
      } catch (error) {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      setSearchLoading(false);
    };
  }, [searchOpen, searchQuery]);

  const viewLabel = viewConfig[currentView]?.label || 'Dashboard';

  return (
    <header className="sticky top-0 z-40 bg-[color-mix(in_srgb,var(--panel)_88%_,transparent)] dark:bg-[color-mix(in_srgb,var(--panel)_88%_,transparent)] backdrop-blur-lg border-b border-[var(--line)]">
      <div className="flex items-center justify-between h-16 px-4 lg:px-6">
        {/* Left: Menu + Title */}
        <div className="flex items-center gap-4">
          <button
            onClick={onMenuClick}
            className="lg:hidden p-2 rounded-lg hover:bg-[var(--panel2)] text-[var(--muted)]"
            aria-label="Abrir menu"
          >
            <Menu className="w-6 h-6" />
          </button>

          <div className="hidden sm:flex items-center gap-2">
            <Zap className="w-5 h-5 text-[var(--primary)]" />
            <h1 className="text-lg font-bold text-[var(--text)]">{viewLabel}</h1>
          </div>

          <div className="hidden lg:flex items-center gap-1 bg-[var(--panel2)] rounded-xl px-2 py-1">
            {Object.entries(viewConfig).map(([key, config]) => (
              <button
                key={key}
                onClick={() => onViewChange(key as View)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                  key === currentView
                    ? 'bg-[var(--panel)] text-[var(--text)] shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--text)] dark:hover:text-[var(--text)]'
                }`}
              >
                {config.label}
              </button>
            ))}
          </div>
        </div>

        {/* Center: Search */}
        <div className="flex-1 max-w-xl mx-4 lg:mx-8">
          <div ref={searchRef} className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setSearchOpen(true)}
              placeholder="Buscar campanhas, contatos..."
              className="w-full px-4 py-2.5 pl-10 rounded-xl bg-[var(--panel2)] border border-[var(--line)] text-[var(--text)] placeholder-[var(--muted)] transition-all duration-200 focus:border-[var(--primary)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--primary)_30%_var(--panel))]"
              aria-label="Buscar"
            />

            {searchOpen && (
              <div className="absolute top-full left-0 right-0 mt-2 bg-[var(--panel)] border border-[var(--line)] rounded-xl shadow-xl overflow-hidden z-50 animate-slideDown">
                <div className="p-3 border-b border-[var(--line)]">
                  <p className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                    {searchQuery.trim().length >= 2 ? 'Resultados' : 'Buscar'}
                  </p>
                </div>
                <div className="max-h-60 overflow-y-auto">
                  {searchQuery.trim().length < 2 ? (
                    <p className="px-4 py-6 text-sm text-[var(--muted)] text-center">Digite ao menos 2 caracteres para buscar.</p>
                  ) : searchLoading ? (
                    <p className="px-4 py-6 text-sm text-[var(--muted)] text-center">Buscando…</p>
                  ) : searchResults.length === 0 ? (
                    <p className="px-4 py-6 text-sm text-[var(--muted)] text-center">Nenhum resultado encontrado.</p>
                  ) : (
                    searchResults.map((item) => (
                      <button
                        key={`${item.type}-${item.id}`}
                        onClick={() => {
                          onViewChange(item.type === 'campaign' ? 'campaigns' : 'contacts');
                          setSearchOpen(false);
                        }}
                        className="w-full px-4 py-3 hover:bg-[var(--panel2)] flex items-center gap-3 text-left border-b border-[var(--line)] last:border-0 transition-colors"
                      >
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--panel2)] text-[var(--primary)]">
                          {item.type === 'campaign' ? <Zap className="w-4 h-4" /> : <User className="w-4 h-4" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-[var(--text)] truncate">{item.name}</p>
                          <p className="text-xs text-[var(--muted)] truncate">{item.subtitle}</p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
                <div className="p-3 border-t border-[var(--line)]">
                  <button
                    onClick={() => {
                      onViewChange('campaigns');
                      setSearchOpen(false);
                    }}
                    className="w-full text-center text-sm text-[var(--primary)] font-medium hover:opacity-80 transition-opacity"
                  >
                    Ver campanhas
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Actions + User Menu */}
        <div className="flex items-center gap-2">
          {/* Create Campaign Button */}
          <button className="hidden sm:flex items-center gap-2 px-4 py-2 bg-gradient-primary text-white rounded-xl font-medium hover:opacity-90 transition-opacity shadow-lg" onClick={() => onViewChange('campaigns')}>
            <Plus className="w-4 h-4" />
            Nova Campanha
          </button>

          {/* Theme Toggle */}
          <button
            onClick={() => setDarkMode(!darkMode)}
            className="p-2.5 rounded-xl bg-[var(--panel2)] text-[var(--muted)] hover:bg-[color-mix(in_srgb,var(--panel2)_90%_,var(--panel))] transition-colors"
            aria-label={darkMode ? 'Modo claro' : 'Modo escuro'}
          >
            {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>

          {/* Notifications */}
          <button className="relative p-2.5 rounded-xl bg-[var(--panel2)] text-[var(--muted)] hover:bg-[color-mix(in_srgb,var(--panel2)_90%_,var(--panel))] transition-colors">
            <Bell className="w-5 h-5" />
            <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center">3</span>
          </button>

          {/* User Menu */}
          <div ref={userMenuRef} className="relative">
            <button
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-[var(--panel2)] transition-colors"
              aria-expanded={userMenuOpen}
              aria-haspopup="true"
            >
              <div className="w-8 h-8 rounded-full bg-gradient-primary flex items-center justify-center text-white font-medium">
                {user?.name?.charAt(0).toUpperCase() || 'U'}
              </div>
              <div className="hidden md:block text-left">
                <p className="text-sm font-medium text-[var(--text)]">{user?.name || 'Usuário'}</p>
                <p className="text-xs text-[var(--muted)]">{user?.email || 'email@exemplo.com'}</p>
              </div>
              <ChevronDown className="w-4 h-4 text-[var(--muted)] hidden md:block" />
            </button>

            {userMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-56 bg-[var(--panel)] border border-[var(--line)] rounded-xl shadow-xl overflow-hidden z-50 animate-scaleIn">
                <div className="px-4 py-3 border-b border-[var(--line)]">
                  <p className="font-medium text-[var(--text)]">{user?.name || 'Usuário'}</p>
                  <p className="text-sm text-[var(--muted)]">{user?.email || 'email@exemplo.com'}</p>
                </div>
                <nav className="py-2">
                  <button className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-[var(--muted)] hover:bg-[var(--panel2)] transition-colors">
                    <User className="w-5 h-5" />
                    Meu Perfil
                  </button>
                  <button className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-[var(--muted)] hover:bg-[var(--panel2)] transition-colors">
                    <Settings className="w-5 h-5" />
                    Configurações
                  </button>
                  <button className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-[var(--muted)] hover:bg-[var(--panel2)] transition-colors">
                    <ExternalLink className="w-5 h-5" />
                    Documentação
                  </button>
                </nav>
                <div className="border-t border-[var(--line)] p-2">
                  <button className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors">
                    <LogOut className="w-5 h-5" />
                    Sair
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}