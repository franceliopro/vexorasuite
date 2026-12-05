"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Circle, LoaderCircle, Maximize2, RefreshCw, Sparkles, Trash2, X } from "lucide-react";

type Project = { id: string; title: string; objective?: string; deliverable?: string; destination: string; status: string; createdAt: string; workflow?: any };

type StageId = "research" | "copy" | "art" | "landing" | "review";

const agents: { id: string; stage: StageId; name: string; caption: string }[] = [
  { id: "research", stage: "research", name: "Pesquisador", caption: "Fontes atuais e contexto de mercado" },
  { id: "strategy", stage: "strategy", name: "Estrategista", caption: "Público, promessa e ângulo" },
  { id: "copy", stage: "copy", name: "Copywriter", caption: "Títulos, textos e chamadas" },
  { id: "build", stage: "landing", name: "Construtor", caption: "Estrutura do projeto Astro e páginas" },
  { id: "design", stage: "art", name: "Designer", caption: "Direção visual e imagens" },
];

const primaryTw = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm bg-blue-600 px-4 text-body font-bold text-white shadow-token-sm transition-colors hover:bg-blue-700 disabled:opacity-60";
const secondaryTw = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm border border-line bg-surface-2 px-4 text-body font-bold text-ink transition-colors hover:border-blue-600 disabled:opacity-60";
const fieldTw = "min-h-control w-full rounded-token-sm border border-line bg-surface-2 px-3 text-body text-ink outline-hidden focus:border-blue-600";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api/backend/" + path, { cache: "no-store", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Não foi possível concluir.");
  return data as T;
}

