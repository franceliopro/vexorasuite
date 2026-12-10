"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, ClipboardList, RefreshCw, X } from "lucide-react";

type Proposal = {
  id: string;
  actionType: string;
  title: string;
  summary: string | null;
  status: string;
  hasExecutor: boolean;
  createdAt: string;
  author: { name: string; email: string } | null;
};

const cardTw = "grid min-w-0 content-start gap-3 rounded-token border border-line bg-surface p-pad shadow-token";
const headTw = "flex flex-wrap items-center justify-between gap-2";
const titleTw = "flex items-center gap-2 text-body font-extrabold text-ink";
const noteTw = "m-0 text-small leading-relaxed text-ink-secondary";
const itemTw = "grid min-w-0 gap-2 rounded-xl border border-line bg-surface-2 p-3";
const itemTitleTw = "min-w-0 break-words text-small font-bold text-ink";
const metaTw = "text-2xs font-semibold uppercase tracking-wide text-ink-secondary";
const actionsTw = "flex flex-wrap gap-2";
const approveTw = "inline-flex min-h-control items-center justify-center gap-1.5 rounded-token-sm bg-blue-600 px-brand-pad text-small font-bold text-blue-50 shadow-token-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60";
const rejectTw = "inline-flex min-h-control items-center justify-center gap-1.5 rounded-token-sm border border-line bg-surface px-brand-pad text-small font-bold text-ink shadow-token-sm transition-colors hover:border-line-strong hover:bg-hover disabled:cursor-not-allowed disabled:opacity-60";
const refreshTw = "inline-flex min-h-control items-center gap-1.5 rounded-token-sm border border-line bg-surface-2 px-3 text-small font-bold text-ink transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-60";

/** Propostas pendentes do Pergunte a IA: aprovar não executa ação externa sem executor registrado. */
export function AiActionProposalsPanel({ variant = "panel" }: { variant?: "panel" | "priority" } = {}) {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [canDecide, setCanDecide] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetch("/api/backend/assistant/action-proposals?status=PENDING", { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw Error(data?.message || "Não foi possível carregar as propostas da IA.");
      setProposals(Array.isArray(data?.proposals) ? data.proposals : []);
      setCanDecide(data?.canDecide === true);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Não foi possível carregar as propostas da IA.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const decide = async (proposal: Proposal, decision: "approve" | "reject") => {
    setBusyId(proposal.id);
    setNotice("");
    try {
      const response = await fetch(`/api/backend/assistant/action-proposals/${encodeURIComponent(proposal.id)}/${decision}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw Error(data?.message || "Não foi possível registrar a decisão.");
      setProposals(items => items.filter(item => item.id !== proposal.id));
      setNotice(decision === "approve"
        ? proposal.hasExecutor
          ? "Proposta aprovada. A execução registrada pode ser disparada pela equipe responsável."
          : "Proposta aprovada e registrada. Nenhuma ação externa foi executada (sem executor registrado para este tipo)."
        : "Proposta rejeitada e registrada.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível registrar a decisão.");
      void load();
    } finally {
      setBusyId("");
    }
  };

  // Na home, proposta pendente é prioridade decidível; sem pendência (e sem
  // erro de carga) o bloco some para não virar card decorativo.
  if (variant === "priority" && !loading && !loadError && proposals.length === 0 && !notice) return null;
  if (variant === "priority" && loading && proposals.length === 0) return null;

  return (
    <section className={cardTw} aria-label="Propostas da IA aguardando aprovação" data-variant={variant}>
      <div className={headTw}>
        <h2 className={titleTw}><ClipboardList size={16} aria-hidden="true" /> {variant === "priority" ? `Prioridade: ${proposals.length} ${proposals.length === 1 ? "proposta da IA aguarda" : "propostas da IA aguardam"} sua decisão` : "Propostas da IA aguardando aprovação"}</h2>
        <button type="button" className={refreshTw} onClick={() => void load()} disabled={loading}>
          <RefreshCw size={14} aria-hidden="true" /> Atualizar
        </button>
      </div>
      <p className={noteTw}>Ações sugeridas pelo Pergunte a IA ficam pendentes até OWNER, ADMIN ou MANAGER aprovar ou rejeitar. Aprovar apenas registra a decisão — nenhuma ação externa é executada sem executor registrado.</p>
      {loadError ? <p className={noteTw} role="alert">{loadError} <button type="button" className={refreshTw} onClick={() => void load()}>Tentar de novo</button></p> : null}
      {notice ? <p className={noteTw} role="status" aria-live="polite">{notice}</p> : null}
      {loading ? <p className={noteTw} role="status">Carregando propostas…</p> : null}
      {!loading && proposals.length === 0 ? <p className={noteTw}>Nenhuma proposta pendente nesta empresa.</p> : null}
      {proposals.map(proposal => (
        <article key={proposal.id} className={itemTw}>
          <div className="grid min-w-0 gap-0.5">
            <span className={itemTitleTw}>{proposal.title}</span>
            <span className={metaTw}>{proposal.actionType} · {new Date(proposal.createdAt).toLocaleString("pt-BR")}{proposal.author ? ` · ${proposal.author.name}` : ""}</span>
          </div>
          {proposal.summary ? <p className={noteTw}>{proposal.summary}</p> : null}
          {canDecide ? (
            <div className={actionsTw}>
              <button type="button" className={approveTw} disabled={busyId === proposal.id} onClick={() => void decide(proposal, "approve")}>
                <Check size={14} aria-hidden="true" /> Aprovar
              </button>
              <button type="button" className={rejectTw} disabled={busyId === proposal.id} onClick={() => void decide(proposal, "reject")}>
                <X size={14} aria-hidden="true" /> Rejeitar
              </button>
            </div>
          ) : (
            <p className={noteTw}>Sua função pode acompanhar, mas só OWNER, ADMIN ou MANAGER decide.</p>
          )}
        </article>
      ))}
    </section>
  );
}
