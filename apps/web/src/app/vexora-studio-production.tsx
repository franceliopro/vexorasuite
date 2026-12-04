"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Circle, Clock3, ImagePlus, LoaderCircle, Plus, Settings2, Sparkles, WandSparkles } from "lucide-react";

type Project = { id: string; title: string; objective?: string; deliverable?: string; destination?: string; workflow?: any };
type Skill = { id: string; name: string; description: string; stage: string };
type CustomSkill = { name: string; instructions: string };
const surface = "grid min-w-0 gap-4 rounded-token-lg border border-line bg-surface p-pad text-ink shadow-token-sm";
const button = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm border border-line bg-surface-2 px-4 text-body font-bold text-ink hover:bg-hover disabled:cursor-wait disabled:opacity-60";
const primary = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm bg-blue-600 px-4 text-body font-bold text-white hover:bg-blue-700 disabled:opacity-60";
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api/backend/" + path, { cache: "no-store", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Não foi possível concluir.");
  return data as T;
}
const stages = [
  { id: "briefing", title: "Briefing", caption: "Objetivo, público e entrega" },
  { id: "research", title: "Pesquisa", caption: "Contexto e referências" },
  { id: "copy", title: "Texto", caption: "Copy e chamada para ação" },
  { id: "art", title: "Arte", caption: "Peça pronta com a marca" },
  { id: "landing", title: "Landing page", caption: "Página editável no Sites" },
  { id: "review", title: "Revisão", caption: "Checagem final" },
  { id: "publish", title: "Publicação", caption: "Após sua aprovação" },
] as const;
type StageId = typeof stages[number]["id"];
const actions: Partial<Record<StageId, string>> = { research: "research", copy: "copy", art: "art", landing: "landing", review: "review" };
const stageName: Record<string, string> = { briefing: "Briefing", research: "Pesquisa", copy: "Texto", art: "Arte", landing: "Landing page", review: "Revisão", publish: "Publicação" };

