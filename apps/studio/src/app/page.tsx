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

export default function StudioPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [mode, setMode] = useState<'studio' | 'traffic'>('studio');

  useEffect(() => {
    listProjects()
      .then(setProjects)
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('vexora:theme');
      if (saved === 'light' || saved === 'dark') { setTheme(saved); document.documentElement.dataset.theme = saved; }
    } catch { /* ignora */ }
  }, []);

  const toggleTheme = () => setTheme((t) => {
    const next = t === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('vexora:theme', next); } catch { /* ignora */ }
    return next;
  });

  const selectedProject = projects.find((p) => p.id === selectedId) || null;

  return (
    <div className="min-h-screen">
      <header className="studio-topbar sticky top-0 z-10 flex items-center gap-3 border-b border-[var(--line)] px-4 py-3 backdrop-blur-md md:px-8">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#658aff] to-[#8d64ff] font-black text-white">V</div>
        <div className="min-w-0">
          <h1 className="m-0 text-base font-bold">{mode === 'traffic' ? 'Tráfego Pago' : 'Véxora Studio'}</h1>
          <p className="m-0 truncate text-xs text-[var(--muted)]">
            {mode === 'traffic' ? 'Campanhas, automações, contatos e insights' : 'Social suite — tudo no navegador'}
          </p>
        </div>
        <button type="button" className="btn secondary btn-sm ml-auto" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Mudar para tema Claro' : 'Mudar para tema Escuro'} title={theme === 'dark' ? 'Tema Claro' : 'Tema Escuro'}>
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>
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
