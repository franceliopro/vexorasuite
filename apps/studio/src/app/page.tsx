'use client';

import { useState } from 'react';
import {
  Plus,
  Trash2,
  Search,
  Sparkles,
  Bot,
  Code2,
  Palette,
  Plug,
  Brain,
  Calendar,
  Zap,
  Download,
  Rocket,
  Check,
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
  { id: 'pesquisador', name: 'Pesquisador', role: 'Fontes atuais e contexto de mercado', model: 'openrouter/qwen2.5', skills: ['Pesquisa web (Tavily)', 'Fontes', 'Tendências'], connectors: ['Tavily', 'MCP'], color: '#7c9cff', icon: 'search' },
  { id: 'estrategista', name: 'Estrategista', role: 'Público, promessa e ângulo', model: 'openai/gpt-4o', skills: ['Público', 'Promessa', 'Ângulo'], connectors: ['API'], color: '#64d9aa', icon: 'brain' },
  { id: 'copywriter', name: 'Copywriter', role: 'Títulos, textos e chamadas', model: 'anthropic/claude', skills: ['Títulos', 'Textos', 'CTAs'], connectors: ['API'], color: '#e9bd60', icon: 'pen' },
  { id: 'construtor', name: 'Construtor', role: 'Estrutura do projeto Astro e páginas', model: 'openrouter/qwen2.5', skills: ['Astro', 'Páginas', 'Componentes'], connectors: ['MCP', 'API'], color: '#8d64ff', icon: 'code' },
  { id: 'designer', name: 'Designer', role: 'Direção visual e imagens', model: 'google/gemini', skills: ['Direção visual', 'Cores', 'Imagens'], connectors: ['API'], color: '#ff8791', icon: 'palette' },
];

const SITE = {
  slug: 'clinica-exemplo',
  pages: [
    { name: 'Início', file: 'index', title: 'Pele cuidada com atenção', body: 'Limpeza de pele, hidratação e avaliação personalizada num espaço acolhedor.', cta: 'Agendar avaliação' },
    { name: 'Serviços', file: 'servicos', title: 'Serviços', body: 'Limpeza de pele profunda, peeling suave e tratamentos de manutenção.', cta: 'Ver valores' },
    { name: 'Contato', file: 'contato', title: 'Fale com a gente', body: 'Atendimento de segunda a sábado. Envie uma mensagem e retornamos.', cta: 'Chamar no WhatsApp' },
  ],
};