/** Studio no formato do modelo aprovado: briefing, esteira de agentes e prévia navegável. */
export function StudioBoard({ canManage }: { canManage: boolean }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState("");
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [deliverable, setDeliverable] = useState("Arte ou publicação");
  const [destination, setDestination] = useState("PUBLIC_SITE");
  const [fullScreen, setFullScreen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setProjects(await request<Project[]>("studio/projects")); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao carregar projetos."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selected = projects.find((project) => project.id === selectedId) || null;
  const steps = selected?.workflow?.steps || {};
  const outputs = selected?.workflow?.outputs || {};
  const landing = outputs.landing;
  const previewUrl = landing?.editorPath || (landing?.siteId ? "/?module=Sites&siteId=" + landing.siteId : "");

  useEffect(() => {
    if (!fullScreen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setFullScreen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [fullScreen]);

  const createProject = async () => {
    if (!objective.trim()) { setNotice("Descreva o que quer criar."); return; }
    setCreating(true); setNotice("");
    try {
      const created = await request<Project>("studio/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: title.trim() || objective.trim().slice(0, 60), objective: objective.trim(), deliverable, destination }),
      });
      setTitle(""); setObjective("");
      setNotice("Projeto criado. Execute as etapas.");
      await load();
      setSelectedId(created.id);
      void runStage(created.id, "research");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao criar projeto."); }
    finally { setCreating(false); }
  };

  const runStage = async (projectId: string, stage: StageId) => {
    setBusy(stage); setError(""); setNotice("");
    try {
      await request(`studio/projects/${projectId}/stage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ stage }),
      });
      setNotice("Etapa concluída.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao executar etapa."); }
    finally { setBusy(""); }
  };

  const removeProject = async (id: string) => {
    if (!confirm("Excluir este projeto?")) return;
    setBusy("delete");
    try {
      await request(`studio/projects/${id}`, { method: "DELETE" });
      if (selectedId === id) setSelectedId("");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao excluir."); }
    finally { setBusy(""); }
  };

  return (
    <div className="grid min-w-0 gap-token">
      <header className="grid gap-3 rounded-token-lg border border-blue-200 bg-blue-50 p-pad">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-blue-700">Véxora Studio</p>
            <h1 className="m-0 text-h2 font-extrabold text-slate-950">Seu estúdio de conteúdo e páginas</h1>
          </div>
          <span className="rounded-full border border-blue-200 bg-white px-3 py-1 text-2xs font-bold text-blue-800">Nada é publicado sem sua aprovação</span>
        </div>
        <textarea className="min-h-24 w-full rounded-token border border-blue-200 bg-white p-3 text-body text-slate-950 outline-hidden focus:border-blue-600" rows={3} maxLength={2000} value={objective} onChange={(event) => setObjective(event.target.value)} placeholder="Descreva o que quer criar. Ex.: Divulgar a aula experimental de piano para adultos iniciantes, com agendamento pelo WhatsApp." />
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={fieldTw}>Nome<input className={fieldTw} value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="Opcional" /></label>
          <label className={fieldTw}>O que criar?<select className={fieldTw} value={deliverable} onChange={(event) => setDeliverable(event.target.value)}>{["Arte ou publicação", "Vídeo", "Site"].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className={fieldTw}>Destino<select className={fieldTw} value={destination} onChange={(event) => setDestination(event.target.value)}><option value="PUBLIC_SITE">Site ou formulário</option><option value="SOCIAL">Redes sociais</option><option value="CONVERSATION">Conversas da Véxora</option></select></label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={primaryTw} onClick={() => void createProject()} disabled={creating || !canManage || !objective.trim()}><Sparkles size={16} aria-hidden="true" /> {creating ? "Criando..." : "Criar e executar"}</button>
          <button type="button" className={secondaryTw} onClick={() => void load()} disabled={loading}><RefreshCw size={16} aria-hidden="true" /> Atualizar</button>
        </div>
      </header>

      {error && <p role="alert" className="m-0 rounded-token border border-red-300 bg-red-50 p-3 text-body text-red-800">{error}</p>}
      {notice && <p role="status" className="m-0 rounded-token border border-blue-200 bg-blue-50 p-3 text-body text-blue-900">{notice}</p>}

      <div className="grid min-w-0 gap-token lg:grid-cols-[minmax(17rem,20rem)_minmax(0,1fr)]">
        <aside className="grid content-start gap-3 rounded-token-lg border border-line bg-surface p-pad text-ink shadow-token-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 text-body-lg font-bold">Projetos</h2>
            <span className="text-2xs text-ink-secondary">{projects.length}</span>
          </div>
          {loading ? <p className="m-0 text-small text-ink-secondary">Carregando…</p> : projects.length === 0 ? <p className="m-0 text-small text-ink-secondary">Nenhum projeto ainda.</p> : (
            <ul className="m-0 grid list-none gap-2 p-0">
              {projects.map((project) => (
                <li key={project.id} className="grid gap-2 rounded-token border border-line bg-surface-2 p-3">
                  <button type="button" className="grid gap-1 text-left" onClick={() => setSelectedId(project.id)} aria-current={project.id === selectedId}>
                    <strong className="text-body font-bold">{project.title}</strong>
                    <span className="text-2xs text-ink-secondary">{project.deliverable || "Entrega a definir"}</span>
                  </button>
                  <button type="button" className="inline-flex items-center gap-1 text-2xs font-bold text-red-700" onClick={() => void removeProject(project.id)} disabled={busy === "delete"}><Trash2 size={13} aria-hidden="true" /> Excluir</button>
                </li>
              ))}
            </ul>
          )}
          {selected && <div className="grid gap-2 rounded-token border border-line bg-surface-2 p-3">
            <h3 className="m-0 text-body font-bold">Esteira</h3>
            {agents.map((agent) => {
              const state = steps[agent.stage]?.status;
              const done = state === "complete";
              const running = state === "running" || busy === agent.id;
              return (
                <div key={agent.id} className="flex items-start gap-2 rounded-token border border-line bg-surface p-2">
                  {done ? <Check size={14} className="mt-0.5 text-emerald-700" aria-hidden="true" /> : running ? <LoaderCircle size={14} className="mt-0.5 animate-spin text-amber-700" aria-hidden="true" /> : <Circle size={14} className="mt-0.5 text-ink-secondary" aria-hidden="true" />}
                  <span className="min-w-0 flex-1"><strong className="block text-small font-bold">{agent.name}</strong><span className="text-2xs text-ink-secondary">{agent.caption}</span></span>
                  <button type="button" className="text-2xs font-bold text-blue-700" onClick={() => void runStage(selected.id, agent.stage)} disabled={!canManage || !!busy}>{running ? "…" : "Executar"}</button>
                </div>
              );
            })}
          </div>}
        </aside>

        <section className="grid content-start gap-3 rounded-token-lg border border-line bg-surface p-pad text-ink shadow-token-sm">
          {!selected ? <p className="m-0 text-body text-ink-secondary">Selecione um projeto para ver a esteira e a prévia.</p> : <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="m-0 truncate text-body-lg font-bold">{selected.title}</h2>
                <p className="m-0 text-small text-ink-secondary">{selected.objective}</p>
              </div>
              {previewUrl && <button type="button" className={secondaryTw} onClick={() => setFullScreen(true)}><Maximize2 size={16} aria-hidden="true" /> Tela cheia</button>}
            </div>

            <div className="grid gap-2 rounded-token border border-line bg-surface-2 p-3">
              <h3 className="m-0 text-body font-bold">Prévia da página</h3>
              {previewUrl
                ? <iframe title={"Prévia de " + selected.title} src={previewUrl} className="h-[calc(100dvh-24rem)] min-h-72 w-full rounded-token border border-line bg-white" />
                : <p className="m-0 text-small text-ink-secondary">A prévia aparece depois da etapa Construtor.</p>}
            </div>

            {outputs.copy && <div className="grid gap-2 rounded-token border border-line bg-surface-2 p-3">
              <h3 className="m-0 text-body font-bold">Texto gerado</h3>
              <p className="m-0 whitespace-pre-wrap text-small">{outputs.copy.headline ? `${outputs.copy.headline}\n\n${outputs.copy.subtitle || ""}\n\n${outputs.copy.cta || ""}` : JSON.stringify(outputs.copy)}</p>
            </div>}

            {outputs.art?.url && <div className="grid gap-2 rounded-token border border-line bg-surface-2 p-3">
              <h3 className="m-0 text-body font-bold">Arte gerada</h3>
              <img src={outputs.art.url} alt={"Arte de " + selected.title} className="max-h-96 w-auto rounded-token object-contain" />
            </div>}

            {outputs.research && <div className="grid gap-2 rounded-token border border-line bg-surface-2 p-3">
              <h3 className="m-0 text-body font-bold">Pesquisa</h3>
              <p className="m-0 text-small">{outputs.research.answer || "Sem resumo."}</p>
              {Array.isArray(outputs.research.sources) && outputs.research.sources.length > 0 && <ul className="m-0 grid list-none gap-1 p-0 text-2xs">{outputs.research.sources.map((source: any) => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer" className="text-blue-700">{source.title || source.url}</a></li>)}</ul>}
            </div>}

            <p className="m-0 text-2xs text-ink-secondary">Nenhuma etapa publica ou envia mensagens. A publicação depende de aprovação e confirmação do provedor.</p>
          </>}
        </section>
      </div>

      {fullScreen && selected && <div className="fixed inset-0 z-50 flex flex-col bg-surface" role="dialog" aria-modal="true" aria-label={"Prévia de " + selected.title}>
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <strong className="min-w-0 flex-1 truncate text-body-lg font-bold">{selected.title}</strong>
          <button type="button" className={secondaryTw} onClick={() => setFullScreen(false)}><X size={16} aria-hidden="true" /> Fechar</button>
        </header>
        {previewUrl ? <iframe title={selected.title} src={previewUrl} className="min-h-0 w-full flex-1 border-0 bg-white" /> : <p className="m-0 p-4 text-body text-ink-secondary">A prévia aparece depois da etapa Construtor.</p>}
      </div>}
    </div>
  );
}