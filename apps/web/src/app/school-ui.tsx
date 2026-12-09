"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, CalendarDays, Clock3, Music2, Sparkles, X } from "lucide-react";

/**
 * Design system do segmento music-school, inspirado nas referências enviadas:
 * cards com fundo na cor do ícone em destaque no mobile e botões largos brancos,
 * com ícone à esquerda e sombra sutil, no desktop. Um único modal por vez.
 * Suporta modo escuro: quando `data-theme="dark"` está no documento, os tokens
 * de fundo, borda e texto trocam para tons escuros coerentes com o restante do produto.
 */
export const schoolTw = {
  shell: "mx-auto grid w-full max-w-[1400px] gap-4 px-4 pb-28 pt-4 sm:px-6 lg:pb-4",
  hero: "grid gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-token-sm sm:grid-cols-[1fr_auto] sm:items-center dark:border-slate-700 dark:bg-slate-900",
  heroTitle: "m-0 text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white",
  heroCopy: "mt-1 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400",
  section: "grid gap-3",
  sectionHead: "flex flex-wrap items-center justify-between gap-2",
  sectionTitle: "m-0 flex items-center gap-2 text-lg font-bold text-slate-950 dark:text-white",
  sectionHint: "m-0 text-xs text-slate-500 dark:text-slate-400",
  card: "grid min-w-0 content-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-token-sm transition-control duration-control ease-token hover:border-gray-400 hover:shadow-token dark:border-slate-700 dark:bg-slate-800",
  cardSoft: "grid min-w-0 content-start gap-2 rounded-2xl border border-gray-200 bg-zinc-100 p-4 dark:border-slate-700 dark:bg-slate-800/50",
  grid: "grid gap-3 sm:grid-cols-2 xl:grid-cols-3",
  tileGrid: "grid grid-cols-4 gap-2.5 sm:grid-cols-4 lg:grid-cols-6",
  tile: "grid min-h-24 place-items-center gap-2 rounded-2xl border border-gray-200 bg-white p-3 text-center shadow-token-sm transition-control duration-control ease-token hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-token dark:border-slate-700 dark:bg-slate-800",
  tileIcon: "grid size-12 place-items-center rounded-2xl bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400",
  tileLabel: "text-[11px] font-bold leading-tight text-slate-950 sm:text-xs dark:text-white",
  /** Botões de ação do card de saudação: apenas ícone, com rótulo acessível. */
  iconButton: "grid size-11 flex-none place-items-center rounded-xl border border-gray-200 bg-white text-slate-700 shadow-token-sm transition-control duration-control ease-token hover:border-blue-400 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  /** Os cinco destinos principais sobem para o topo no desktop, em blocos grandes. */
  navTiles: "hidden grid-cols-6 gap-3 lg:grid",
  navTile: "grid min-h-36 place-items-center gap-2 rounded-2xl border p-2 text-center shadow-token-sm transition-control duration-control ease-token hover:-translate-y-0.5 hover:shadow-token",
  navTileActive: "grid min-h-36 place-items-center gap-2 rounded-2xl border-2 p-2 text-center shadow-token ring-2 ring-slate-950/10 transition-control duration-control ease-token",
  navTileIcon: "grid size-14 place-items-center rounded-xl sm:size-16",
  navTileLabel: "text-lg font-extrabold text-slate-950 dark:text-white",
  metricGrid: "grid grid-cols-2 gap-3 lg:grid-cols-4",
  metric: "grid min-w-0 gap-1 rounded-2xl border p-4 shadow-token-sm",
  metricIcon: "grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400",
  metricLabel: "text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400",
  metricValue: "text-3xl font-extrabold leading-none text-slate-950 dark:text-white",
  metricHint: "text-xs leading-snug text-slate-600 dark:text-slate-400",
  /** Botão principal do segmento: branco, ícone azul à esquerda e rótulo em caixa alta. */
  quickButton: "inline-flex min-h-14 w-full items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 text-left shadow-token-sm transition-control duration-control ease-token hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-token disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto sm:min-w-56 dark:border-slate-700 dark:bg-slate-800",
  quickIcon: "grid size-10 flex-none place-items-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400",
  quickCopy: "grid min-w-0 flex-1 gap-0.5",
  quickLabel: "truncate text-xs font-extrabold uppercase tracking-wide text-slate-950 dark:text-white",
  quickHint: "truncate text-[11px] text-slate-600 dark:text-slate-400",
  button: "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white transition-control duration-control ease-token hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60",
  buttonPrimary: "inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 text-sm font-extrabold uppercase tracking-wide text-white shadow-token-sm transition-control duration-control ease-token hover:-translate-y-0.5 hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60",
  buttonSoft: "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-5 text-sm font-bold text-slate-700 transition-control duration-control ease-token hover:border-blue-400 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  buttonGhost: "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold text-blue-700 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/20",
  buttonDanger: "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-red-100 bg-red-100 px-4 text-sm font-bold text-red-600 dark:border-red-900/20 dark:bg-red-900/20 dark:text-red-400",
  actions: "flex flex-wrap gap-2",
  /** No mobile, "Ver detalhes" e "Matricular" ocupam a mesma linha sem estourar o card. */
  cardActions: "flex min-w-0 flex-nowrap items-stretch gap-1 sm:flex-wrap sm:gap-1.5",
  cardActionSoft: "inline-flex min-h-9 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white px-2 text-[11px] font-bold text-slate-700 transition-colors hover:border-blue-400 hover:text-blue-700 sm:min-h-12 sm:rounded-xl sm:px-4 sm:text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  cardActionPrimary: "inline-flex min-h-9 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg bg-blue-600 px-2 text-[11px] font-extrabold uppercase tracking-wide text-white shadow-token-sm transition-colors hover:bg-blue-700 sm:min-h-14 sm:rounded-2xl sm:px-5 sm:text-sm",
  label: "grid gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-400",
  input: "min-h-12 w-full rounded-xl border border-gray-200 bg-zinc-100 px-3.5 py-2.5 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500",
  textarea: "min-h-28 w-full rounded-xl border border-gray-200 bg-zinc-100 px-3.5 py-2.5 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500",
  select: "min-h-12 w-full appearance-none rounded-xl border border-gray-200 bg-zinc-100 px-3.5 py-2.5 text-sm text-slate-950 focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500",
  chip: "inline-flex min-h-8 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 text-xs font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400",
  chipActive: "inline-flex min-h-8 items-center gap-1.5 rounded-full border border-blue-600 bg-blue-600 px-3 text-xs font-bold text-white",
  list: "grid gap-2",
  row: "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-3.5 py-3 dark:border-slate-700 dark:bg-slate-800",
  /** Rodapé de lista paginada: mostra total, por página, já exibidos e restantes. */
  pager: "flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-3 dark:border-slate-700",
  pagerInfo: "m-0 text-xs font-semibold leading-relaxed text-slate-600 dark:text-slate-400",
  pagerGroup: "flex flex-wrap items-center gap-2",
  pagerLabel: "flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400",
  pagerSelect: "min-h-9 rounded-lg border border-gray-200 bg-white px-2 text-xs font-bold text-slate-700 focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white",
  pagerButton: "inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-slate-700 transition-colors hover:border-blue-600 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  empty: "rounded-xl border border-dashed border-gray-300 bg-zinc-100 px-4 py-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400",
  note: "m-0 text-xs leading-relaxed text-slate-500 dark:text-slate-400",
  badge: "inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-extrabold uppercase tracking-wide",
  backdrop: "fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-sm",
  panel: "fixed left-1/2 right-auto bottom-3 top-3 z-[81] grid w-[calc(100vw-1.5rem)] max-w-2xl -translate-x-1/2 grid-rows-[auto_1fr_auto] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl sm:top-6 sm:bottom-6 dark:border-slate-700 dark:bg-slate-900",
  panelHead: "flex items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-700 dark:bg-slate-800",
  panelBody: "min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 dark:bg-slate-900",
  panelFoot: "flex flex-wrap items-center justify-end gap-2 border-t border-gray-200 bg-zinc-100 px-4 py-3 sm:px-6 dark:border-slate-700 dark:bg-slate-800",
  progress: "grid grid-cols-3 gap-2",
  progressStep: "h-1.5 rounded-full bg-gray-200 dark:bg-slate-600",
  progressDone: "h-1.5 rounded-full bg-blue-600",
} as const;