export function StudioProduction({ projects, onRefresh }: { projects: Project[]; onRefresh: () => Promise<void> }) {
  const [projectId, setProjectId] = useState("");
  const [skills, setSkills] = useState<Skill[]>([]);
  const [skillIds, setSkillIds] = useState<string[]>([]);
  const [customSkills, setCustomSkills] = useState<CustomSkill[]>([]);
  const [newSkillName, setNewSkillName] = useState("");
  const [newSkillInstructions, setNewSkillInstructions] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [focusStage, setFocusStage] = useState<StageId>("briefing");

  useEffect(() => { if (!projects.some((p) => p.id === projectId)) setProjectId(projects[0]?.id || ""); }, [projects, projectId]);
  useEffect(() => {
    void request<{ skills: Skill[] }>("studio/skills").then((res) => setSkills(res.skills)).catch((cause) => setError(cause instanceof Error ? cause.message : "Falha ao carregar habilidades."));
  }, []);
  const project = projects.find((row) => row.id === projectId);
  const workflow = project?.workflow || {};
  const outputs = workflow.outputs || {};
  const steps = workflow.steps || {};
  const selectedCount = skillIds.length + customSkills.length;

  useEffect(() => {
    if (!project) return;
    setSkillIds(Array.isArray(workflow.skillIds) ? workflow.skillIds : ["studio.copywriter", "creative.design.director", "studio.quality.reviewer"]);
    setCustomSkills(Array.isArray(workflow.customSkills) ? workflow.customSkills : []);
  // Load persisted project skill selection when switching projects.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const readyFor = (id: StageId) => {
    if (id === "briefing" || id === "research" || id === "copy") return true;
    if (id === "landing") return Boolean(outputs.copy) && project?.destination === "PUBLIC_SITE";
    if (id === "art" || id === "review") return Boolean(outputs.copy);
    return Boolean(outputs.review);
  };
  const execute = async (id: StageId) => {
    const action = actions[id];
    if (!action || !project) return;
    setBusy(id); setError(""); setMessage(""); setFocusStage(id);
    try {
      await request("studio/projects/" + project.id + "/stage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ stage: action }) });
      await onRefresh();
      setMessage(stageName[id] + " concluída e salva no projeto.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível concluir esta etapa."); }
    finally { setBusy(""); }
  };
  const saveSkills = async () => {
    if (!project) return;
    setBusy("skills"); setError(""); setMessage("");
    try {
      await request("studio/projects/" + project.id + "/workflow", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ workflow: { ...workflow, skillIds, customSkills } }) });
      await onRefresh(); setMessage("Habilidades salvas para este projeto."); setSettingsOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar as habilidades."); }
    finally { setBusy(""); }
  };
  const addCustomSkill = () => {
    if (!newSkillName.trim() || !newSkillInstructions.trim()) return;
    setCustomSkills((current) => [...current, { name: newSkillName.trim().slice(0, 60), instructions: newSkillInstructions.trim().slice(0, 1600) }]);
    setNewSkillName(""); setNewSkillInstructions("");
  };
  const focus = useMemo(() => stages.find((stage) => stage.id === focusStage) || stages[0], [focusStage]);

  return <section className="grid min-w-0 gap-token" aria-label="Esteira de produção do Véxora Studio">
    <header className={surface}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-blue-700">Da ideia ao material pronto</p><h2 className="mt-1 text-h3 font-extrabold">Esteira criativa</h2><p className="mt-1 max-w-3xl text-body text-ink-secondary">Veja cada etapa, configure as habilidades que trabalham no projeto e retome de onde parou.</p></div>
        <button type="button" className={button} disabled={!project} onClick={() => setSettingsOpen((value) => !value)}><Settings2 size={16}/> Habilidades <span className="rounded-full bg-blue-50 px-2 py-0.5 text-small text-blue-800">{selectedCount}</span></button>
      </div>
      {projects.length ? <label className="grid max-w-2xl gap-1.5 text-small font-semibold">Projeto em produção<select className="min-h-control rounded-token-sm border border-line bg-surface-2 px-3 text-body text-ink" value={projectId} onChange={(event) => { setProjectId(event.target.value); setFocusStage("briefing"); setError(""); setMessage(""); }}>{projects.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}</select></label> : <p className="m-0 rounded-token border border-dashed border-line-strong bg-surface-2 p-4 text-body text-ink-secondary">Salve um projeto na aba Projetos para iniciar a produção.</p>}
    </header>

    {settingsOpen && project && <section className={surface} aria-label="Configurar habilidades">
      <div><p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-blue-700">Equipe de criação</p><h3 className="mt-1 text-body-lg font-bold">Escolha quem participa</h3><p className="m-0 text-small text-ink-secondary">As habilidades são instruções para a IA. Ações externas continuam sob seu controle.</p></div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{skills.map((skill) => {
        const checked = skillIds.includes(skill.id);
        return <label key={skill.id} className={"grid cursor-pointer gap-2 rounded-token border p-3 transition-colors " + (checked ? "border-blue-500 bg-blue-50/70" : "border-line bg-surface-2 hover:border-line-strong")}>
          <span className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-blue-600" checked={checked} onChange={(event) => setSkillIds((current) => event.target.checked ? [...current, skill.id] : current.filter((id) => id !== skill.id))}/><span className="grid gap-1"><strong className="text-body">{skill.name}</strong><span className="text-small leading-relaxed text-ink-secondary">{skill.description}</span></span></span>
          <span className="ml-6 w-fit rounded-full bg-surface px-2 py-1 text-2xs font-bold text-ink-secondary">Etapa: {stageName[skill.stage] || skill.stage}</span>
        </label>;
      })}</div>
      <div className="grid gap-3 rounded-token border border-line bg-surface-2 p-3"><h4 className="m-0 text-body font-bold">Habilidade própria da empresa</h4><div className="grid gap-3 md:grid-cols-[minmax(10rem,.55fr)_minmax(16rem,1.45fr)_auto]"><input className="min-h-control rounded-token-sm border border-line bg-surface px-3 text-body" value={newSkillName} onChange={(event)=>setNewSkillName(event.target.value)} placeholder="Ex.: Tom da Rastreabem" maxLength={60}/><textarea className="min-h-20 rounded-token-sm border border-line bg-surface px-3 py-2 text-body" value={newSkillInstructions} onChange={(event)=>setNewSkillInstructions(event.target.value)} placeholder="Como a marca deve falar? O que precisa ou não pode aparecer?" maxLength={1600}/><button type="button" className={button} onClick={addCustomSkill} disabled={!newSkillName.trim()||!newSkillInstructions.trim()}><Plus size={15}/>Adicionar</button></div>
        {customSkills.map((skill,index)=><div key={index} className="flex flex-wrap items-start justify-between gap-2 rounded-token-sm border border-line bg-surface p-3 text-small"><span><strong>{skill.name}</strong><br/><span className="text-ink-secondary">{skill.instructions}</span></span><button type="button" className={button} onClick={()=>setCustomSkills((rows)=>rows.filter((_,i)=>i!==index))}>Remover</button></div>)}
      </div>
      <div className="flex flex-wrap justify-end gap-2"><button type="button" className={button} onClick={()=>setSettingsOpen(false)}>Cancelar</button><button type="button" className={primary} disabled={busy==="skills"} onClick={()=>void saveSkills()}>{busy==="skills"?<LoaderCircle className="animate-spin" size={16}/>:<Check size={16}/>}Salvar habilidades</button></div>
    </section>}

    {project && <section className={surface}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-blue-700">Fluxo visual</p><h3 className="mt-1 text-body-lg font-bold">{project.title}</h3><p className="m-0 text-small text-ink-secondary">{project.objective || "Briefing salvo"} · {project.deliverable || "Entrega criativa"}</p></div><span className="inline-flex min-h-8 items-center gap-2 rounded-full border border-line bg-surface-2 px-3 text-small font-semibold text-ink-secondary"><Sparkles size={14}/>{selectedCount} habilidades ativas</span></div>
      <div className="overflow-x-auto pb-2"><ol className="flex min-w-max items-stretch gap-2 p-0">
        {stages.map((stage,index)=>{
          const completed = steps[stage.id]?.status === "complete" || (stage.id==="briefing" && Boolean(project.title));
          const available = readyFor(stage.id);
          const active = focusStage===stage.id;
          return <li key={stage.id} className="flex items-center gap-2">
            <button type="button" onClick={()=>setFocusStage(stage.id)} className={"grid w-40 min-h-28 content-start gap-2 rounded-token border p-3 text-left transition-all " + (active?"border-blue-500 bg-blue-50 shadow-token-sm":completed?"border-emerald-300 bg-emerald-50/60":"border-line bg-surface-2 hover:border-blue-300")}>
              <span className="flex items-center justify-between gap-2"><span className={"grid size-7 place-items-center rounded-full " +(completed?"bg-emerald-600 text-white":"bg-surface text-blue-700")}>{completed?<Check size={15}/>:index===0?<Circle size={14}/>:<span className="text-small font-extrabold">{index}</span>}</span>{busy===stage.id?<LoaderCircle size={15} className="animate-spin text-blue-700"/>:completed?<span className="text-2xs font-bold text-emerald-700">Concluído</span>:<Clock3 size={14} className="text-ink-secondary"/>}</span>
              <span className="grid gap-0.5"><strong className="text-small">{stage.title}</strong><span className="text-2xs leading-relaxed text-ink-secondary">{stage.caption}</span></span>
            </button>
            {index<stages.length-1 && <ArrowRight size={17} className={completed?"text-emerald-500":"text-line-strong"} aria-hidden="true"/>}
          </li>;
        })}
      </ol></div>
      <div className="grid gap-token border-t border-line pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,.8fr)]">
        <div className="grid content-start gap-3">
          <div><p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-blue-700">Etapa selecionada</p><h4 className="mt-1 text-body-lg font-bold">{focus.title}</h4><p className="m-0 text-small leading-relaxed text-ink-secondary">{focus.caption}</p></div>
          {error&&<p role="alert" className="m-0 rounded-token border border-red-300 bg-red-50 p-3 text-small text-red-800">{error}</p>}
          {message&&<p role="status" className="m-0 rounded-token border border-emerald-300 bg-emerald-50 p-3 text-small text-emerald-800">{message}</p>}
          {actions[focusStage] ? <div className="flex flex-wrap gap-2"><button type="button" className={primary} disabled={Boolean(busy)||!readyFor(focusStage)} onClick={()=>void execute(focusStage)}>{busy===focusStage?<LoaderCircle size={16} className="animate-spin"/>:<WandSparkles size={16}/>} {focusStage==="art"?"Gerar arte":focusStage==="landing"?"Criar landing page":focusStage==="research"?"Pesquisar na web":focusStage==="review"?"Revisar entrega":"Gerar copy"}</button>{!readyFor(focusStage)&&<span className="self-center text-small text-ink-secondary">Conclua a etapa Texto primeiro.</span>}</div>
          : focusStage==="publish" ? <div className="grid gap-2 rounded-token border border-amber-300 bg-amber-50 p-3"><strong className="text-small text-amber-900">Publicação sempre após sua aprovação</strong><p className="m-0 text-small text-amber-900">A arte fica salva no File Manager. Revise e baixe a versão final antes de publicar. Landing pages abrem no editor de Sites para revisão e publicação.</p>{outputs.landing?.editorPath&&<a className="w-fit font-bold text-blue-700 underline" href={outputs.landing.editorPath}>Abrir landing page no editor</a>}</div>
          : <div className="grid gap-2 rounded-token border border-line bg-surface-2 p-3"><p className="m-0 text-small text-ink-secondary">O briefing deste projeto já foi registrado. Ele orienta as habilidades nas próximas etapas.</p><p className="m-0 text-2xs text-ink-secondary">Conteúdo de referência e objetivo: {project.objective || "não informado"}</p></div>}
        </div>
        <div className="grid min-h-40 content-start gap-2 rounded-token border border-line bg-surface-2 p-3">
          <div className="flex items-center gap-2"><ImagePlus size={15} className="text-blue-700"/><strong className="text-small">Resultado salvo</strong></div>
          {focusStage==="copy"&&outputs.copy ? <div className="grid gap-2 text-small"><strong>{outputs.copy.headline}</strong><p className="m-0 text-ink-secondary">{outputs.copy.subtitle}</p><p className="m-0">{outputs.copy.body}</p><strong>Chamada: {outputs.copy.cta}</strong><p className="m-0 text-ink-secondary">{outputs.copy.caption}</p></div>
          : focusStage==="art"&&outputs.art ? <div className="grid gap-2"><img src={outputs.art.url} alt={"Arte para "+project.title} className="max-h-[32rem] w-full rounded-token-sm object-contain"/><a className="font-bold text-blue-700 underline" href={outputs.art.url} target="_blank" rel="noreferrer">Abrir ou baixar arte final</a></div>
          : focusStage==="research"&&outputs.research ? <div className="grid gap-2 text-small"><p className="m-0">{outputs.research.answer}</p>{outputs.research.sources?.map((source:any,index:number)=><a key={index} className="text-blue-700 underline" href={source.url} target="_blank" rel="noreferrer">{source.title}</a>)}</div>
          : focusStage==="review"&&outputs.review ? <div className="grid gap-2 text-small"><strong>{outputs.review.summary}</strong><ul className="m-0 list-disc pl-5">{(outputs.review.checklist||[]).map((item:string,index:number)=><li key={index}>{item}</li>)}</ul></div>
          : focusStage==="landing"&&outputs.landing ? <div className="grid gap-2 text-small"><strong>{outputs.landing.siteName}</strong><p className="m-0 text-ink-secondary">{outputs.landing.status}</p><a className="font-bold text-blue-700 underline" href={outputs.landing.editorPath}>Abrir no editor de Sites</a></div>
          : <p className="m-0 text-small text-ink-secondary">Quando uma etapa for executada, o resultado e o estado ficam guardados aqui.</p>}
        </div>
      </div>
    </section>}
  </section>;
}
