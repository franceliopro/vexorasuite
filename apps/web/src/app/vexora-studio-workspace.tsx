"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, MessageCircle, Palette, Send, Sparkles } from "lucide-react";

type Brand = { displayName?: string; primaryColor?: string; logoLight?: string; logoDark?: string; fontScalePercent?: number };
type Message = { role: "assistant" | "user"; text: string };
type Destination = "Atendimento Véxora" | "Site ou formulário público" | "Redes sociais" | "Outro destino";
const destinations: Destination[] = ["Atendimento Véxora", "Site ou formulário público", "Redes sociais", "Outro destino"];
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
  const [brand, setBrand] = useState<Brand>({});
  const [messages, setMessages] = useState<Message[]>([{ role: "assistant", text: `Olá! Vamos criar algo para ${companyName}. O que você quer fazer: uma arte ou publicação, um site ou formulário, ou um chatbot?` }]);
  const [input, setInput] = useState("");
  const [destination, setDestination] = useState<Destination | "">("");
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [format, setFormat] = useState("");
  const [deadline, setDeadline] = useState("");
  const [approver, setApprover] = useState("");
  const [fontNote, setFontNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void request<Brand>("contacts/brand-settings").then((value) => { if (active) setBrand(value); }).catch(() => {});
    return () => { active = false; };
  }, [tenantId]);

  const ask = async (event?: FormEvent) => {
    event?.preventDefault();
    const question = input.trim();
    if (!question || busy) return;
    setBusy(true); setError(""); setInput("");
    setMessages((current) => [...current, { role: "user", text: question }]);
    try {
      const answer = await request<{ answer?: string }>("assistant/ask", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: `Você é o assistente do Véxora Studio para a empresa “${companyName}”. Ajude a pessoa a especificar uma peça, site, formulário ou chatbot com perguntas curtas, uma por vez. Sempre pergunte onde o material deve funcionar: Atendimento/Conversas Véxora, site ou formulário público, redes sociais, ou outro destino. Explique com honestidade que escolher um destino registra a intenção e que uma integração só está ativa quando a plataforma indicar isso. Não afirme publicação, envio ou conexão sem confirmação. Contexto do usuário: ${question}` }),
      });
      setMessages((current) => [...current, { role: "assistant", text: answer.answer || "Entendi. Conte mais um detalhe para eu orientar o próximo passo." }]);
    } catch (cause) {
      setMessages((current) => [...current, { role: "assistant", text: "Posso continuar com o roteiro guiado abaixo. A conversa com IA precisa estar habilitada em Agentes de IA." }]);
      setError(cause instanceof Error ? cause.message : "Falha ao conversar com a IA.");
    } finally { setBusy(false); }
  };

  const submitBrief = async (event: FormEvent) => {
    event.preventDefault();
    if (!destination) { setError("Escolha para onde este trabalho deve ir."); return; }
    setBusy(true); setError(""); setNotice("");
    const identity = [
      `Marca da empresa: ${brand.displayName || companyName}`,
      `Cor principal: ${brand.primaryColor || "não configurada"}`,
      `Logotipo: ${brand.logoLight || brand.logoDark || "não configurado"}`,
      `Tipografia / escala do painel: ${fontNote || (brand.fontScalePercent ? `${brand.fontScalePercent}%` : "definir com a empresa")}`,
    ].join("\\n");
    try {
      await request("marketing/creative-briefs", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title, objective, channelFormat: format, identity,
          approvedSource: input.trim() || objective,
          deadline, approver, destination,
        }),
      });
      setNotice("Briefing salvo na empresa. A criação foi registrada para acompanhamento; salvar aqui ainda não publica nem envia a peça.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar o briefing."); }
    finally { setBusy(false); }
  };

  return <main className="grid min-w-0 gap-token" data-testid="vexora-studio">
    <header className={surface}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="m-0 text-2xs font-extrabold uppercase tracking-widest text-blue-700">Criação guiada · {companyName}</p><h1 className="mt-1 text-h2 font-extrabold">Véxora Studio</h1><p className="mt-1 max-w-3xl text-body leading-relaxed text-ink-secondary">Converse sobre a ideia, escolha onde ela vai funcionar e mantenha a identidade da empresa no mesmo projeto.</p></div>
        <a className={button} href="/?module=Biblioteca%20de%20refer%C3%AAncias"><Palette size={16}/> Biblioteca da marca <ArrowRight size={15}/></a>
      </div>
    </header>

    {!canManage ? <section className={surface}><h2>Acesso restrito</h2><p>Somente responsáveis pela empresa podem criar e salvar projetos.</p></section> : <>
      <div className="grid min-w-0 gap-token xl:grid-cols-[minmax(0,1.15fr)_minmax(18rem,.85fr)]">
        <section className={surface} aria-label="Conversa com o assistente">
          <div className="flex items-center gap-2"><span className="grid size-9 place-items-center rounded-full bg-blue-50 text-blue-700"><Sparkles size={18}/></span><div><h2 className="m-0 text-body-lg font-bold">Vamos pensar juntos</h2><p className="m-0 text-small text-ink-secondary">A IA pergunta e ajuda a organizar a ideia.</p></div></div>
          <div className="grid max-h-[34rem] gap-3 overflow-auto rounded-token border border-line bg-surface-2 p-3" aria-live="polite">
            {messages.map((message, index) => <p key={index} className={`m-0 max-w-[90%] rounded-token-sm px-3 py-2.5 text-body leading-relaxed ${message.role === "assistant" ? "justify-self-start bg-surface text-ink" : "justify-self-end bg-blue-600 text-white"}`}>{message.text}</p>)}
            {busy && <p role="status" className="m-0 text-small text-ink-secondary">Pensando…</p>}
          </div>
          <form className="flex min-w-0 gap-2" onSubmit={(event) => void ask(event)}><input className={field} value={input} onChange={(event) => setInput(event.target.value)} maxLength={2000} placeholder="Ex.: quero um formulário que leve a pessoa para o WhatsApp" aria-label="Sua mensagem"/><button className={primary} disabled={busy || !input.trim()} aria-label="Enviar mensagem"><Send size={16}/></button></form>
          <p className="m-0 text-2xs leading-relaxed text-ink-secondary">A IA usa o assistente configurado para esta empresa. A resposta é orientação; aprovações e publicações continuam sob seu controle.</p>
        </section>
        <section className={surface} aria-label="Identidade visual da empresa">
          <div className="flex items-center gap-2"><Palette size={18} className="text-blue-700"/><div><h2 className="m-0 text-body-lg font-bold">Marca desta empresa</h2><p className="m-0 text-small text-ink-secondary">O projeto usa os dados de identidade visual da própria empresa.</p></div></div>
          <div className="flex min-h-24 items-center gap-4 rounded-token border border-line bg-surface-2 p-4">
            {brand.logoLight || brand.logoDark ? <img src={brand.logoLight || brand.logoDark} alt={brand.displayName || companyName} className="max-h-14 max-w-44 object-contain"/> : <span className="grid size-14 place-items-center rounded-xl bg-blue-600 font-extrabold text-white">{companyName.slice(0,1).toUpperCase()}</span>}
            <div className="min-w-0"><strong className="block truncate">{brand.displayName || companyName}</strong><span className="text-small text-ink-secondary">Cor principal {brand.primaryColor || "não configurada"}</span>{brand.fontScalePercent ? <span className="block text-small text-ink-secondary">Escala tipográfica do painel {brand.fontScalePercent}%</span> : null}</div>
            <span className="ml-auto size-8 rounded-full border border-line" style={{ backgroundColor: brand.primaryColor || "#2563eb" }} aria-label="Prévia da cor"/>
          </div>
          <a className={button} href="/?module=Configura%C3%A7%C3%B5es">Editar nome, logo e cores <ArrowRight size={15}/></a>
          <a className={button} href="/?module=Biblioteca%20de%20refer%C3%AAncias">Adicionar referências, fontes e materiais <ArrowRight size={15}/></a>
          <p className="m-0 text-2xs leading-relaxed text-ink-secondary">A identidade é lida do perfil visual desta empresa. Use a biblioteca para referências criativas; a tipografia de marca pode ser descrita no projeto enquanto o perfil não oferecer uma família de fonte própria.</p>
        </section>
      </div>

      <form className={surface} onSubmit={(event) => void submitBrief(event)}>
        <div><h2 className="m-0 text-body-lg font-bold">Organizar este trabalho</h2><p className="mt-1 text-small text-ink-secondary">A IA pode orientar, mas você escolhe o destino e revisa antes de seguir.</p></div>
        {error && <p role="alert" className="m-0 rounded-token-sm bg-red-100 p-3 text-body text-red-700">{error}</p>}
        {notice && <p role="status" className="m-0 rounded-token-sm bg-blue-50 p-3 text-body text-blue-800">{notice}</p>}
        <div className="grid grid-cols-1 gap-token md:grid-cols-2">
          <label className={label}>Nome do projeto<input className={field} required maxLength={120} value={title} onChange={(e)=>setTitle(e.target.value)} placeholder="Ex.: Campanha de matrícula"/></label>
          <label className={label}>O que você quer alcançar?<input className={field} required maxLength={2000} value={objective} onChange={(e)=>setObjective(e.target.value)} placeholder="Ex.: transformar interessados em conversas"/></label>
          <label className={label}>O que vamos criar?<input className={field} required maxLength={500} value={format} onChange={(e)=>setFormat(e.target.value)} placeholder="Post, chatbot, site, formulário…"/></label>
          <label className={label}>Prazo<input className={field} type="date" required value={deadline} onChange={(e)=>setDeadline(e.target.value)}/></label>
          <label className={label}>Quem aprova?<input className={field} required maxLength={160} value={approver} onChange={(e)=>setApprover(e.target.value)} placeholder="Nome da pessoa responsável"/></label>
          <label className={label}>Tipografia da marca (opcional)<input className={field} maxLength={120} value={fontNote} onChange={(e)=>setFontNote(e.target.value)} placeholder="Ex.: Montserrat nos títulos, Inter no texto"/></label>
        </div>
        <fieldset className="grid gap-2 border-0 p-0"><legend className="mb-2 text-body font-bold">Onde isso deve funcionar?</legend><div className="flex flex-wrap gap-2">{destinations.map((item)=><button key={item} className={destination===item ? primary : button} type="button" aria-pressed={destination===item} onClick={()=>setDestination(item)}>{item=== "Atendimento Véxora" ? <MessageCircle size={15}/> : null}{item}</button>)}</div>
          {destination === "Atendimento Véxora" && <p className="m-0 text-small text-amber-800">O briefing pode registrar esse destino. Encaminhar automaticamente para uma Inbox ainda requer a integração de entrega.</p>}
          {destination === "Site ou formulário público" && <p className="m-0 text-small text-ink-secondary">A Véxora já tem editor e formulários públicos. Publicar ou conectar este briefing ao site será uma etapa separada.</p>}
        </fieldset>
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="m-0 max-w-2xl text-2xs leading-relaxed text-ink-secondary">Salvar registra o briefing nesta empresa. Não cria uma publicação, não envia mensagem e não publica um site.</p><button className={primary} disabled={busy || !destination}><Check size={16}/> Salvar projeto</button></div>
      </form>
    </>}
  </main>;
}