export type Course = {
  id: string;
  name: string;
  kind?: string;
  parentId?: string | null;
  imageUrl?: string | null;
  summary?: string | null;
  whatWillBeTaught?: string | null;
  level?: string | null;
  durationLabel?: string | null;
  tuitionAmountCents?: number | null;
};

export const money = (value?: number | null) => typeof value === "number"
  ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value / 100)
  : "Sob consulta";

/** A API usa 1=segunda ... 7=domingo, o mesmo padrão das turmas escolares. */
export const weekdayLabel = (value?: number | null) =>
  typeof value === "number" ? ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"][value] || "—" : "—";

export const dateLabel = (value?: string | null) => {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleDateString("pt-BR");
};

export function MetricTile({ icon, label, value, hint, testId, tone = "blue" }: {
  icon: ReactNode; label: string; value: ReactNode; hint: string; testId?: string;
  tone?: "blue" | "green" | "orange" | "red" | "mono";
}) {
  const tones = {
    blue: "bg-blue-200 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
    green: "bg-emerald-200 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
    orange: "bg-orange-200 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
    red: "bg-red-200 text-red-700 dark:bg-red-900/40 dark:text-red-300",
    mono: "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900",
  } as const;
  const cardTones = {
    blue: "border-blue-300 bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40",
    green: "border-emerald-300 bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40",
    orange: "border-orange-300 bg-orange-100 dark:border-orange-800 dark:bg-orange-950/40",
    red: "border-red-300 bg-red-100 dark:border-red-800 dark:bg-red-950/40",
    mono: "border-neutral-900 bg-white dark:border-white dark:bg-neutral-900",
  } as const;
  return (
    <article className={`${schoolTw.metric} ${cardTones[tone]}`} data-testid={testId}>
      <span className={`${schoolTw.metricIcon} ${tones[tone]}`} aria-hidden="true">{icon}</span>
      <span className={schoolTw.metricLabel}>{label}</span>
      <strong className={schoolTw.metricValue}>{value}</strong>
      <span className={schoolTw.metricHint}>{hint}</span>
    </article>
  );
}

