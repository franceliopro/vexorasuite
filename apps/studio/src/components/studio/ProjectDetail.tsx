'use client';
import { useEffect, useState } from 'react';
import { LayoutDashboard, Image, Globe, ExternalLink, Plus, Send, RotateCcw, Trash2 } from 'lucide-react';
import { Panel } from './Panel';
import { createLanding, createSitePreview, autopostCreative, publishCreative, type Project, type Creative, NETWORKS, THUMBS } from '@/lib/studio-api';

function Chip({ children, color, label }: { children?: React.ReactNode; color?: string; label?: string }) {
  return <span className="chip" style={{ borderColor: color, color }}>{label || children}</span>;
}

export function ProjectDetail({ project, onBack }: { project: Project; onBack: () => void }) {
  const [creatives, setCreatives] = useState<Creative[]>([]);
  const [siteUrl, setSiteUrl] = useState<string | null>(null);
  const [siteState, setSiteState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [siteError, setSiteError] = useState('');

  useEffect(() => {
    if (project.destination === 'PUBLIC_SITE') {
      // TODO: carregar criativos reais do projeto via API
      const saved = localStorage.getItem(`vexora:creatives:${project.id}`);
      if (saved) {
        try { setCreatives(JSON.parse(saved)); } catch {}
      }
    }
  }, [project.id]);

  async function generateCreatives() {
    const theme = prompt('Tema / nicho para as 6 artes:');
    const niche = prompt('Nichol (ex: estética, moda, food):');
    if (!theme || !niche) return;
    try {
      const items = await autopostCreative({ theme, niche });
      const mapped: Creative[] = items.map((c, i) => ({
        ...c,
        color: THUMBS[i % THUMBS.length] ?? '#7c9cff',
        storageUrl: c.storageUrl || undefined,
        remoteId: String(c.id),
        publishState: 'idle',
        publishError: undefined,
      }));
      setCreatives(mapped);
      localStorage.setItem(`vexora:creatives:${project.id}`, JSON.stringify(mapped));
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Falha ao gerar criativos');
    }
  }

  async function buildSite() {
    setSiteState('loading');
    setSiteError('');
    try {
      const { site, editorPath } = await createLanding(project.id);
      const preview = await createSitePreview(site.id);
      const url = `${process.env.NEXT_PUBLIC_API_URL || ''}${preview.path}`;
      setSiteUrl(url);
      setSiteState('ready');
    } catch (e) {
      setSiteState('error');
      setSiteError(e instanceof Error ? e.message : 'Falha ao criar site');
    }
  }

  function openSite() { if (siteUrl) window.open(siteUrl, '_blank'); }

  async function handlePublish(c: Creative) {
    const idx = creatives.findIndex(x => x.id === c.id);
    setCreatives(prev => prev.map((x, i) => i === idx ? { ...x, publishState: 'publishing' } : x));
    try {
      await publishCreative({ creativeId: String(c.id), networks: c.networks });
      setCreatives(prev => prev.map((x, i) => i === idx ? { ...x, publishState: 'published' } : x));
    } catch (e) {
      setCreatives(prev => prev.map((x, i) => i === idx ? { ...x, publishState: 'error', publishError: e instanceof Error ? e.message : 'Erro' } : x));
    }
  }

  function deleteCreative(id: number) {
    setCreatives(prev => prev.filter(c => c.id !== id));
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3">
        <button className="btn-icon" onClick={onBack} title="Voltar"><LayoutDashboard className="h-5 w-5" /></button>
        <h1 className="section-title">{project.title}</h1>
        <Chip label={project.status === 'DRAFT' ? 'Rascunho' : project.status} color="var(--blue)" />
      </div>

      <Panel title="Criativos (6 artes)" actions={
        <button className="btn" onClick={generateCreatives} disabled={creatives.length > 0}>
          <Plus className="h-4 w-4" /> {creatives.length ? 'Recriar 6 artes' : 'Gerar 6 artes'}
        </button>
      }>
        {creatives.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Nenhum criativo ainda. Clique em "Gerar 6 artes" com tema/nicho.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {creatives.map((c) => (
              <div key={c.id} className="card relative overflow-hidden" style={{ borderColor: c.color }}>
                <div className="aspect-[4/3] bg-[var(--panel2)] flex items-center justify-center">
                  {c.storageUrl ? <img src={c.storageUrl} alt="" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-[var(--muted)]">sem imagem</span>}
                </div>
                <div className="p-3 grid gap-2">
                  <p className="m-0 text-sm line-clamp-2">{c.caption}</p>
                  <div className="flex flex-wrap gap-1">
                    {c.networks.map(n => {
                      const net = NETWORKS.find(x => x.id === n);
                      return net ? <Chip key={n} color={net.color} label={net.label} /> : null;
                    })}
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                    <span>{c.day} às {c.time}</span>
                    <span className="flex items-center gap-1">
                      {c.publishState === 'publishing' && <span className="spin h-3 w-3 rounded-full border-2 border-[var(--line)] border-t-[var(--blue)]" />}
                      {c.publishState === 'published' && <Chip label="Publicado" color="var(--green)" />}
                      {c.publishState === 'error' && <Chip label="Erro" color="var(--red)" />}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button className="btn secondary btn-icon" onClick={() => handlePublish(c)} disabled={c.publishState === 'publishing'} title="Publicar"><Send className="h-4 w-4" /></button>
                    {c.storageUrl && <a className="btn secondary btn-icon" href={c.storageUrl} target="_blank" rel="noopener" title="Abrir imagem"><ExternalLink className="h-4 w-4" /></a>}
                    <button className="btn secondary btn-icon" onClick={() => deleteCreative(c.id)} title="Excluir"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  {c.publishState === 'error' && <p className="text-xs text-[var(--red)]">{c.publishError}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {project.destination === 'PUBLIC_SITE' && (
        <Panel title="Site (Landing)" actions={
          siteState === 'ready' ? (
            <button className="btn secondary" onClick={openSite}><ExternalLink className="h-4 w-4" /> Abrir site</button>
          ) : siteState === 'loading' ? (
            <span className="spin h-4 w-4 rounded-full border-2 border-[var(--line)] border-t-[var(--blue)]" />
          ) : (
            <button className="btn" onClick={buildSite}><Globe className="h-4 w-4" /> Criar site</button>
          )
        }>
          {siteState === 'idle' && <p className="text-sm text-[var(--muted)]">O site será gerado via stage "landing" e publicado em /api/public/sites/...</p>}
          {siteState === 'loading' && <p className="text-sm text-[var(--muted)]">Criando site e gerando preview…</p>}
          {siteState === 'error' && <p className="text-sm text-[var(--red)]">{siteError}</p>}
          {siteState === 'ready' && siteUrl && (
            <a href={siteUrl} target="_blank" rel="noopener" className="block aspect-video bg-[var(--panel2)] rounded-xl border border-[var(--line)] overflow-hidden">
              <iframe src={siteUrl} className="w-full h-full border-0" title="Preview do site" />
            </a>
          )}
        </Panel>
      )}
    </div>
  );
}