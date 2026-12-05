"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Circle, Image as ImageIcon, LoaderCircle, Maximize2, RefreshCw, Sparkles, Trash2 } from "lucide-react";

type Project = { id: string; title: string; objective?: string; deliverable?: string; destination: string; status: string; createdAt: string; workflow?: any };
type StageId = "research" | "copy" | "art" | "landing" | "review";

const stages: { id: StageId; name: string; caption: string }[] = [
  { id: "research", name: "Pesquisador", caption: "Fontes atuais e contexto" },
  { id: "copy", name: "Copywriter", caption: "Textos e chamadas" },
  { id: "art", name: "Diretor de arte", caption: "Peça com a marca" },
  { id: "landing", name: "Construtor", caption: "Página no Sites" },
  { id: "review", name: "Revisor", caption: "Checagem final" },
];

const cardTw = "grid min-w-0 gap-3 rounded-token-lg border border-line bg-surface p-pad text-ink shadow-token-sm";
const primaryTw = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm bg-blue-600 px-4 text-body font-bold text-white shadow-token-sm transition-colors hover:bg-blue-700 disabled:opacity-60";
const secondaryTw = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm border border-line bg-surface-2 px-4 text-body font-bold text-ink transition-colors hover:border-blue-600 disabled:opacity-60";
const fieldTw = "min-h-control w-full rounded-token-sm border border-line bg-surface-2 px-3 text-body text-ink outline-hidden focus:border-blue-600";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api/backend/" + path, { cache: "no-store", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Não foi possível concluir.");
  return data as T;
}

