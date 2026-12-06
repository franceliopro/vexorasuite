'use client';

import { useState } from 'react';
import {
  Plus,
  Trash2,
  Search,
  Sparkles,
  Code2,
  Palette,
  Plug,
  Brain,
  Zap,
  Download,
  Rocket,
  Check,
  Calendar,
  Image as ImageIcon,
  Megaphone,
  Globe,
  Layers,
} from 'lucide-react';

type AgentIcon = 'search' | 'brain' | 'pen' | 'code' | 'palette';
type Agent = {
  id: string;
  name: string;
  role: string;
  model: string;
  skills: string[];
  connectors: string[];
  color: string;
  icon: AgentIcon;
};

const ICONS: Record<AgentIcon, typeof Search> = {
  search: Search,
  brain: Brain,
  pen: Sparkles,
  code: Code2,
  palette: Palette,
};

const INITIAL_AGENTS: Agent[] = [
  { id: 'pesquisador', name: 'Pesquisador', role: 'Fontes e contexto de mercado', model: 'openrouter/qwen2.5', skills: ['Pesquisa (Tavily)', 'Fontes', 'Tendências'], connectors: ['Tavily', 'MCP'], color: '#7c9cff', icon: 'search' },
  { id: 'estrategista', name: 'Estrategista', role: 'Público, promessa e ângulo', model: 'openai/gpt-4o', skills: ['Público', 'Promessa', 'Ângulo'], connectors: ['API'], color: '#64d9aa', icon: 'brain' },
  { id: 'copywriter', name: 'Copywriter', role: 'Títulos, textos e CTAs', model: 'anthropic/claude', skills: ['Títulos', 'Textos', 'CTAs'], connectors: ['API'], color: '#e9bd60', icon: 'pen' },
  { id: 'construtor', name: 'Construtor', role: 'Projeto Astro e páginas', model: 'openrouter/qwen2.5', skills: ['Astro', 'Páginas', 'Componentes'], connectors: ['MCP', 'API'], color: '#8d64ff', icon: 'code' },
  { id: 'designer', name: 'Designer', role: 'Direção visual e imagens', model: 'google/gemini', skills: ['Direção visual', 'Cores', 'Imagens'], connectors: ['API'], color: '#ff8791', icon: 'palette' },
];

const SITE_PAGES = [
  { name: 'Início', file: 'index', title: 'Pele cuidada com atenção', body: 'Limpeza de pele, hidratação e avaliação personalizada.', cta: 'Agendar avaliação' },
  { name: 'Serviços', file: 'servicos', title: 'Serviços', body: 'Limpeza de pele profunda, peeling suave e manutenção.', cta: 'Ver valores' },
  { name: 'Contato', file: 'contato', title: 'Fale com a gente', body: 'Atendimento de segunda a sábado. Retornamos rápido.', cta: 'Chamar no WhatsApp' },
];

const CREATIVE_FORMATS = [
  { t: 'Feed', f: '1080×1080', c: '#1877f2' },
  { t: 'Stories', f: '1080×1920', c: '#e4405f' },
  { t: 'Reels', f: '1080×1920', c: '#000' },
  { t: 'Anúncio', f: '1200×628', c: '#4285f4' },
];

function pageHtml(p: (typeof SITE_PAGES)[number]) {
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font:16px/1.6 system-ui,sans-serif;color:#182235;background:#f7f8fc}header{padding:18px 26px;background:#101a31;color:#fff;font-weight:800}main{max-width:980px;margin:auto;padding:60px 26px}h1{font-size:clamp(34px,6vw,58px);line-height:1.05;margin:0 0 18px;color:#101a31}p{font-size:19px;color:#4a5870;max-width:680px}.cta{display:inline-block;margin-top:22px;padding:14px 22px;border-radius:10px;background:#59d2a0;color:#09251b;font-weight:800;text-decoration:none}</style><header>Clínica Exemplo</header><main><h1>${p.title}</h1><p>${p.body}</p><a class="cta" href="#">${p.cta}</a></main></html>`;
}

