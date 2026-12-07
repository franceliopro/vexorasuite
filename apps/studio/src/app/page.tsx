'use client';

import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import dynamic from 'next/dynamic';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Search,
  Image as ImageIcon,
  Send,
  Plus,
  LayoutDashboard,
  Plug,
  CheckCircle,
  Inbox,
  Rocket,
  BarChart,
  Users,
  TrendingUp,
  Download,
  Trash2,
  Star,
  Sun,
  Moon,
} from 'lucide-react';
// Tráfego carregado sob demanda (só quando a aba "Tráfego Pago" é aberta),
// para não pesar na carga inicial do Studio.
const TrafficApp = dynamic(() => import('@/traffic/TrafficApp').then((m) => m.TrafficApp), {
  loading: () => (
    <div className="flex items-center gap-2 text-sm text-[var(--muted)]">
      <span className="spin h-4 w-4 rounded-full border-2 border-[var(--line)] border-t-[var(--blue)]" />
      Carregando Tráfego…
    </div>
  ),
});

type Network = { id: string; label: string; color: string };
const NETWORKS: Network[] = [
  { id: 'instagram', label: 'Instagram', color: '#e4405f' },
  { id: 'facebook', label: 'Facebook', color: '#1877f2' },
  { id: 'tiktok', label: 'TikTok', color: '#111111' },
  { id: 'whatsapp', label: 'WhatsApp', color: '#25d366' },
  { id: 'linkedin', label: 'LinkedIn', color: '#0a66c2' },
  { id: 'youtube', label: 'YouTube', color: '#ff0000' },
];