/** Card/botão de atalho: ícone azul centralizado e rótulo abaixo (padrão mobile da referência). */
export function ActionTile({ icon, label, onClick, testId }: {
  icon: ReactNode; label: string; onClick: () => void; testId?: string;
}) {
  return (
    <button type="button" className={schoolTw.tile} onClick={onClick} data-testid={testId}>
      <span className={schoolTw.tileIcon} aria-hidden="true">{icon}</span>
      <span className={schoolTw.tileLabel}>{label}</span>
    </button>
  );
}

/** Botão largo com ícone à esquerda (padrão desktop da referência). */
export function QuickAction({ icon, label, hint, onClick, testId }: {
  icon: ReactNode; label: string; hint?: string; onClick: () => void; testId?: string;
}) {
  return (
    <button type="button" className={schoolTw.quickButton} onClick={onClick} data-testid={testId}>
      <span className={schoolTw.quickIcon} aria-hidden="true">{icon}</span>
      <span className={schoolTw.quickCopy}>
        <span className={schoolTw.quickLabel}>{label}</span>
        {hint ? <span className={schoolTw.quickHint}>{hint}</span> : null}
      </span>
      <ArrowRight size={16} aria-hidden="true" className="text-slate-400 dark:text-slate-500" />
    </button>
  );
}