/** Painel principal do Studio: projetos reais, etapas executadas ao vivo e prévia da página. */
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

  const load = useCallback(async () => {
    setLoading(true);
    try { setProjects(await request<Project[]>("studio/projects")); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao carregar projetos."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selected = projects.find((project) => project.id === selectedId) || null;

  const createProject = async () => {
    if (!title.trim() || !objective.trim()) { setNotice("Preencha nome e objetivo."); return; }
    setCreating(true); setNotice("");
    try {
      const created = await request<Project>("studio/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: title.trim(), objective: objective.trim(), deliverable, destination }),
      });
      setTitle(""); setObjective("");
      setNotice("Projeto criado. Agora execute as etapas.");
      await load();
      setSelectedId(created.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao criar projeto."); }
    finally { setCreating(false); }
  };

  const runStage = async (stage: StageId) => {
    if (!selected) return;
    setBusy(stage); setError(""); setNotice("");
    try {
      await request(`studio/projects/${selected.id}/stage`, {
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

  const steps = selected?.workflow?.steps || {};
  const outputs = selected?.workflow?.outputs || {};
  const landing = outputs.landing;
  const previewUrl = landing?.editorPath || (landing?.siteId ? "/?module=Sites&siteId=" + landing.siteId : "");

  return (
    <div className="grid min-w-0 gap-token">
      <header className={cardTw}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-blue-700">Estúdio de criação</p>
            <h1 className="mt-1 text-h2 font-extrabold">Véxora Studio</h1>
            <p className="mt-1 text-body text-ink-secondary">Crie projetos, execute as etapas e veja o resultado acontecer.</p>
          </div>
          <button type="button" className={secondaryTw} onClick={() => void load()} disabled={loading}><RefreshCw size={16} aria-hidden="true" /> Atualizar</button>
        </div>
      {canManage && <section className="grid gap-3 rounded-token-lg border border-blue-200 bg-blue-50 p-pad">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-blue-700">Briefing</p>
            <h2 className="m-0 text-body-lg font-bold text-slate-950">O que você quer criar?</h2>
          </div>
          <span className="text-2xs text-blue-800">A IA executa as etapas e você revisa antes de publicar.</span>
        </div>
        <textarea className="min-h-24 w-full rounded-token border border-blue-200 bg-white p-3 text-body text-slate-950 outline-hidden focus:border-blue-600" rows={3} maxLength={2000} value={objective} onChange={(event) => setObjective(event.target.value)} placeholder="Ex.: Divulgar a aula experimental de piano para adultos iniciantes, com foco em agendamento pelo WhatsApp." />
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={fieldTw}>Nome do projeto<input className={fieldTw} value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="Ex.: Aula experimental" /></label>
          <label className={fieldTw}>O que criar?<select className={fieldTw} value={deliverable} onChange={(event) => setDeliverable(event.target.value)}>{["Arte ou publicação", "Vídeo", "Site"].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className={fieldTw}>Destino<select className={fieldTw} value={destination} onChange={(event) => setDestination(event.target.value)}><option value="PUBLIC_SITE">Site ou formulário</option><option value="SOCIAL">Redes sociais</option><option value="CONVERSATION">Conversas da Véxora</option></select></label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={primaryTw} onClick={() => void createProject()} disabled={creating || !objective.trim()}><Sparkles size={16} aria-hidden="true" /> {creating ? "Criando..." : "Criar e executar"}</button>
          <span className="text-2xs text-blue-800">Cada etapa aparece abaixo e pode ser executada de novo.</span>
        </div>
      </section>}
      </header>

      {error && <p role="alert" className="m-0 rounded-token border border-red-300 bg-red-50 p-3 text-body text-red-800">{error}</p>}
      {notice && <p role="status" className="m-0 rounded-token border border-blue-200 bg-blue-50 p-3 text-body text-blue-900">{notice}</p>}

      <div className="grid min-w-0 gap-token lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <aside className={cardTw}>
          <h2 className="m-0 text-body-lg font-bold">Projetos</h2>
          {loading ? <p className="m-0 text-small text-ink-secondary">Carregando…</p> : projects.length === 0 ? <p className="m-0 text-small text-ink-secondary">Nenhum projeto ainda. Crie o primeiro.</p> : (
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
        </aside>

        <section className={cardTw}>
          {!selected ? <p className="m-0 text-body text-ink-secondary">Selecione um projeto para executar as etapas.</p> : <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="m-0 text-body-lg font-bold">{selected.title}</h2>
                <p className="m-0 text-small text-ink-secondary">{selected.objective}</p>
              </div>
              {previewUrl && <a className={secondaryTw} href={previewUrl} target="_blank" rel="noreferrer"><Maximize2 size={16} aria-hidden="true" /> Visualizar em tela cheia</a>}
            </div>

            <ol className="m-0 grid list-none gap-2 p-0">
              {stages.map((stage) => {
                const state = steps[stage.id]?.status;
                const done = state === "complete";
                const running = state === "running" || busy === stage.id;
                return (
                  <li key={stage.id} className="flex flex-wrap items-center gap-3 rounded-token border border-line bg-surface-2 p-3">
                    {done ? <Check size={16} className="text-emerald-700" aria-hidden="true" /> : running ? <LoaderCircle size={16} className="animate-spin text-amber-700" aria-hidden="true" /> : <Circle size={16} className="text-ink-secondary" aria-hidden="true" />}
                    <span className="min-w-0 flex-1"><strong className="block text-body font-bold">{stage.name}</strong><span className="text-2xs text-ink-secondary">{stage.caption}</span></span>
                    <button type="button" className={secondaryTw} onClick={() => void runStage(stage.id)} disabled={!canManage || !!busy}>{running ? "Executando…" : "Executar"}</button>
                  </li>
                );
              })}
            </ol>

            {outputs.copy && <div className="grid gap-2 rounded-token border border-line bg-surface-2 p-3">
              <h3 className="m-0 text-body font-bold">Texto gerado</h3>
              <p className="m-0 whitespace-pre-wrap text-small">{outputs.copy.headline ? `${outputs.copy.headline}\n\n${outputs.copy.subtitle || ""}\n\n${outputs.copy.cta || ""}` : JSON.stringify(outputs.copy)}</p>
            </div>}

            {outputs.art?.url && <div className="grid gap-2 rounded-token border border-line bg-surface-2 p-3">
              <h3 className="m-0 flex items-center gap-2 text-body font-bold"><ImageIcon size={15} aria-hidden="true" /> Arte gerada</h3>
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
    </div>
  );
}