'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Plus,
  LayoutDashboard,
  Plug,
  Rocket,
  Sun,
  Moon,
} from 'lucide-react';
const TrafficApp = dynamic(() => import('@/traffic/TrafficApp').then((m) => m.TrafficApp), {
  loading: () => (
    <div className="flex items-center gap-2 text-sm text-[var(--muted)]">
      <span className="spin h-4 w-4 rounded-full border-2 border-[var(--line)] border-t-[var(--blue)]" />
      Carregando Tráfego…
    </div>
  ),
});

import { ProjectList } from '@/components/studio/ProjectList';
import { ProjectDetail } from '@/components/studio/ProjectDetail';
import { PromptHome } from '@/components/studio/PromptHome';
import { listProjects, type Project } from '@/lib/studio-api';
import { useAuth } from '@/hooks/useAuth';
import { trafficApi } from '@/lib/api';
import { applyStudioAppearance, resolveThemeMode, type StudioAppearance } from '@/lib/appearance';

export default function StudioPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [appearance, setAppearance] = useState<StudioAppearance>({ primaryColor: '#4F46E5', themeMode: 'light' });
  const [mode, setMode] = useState<'studio' | 'traffic'>('studio');
  const { user, tenant } = useAuth();
  const canConfigure = ['OWNER', 'ADMIN', 'MANAGER'].includes((user?.role || '').toUpperCase());

  useEffect(() => {
    listProjects()
      .then(setProjects)
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const key = tenant?.slug ? `vexora:theme:${tenant.slug}` : 'vexora:theme';
      const saved = localStorage.getItem(key);
      setTheme(saved === 'dark' ? 'dark' : 'light');
    } catch { setTheme('light'); }
  }, [tenant?.slug]);

  // Aparência da empresa (claro por padrão; escuro só se a empresa ativou).
  useEffect(() => {
    if (!tenant?.id) return;
    let live = true;
    trafficApi.brand.get()
      .then((data) => {
        if (!live || !data) return;
        const next = data as StudioAppearance;
        const companyTheme = resolveThemeMode(next);
        setAppearance(next);
        document.documentElement.dataset.theme = companyTheme;
        applyStudioAppearance(next, companyTheme);
        setTheme(companyTheme);
      })
      .catch(() => { /* mantém o padrão claro */ });
    return () => { live = false; };
  }, [tenant?.id]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // O Tráfego embutido usa classes `dark:` e tokens próprios; mantém os dois em sincronia.
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      const key = tenant?.slug ? `vexora:theme:${tenant.slug}` : 'vexora:theme';
      localStorage.setItem(key, theme);
    } catch { /* ignora */ }
    applyStudioAppearance(appearance, theme);
  }, [theme, appearance, tenant?.slug]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (!canConfigure) return;
    void trafficApi.brand.update({
      primaryColor: appearance.primaryColor || '#4F46E5',
      themeMode: next,
    }).then((saved) => {
      if (saved) setAppearance((current) => ({ ...current, ...saved }));
    }).catch(() => { /* tema local permanece */ });
  };

  const selectedProject = projects.find((p) => p.id === selectedId) || null;

  return (
    <div className="min-h-screen">
      {mode === 'studio' ? (
      <header className="studio-topbar sticky top-0 z-10 flex items-center gap-3 border-b border-[var(--line)] px-4 py-3 backdrop-blur-md md:px-8">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#658aff] to-[#8d64ff] font-black text-white">V</div>
        <div className="min-w-0">
          <h1 className="m-0 text-base font-bold">Véxora Studio</h1>
          <p className="m-0 truncate text-xs text-[var(--muted)]">
            Social suite — tudo no navegador
          </p>
        </div>
        {canConfigure ? (
          <button type="button" className="btn secondary btn-sm ml-auto" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Mudar para tema Claro' : 'Mudar para tema Escuro'} title={theme === 'dark' ? 'Tema Claro' : 'Tema Escuro'}>
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        ) : null}
      </header>
      ) : null}
      {mode === 'traffic' ? (
        <TrafficApp onBackToStudio={() => setMode('studio')} />
      ) : (
        <main className="studio-grid mx-auto grid w-full max-w-[1320px] grid-cols-[240px_minmax(0,1fr)] items-start gap-4 p-4 pb-16">
          <div className="mod-nav panel">
            <div className="mod-group">
              <p className="mod-group-title">Criação</p>
              <button type="button" onClick={() => setSelectedId(null)}>
                <LayoutDashboard className="h-4 w-4" /> Visão geral
              </button>
              <button type="button" onClick={() => setSelectedId(null)}>
                <Plug className="h-4 w-4" /> Integrações
              </button>
            </div>
            <div className="mod-group">
              <p className="mod-group-title">Mídia</p>
              <button type="button" onClick={() => setMode('traffic')}>
                <Rocket className="h-4 w-4" /> Tráfego Pago
              </button>
            </div>
          </div>
          <div className="grid gap-4">
            {selectedProject ? (
              <ProjectDetail project={selectedProject} onBack={() => setSelectedId(null)} />
            ) : (
              <PromptHome onCreated={(project) => setProjects((p) => [...p, project])} />
            )}
            <ProjectList projects={projects} onSelect={(p) => setSelectedId(p.id)} />
          </div>
        </main>
      )}
    </div>
  );
}
