"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, FolderOpen, ImagePlus, Maximize2, MessageCircle, Palette, Send, Sparkles } from "lucide-react";
import { FileManager } from "./file-manager";
import { FileImagePicker } from "./file-image-picker";
import { StudioProduction } from "./vexora-studio-production";
import { StudioFocus } from "./vexora-studio-focus";
import { StudioBoard } from "./vexora-studio-board";

type Brand = { logoUrl: string | null; primaryColor: string; secondaryColor: string; accentColor: string; headingFontFamily: string; bodyFontFamily: string };
type Message = { role: "assistant" | "user"; text: string };
type Project = { id: string; title: string; objective?: string; deliverable?: string; destination: string; status: string; createdAt: string; workflow?: any };
type Destination = "CONVERSATION" | "PUBLIC_SITE" | "SOCIAL" | "OTHER";
const emptyBrand: Brand = { logoUrl: null, primaryColor: "#2563EB", secondaryColor: "#0F172A", accentColor: "#F59E0B", headingFontFamily: "Inter", bodyFontFamily: "Inter" };
const fontOptions = ["Inter", "Roboto", "Montserrat", "Poppins", "Open Sans", "Lato", "Nunito Sans", "Source Sans 3", "Merriweather", "Playfair Display", "system-ui"];
const destinationOptions: { id: Destination; label: string }[] = [
  { id: "CONVERSATION", label: "Conversas da Véxora" },
  { id: "PUBLIC_SITE", label: "Site ou formulário" },
  { id: "SOCIAL", label: "Redes sociais" },
  { id: "OTHER", label: "Outro destino" },
];
const surface = "grid min-w-0 gap-4 rounded-token-lg border border-line bg-surface p-pad text-ink shadow-token-sm";
const button = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm border border-line bg-surface-2 px-4 text-body font-bold text-ink transition-colors hover:border-blue-600 hover:bg-hover disabled:opacity-60";
const primary = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm bg-blue-600 px-4 text-body font-bold text-white shadow-token-sm transition-colors hover:bg-blue-700 disabled:opacity-60";
const field = "min-h-control w-full rounded-token-sm border border-line bg-surface-2 px-3 text-body text-ink outline-hidden focus:border-blue-600";
const label = "grid min-w-0 gap-1.5 text-body font-semibold text-ink";
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api/backend/" + path, { cache: "no-store", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Não foi possível concluir.");
  return data as T;
}