export function BarChart({ title, values, captions, testId }: {
  title: string; values: number[]; captions: string[]; testId?: string;
}) {
  const max = Math.max(1, ...values);
  return (
    <div className="grid gap-2 rounded-2xl border border-gray-200 bg-white p-4 shadow-token-sm dark:border-slate-700 dark:bg-slate-800" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <strong className="text-sm font-bold text-slate-950 dark:text-white">{title}</strong>
        <Sparkles size={16} aria-hidden="true" className="text-blue-700 dark:text-blue-400" />
      </div>
      <div className="flex h-28 items-end gap-2" role="img" aria-label={`${title}: ${values.map((value, index) => `${captions[index] || index + 1}: ${value}`).join(", ")}`}>
        {values.map((value, index) => (
          <div key={`${captions[index] || index}-${index}`} className="grid flex-1 items-end gap-1">
            <span className="text-center text-[10px] font-bold text-slate-600 dark:text-slate-400">{value}</span>
            <div
              className="w-full rounded-t-lg bg-blue-600 transition-all duration-control"
              style={{ height: `${Math.max(6, Math.round((value / max) * 76))}px` }}
              data-testid={`${testId || "chart"}-bar-${index}`}
            />
            <span className="truncate text-center text-[10px] text-slate-500 dark:text-slate-400">{captions[index] || index + 1}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StateBadge({ state }: { state: string }) {
  const tone = state === "COMPLETED" || state === "SENT"
    ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400"
    : state === "FAILED" || state === "DELIVERY_FAILED"
      ? "bg-red-100 text-red-600 dark:bg-red-900/20 dark:text-red-400"
      : state === "WAITING_SIGNATURE" || state === "SIGNED_CONFIRMED"
        ? "bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400"
        : "bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400";
  return <span className={`${schoolTw.badge} ${tone}`}>{state.replaceAll("_", " ")}</span>;
}

export function CourseCard({ course, classInfo, onOpen, onEnroll }: {
  course: Course; classInfo?: string | null; onOpen?: () => void; onEnroll?: () => void;
}) {
  return (
    <article className={schoolTw.card} data-testid={`course-card-${course.id}`}>
      <div className="grid h-64 place-items-center overflow-hidden rounded-xl border border-gray-100 bg-gradient-to-br from-blue-100 via-blue-50 to-slate-100 dark:border-slate-700 dark:from-blue-900/20 dark:via-blue-900/20 dark:to-slate-800">
        {course.imageUrl ? (
          <img src={course.imageUrl} alt={`Foto do curso ${course.name}`} className="size-full object-contain" />
        ) : (
          <span className="grid place-items-center gap-1 text-blue-700 dark:text-blue-400">
            <Music2 size={34} aria-hidden="true" />
            <small className="font-bold">{course.level || "Curso"}</small>
          </span>
        )}
      </div>
      <div className="grid gap-1">
        <h3 className="m-0 text-base font-extrabold text-slate-950 dark:text-white">{course.name}</h3>
        <p className="m-0 text-sm leading-snug text-slate-600 dark:text-slate-400">{course.summary || "Detalhes e materiais deste curso ficam disponíveis na aula."}</p>
        {course.whatWillBeTaught ? <p className="m-0 line-clamp-2 text-xs leading-snug text-slate-500 dark:text-slate-500"><strong className="font-semibold text-slate-700 dark:text-slate-300">O que será ensinado:</strong> {course.whatWillBeTaught}</p> : null}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {course.level ? <span className={schoolTw.chip}>{course.level}</span> : null}
        {course.durationLabel ? <span className={schoolTw.chip}><Clock3 size={13} aria-hidden="true" /> {course.durationLabel}</span> : null}
        {classInfo ? <span className={schoolTw.chip}><CalendarDays size={13} aria-hidden="true" /> {classInfo}</span> : null}
        <span className={schoolTw.chip}>{money(course.tuitionAmountCents)}</span>
      </div>
      {onOpen || onEnroll ? (
        <div className={schoolTw.cardActions} data-testid="school-course-actions">
          {onOpen ? <button type="button" className={schoolTw.cardActionSoft} onClick={onOpen}>Ver detalhes <ArrowRight size={14} aria-hidden="true" /></button> : null}
          {onEnroll ? <button type="button" className={schoolTw.cardActionPrimary} onClick={onEnroll}>Matricular</button> : null}
        </div>
      ) : null}
    </article>
  );
}

/** Modal único: o pai garante no máximo um `activeSheet` por vez. */
export function SchoolSheet({ title, subtitle, logo, onClose, children, footer, testId }: {
  title: string; subtitle?: string; logo?: string | null; onClose: () => void; children: ReactNode; footer?: ReactNode; testId?: string;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className={schoolTw.backdrop}
      style={{ zIndex: 260 }}
      onClick={onClose}
      data-testid={`${testId || "sheet"}-backdrop`}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={schoolTw.panel}
        style={{
          isolation: "isolate",
          zIndex: 261,
          maxHeight: "calc(100dvh - max(16px, env(safe-area-inset-top)) - max(12px, env(safe-area-inset-bottom)))",
          top: "max(calc(var(--top, 0px) + 8px), env(safe-area-inset-top))",
        }}
        onClick={(event) => event.stopPropagation()}
        data-testid={testId || "sheet"}
      >
        <header className={schoolTw.panelHead}>
          <div className="flex min-w-0 items-center gap-3">
            {logo ? <img src={logo} alt="Logo da empresa" className="h-9 max-w-24 flex-none object-contain" /> : null}
            <div className="grid min-w-0 gap-0.5">
              <h2 className="m-0 truncate text-lg font-extrabold text-slate-950 dark:text-white">{title}</h2>
              {subtitle ? <p className="m-0 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p> : null}
            </div>
          </div>
          <button type="button" className={schoolTw.buttonSoft} onClick={onClose} aria-label="Fechar janela" data-testid="school-sheet-close">
            <X size={18} aria-hidden="true" /> Fechar
          </button>
        </header>
        <div className={schoolTw.panelBody}>{children}</div>
        {footer ? (
          <footer className={schoolTw.panelFoot} style={{ position: "sticky", bottom: 0, zIndex: 1 }}>
            {footer}
          </footer>
        ) : null}
      </section>
    </div>,
    document.body,
  );
}
