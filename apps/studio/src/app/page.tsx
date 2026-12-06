'use client';

import { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Search,
  Image as ImageIcon,
  Clock,
  Send,
  Plus,
} from 'lucide-react';

type Network = { id: string; label: string; color: string };
const NETWORKS: Network[] = [
  { id: 'instagram', label: 'Instagram', color: '#e4405f' },
  { id: 'facebook', label: 'Facebook', color: '#1877f2' },
  { id: 'tiktok', label: 'TikTok', color: '#111111' },
  { id: 'whatsapp', label: 'WhatsApp', color: '#25d366' },
];

const THUMBS = ['#7c9cff', '#8d64ff', '#ff8791', '#e9bd60', '#64d9aa', '#06b6d4'];

type Creative = {
  id: number;
  caption: string;
  day: string; // YYYY-MM-DD
  time: string; // HH:MM
  networks: string[];
  color: string;
};

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function makeSix(theme: string): Creative[] {
  const base = new Date();
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    return {
      id: i + 1,
      caption: `${theme} — versão ${i + 1}. Confira!`,
      day: ymd(d),
      time: i % 2 === 0 ? '09:00' : '18:00',
      networks: ['instagram', 'facebook'],
      color: THUMBS[i % THUMBS.length]!,
    };
  });
}

export default function StudioPage() {
  const [view, setView] = useState<'create' | 'calendar'>('create');
  const [theme, setTheme] = useState('Clínica de estética — limpeza de pele');
  const [niche, setNiche] = useState('Estética');
  const [creatives, setCreatives] = useState<Creative[]>([]);
  const [monthOffset, setMonthOffset] = useState(0);

  function generate() {
    if (!theme.trim()) return;
    setCreatives(makeSix(theme.trim()));
  }
  function update(id: number, patch: Partial<Creative>) {
    setCreatives((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }
  function toggleNet(id: number, net: string) {
    setCreatives((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, networks: c.networks.includes(net) ? c.networks.filter((x) => x !== net) : [...c.networks, net] } : c,
      ),
    );
  }

  const calendar = useMemo(() => {
    const base = new Date();
    const first = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1);
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const cells: { date: string; day: number; items: Creative[] }[] = [];
    for (let d = 1; d <= days; d += 1) {
      const date = ymd(new Date(first.getFullYear(), first.getMonth(), d));
      cells.push({ date, day: d, items: creatives.filter((c) => c.day === date) });
    }
    return { first, cells };
  }, [creatives, monthOffset]);

  const monthLabel = calendar.first.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[#0d111bd9] px-4 py-3 backdrop-blur-md md:px-8">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#658aff] to-[#8d64ff] font-black text-white">V</div>
          <div>
            <h1 className="m-0 text-base font-bold">Véxora Studio</h1>
            <p className="m-0 text-xs text-[var(--muted)]">studio.vexorasuite.com.br · autopost</p>
          </div>
        </div>
        <div className="seg">
          <button className={view === 'create' ? 'on' : ''} onClick={() => setView('create')}><Sparkles className="mr-1 inline h-4 w-4" /> Criar</button>
          <button className={view === 'calendar' ? 'on' : ''} onClick={() => setView('calendar')}><Calendar className="mr-1 inline h-4 w-4" /> Calendário</button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] p-4 pb-16">
        {view === 'create' ? (
          <div className="grid gap-4">
            <section className="panel">
              <h2 className="m-0 mb-1 text-lg font-bold">Novo lote de 6 artes</h2>
              <p className="m-0 mb-3 text-[13px] text-[var(--muted)]">Informe o tema/nicho. Pesquisamos referências (inclusive perfis do Instagram) e geramos 6 artes com legenda, dia/hora e redes.</p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <label>Tema / Nicho<input value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="Ex.: Clínica de estética" /></label>
                <label>Nicho<select value={niche} onChange={(e) => setNiche(e.target.value)}>{['Estética', 'Saúde', 'Moda', 'Gastronomia', 'Imóveis', 'Outro'].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
                <div className="flex items-end"><button className="btn w-full" onClick={generate}><Search className="h-4 w-4" /> Pesquisar & Gerar 6 artes</button></div>
              </div>
            </section>

            {creatives.length > 0 && (
              <section className="panel">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="m-0 text-sm font-bold">6 artes geradas</h3>
                  <button className="btn green" onClick={() => setView('calendar')}><Calendar className="h-4 w-4" /> Ver calendário</button>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {creatives.map((c, i) => (
                    <div key={c.id} className="creative-card">
                      <div className="creative-thumb" style={{ background: c.color }}><ImageIcon className="h-6 w-6" /></div>
                      <div className="grid gap-2 p-3">
                        <textarea className="input" rows={2} value={c.caption} onChange={(e) => update(c.id, { caption: e.target.value })} />
                        <div className="grid grid-cols-2 gap-2">
                          <label>Dia<input type="date" className="input" value={c.day} onChange={(e) => update(c.id, { day: e.target.value })} /></label>
                          <label>Hora<input type="time" className="input" value={c.time} onChange={(e) => update(c.id, { time: e.target.value })} /></label>
                        </div>
                        <div>
                          <p className="section-title mb-1">Redes</p>
                          <div className="flex flex-wrap gap-1">
                            {NETWORKS.map((n) => (
                              <button
                                key={n.id}
                                type="button"
                                className={`chip ${c.networks.includes(n.id) ? 'border-[var(--blue)] text-white' : ''}`}
                                onClick={() => toggleNet(c.id, n.id)}
                              >
                                <span className="net-dot" style={{ background: n.color }} /> {n.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="grid gap-4">
            <section className="panel">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button className="btn secondary btn-icon" onClick={() => setMonthOffset((v) => v - 1)} aria-label="Mês anterior"><ChevronLeft className="h-4 w-4" /></button>
                  <strong className="text-base">{monthLabel}</strong>
                  <button className="btn secondary btn-icon" onClick={() => setMonthOffset((v) => v + 1)} aria-label="Próximo mês"><ChevronRight className="h-4 w-4" /></button>
                </div>
                <button className="btn" onClick={() => setView('create')}><Plus className="h-4 w-4" /> Novo lote</button>
              </div>
              <div className="cal-grid">
                {calendar.cells.map((cell) => (
                  <div key={cell.date} className="cal-cell">
                    <div className="cal-day">{cell.day}</div>
                    {cell.items.slice(0, 2).map((it) => (
                      <div key={it.id} className="cal-thumb" style={{ background: it.color }} title={it.caption}>
                        <ImageIcon className="h-3 w-3" />
                      </div>
                    ))}
                    <div className="net-row">
                      {Array.from(new Set(cell.items.flatMap((it) => it.networks))).map((net) => {
                        const n = NETWORKS.find((x) => x.id === net);
                        return n ? <span key={net} className="net-dot" style={{ background: n.color }} title={n.label} /> : null;
                      })}
                    </div>
                  </div>
                ))}
              </div>
              {creatives.length === 0 && <p className="mt-3 text-xs text-[var(--muted)]">Nenhum criativo agendado. Gere um lote na aba “Criar”.</p>}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}