const THUMBS = ['#7c9cff', '#8d64ff', '#ff8791', '#e9bd60', '#64d9aa', '#06b6d4'];
type Creative = { id: number; caption: string; day: string; time: string; networks: string[]; color: string; storageUrl?: string; remoteId?: string; publishState?: 'idle' | 'publishing' | 'published' | 'error'; publishError?: string };
function ymd(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

const MODULES = [
  { id: 'overview', label: 'Visão geral', icon: LayoutDashboard, group: 'Criação' },
  { id: 'integrations', label: 'Integrações', icon: Plug, group: 'Criação' },
  { id: 'create', label: 'Criar 6 artes', icon: Sparkles, group: 'Criação' },
  { id: 'calendar', label: 'Calendário', icon: Calendar, group: 'Criação' },
  { id: 'approval', label: 'Aprovação', icon: CheckCircle, group: 'Criação' },
  { id: 'sac', label: 'SAC (Inbox/Direct)', icon: Inbox, group: 'Engajamento' },
  { id: 'boost', label: 'Impulsionamento', icon: Rocket, group: 'Engajamento' },
  { id: 'reports', label: 'Relatórios', icon: BarChart, group: 'Engajamento' },
  { id: 'competitors', label: 'Concorrentes', icon: Users, group: 'Inteligência' },
  { id: 'trends', label: 'Top Trends', icon: TrendingUp, group: 'Inteligência' },
  { id: 'seo', label: 'SEO', icon: Search, group: 'Inteligência' },
  { id: 'traffic', label: 'Tráfego Pago', icon: Rocket, group: 'Mídia' },
] as const;
type ModuleId = (typeof MODULES)[number]['id'];
const MODULE_GROUPS = Array.from(new Set(MODULES.map((m) => m.group)));

function Panel({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="panel">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="m-0 text-base font-bold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

function Overview() {
  const kpis = [
    { l: 'Alcance', v: '128,4k', d: '+12%' },
    { l: 'Engajamento', v: '4,8%', d: '+0,6' },
    { l: 'Novos seguidores', v: '1.284', d: '+8%' },
    { l: 'Posts no mês', v: '42', d: '+5' },
  ];
  const bars = [
    { l: 'Instagram', v: 82, c: '#e4405f' },
    { l: 'Facebook', v: 54, c: '#1877f2' },
    { l: 'TikTok', v: 37, c: '#111' },
    { l: 'LinkedIn', v: 22, c: '#0a66c2' },
  ];
  return (
    <div className="grid gap-4">
      <div className="kpi-grid">
        {kpis.map((k) => (
          <div key={k.l} className="panel">
            <p className="section-title">{k.l}</p>
            <p className="m-0 text-2xl font-extrabold">{k.v}</p>
            <p className="m-0 text-xs font-bold text-green-600">{k.d}</p>
          </div>
        ))}
      </div>
      <Panel title="Desempenho por rede">
        <div className="grid gap-2">
          {bars.map((b) => (
            <div key={b.l} className="bar-row">
              <span className="w-24 text-xs font-bold text-[var(--muted)]">{b.l}</span>
              <div className="bar-track"><div className="bar-fill" style={{ width: `${b.v}%`, background: b.c }} /></div>
              <span className="w-10 text-right text-xs font-bold">{b.v}%</span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function Integrations() {
  const [connecting, setConnecting] = useState<string | null>(null);
  const [error, setError] = useState<{ net: string; msg: string } | null>(null);
  async function connect(net: string) {
    if (connecting) return;
    setConnecting(net); setError(null);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('vexora_token') : null;
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || ''}/api/channels/zernio/oauth/start/${net}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const body = (await res.json().catch(() => ({}))) as { authorizationUrl?: string; message?: string };
      if (body?.authorizationUrl) {
        window.location.assign(body.authorizationUrl);
        return;
      }
      setError({ net, msg: body?.message || `HTTP ${res.status}` });
    } catch (e) {
      setError({ net, msg: e instanceof Error ? e.message : 'erro' });
    } finally {
      setConnecting(null);
    }
  }
  return (
    <Panel title="Integrações (Zernio)" actions={<span className="chip">6 redes</span>}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {NETWORKS.map((n) => (
          <div key={n.id} className="flex items-center justify-between rounded-xl border border-[var(--line)] p-3">
            <div className="flex items-center gap-2">
              <span className="net-dot" style={{ background: n.color }} />
              <strong className="text-sm">{n.label}</strong>
            </div>
            <button className="btn secondary btn-sm" onClick={() => void connect(n.id)} disabled={connecting === n.id}>
              {connecting === n.id ? 'Conectando…' : 'Conectar'}
            </button>
          </div>
        ))}
      </div>
      {error ? (
        <p className="mt-3 rounded-lg border border-[var(--red)] p-2 text-xs" style={{ color: 'var(--red)' }}>
          Não foi possível conectar {error.net}: {error.msg}
        </p>
      ) : null}
    </Panel>
  );
}

function Create({ creatives, setCreatives }: { creatives: Creative[]; setCreatives: Dispatch<SetStateAction<Creative[]>> }) {
  const [theme, setTheme] = useState('Clínica de estética - limpeza de pele');
  const [niche, setNiche] = useState('Estética');
  const [attachment, setAttachment] = useState('');
  const [genState, setGenState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [genError, setGenError] = useState('');

  function mapItems(items: Array<Record<string, unknown>>): Creative[] {
    return items.map((c, i) => {
      const meta = (c?.metadata || {}) as Record<string, unknown>;
      return {
        id: i + 1,
        caption: typeof meta.caption === 'string' ? meta.caption : '',
        day: typeof meta.day === 'string' ? meta.day : ymd(new Date()),
        time: typeof meta.time === 'string' ? meta.time : '09:00',
        networks: Array.isArray(meta.networks) ? (meta.networks as string[]) : [],
        color: THUMBS[i % THUMBS.length]!,
        storageUrl: typeof c?.storageUrl === 'string' ? c.storageUrl : '',
        remoteId: typeof c?.id === 'string' ? c.id : undefined,
        publishState: 'idle',
      };
    });
  }

  async function generate() {
    if (!theme.trim() || genState === 'loading') return;
    setGenState('loading'); setGenError('');
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('vexora_token') : null;
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || ''}/api/studio/autopost`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ theme: theme.trim(), niche }),
      });
      const body = (await res.json().catch(() => null)) as unknown;
      if (!res.ok || !Array.isArray(body)) {
        const msg = (body as { message?: string } | null)?.message || `HTTP ${res.status}`;
        throw new Error(msg);
      }
      setCreatives(mapItems(body as Array<Record<string, unknown>>));
      setGenState('idle');
    } catch (e) {
      setGenState('error');
      setGenError(e instanceof Error ? e.message : 'Não foi possível gerar as artes.');
    }
  }

  async function generateFromAttachment() {
    if (!attachment || !theme.trim() || genState === 'loading') return;
    setGenState('loading'); setGenError('');
    const base = new Date();
    const items: Creative[] = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      return { id: i + 1, caption: `${theme} — modelo ${i + 1}`, day: ymd(d), time: i % 2 === 0 ? '09:00' : '18:00', networks: ['instagram', 'facebook'], color: THUMBS[i % THUMBS.length]!, storageUrl: attachment, publishState: 'idle' };
    });
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('vexora_token') : null;
      const results = await Promise.all(
        items.map((c) =>
          fetch(`${process.env.NEXT_PUBLIC_API_URL || ''}/api/creatives`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify({ type: 'IMAGE', format: 'FEED', storageUrl: attachment, tags: [theme, 'modelo'], source: 'template', metadata: { caption: c.caption } }),
          }).then((r) => r.ok),
        ),
      );
      if (results.some((ok) => !ok)) throw new Error('Falha ao salvar alguns criativos.');
      setCreatives(items);
      setGenState('idle');
    } catch (e) {
      setGenState('error');
      setGenError(e instanceof Error ? e.message : 'Não foi possível gerar a partir da imagem.');
    }
  }
  function update(id: number, patch: Partial<Creative>) { setCreatives((p) => p.map((c) => (c.id === id ? { ...c, ...patch } : c))); }
  function toggle(id: number, net: string) { setCreatives((p) => p.map((c) => (c.id === id ? { ...c, networks: c.networks.includes(net) ? c.networks.filter((x) => x !== net) : [...c.networks, net] } : c))); }
  async function publish(c: Creative) {
    if (!c.remoteId || c.publishState === 'publishing') return;
    update(c.id, { publishState: 'publishing', publishError: undefined });
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('vexora_token') : null;
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || ''}/api/studio/publish`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ creativeId: c.remoteId, networks: c.networks }),
      });
      const body = (await res.json().catch(() => null)) as unknown;
      if (!res.ok) {
        const msg = (body as { message?: string } | null)?.message || `HTTP ${res.status}`;
        throw new Error(msg);
      }
      const results = Array.isArray(body) ? (body as Array<{ net?: string; ok?: boolean }>) : [];
      const failed = results.filter((r) => !r.ok);
      if (results.length === 0 || failed.length > 0) {
        throw new Error(failed.length ? `Falha em: ${failed.map((r) => r.net || '?').join(', ')}` : 'Nenhum resultado retornado.');
      }
      update(c.id, { publishState: 'published' });
    } catch (e) {
      update(c.id, { publishState: 'error', publishError: e instanceof Error ? e.message : 'Falha ao publicar.' });
    }
  }
  return (
    <div className="grid gap-4">
      <Panel title="Novo lote de 6 artes">
        <p className="m-0 mb-3 text-[13px] text-[var(--muted)]">Tema/nicho → pesquisa (Instagram) → 6 artes com legenda, dia/hora e redes.</p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label>Tema / Nicho<input className="input" value={theme} onChange={(e) => setTheme(e.target.value)} /></label>
          <div className="flex items-end"><button className="btn w-full" onClick={generate} disabled={genState === 'loading'}><Sparkles className="h-4 w-4" /> {genState === 'loading' ? 'Gerando…' : 'Gerar 6 artes'}</button></div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="file"
            accept="image/*"
            className="input w-auto"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const r = new FileReader();
              r.onload = () => setAttachment(String(r.result));
              r.readAsDataURL(f);
            }}
          />
          <button className="btn secondary" onClick={() => void generateFromAttachment()} disabled={!attachment || genState === 'loading'}>
            <ImageIcon className="h-4 w-4" /> Gerar 6 (modelo)
          </button>
        </div>
      </Panel>
      {genState === 'error' && genError ? (
        <p className="rounded-lg border p-2 text-xs" style={{ borderColor: 'var(--red)', color: 'var(--red)' }}>{genError}</p>
      ) : null}
      {creatives.length > 0 && (
        <Panel title="6 artes geradas">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {creatives.map((c) => (
              <div key={c.id} className="creative-card">
                <div className="creative-thumb" style={{ background: c.color }}>
                  {c.storageUrl ? <img src={c.storageUrl} alt="" className="h-full w-full object-cover" /> : <ImageIcon className="h-6 w-6" />}
                </div>
                <div className="grid gap-2 p-3">
                  <textarea className="input" rows={2} value={c.caption} onChange={(e) => update(c.id, { caption: e.target.value })} />
                  <div className="grid grid-cols-2 gap-2">
                    <label>Dia<input type="date" className="input" value={c.day} onChange={(e) => update(c.id, { day: e.target.value })} /></label>
                    <label>Hora<input type="time" className="input" value={c.time} onChange={(e) => update(c.id, { time: e.target.value })} /></label>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {NETWORKS.map((n) => (
                      <button key={n.id} type="button" className={`chip ${c.networks.includes(n.id) ? 'border-[var(--blue)] text-white' : ''}`} onClick={() => toggle(c.id, n.id)}>
                        <span className="net-dot" style={{ background: n.color }} /> {n.label}
                      </button>
                    ))}
                  </div>
                  <button type="button" className="btn btn-sm" onClick={() => void publish(c)} disabled={!c.remoteId || c.publishState === 'publishing'}>
                    <Send className="h-4 w-4" /> {c.publishState === 'publishing' ? 'Publicando…' : c.publishState === 'published' ? 'Publicado' : c.publishState === 'error' ? 'Tentar novamente' : 'Publicar'}
                  </button>
                  {c.publishState === 'error' && c.publishError ? <p className="text-xs" style={{ color: 'var(--red)' }}>{c.publishError}</p> : null}
                  {c.publishState === 'published' ? <p className="text-xs" style={{ color: 'var(--green)' }}>Publicado nas redes selecionadas.</p> : null}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}

function CalendarView({ creatives }: { creatives: Creative[] }) {
  const [offset, setOffset] = useState(0);
  const cells = useMemo(() => {
    const base = new Date();
    const first = new Date(base.getFullYear(), base.getMonth() + offset, 1);
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return Array.from({ length: days }, (_, i) => {
      const date = ymd(new Date(first.getFullYear(), first.getMonth(), i + 1));
      return { date, day: i + 1, items: creatives.filter((c) => c.day === date) };
    });
  }, [creatives, offset]);
  const label = new Date(new Date().getFullYear(), new Date().getMonth() + offset, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return (
    <Panel title="Calendário editorial" actions={
      <div className="flex items-center gap-1">
        <button className="btn secondary btn-icon" onClick={() => setOffset((v) => v - 1)}><ChevronLeft className="h-4 w-4" /></button>
        <strong className="text-sm">{label}</strong>
        <button className="btn secondary btn-icon" onClick={() => setOffset((v) => v + 1)}><ChevronRight className="h-4 w-4" /></button>
      </div>
    }>
      <div className="cal-grid">
        {cells.map((c) => (
          <div key={c.date} className="cal-cell">
            <div className="cal-day">{c.day}</div>
            {c.items.slice(0, 2).map((it) => <div key={it.id} className="cal-thumb" style={{ background: it.color }}><ImageIcon className="h-3 w-3" /></div>)}
            <div className="net-row">{Array.from(new Set(c.items.flatMap((i) => i.networks))).map((net) => { const n = NETWORKS.find((x) => x.id === net); return n ? <span key={net} className="net-dot" style={{ background: n.color }} title={n.label} /> : null; })}</div>
          </div>
        ))}
      </div>
      {creatives.length === 0 && <p className="mt-3 text-xs text-[var(--muted)]">Nada agendado. Gere um lote em “Criar 6 artes”.</p>}
    </Panel>
  );
}

function Approval() {
  const [items, setItems] = useState([{ id: 1, name: 'Post 1', by: 'Cliente' }, { id: 2, name: 'Post 2', by: 'Cliente' }]);
  return (
    <Panel title="Workflow de aprovação" actions={<span className="chip">{items.length} pendentes</span>}>
      <div className="grid gap-2">
        {items.map((p) => (
          <div key={p.id} className="flex items-center justify-between rounded-lg border border-[var(--line)] p-3">
            <div><strong className="text-sm">{p.name}</strong><p className="m-0 text-xs text-[var(--muted)]">por {p.by}</p></div>
            <div className="flex gap-2">
              <button className="btn green btn-sm" onClick={() => setItems((v) => v.filter((x) => x.id !== p.id))}>Aprovar</button>
              <button className="btn btn-sm bg-red-600 text-white" onClick={() => setItems((v) => v.filter((x) => x.id !== p.id))}>Rejeitar</button>
            </div>
          </div>
        ))}
        {items.length === 0 && <p className="text-xs text-[var(--muted)]">Nenhuma aprovação pendente.</p>}
      </div>
    </Panel>
  );
}

function Sac() {
  const [msgs, setMsgs] = useState([{ id: 1, from: 'Ana', text: 'Adorei o atendimento!' }, { id: 2, from: 'Bruno', text: 'Qual o horário?' }]);
  return (
    <Panel title="SAC — Inbox/Direct">
      <div className="grid gap-2">
        {msgs.map((m) => (
          <div key={m.id} className="rounded-lg border border-[var(--line)] p-3">
            <strong className="text-sm">{m.from}</strong>
            <p className="m-0 text-sm text-[var(--muted)]">{m.text}</p>
            <div className="mt-2 flex gap-2"><input className="input" placeholder="Responder..." /><button className="btn btn-sm">Enviar</button></div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Boost() {
  return (
    <Panel title="Impulsionamento de posts">
      <div className="grid gap-3 md:grid-cols-2">
        <label>Post<input className="input" placeholder="Selecione um post" /></label>
        <label>Orçamento (R$)<input className="input" type="number" placeholder="50" /></label>
        <label>Público<input className="input" placeholder="Automático" /></label>
        <div className="flex items-end"><button className="btn w-full"><Rocket className="h-4 w-4" /> Impulsionar</button></div>
      </div>
    </Panel>
  );
}

function Reports() {
  return (
    <Panel title="Relatórios e dashboards" actions={<button className="btn secondary btn-sm"><Download className="h-4 w-4" /> Baixar</button>}>
      <div className="grid gap-2">
        {['Relatório mensal', 'Engajamento por rede', 'Crescimento de seguidores', 'Conversões'].map((r) => (
          <div key={r} className="flex items-center justify-between rounded-lg border border-[var(--line)] p-3">
            <strong className="text-sm">{r}</strong>
            <button className="btn secondary btn-sm">Gerar</button>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Competitors() {
  return (
    <Panel title="Análise de concorrentes">
      <div className="grid gap-2">
        {[{ n: '@concorrente1', f: 12400, e: '3,2%' }, { n: '@concorrente2', f: 8300, e: '2,1%' }].map((c) => (
          <div key={c.n} className="flex items-center justify-between rounded-lg border border-[var(--line)] p-3">
            <strong className="text-sm">{c.n}</strong>
            <span className="text-xs text-[var(--muted)]">{c.f} seguidores · {c.e}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Trends() {
  return (
    <Panel title="Top Trends">
      <div className="flex flex-wrap gap-2">
        {['#fimdesemana', '#estetica', '#skincare', '#promo', '#novidade'].map((t) => <span key={t} className="chip">{t}</span>)}
      </div>
    </Panel>
  );
}

function Seo() {
  return (
    <Panel title="Análise de SEO" actions={<span className="chip">Score 82</span>}>
      <div className="grid gap-2">
        {[{ k: 'Palavra-chave principal', v: 'limpeza de pele' }, { k: 'Meta descrição', v: 'ok' }, { k: 'Alt texts', v: '3 faltando' }].map((s) => (
          <div key={s.k} className="flex items-center justify-between rounded-lg border border-[var(--line)] p-3">
            <strong className="text-sm">{s.k}</strong><span className="text-xs text-[var(--muted)]">{s.v}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export default function StudioPage() {
  const [active, setActive] = useState<ModuleId>('overview');
  const [creatives, setCreatives] = useState<Creative[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  useEffect(() => {
    try {
      const saved = localStorage.getItem('vexora:theme');
      if (saved === 'light' || saved === 'dark') { setTheme(saved); document.documentElement.dataset.theme = saved; }
    } catch { /* ignora */ }
  }, []);
  const toggleTheme = () => setTheme((t) => {
    const next = t === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('vexora:theme', next); } catch { /* ignora */ }
    return next;
  });
  const activeModule = MODULES.find((m) => m.id === active);
  return (
    <div className="min-h-screen">
      <header className="studio-topbar sticky top-0 z-10 flex items-center gap-3 border-b border-[var(--line)] px-4 py-3 backdrop-blur-md md:px-8">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#658aff] to-[#8d64ff] font-black text-white">V</div>
        <div className="min-w-0">
          <h1 className="m-0 text-base font-bold">Véxora Studio</h1>
          <p className="m-0 truncate text-xs text-[var(--muted)]">{activeModule?.label ?? 'Social suite'}</p>
        </div>
        <button type="button" className="btn secondary btn-sm ml-auto" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Mudar para tema Claro' : 'Mudar para tema Escuro'} title={theme === 'dark' ? 'Tema Claro' : 'Tema Escuro'}>
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>
      <main className="studio-grid mx-auto grid w-full max-w-[1320px] grid-cols-[240px_minmax(0,1fr)] items-start gap-4 p-4 pb-16">
        <nav className="mod-nav panel">
          {MODULE_GROUPS.map((group) => (
            <div key={group} className="mod-group">
              <p className="mod-group-title">{group}</p>
              {MODULES.filter((m) => m.group === group).map((m) => {
                const Icon = m.icon;
                return (
                  <button key={m.id} className={active === m.id ? 'on' : ''} onClick={() => setActive(m.id)}>
                    <Icon className="h-4 w-4" /> {m.label}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div>
          {active === 'overview' && <Overview />}
          {active === 'integrations' && <Integrations />}
          {active === 'create' && <Create creatives={creatives} setCreatives={setCreatives} />}
          {active === 'calendar' && <CalendarView creatives={creatives} />}
          {active === 'approval' && <Approval />}
          {active === 'sac' && <Sac />}
          {active === 'boost' && <Boost />}
          {active === 'reports' && <Reports />}
          {active === 'competitors' && <Competitors />}
          {active === 'trends' && <Trends />}
          {active === 'seo' && <Seo />}
          {active === 'traffic' && <TrafficApp />}
        </div>
      </main>
    </div>
  );
}