function RobotFace({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round">
      <rect x="12" y="18" width="40" height="30" rx="8" fill={`${color}22`} />
      <line x1="32" y1="10" x2="32" y2="18" />
      <circle cx="32" cy="8" r="3" fill={color} stroke="none" />
      <circle cx="24" cy="32" r="3.5" fill={color} stroke="none" />
      <circle cx="40" cy="32" r="3.5" fill={color} stroke="none" />
      <line x1="24" y1="41" x2="40" y2="41" />
    </svg>
  );
}

function GlowSteps({ steps, statuses }: { steps: string[]; statuses: string[] }) {
  return (
    <div className="grid gap-2">
      {steps.map((label, i) => (
        <div key={i} className={`step ${statuses[i] || ''} ${statuses[i] === 'running' ? 'glow' : ''}`}>
          <span className="dot" />
          <div><b>{i + 1} · {label}</b></div>
        </div>
      ))}
    </div>
  );
}

function AgentRail({
  agents,
  selectedId,
  onSelect,
  onAdd,
  onRemove,
  onUpdate,
}: {
  agents: Agent[];
  selectedId: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onUpdate: (patch: Partial<Agent>) => void;
}) {
  const selected = agents.find((a) => a.id === selectedId) || agents[0]!;
  const [newSkill, setNewSkill] = useState('');
  return (
    <section className="panel">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="m-0 text-[15px] font-bold">Agentes</h2>
        <button className="btn secondary" onClick={onAdd}><Plus className="h-4 w-4" /> Agente</button>
      </div>
      <p className="m-0 mb-3 text-[13px] text-[var(--muted)]">Estilo openbot · habilidades e modelo por agente.</p>
      <div className="grid gap-2">
        {agents.map((a) => {
          const Icon = ICONS[a.icon];
          return (
            <div key={a.id} className={`agent-card ${a.id === selectedId ? 'active' : ''}`} onClick={() => onSelect(a.id)}>
              <div className="flex items-center gap-3">
                <div className="robot h-11 w-11" style={{ background: `${a.color}22` }}><RobotFace color={a.color} /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><Icon className="h-4 w-4" style={{ color: a.color }} /><strong className="truncate text-sm">{a.name}</strong></div>
                  <p className="m-0 truncate text-xs text-[var(--muted)]">{a.role}</p>
                  <div className="mt-1 flex flex-wrap gap-1">{a.skills.slice(0, 3).map((s) => <span key={s} className="chip">{s}</span>)}</div>
                </div>
                <button className="btn text-red-500" onClick={(e) => { e.stopPropagation(); onRemove(a.id); }} aria-label="Remover agente"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-4 border-t border-[var(--line)] pt-3">
        <h3 className="m-0 text-sm font-bold">Configurar: {selected.name}</h3>
        <label>Nome<input value={selected.name} onChange={(e) => onUpdate({ name: e.target.value })} /></label>
        <label>Papel<input value={selected.role} onChange={(e) => onUpdate({ role: e.target.value })} /></label>
        <label>Modelo de IA
          <select value={selected.model} onChange={(e) => onUpdate({ model: e.target.value })}>
            {['openrouter/qwen2.5', 'openai/gpt-4o', 'anthropic/claude', 'google/gemini', 'openrouter/llama'].map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label>Habilidades
          <div className="flex flex-wrap gap-1">
            {selected.skills.map((s) => <span key={s} className="chip">{s}<button className="ml-1 text-red-500" onClick={() => onUpdate({ skills: selected.skills.filter((x) => x !== s) })}>×</button></span>)}
          </div>
          <div className="flex gap-2">
            <input value={newSkill} onChange={(e) => setNewSkill(e.target.value)} placeholder="Nova habilidade" />
            <button className="btn secondary" onClick={() => { const v = newSkill.trim(); if (v) { onUpdate({ skills: [...selected.skills, v] }); setNewSkill(''); } }}><Plus className="h-4 w-4" /></button>
          </div>
        </label>
        <label>Conectores / MCP / APIs
          <div className="flex flex-wrap gap-1">
            {['Tavily', 'MCP', 'API', 'WhatsApp', 'Google'].map((c) => (
              <button key={c} className={`chip ${selected.connectors.includes(c) ? 'border-[var(--blue)] text-white' : ''}`} onClick={() => onUpdate({ connectors: selected.connectors.includes(c) ? selected.connectors.filter((x) => x !== c) : [...selected.connectors, c] })}>
                <Plug className="h-3 w-3" /> {c}
              </button>
            ))}
          </div>
        </label>
      </div>
    </section>
  );
}

function SiteWorkspace({ agents }: { agents: Agent[] }) {
  const [brief, setBrief] = useState('Clínica de estética com foco em limpeza de pele.');
  const [statuses, setStatuses] = useState<string[]>(agents.map(() => ''));
  const [page, setPage] = useState(0);
  const [approved, setApproved] = useState(false);
  const steps = agents.map((a) => a.name);
  async function run() {
    setApproved(false);
    setStatuses(agents.map(() => ''));
    for (let i = 0; i < agents.length; i += 1) {
      setStatuses((p) => p.map((s, x) => (x === i ? 'running' : s)));
      await new Promise((r) => setTimeout(r, 450));
      setStatuses((p) => p.map((s, x) => (x === i ? 'done' : s)));
    }
    setPage(0);
  }
  const done = statuses.length > 0 && statuses.every((s) => s === 'done');
  const p = SITE_PAGES[page]!;
  return (
    <div className="grid gap-4">
      <div className="panel">
        <div className="mb-2 flex items-center gap-2">
          <Globe className="h-5 w-5 accent-text" />
          <h2 className="m-0 text-lg font-bold">Criar site (Astro)</h2>
        </div>
        <label>Briefing do site<textarea rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} /></label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn" onClick={() => void run()}><Rocket className="h-4 w-4" /> Gerar site</button>
          <button className="btn secondary" onClick={() => { setStatuses(agents.map(() => '')); setApproved(false); }}>Reiniciar</button>
        </div>
        <div className="mt-4"><GlowSteps steps={steps} statuses={statuses} /></div>
      </div>

      <div className="panel">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {SITE_PAGES.map((s, i) => <button key={s.name} className={`chip ${i === page ? 'border-[var(--blue)] text-white' : ''}`} onClick={() => setPage(i)}>{s.name}</button>)}
        </div>
        <div className="overflow-hidden rounded-xl border border-[var(--line)]">
          <div className="border-b border-[var(--line)] bg-[#0f1522] px-3 py-2 text-xs text-[var(--muted)]">https://preview.vexora.local/site/clinica-exemplo/{p.file === 'index' ? '' : p.file + '/'}</div>
          <iframe className="frame" title="Prévia do site" srcDoc={pageHtml(p)} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn green" disabled={!done} onClick={() => setApproved(true)}><Check className="h-4 w-4" /> Aprovar site</button>
          <button className="btn" disabled={!approved} onClick={() => alert('Protótipo: o .zip real será gerado pela API.')}><Download className="h-4 w-4" /> Baixar .zip</button>
        </div>
      </div>
    </div>
  );
}

function CreativesWorkspace({ agents }: { agents: Agent[] }) {
  const [brief, setBrief] = useState('Promoção de fim de semana para limpeza de pele.');
  const [format, setFormat] = useState('Feed');
  const [platform, setPlatform] = useState('Meta');
  const [statuses, setStatuses] = useState<string[]>(agents.map(() => ''));
  const [items, setItems] = useState<{ id: number; title: string; color: string; format: string }[]>([]);
  const [approved, setApproved] = useState(false);
  const steps = agents.map((a) => a.name);
  async function run() {
    setApproved(false);
    setStatuses(agents.map(() => ''));
    for (let i = 0; i < agents.length; i += 1) {
      setStatuses((p) => p.map((s, x) => (x === i ? 'running' : s)));
      await new Promise((r) => setTimeout(r, 400));
      setStatuses((p) => p.map((s, x) => (x === i ? 'done' : s)));
    }
    setItems((prev) => [
      ...prev,
      { id: Date.now(), title: brief.slice(0, 40) || 'Criativo', color: CREATIVE_FORMATS.find((c) => c.t === format)?.c || '#7c9cff', format },
    ]);
  }
  const done = statuses.length > 0 && statuses.every((s) => s === 'done');
  return (
    <div className="grid gap-4">
      <div className="panel">
        <div className="mb-2 flex items-center gap-2">
          <Megaphone className="h-5 w-5 accent-text" />
          <h2 className="m-0 text-lg font-bold">Criar criativos (redes e anúncios)</h2>
        </div>
        <label>Briefing do criativo<textarea rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} /></label>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <label>Formato<select value={format} onChange={(e) => setFormat(e.target.value)}>{CREATIVE_FORMATS.map((c) => <option key={c.t} value={c.t}>{c.t}</option>)}</select></label>
          <label>Plataforma<select value={platform} onChange={(e) => setPlatform(e.target.value)}>{['Meta', 'Google', 'TikTok'].map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn" onClick={() => void run()}><Sparkles className="h-4 w-4" /> Gerar criativos</button>
          <button className="btn secondary" onClick={() => { setStatuses(agents.map(() => '')); setApproved(false); }}>Reiniciar</button>
        </div>
        <div className="mt-4"><GlowSteps steps={steps} statuses={statuses} /></div>
      </div>

      <div className="panel">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="m-0 text-sm font-bold">Criativos gerados</h3>
          <span className="chip"><ImageIcon className="h-3 w-3" /> {items.length}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {items.map((it) => (
            <div key={it.id} className="creative-card">
              <div className="creative-thumb" style={{ background: it.color }}><Palette className="h-6 w-6" /></div>
              <div className="p-2">
                <strong className="text-xs">{it.title}</strong>
                <p className="m-0 text-[11px] text-[var(--muted)]">{it.format}</p>
              </div>
            </div>
          ))}
          {items.length === 0 && <p className="text-xs text-[var(--muted)]">Nenhum criativo ainda. Gere para aparecer aqui.</p>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn green" disabled={!done || items.length === 0} onClick={() => setApproved(true)}><Check className="h-4 w-4" /> Aprovar lote</button>
          <button className="btn" disabled={!approved} onClick={() => alert('Publicação/agendamento real será feita pela integração Zernio Ads.')}><Calendar className="h-4 w-4" /> Publicar / Agendar</button>
        </div>
      </div>
    </div>
  );
}

export default function StudioPage() {
  const [mode, setMode] = useState<'site' | 'creatives'>('site');
  const [agents, setAgents] = useState<Agent[]>(INITIAL_AGENTS);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_AGENTS[0]!.id);
  const uid = () => Math.random().toString(36).slice(2, 9);

  function updateAgent(patch: Partial<Agent>) {
    setAgents((prev) => prev.map((a) => (a.id === selectedId ? { ...a, ...patch } : a)));
  }
  function addAgent() {
    const id = uid();
    setAgents((prev) => [...prev, { id, name: 'Novo agente', role: 'Configure o papel', model: 'openrouter/qwen2.5', skills: [], connectors: [], color: '#7c9cff', icon: 'brain' }]);
    setSelectedId(id);
  }
  function removeAgent(id: string) {
    setAgents((prev) => (prev.length <= 1 ? prev : prev.filter((a) => a.id !== id)));
  }

  return (
    <div className={`min-h-screen mode-${mode}`}>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[#0d111bd9] px-4 py-3 backdrop-blur-md md:px-8">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#658aff] to-[#8d64ff] font-black text-white">V</div>
          <div>
            <h1 className="m-0 text-base font-bold">Véxora Studio</h1>
            <p className="m-0 text-xs text-[var(--muted)]">studio.vexorasuite.com.br · multi-tenant</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="seg">
            <button className={mode === 'site' ? 'on' : ''} onClick={() => setMode('site')}><Globe className="mr-1 inline h-4 w-4" /> Sites</button>
            <button className={mode === 'creatives' ? 'on' : ''} onClick={() => setMode('creatives')}><Megaphone className="mr-1 inline h-4 w-4" /> Criativos</button>
          </div>
        </div>
      </header>

      <main className="studio-grid mx-auto grid w-full max-w-[1320px] grid-cols-[minmax(280px,360px)_minmax(0,1fr)] items-start gap-4 p-4 pb-16">
        <AgentRail agents={agents} selectedId={selectedId} onSelect={setSelectedId} onAdd={addAgent} onRemove={removeAgent} onUpdate={updateAgent} />
        {mode === 'site' ? <SiteWorkspace agents={agents} /> : <CreativesWorkspace agents={agents} />}
      </main>
    </div>
  );
}