export function VexoraStudioWorkspace({ tenantId, companyName, canManage }: { tenantId: string; companyName: string; canManage: boolean }) {
  const [brand, setBrand] = useState<Brand>(emptyBrand);
  const [activeTab, setActiveTab] = useState<"inicio" | "conversa" | "marca" | "arquivos" | "projetos" | "producao">("inicio");
  const [logoPickerOpen, setLogoPickerOpen] = useState(false);
  const [focusProject, setFocusProject] = useState<Project | null>(null);
  useEffect(() => { const key = "vexora-studio-tab:" + tenantId; const saved = window.localStorage.getItem(key); if (saved === "inicio" || saved === "conversa" || saved === "marca" || saved === "arquivos" || saved === "projetos" || saved === "producao") setActiveTab(saved); }, [tenantId]);
  const selectTab = (tab: "inicio" | "conversa" | "marca" | "arquivos" | "projetos" | "producao") => { setActiveTab(tab); window.localStorage.setItem("vexora-studio-tab:" + tenantId, tab); };
  const [projects, setProjects] = useState<Project[]>([]);
  const [messages, setMessages] = useState<Message[]>([{ role: "assistant", text: `Olá! Vamos organizar uma ideia para ${companyName}. O que você quer criar e onde quer que isso aconteça?` }]);
  const [input, setInput] = useState("");
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [deliverable, setDeliverable] = useState("");
  const [format, setFormat] = useState("");
  const [destination, setDestination] = useState<Destination | "">("");
  const [destinationDetails, setDestinationDetails] = useState("");
  const [deadline, setDeadline] = useState("");
  const [approver, setApprover] = useState("");
  const [busy, setBusy] = useState(false);
  const [brandBusy, setBrandBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [brandNotice, setBrandNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([request<Brand>("studio/brand-profile"), request<Project[]>("studio/projects")])
      .then(([profile, rows]) => { if (active) { setBrand({ ...emptyBrand, ...profile }); setProjects(rows); } })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Não foi possível carregar o Studio."); });
    return () => { active = false; };
  }, [tenantId]);

  const saveBrand = async (event: FormEvent) => {
    event.preventDefault(); setBrandBusy(true); setBrandNotice(""); setError("");
    try {
      const saved = await request<Brand>("studio/brand-profile", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(brand) });
      setBrand({ ...emptyBrand, ...saved }); setBrandNotice("Identidade salva para esta empresa.");
    } catch (cause) { setBrandNotice(cause instanceof Error ? cause.message : "Não foi possível salvar a identidade."); }
    finally { setBrandBusy(false); }
  };

  const ask = async (event: FormEvent) => {
    event.preventDefault();
    const message = input.trim();
    if (!message || busy) return;
    const history = [...messages, { role: "user" as const, text: message }];
    setMessages(history); setInput(""); setBusy(true); setError("");
    try {
      const result = await request<{ answer?: string }>("studio/conversation", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      setMessages((current) => [...current, { role: "assistant", text: result.answer || "Entendi. Qual é o próximo detalhe que devemos definir?" }]);
    } catch (cause) {
      setMessages((current) => [...current, { role: "assistant", text: "Não consegui acessar a IA agora. Você ainda pode preencher as decisões do projeto ao lado." }]);
      setError(cause instanceof Error ? cause.message : "A IA não respondeu.");
    } finally { setBusy(false); }
  };

  const saveProject = async (event: FormEvent) => {
    event.preventDefault();
    if (!destination) { setError("Escolha um destino para o projeto."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const project = await request<Project>("studio/projects", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title, objective, deliverable, channelFormat: format || deliverable,
          destination, destinationDetails,
          approvedSource: messages.filter((item) => item.role === "user").map((item) => item.text).join("\n").slice(0, 4000) || objective,
          deadline, approver, conversation: messages,
        }),
      });
      setProjects((current) => [project, ...current.filter((item) => item.id !== project.id)].slice(0, 50));
      setNotice("Projeto salvo como rascunho nesta empresa. Nenhum envio ou publicação foi executado.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar o projeto."); }
    finally { setBusy(false); }
  };

  const changeColor = (key: "primaryColor" | "secondaryColor" | "accentColor", value: string) =>
    setBrand((current) => ({ ...current, [key]: value.toUpperCase() }));

  return <main className="mx-auto grid w-full min-w-0 max-w-7xl gap-token" data-testid="vexora-studio">
    <header className={surface}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-blue-700">Estúdio de criação da empresa</p><h1 className="mt-1 text-h2 font-extrabold">Véxora Studio</h1><p className="mt-1 max-w-3xl text-body leading-relaxed text-ink-secondary">Uma área para conversar, definir a entrega, manter a marca consistente e acompanhar cada projeto.</p></div>
        <span className="inline-flex min-h-8 items-center gap-2 rounded-full bg-blue-50 px-3 text-small font-bold text-blue-800"><Sparkles size={15}/>{companyName}</span>
        {projects[0] && <button type="button" className={button} onClick={() => setFocusProject(projects[0] ?? null)}><Maximize2 size={16} aria-hidden="true" /> Tela cheia</button>}
      </div>
    </header>

    <nav className="sticky top-0 z-20 flex gap-1 overflow-x-auto rounded-token border border-line bg-surface p-1 shadow-token-sm" aria-label="Seções do Véxora Studio">
      {([["inicio","Visão geral"],["conversa","Assistente"],["marca","Identidade da marca"],["arquivos","Arquivos"],["producao","Produção"],["projetos","Projetos"]] as const).map(([id,label]) => <button key={id} type="button" aria-current={activeTab===id?"page":undefined} onClick={()=>selectTab(id)} className={"min-h-control shrink-0 rounded-token-sm px-4 text-body font-bold transition-colors " + (activeTab===id?"bg-blue-600 text-white shadow-token-sm":"text-ink-secondary hover:bg-hover hover:text-ink")}>{label}</button>)}
    </nav>

    {activeTab!=="inicio" && !canManage ? <section className={surface}><h2>Acesso restrito</h2><p>Somente responsáveis pela empresa podem criar projetos e editar a marca.</p></section> : <>
      {error && <p role="alert" className="m-0 rounded-token border border-red-300 bg-red-50 p-3 text-body text-red-800">{error}</p>}
      {notice && <p role="status" className="m-0 rounded-token border border-blue-200 bg-blue-50 p-3 text-body text-blue-900">{notice}</p>}

      <div className={"grid min-w-0 items-start gap-token xl:grid-cols-[minmax(0,1fr)_minmax(21rem,.85fr)] " + (activeTab === "conversa" || activeTab === "marca" ? "" : "hidden")}>
        <section className={surface + (activeTab === "conversa" ? "" : " hidden")} aria-label="Conversa com a IA">
          <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full bg-blue-50 text-blue-700"><Sparkles size={19}/></span><div><h2 className="m-0 text-body-lg font-bold">Converse sobre sua ideia</h2><p className="m-0 text-small text-ink-secondary">A IA organiza os próximos passos com você.</p></div></div>
          <div className="grid max-h-[32rem] gap-3 overflow-auto rounded-token border border-line bg-surface-2 p-3" aria-live="polite">
            {messages.map((item, index) => <p key={index} className={`m-0 max-w-[88%] rounded-token-sm px-3 py-2.5 text-body leading-relaxed ${item.role === "assistant" ? "justify-self-start bg-surface text-ink" : "justify-self-end bg-blue-600 text-white"}`}>{item.text}</p>)}
            {busy && <p role="status" className="m-0 text-small text-ink-secondary">Aguarde…</p>}
          </div>
          <form className="flex min-w-0 gap-2" onSubmit={(event) => void ask(event)}><input className={field} value={input} onChange={(event) => setInput(event.target.value)} maxLength={2000} placeholder="Ex.: quero um chatbot que leve novos leads ao Atendimento" aria-label="Mensagem para o assistente"/><button className={primary} disabled={busy || !input.trim()} aria-label="Enviar"><Send size={16}/></button></form>
          <p className="m-0 text-2xs leading-relaxed text-ink-secondary">A IA orienta. Você escolhe o destino, confere o projeto e mantém a decisão de publicar ou enviar.</p>
        </section>

        <form className={surface + (activeTab === "marca" ? "" : " hidden")} aria-label="Identidade da marca" onSubmit={(event) => void saveBrand(event)}>
          <div className="flex items-center gap-2"><Palette size={18} className="text-blue-700"/><div><h2 className="m-0 text-body-lg font-bold">Marca da empresa</h2><p className="m-0 text-small text-ink-secondary">Identidade própria, salva separadamente para cada empresa.</p></div></div>
          {brand.logoUrl ? <div className="grid min-h-28 place-items-center gap-3 rounded-token border border-line bg-surface-2 p-3"><img src={brand.logoUrl} alt={companyName} className="max-h-16 max-w-full object-contain"/><button type="button" className={button} onClick={()=>setBrand(current=>({...current,logoUrl:null}))}>Remover logo</button></div> : <p className="m-0 rounded-token border border-dashed border-line-strong bg-surface-2 p-3 text-small text-ink-secondary">Escolha uma imagem já salva ou envie do computador ou celular.</p>}
          <button type="button" className={button} onClick={()=>setLogoPickerOpen(true)}><ImagePlus size={16}/> Escolher imagem no File Manager</button>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{(["primaryColor","secondaryColor","accentColor"] as const).map((key,index) => <label key={key} className={label}>{["Principal","Secundária","Destaque"][index]}<span className="flex gap-2"><input type="color" className="h-10 w-11 rounded border border-line bg-surface" value={brand[key]} onChange={(event) => changeColor(key,event.target.value)}/><input className={field} value={brand[key]} pattern="^#[0-9A-Fa-f]{6}$" onChange={(event) => changeColor(key,event.target.value)} aria-label={["Cor principal","Cor secundária","Cor de destaque"][index]}/></span></label>)}</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{(["headingFontFamily","bodyFontFamily"] as const).map((key,index) => <label key={key} className={label}>{index===0?"Fonte dos títulos":"Fonte dos textos"}<select className={field} value={brand[key]} onChange={(event) => setBrand((current) => ({ ...current,[key]:event.target.value }))}>{fontOptions.map((font) => <option key={font}>{font}</option>)}</select></label>)}</div>
          <div className="rounded-token border border-line bg-surface-2 p-3" style={{ color: brand.secondaryColor, fontFamily: brand.bodyFontFamily }}><p className="m-0 text-small" style={{ fontFamily: brand.headingFontFamily, color: brand.primaryColor }}>Prévia da identidade de marca</p><span className="text-small">Título e texto usam as fontes selecionadas.</span><span className="ml-2 inline-block size-3 rounded-full" style={{ background: brand.accentColor }} aria-label="Cor de destaque"/></div>
          {brandNotice && <p role="status" className="m-0 text-small text-ink-secondary">{brandNotice}</p>}
          <button className={primary} disabled={brandBusy}><Check size={16}/>{brandBusy?"Salvando…":"Salvar marca"}</button>
        </form>
      </div>

      <section className={surface + (activeTab === "marca" ? "" : " hidden")} aria-label="Arquivos da marca">
        <div className="flex items-center gap-2"><FolderOpen size={18} className="text-blue-700"/><div><h2 className="m-0 text-body-lg font-bold">Arquivos da marca</h2><p className="m-0 text-small text-ink-secondary">Envie pelo computador ou celular. A IA lê estes caminhos sem adivinhar.</p></div></div>
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-token border border-line bg-surface-2 p-3"><strong className="text-body">Logo para fundo claro</strong><p className="m-0 text-2xs text-ink-secondary">Marca/logo-claro</p></div>
          <div className="rounded-token border border-line bg-surface-2 p-3"><strong className="text-body">Logo para fundo escuro</strong><p className="m-0 text-2xs text-ink-secondary">Marca/logo-escuro</p></div>
          <div className="rounded-token border border-line bg-surface-2 p-3"><strong className="text-body">Elementos visuais</strong><p className="m-0 text-2xs text-ink-secondary">Marca/elementos</p></div>
        </div>
        <FileManager initialFolder="Marca" onNotice={setNotice}/>
      </section>

      <div className={activeTab === "producao" ? "" : "hidden"}><StudioProduction projects={projects} onRefresh={async()=>{const rows=await request<Project[]>("studio/projects");setProjects(rows);}}/></div>

      <form className={surface + (activeTab === "projetos" ? "" : " hidden")} onSubmit={(event) => void saveProject(event)}>
        <div><p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-blue-700">Novo projeto</p><h2 className="mt-1 text-body-lg font-bold">Transforme a conversa em um plano claro</h2></div>
        <div className="grid grid-cols-1 gap-token md:grid-cols-2 xl:grid-cols-3">
          <label className={label}>Nome<input className={field} required maxLength={120} value={title} onChange={(event)=>setTitle(event.target.value)} placeholder="Ex.: Campanha de matrícula"/></label>
          <label className={label}>Objetivo<input className={field} required maxLength={2000} value={objective} onChange={(event)=>setObjective(event.target.value)} placeholder="Ex.: gerar pedidos de orçamento"/></label>
          <label className={label}>O que criar?<select className={field} required value={deliverable} onChange={(event)=>setDeliverable(event.target.value)}><option value="">Escolha uma entrega</option>{["Arte ou publicação","Vídeo ou roteiro","Landing page","Formulário","Chatbot","Outro"].map((item)=><option key={item}>{item}</option>)}</select></label>
          <label className={label}>Formato ou canal<input className={field} required maxLength={500} value={format} onChange={(event)=>setFormat(event.target.value)} placeholder="Ex.: Instagram Reel, site, WhatsApp"/></label>
          <label className={label}>Prazo<input className={field} type="date" required value={deadline} onChange={(event)=>setDeadline(event.target.value)}/></label>
          <label className={label}>Quem aprova?<input className={field} required maxLength={160} value={approver} onChange={(event)=>setApprover(event.target.value)} placeholder="Pessoa responsável"/></label>
        </div>
        <fieldset className="grid gap-2 border-0 p-0"><legend className="mb-1 text-body font-bold">Onde essa entrega deve funcionar?</legend><div className="flex flex-wrap gap-2">{destinationOptions.map((item)=><button type="button" key={item.id} aria-pressed={destination===item.id} className={destination===item.id?primary:button} onClick={()=>setDestination(item.id)}>{item.id==="CONVERSATION"?<MessageCircle size={15}/>:null}{item.label}</button>)}</div>
          {destination && <label className={label}>Detalhe do destino (opcional)<input className={field} maxLength={1000} value={destinationDetails} onChange={(event)=>setDestinationDetails(event.target.value)} placeholder={destination==="CONVERSATION"?"Inbox, canal ou chatbot pretendido":destination==="PUBLIC_SITE"?"Site ou página de destino":destination==="SOCIAL"?"Rede social ou perfil":"Descreva o destino"}/></label>}
          {destination==="CONVERSATION" && <p className="m-0 text-small text-amber-800">O destino fica registrado no projeto. O encaminhamento automático para uma Inbox ainda não está conectado neste módulo.</p>}
        </fieldset>
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="m-0 max-w-2xl text-2xs leading-relaxed text-ink-secondary">Salvar cria um rascunho. Ainda não publica sites, agenda posts ou envia mensagens.</p><button className={primary} disabled={busy||!destination||!deliverable}><Check size={16}/>{busy?"Salvando…":"Salvar projeto"}</button></div>
      </form>

      <section className={surface + (activeTab === "projetos" ? "" : " hidden")} aria-label="Projetos recentes"><div><h2 className="m-0 text-body-lg font-bold">Projetos desta empresa</h2><p className="mt-1 text-small text-ink-secondary">Rascunhos recentes, acessíveis apenas no ambiente desta empresa.</p></div>
        {projects.length ? <div className="grid gap-2">{projects.map((project)=><article key={project.id} className="flex flex-wrap items-center justify-between gap-3 rounded-token-sm border border-line bg-surface-2 p-3"><div><strong>{project.title}</strong><p className="m-0 text-small text-ink-secondary">{destinationOptions.find((item)=>item.id===project.destination)?.label || project.destination} · {project.status}</p></div><time className="text-2xs text-ink-secondary">{new Date(project.createdAt).toLocaleDateString("pt-BR")}</time></article>)}</div> : <p className="m-0 text-small text-ink-secondary">Seus projetos salvos aparecerão aqui.</p>}
      </section>

      <section className={surface + (activeTab === "arquivos" ? "" : " hidden")} aria-label="Gerenciador de arquivos">
        <div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-token bg-blue-50 text-blue-700"><FolderOpen size={19}/></span><div><h2 className="m-0 text-body-lg font-bold">Arquivos da empresa</h2><p className="m-0 text-small text-ink-secondary">Envie pelo computador ou celular, organize pastas, visualize, renomeie, mova e exclua arquivos.</p></div></div>
        <FileManager onNotice={setNotice}/>
      </section>
      <FileImagePicker open={logoPickerOpen} onClose={()=>setLogoPickerOpen(false)} title="Escolher logo da empresa" onSelect={(urls)=>setBrand(current=>({...current,logoUrl:urls[0]||null}))}/>
      {focusProject && <StudioFocus project={focusProject} onClose={() => setFocusProject(null)}/>}
    </>}
  </main>;
}