function pageHtml(p: (typeof SITE.pages)[number]) {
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

export default function StudioPage() {
  const [agents, setAgents] = useState<Agent[]>(INITIAL_AGENTS);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_AGENTS[0]!.id);
  const [briefing, setBriefing] = useState('Clínica de estética com foco em limpeza de pele e atendimento humanizado.');
  const [statuses, setStatuses] = useState<string[]>(INITIAL_AGENTS.map(() => ''));
  const [previewIndex, setPreviewIndex] = useState(0);
  const [approved, setApproved] = useState(false);
  const [tab, setTab] = useState<'site' | 'astro'>('site');
  const [editorial, setEditorial] = useState<'autopublish' | 'calendar'>('calendar');
  const [newSkill, setNewSkill] = useState('');

  const selected = agents.find((a) => a.id === selectedId) || agents[0]!;
  const page = SITE.pages[previewIndex]!;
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
  function addSkill() {
    const value = newSkill.trim();
    if (!value) return;
    updateAgent({ skills: [...selected.skills, value] });
    setNewSkill('');
  }

  async function run() {
    setApproved(false);
    setStatuses(agents.map(() => ''));
    for (let i = 0; i < agents.length; i += 1) {
      setStatuses((prev) => prev.map((s, idx) => (idx === i ? 'running' : s)));
      await new Promise((r) => setTimeout(r, 500));
      setStatuses((prev) => prev.map((s, idx) => (idx === i ? 'done' : s)));
    }
    setPreviewIndex(0);
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[#0d111bd9] px-4 py-3 backdrop-blur-md md:px-8">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#658aff] to-[#8d64ff] font-black text-white">V</div>
          <div>
            <h1 className="m-0 text-base font-bold">Véxora Studio</h1>
            <p className="m-0 text-xs text-[var(--muted)]">studio.vexorasuite.com.br · multi-tenant</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="chip"><Bot className="h-3 w-3" /> {agents.length} agentes</span>
          <span className="chip">Prévia · nada é publicado</span>
        </div>
      </header>

      <main className="studio-grid mx-auto grid w-full max-w-[1280px] grid-cols-[minmax(280px,360px)_minmax(0,1fr)] items-start gap-4 p-4 pb-16">
        {/* Agentes */}
        <section className="panel">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="m-0 text-[15px] font-bold">Agentes</h2>
            <button className="btn secondary" onClick={addAgent}><Plus className="h-4 w-4" /> Agente</button>
          </div>
          <p className="hint m-0 mb-3 text-[13px] text-[var(--muted)]">Estilo openbot · cada um com habilidades e modelo próprios.</p>

          <div className="grid gap-2">
            {agents.map((a) => {
              const Icon = ICONS[a.icon];
              return (
                <div key={a.id} className={`agent-card ${a.id === selectedId ? 'active' : ''}`} onClick={() => setSelectedId(a.id)}>
                  <div className="flex items-center gap-3">
                    <div className="robot h-11 w-11" style={{ background: `${a.color}22` }}>
                      <RobotFace color={a.color} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Icon className="h-4 w-4" style={{ color: a.color }} />
                        <strong className="truncate text-sm">{a.name}</strong>
                      </div>
                      <p className="m-0 truncate text-xs text-[var(--muted)]">{a.role}</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {a.skills.slice(0, 3).map((s) => <span key={s} className="chip">{s}</span>)}
                      </div>
                    </div>
                    <button className="btn ghost text-red-500" onClick={(e) => { e.stopPropagation(); removeAgent(a.id); }} aria-label="Remover agente">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Config do agente selecionado */}
          <div className="mt-4 border-t border-[var(--line)] pt-3">
            <h3 className="m-0 text-sm font-bold">Configurar: {selected.name}</h3>
            <label>Nome<input value={selected.name} onChange={(e) => updateAgent({ name: e.target.value })} /></label>
            <label>Papel<input value={selected.role} onChange={(e) => updateAgent({ role: e.target.value })} /></label>
            <label>Modelo de IA
              <select value={selected.model} onChange={(e) => updateAgent({ model: e.target.value })}>
                {['openrouter/qwen2.5', 'openai/gpt-4o', 'anthropic/claude', 'google/gemini', 'openrouter/llama'].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <label>Habilidades
              <div className="flex flex-wrap gap-1">
                {selected.skills.map((s) => (
                  <span key={s} className="chip">{s}<button className="ml-1 text-red-500" onClick={() => updateAgent({ skills: selected.skills.filter((x) => x !== s) })}>×</button></span>
                ))}
              </div>
              <div className="flex gap-2">
                <input value={newSkill} onChange={(e) => setNewSkill(e.target.value)} placeholder="Nova habilidade" />
                <button className="btn secondary" onClick={addSkill}><Plus className="h-4 w-4" /></button>
              </div>
            </label>
            <label>Conectores / MCP / APIs
              <div className="flex flex-wrap gap-1">
                {['Tavily', 'MCP', 'API', 'WhatsApp', 'Google'].map((c) => (
                  <button
                    key={c}
                    className={`chip ${selected.connectors.includes(c) ? 'border-[var(--blue)] text-white' : ''}`}
                    onClick={() => updateAgent({ connectors: selected.connectors.includes(c) ? selected.connectors.filter((x) => x !== c) : [...selected.connectors, c] })}
                  >
                    <Plug className="h-3 w-3" /> {c}
                  </button>
                ))}
              </div>
            </label>
          </div>
        </section>

        {/* Esteira + prévia */}
        <section className="panel">
          <div className="tabs">
            <button className={`tab ${tab === 'site' ? 'active' : ''}`} onClick={() => setTab('site')}>Site gerado</button>
            <button className={`tab ${tab === 'astro' ? 'active' : ''}`} onClick={() => setTab('astro')}>Projeto Astro</button>
          </div>

          <label>Briefing do site
            <textarea rows={3} value={briefing} onChange={(e) => setBriefing(e.target.value)} />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn" onClick={() => void run()}><Rocket className="h-4 w-4" /> Gerar com agentes</button>
            <button className="btn secondary" onClick={() => { setStatuses(agents.map(() => '')); setApproved(false); }}>Reiniciar</button>
          </div>

          <div className="mt-4 grid gap-2">
            {agents.map((a, i) => (
              <div key={a.id} className={`step ${statuses[i] || ''}`}>
                <span className="dot" />
                <div><b>{i + 1} · {a.name}</b>{a.role}</div>
              </div>
            ))}
          </div>

          <div className="mt-4 overflow-hidden rounded-xl border border-[var(--line)]">
            <div className="flex items-center gap-2 border-b border-[var(--line)] bg-[#0f1522] px-3 py-2">
              <div className="min-w-0 flex-1 truncate rounded-lg border border-[var(--line)] bg-[#0b101a] px-3 py-1.5 text-xs text-[var(--muted)]">
                https://preview.vexora.local/site/{SITE.slug}/{page.file === 'index' ? '' : page.file + '/'}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 border-b border-[var(--line)] px-3 py-2">
              {SITE.pages.map((p, i) => (
                <button key={p.name} className={`chip ${i === previewIndex ? 'border-[var(--blue)] text-white' : ''}`} onClick={() => setPreviewIndex(i)}>{p.name}</button>
              ))}
            </div>
            {tab === 'site' ? (
              <iframe className="frame" title="Prévia do site" srcDoc={pageHtml(page)} />
            ) : (
              <div className="grid gap-2 bg-[#0b101a] p-4 text-xs text-[var(--muted)]">
                <p className="m-0"><strong className="text-white">Estrutura Astro</strong></p>
                <pre className="m-0 whitespace-pre-wrap">{`src/\n  pages/\n    index.astro\n    servicos.astro\n    contato.astro\n  components/\n    Header.astro\n    Hero.astro\n  layouts/\n    Base.astro\n  content/\n    site.json`}</pre>
              </div>
            )}
          </div>

          {/* Criativos + calendário */}
          <div className="mt-4 grid gap-2">
            <div className="flex items-center justify-between">
              <h3 className="m-0 text-sm font-bold">Criativos para redes e anúncios</h3>
              <div className="flex gap-1">
                <button className={`chip ${editorial === 'autopublish' ? 'border-[var(--green)] text-white' : ''}`} onClick={() => setEditorial('autopublish')}><Zap className="h-3 w-3" /> Autopublicar</button>
                <button className={`chip ${editorial === 'calendar' ? 'border-[var(--blue)] text-white' : ''}`} onClick={() => setEditorial('calendar')}><Calendar className="h-3 w-3" /> Calendário</button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {[
                { t: 'Feed', f: '1080×1080', c: '#1877f2' },
                { t: 'Stories', f: '1080×1920', c: '#e4405f' },
                { t: 'Reels', f: '1080×1920', c: '#000' },
                { t: 'Anúncio', f: '1200×628', c: '#4285f4' },
              ].map((c) => (
                <div key={c.t} className="rounded-xl border border-[var(--line)] bg-[#0d1320] p-3">
                  <div className="mb-2 grid h-16 place-items-center rounded-lg text-white" style={{ background: c.c }}><Palette className="h-5 w-5" /></div>
                  <strong className="text-xs">{c.t}</strong>
                  <p className="m-0 text-[11px] text-[var(--muted)]">{c.f}</p>
                </div>
              ))}
            </div>
            {editorial === 'calendar' && (
              <div className="rounded-xl border border-[var(--line)] bg-[#0d1320] p-3 text-xs text-[var(--muted)]">
                <strong className="text-white">Calendário editorial:</strong> seg–sex · 3 posts/semana · aprovação humana antes de publicar.
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn green" disabled={!statuses.every((s) => s === 'done')} onClick={() => setApproved(true)}><Check className="h-4 w-4" /> Aprovar</button>
            <button className="btn" disabled={!approved} onClick={() => alert('Protótipo: o .zip real será gerado pela API após a aprovação.')}><Download className="h-4 w-4" /> Baixar .zip</button>
          </div>
        </section>
      </main>
    </div>
  );
}