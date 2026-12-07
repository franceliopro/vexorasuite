'use client';
import { Panel } from './Panel';
import type { Project } from '@/lib/studio-api';

export function ProjectList({
  projects,
  onSelect,
}: {
  projects: Project[];
  onSelect: (p: Project) => void;
}) {
  return (
    <Panel>
      <div className="flex items-center gap-2"><h2 className="m-0 text-base font-bold">Projetos</h2></div>
      <div className="grid gap-2">
        {projects.length === 0 ? (
          <p className="text-xs text-[var(--muted)]">Nenhum projeto ainda. Crie o primeiro na tela de prompt.</p>
        ) : (
          projects.map((p) => (
            <button
              key={p.id}
              type="button"
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--line)] p-3 text-left transition hover:border-[var(--blue)]"
              onClick={() => onSelect(p)}
            >
              <div className="min-w-0">
                <strong className="block truncate text-sm">{p.title}</strong>
                <p className="m-0 truncate text-xs text-[var(--muted)]">{p.objective}</p>
              </div>
              <span className="chip shrink-0 text-[10px]">{p.status === 'DRAFT' ? 'Rascunho' : p.status}</span>
            </button>
          ))
        )}
      </div>
    </Panel>
  );
}