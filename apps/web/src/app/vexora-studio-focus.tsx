"use client";

import { useEffect, useState } from "react";
import { Check, Circle, LoaderCircle, Maximize2, X } from "lucide-react";

type Project = { id: string; title: string; workflow?: any };

const agents = [
  { id: "research", name: "Pesquisador", caption: "Fontes atuais e contexto" },
  { id: "copy", name: "Copywriter", caption: "Textos e chamadas" },
  { id: "art", name: "Diretor de arte", caption: "Direção visual" },
  { id: "landing", name: "Construtor", caption: "Estrutura e páginas" },
  { id: "review", name: "Revisor", caption: "Checagem final" },
] as const;

const overlayTw = "fixed inset-0 z-50 flex flex-col bg-surface";
const stepBase = "flex items-start gap-3 rounded-token border p-3 text-small";
const stepIdle = "border-line bg-surface-2 text-ink-secondary";
const stepDone = "border-emerald-300 bg-emerald-50 text-emerald-900";
const stepRunning = "border-amber-300 bg-amber-50 text-amber-900";

/** Tela cheia do Studio: esteira dos agentes e prévia navegável da página gerada. */
export function StudioFocus({ project, onClose }: { project: Project; onClose: () => void }) {
  const [previewUrl, setPreviewUrl] = useState("");
  const steps = project.workflow?.steps || {};
  const outputs = project.workflow?.outputs || {};

  useEffect(() => {
    const landing = outputs.landing;
    if (landing?.editorPath) setPreviewUrl(landing.editorPath);
    else if (landing?.siteId) setPreviewUrl("/?module=Sites&siteId=" + landing.siteId);
  }, [outputs.landing]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className={overlayTw} role="dialog" aria-modal="true" aria-label={"Esteira de criação: " + project.title}>
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-blue-700">Véxora Studio</p>
          <h2 className="m-0 truncate text-body-lg font-bold">{project.title}</h2>
        </div>
        <button type="button" className="inline-flex min-h-control items-center gap-2 rounded-token-sm border border-line bg-surface-2 px-3 text-body font-bold text-ink" onClick={onClose}>
          <X size={16} aria-hidden="true" /> Fechar
        </button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-0 overflow-auto lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
        <aside className="grid content-start gap-2 border-b border-line p-4 lg:border-b-0 lg:border-r">
          <p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-ink-secondary">Esteira dos agentes</p>
          {agents.map((agent) => {
            const state = steps[agent.id]?.status;
            const done = state === "complete";
            const running = state === "running";
            return (
              <div key={agent.id} className={`${stepBase} ${done ? stepDone : running ? stepRunning : stepIdle}`}>
                {done ? <Check size={16} aria-hidden="true" /> : running ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
                <span><strong className="block text-body font-bold">{agent.name}</strong>{agent.caption}</span>
              </div>
            );
          })}
          <p className="m-0 text-2xs text-ink-secondary">Nada é publicado sem sua aprovação. A prévia abre a página gerada no editor de Sites.</p>
        </aside>

        <section className="grid min-h-0 content-start gap-2 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-ink-secondary">Prévia da página</p>
            {previewUrl && <a className="inline-flex items-center gap-2 text-small font-bold text-blue-700" href={previewUrl} target="_blank" rel="noreferrer"><Maximize2 size={14} aria-hidden="true" /> Abrir em tela cheia</a>}
          </div>
          {previewUrl
            ? <iframe title={"Prévia de " + project.title} src={previewUrl} className="h-[calc(100dvh-11rem)] w-full rounded-token border border-line bg-white" />
            : <div className="grid h-[calc(100dvh-11rem)] place-items-center rounded-token border border-dashed border-line bg-surface-2 text-small text-ink-secondary">A prévia aparece depois da etapa Construtor.</div>}
        </section>
      </div>
    </div>
  );
}