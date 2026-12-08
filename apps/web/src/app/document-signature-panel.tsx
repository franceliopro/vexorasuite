"use client";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Ban, CheckCircle2, Copy, Download, Link2, ShieldCheck } from "lucide-react";

export type SignatureSummary = {
  status: string;
  finalHash?: string | null;
  completedAt?: string | null;
  expiresAt?: string | null;
  nextStep?: string;
  signers?: Array<{ role: string; name: string; status: string; signedAt?: string | null }>;
};

export const SIGNATURE_LABELS: Record<string, string> = {
  WAITING_CONTRACTOR: "Assinatura: aguardando contratante",
  WAITING_CONTRACTED: "Assinatura: aguardando contratado",
  COMPLETED: "Assinado pelas duas partes",
  CANCELLED: "Assinatura cancelada",
  EXPIRED: "Assinatura expirada",
};

type Field = { role: "CONTRACTOR" | "CONTRACTED"; page: number; x: number; y: number; width: number; height: number };
type Signer = { role: string; name: string; email?: string | null; status: string; method?: string | null; signedAt?: string | null };
type Signature = {
  id: string; status: string; fields: Field[]; documentHash: string;
  finalHash?: string | null; hasFinalPdf?: boolean; expiresAt?: string | null;
  completedAt?: string | null; signers: Signer[]; nextStep: string;
};
type Detail = {
  document: { id: string; name: string; kind: string; contactName?: string | null; content: string };
  defaults: { contractorName: string; contractorEmail: string | null; contractedName: string; contractedEmail: string | null };
  signature: Signature | null;
};

const DEFAULT_FIELDS: Field[] = [
  { role: "CONTRACTOR", page: 1, x: 0.08, y: 0.84, width: 0.38, height: 0.07 },
  { role: "CONTRACTED", page: 1, x: 0.54, y: 0.84, width: 0.38, height: 0.07 },
];

const panelTw = "grid gap-4";
const cardTw = "grid gap-3 rounded-docs-card border border-line bg-surface p-4";
const hintTw = "text-docs-hint leading-normal text-ink-secondary";
const labelTw = "grid gap-1.5 text-small font-bold text-ink-secondary";
const controlTw = "min-h-9 rounded-docs-field border border-line bg-surface-2 px-2.5 py-2 font-inherit text-ink";
const primaryTw = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm bg-blue-600 px-brand-pad text-body font-bold text-blue-50 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryTw = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm border border-line bg-surface-2 px-brand-pad text-body font-bold text-ink disabled:cursor-not-allowed disabled:opacity-60";
const errorTw = "m-0 rounded-docs-alert border border-red-600 bg-red-100 px-3 py-2.5 text-docs-hint text-red-600";
const noticeTw = "m-0 rounded-docs-alert border border-emerald-600 bg-emerald-100 px-3 py-2.5 text-docs-hint text-emerald-600";
const pageTw = "relative mx-auto aspect-[210/297] w-full max-w-md touch-none overflow-hidden rounded-lg border border-line bg-white shadow-token-sm";
const pageTextTw = "absolute inset-0 overflow-hidden whitespace-pre-wrap p-6 text-[9px] leading-relaxed text-slate-700";
const fieldBaseTw = "absolute grid place-items-center rounded border-2 text-[11px] font-extrabold";
const fieldTw: Record<string, string> = {
  CONTRACTOR: "border-blue-600 bg-blue-100/80 text-blue-800",
  CONTRACTED: "border-emerald-600 bg-emerald-100/80 text-emerald-800",
};

const api = async <T,>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch("/api/backend/" + path, {
    cache: "no-store",
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Não foi possível concluir a operação.");
  return data as T;
};

/**
 * Assinatura dentro do documento visual: a equipe posiciona os campos de
 * contratante/contratado sobre o texto real do contrato, gera um link
 * seguro para cada parte e acompanha o estado até o PDF final.
 */
export function DocumentSignaturePanel({ documentId, onBack, onChanged }: {
  documentId: string;
  onBack: () => void;
  onChanged?: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [fields, setFields] = useState<Field[]>(DEFAULT_FIELDS);
  const [names, setNames] = useState({ contractorName: "", contractorEmail: "", contractedName: "", contractedEmail: "" });
  const [days, setDays] = useState("30");
  const [links, setLinks] = useState<{ contractorPath?: string | null; contractedPath?: string | null }>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ role: string; mode: "move" | "resize"; startX: number; startY: number; origin: Field } | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await api<Detail>(`documents/generated/${documentId}/signature`);
      setDetail(result);
      const signature = result.signature;
      setFields(DEFAULT_FIELDS.map((base) => signature?.fields?.find((field) => field.role === base.role) ?? base));
      const signer = (role: string) => signature?.signers.find((item) => item.role === role);
      setNames({
        contractorName: signer("CONTRACTOR")?.name ?? result.defaults.contractorName,
        contractorEmail: signer("CONTRACTOR")?.email ?? result.defaults.contractorEmail ?? "",
        contractedName: signer("CONTRACTED")?.name ?? result.defaults.contractedName,
        contractedEmail: signer("CONTRACTED")?.email ?? result.defaults.contractedEmail ?? "",
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao carregar a assinatura.");
    }
  }, [documentId]);
  useEffect(() => { void load(); }, [load]);

  const signature = detail?.signature ?? null;
  const active = signature && ["WAITING_CONTRACTOR", "WAITING_CONTRACTED"].includes(signature.status);
  // Expirada/cancelada pode ser preparada de novo; ativa com assinatura, não.
  const locked = signature?.status === "COMPLETED"
    || Boolean(active && signature?.signers.some((signer) => signer.status === "SIGNED"));

  const begin = (event: ReactPointerEvent, field: Field, mode: "move" | "resize") => {
    if (locked) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dragRef.current = { role: field.role, mode, startX: event.clientX, startY: event.clientY, origin: { ...field } };
  };
  const move = (event: ReactPointerEvent) => {
    const drag = dragRef.current;
    const page = pageRef.current;
    if (!drag || !page) return;
    const rect = page.getBoundingClientRect();
    const dx = (event.clientX - drag.startX) / rect.width;
    const dy = (event.clientY - drag.startY) / rect.height;
    setFields((current) => current.map((field) => {
      if (field.role !== drag.role) return field;
      if (drag.mode === "resize") {
        const width = Math.min(0.9, Math.max(0.12, drag.origin.width + dx));
        const height = Math.min(0.3, Math.max(0.03, drag.origin.height + dy));
        return { ...field, width: Math.min(width, 1 - field.x), height: Math.min(height, 1 - field.y) };
      }
      return {
        ...field,
        x: Math.min(1 - field.width, Math.max(0, drag.origin.x + dx)),
        y: Math.min(1 - field.height, Math.max(0, drag.origin.y + dy)),
      };
    }));
  };

  async function prepare() {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ message: string; contractorPath?: string | null; contractedPath?: string | null }>(
        `documents/generated/${documentId}/signature/prepare`,
        {
          method: "POST",
          body: JSON.stringify({ fields, ...names, expiresInDays: Number(days) }),
        },
      );
      setLinks({ contractorPath: result.contractorPath, contractedPath: result.contractedPath });
      setNotice(result.message);
      await load();
      onChanged?.();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao preparar a assinatura."); }
    finally { setBusy(false); }
  }

  async function rotate(role: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ message: string; path: string }>(
        `documents/generated/${documentId}/signature/signers/${role}/link`,
        { method: "POST", body: "{}" },
      );
      setLinks((current) => role === "CONTRACTOR"
        ? { ...current, contractorPath: result.path }
        : { ...current, contractedPath: result.path });
      setNotice(result.message);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao gerar novo link."); }
    finally { setBusy(false); }
  }

  async function cancel() {
    if (!window.confirm("Cancelar esta assinatura? Os links deixam de funcionar.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ message: string }>(
        `documents/generated/${documentId}/signature/cancel`,
        { method: "POST", body: "{}" },
      );
      setLinks({});
      setNotice(result.message);
      await load();
      onChanged?.();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao cancelar a assinatura."); }
    finally { setBusy(false); }
  }

  async function copyLink(path: string) {
    const url = window.location.origin + path;
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Link copiado: " + url);
    } catch { setNotice("Copie o link manualmente: " + url); }
  }

  const signerState = (role: string) => {
    const signer = signature?.signers.find((item) => item.role === role);
    if (!signer) return "não preparado";
    return signer.status === "SIGNED"
      ? `assinado${signer.signedAt ? " em " + new Date(signer.signedAt).toLocaleString("pt-BR") : ""}`
      : "aguardando assinatura";
  };
  const steps = [
    { label: "Confira o contrato completo na página ao lado (texto real do documento).", done: Boolean(detail) },
    { label: "Arraste as caixas de contratante e contratado para onde cada um assina.", done: Boolean(signature) },
    { label: "Confira os nomes e clique em “Preparar assinatura”.", done: Boolean(signature) },
    { label: "Copie cada link e envie somente à respectiva parte (WhatsApp ou e-mail).", done: Boolean(signature?.signers.some((s) => s.status === "SIGNED")) },
    { label: "Acompanhe o estado aqui; ao completar, baixe o PDF final assinado.", done: signature?.status === "COMPLETED" },
  ];

  return (
    <div className={panelTw}>
      {error ? <p role="alert" className={errorTw}>{error}</p> : null}
      {notice ? <p role="status" className={noticeTw}>{notice}</p> : null}
      <div className={cardTw}>
        <strong>Como fazer — assinatura dentro do documento</strong>
        <ol className={hintTw}>
          {steps.map((step) => (
            <li key={step.label}>{step.done ? "✓ " : ""}{step.label}</li>
          ))}
        </ol>
        <p className={hintTw}>
          {signature
            ? `${SIGNATURE_LABELS[signature.status] ?? signature.status} · ${signature.nextStep}`
            : "Assinatura ainda não preparada. Nada está assinado ou pago."}
        </p>
        {signature ? (
          <p className={hintTw}>
            Contratante ({names.contractorName}): {signerState("CONTRACTOR")} · Contratado ({names.contractedName}): {signerState("CONTRACTED")}
            {signature.expiresAt && active ? ` · links válidos até ${new Date(signature.expiresAt).toLocaleDateString("pt-BR")}` : ""}
            {signature.finalHash ? ` · hash final ${signature.finalHash.slice(0, 16)}…` : ""}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-docs-generate">
        <div className={cardTw}>
          <strong>{detail?.document.name ?? "Documento"}</strong>
          <p className={hintTw}>Arraste cada caixa sobre o texto real do contrato e redimensione pelo canto inferior direito. A assinatura aparece exatamente nesse lugar no PDF final.</p>
          <div ref={pageRef} className={pageTw} data-testid="document-signature-page"
            onPointerMove={move}
            onPointerUp={() => { dragRef.current = null; }}
            onPointerCancel={() => { dragRef.current = null; }}>
            <div className={pageTextTw} aria-hidden="true">{detail?.document.content ?? "Carregando contrato…"}</div>
            {fields.map((field) => (
              <div key={field.role} data-testid={`document-signature-field-${field.role.toLowerCase()}`}
                className={`${fieldBaseTw} ${fieldTw[field.role]} ${locked ? "" : "cursor-move"}`}
                style={{ left: `${field.x * 100}%`, top: `${field.y * 100}%`, width: `${field.width * 100}%`, height: `${field.height * 100}%` }}
                onPointerDown={(event) => begin(event, field, "move")}>
                {field.role === "CONTRACTOR" ? "Contratante" : "Contratado"} · pág. {field.page}
                {!locked ? (
                  <span aria-hidden="true" className="absolute -bottom-1 -right-1 size-4 cursor-nwse-resize rounded-full border-2 border-white bg-slate-700"
                    onPointerDown={(event) => { event.stopPropagation(); begin(event, field, "resize"); }} />
                ) : null}
              </div>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {fields.map((field) => (
              <label key={field.role} className={labelTw}>
                Página · {field.role === "CONTRACTOR" ? "contratante" : "contratado"}
                <input className={controlTw} type="number" min={1} max={200} disabled={locked} value={field.page}
                  onChange={(event) => setFields((current) => current.map((item) => item.role === field.role
                    ? { ...item, page: Math.min(200, Math.max(1, Number(event.target.value) || 1)) } : item))} />
              </label>
            ))}
          </div>
        </div>

        <div className={cardTw}>
          <strong>Quem assina</strong>
          <label className={labelTw}>Nome do contratante (cliente)
            <input className={controlTw} disabled={locked} value={names.contractorName}
              onChange={(e) => setNames((n) => ({ ...n, contractorName: e.target.value }))} />
          </label>
          <label className={labelTw}>E-mail do contratante (opcional)
            <input className={controlTw} type="email" disabled={locked} value={names.contractorEmail}
              onChange={(e) => setNames((n) => ({ ...n, contractorEmail: e.target.value }))} />
          </label>
          <label className={labelTw}>Nome do contratado (empresa)
            <input className={controlTw} disabled={locked} value={names.contractedName}
              onChange={(e) => setNames((n) => ({ ...n, contractedName: e.target.value }))} />
          </label>
          <label className={labelTw}>E-mail do contratado (opcional)
            <input className={controlTw} type="email" disabled={locked} value={names.contractedEmail}
              onChange={(e) => setNames((n) => ({ ...n, contractedEmail: e.target.value }))} />
          </label>
          <label className={labelTw}>Validade dos links
            <select className={controlTw} disabled={locked} value={days} onChange={(e) => setDays(e.target.value)}>
              <option value="7">7 dias</option>
              <option value="15">15 dias</option>
              <option value="30">30 dias</option>
              <option value="90">90 dias</option>
            </select>
          </label>

          {links.contractorPath ? (
            <div className={cardTw}>
              <strong>Link do contratante (copie agora)</strong>
              <p className={hintTw}>{typeof window !== "undefined" ? window.location.origin + links.contractorPath : links.contractorPath}</p>
              <button type="button" className={secondaryTw} onClick={() => void copyLink(links.contractorPath!)}><Copy size={15} /> Copiar link do contratante</button>
            </div>
          ) : null}
          {links.contractedPath ? (
            <div className={cardTw}>
              <strong>Link do contratado (copie agora)</strong>
              <p className={hintTw}>{typeof window !== "undefined" ? window.location.origin + links.contractedPath : links.contractedPath}</p>
              <button type="button" className={secondaryTw} onClick={() => void copyLink(links.contractedPath!)}><Copy size={15} /> Copiar link do contratado</button>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryTw} onClick={onBack}>Voltar</button>
            {!locked ? (
              <button type="button" className={primaryTw} disabled={busy || !detail} onClick={() => void prepare()}>
                <ShieldCheck size={15} /> {signature && active ? "Salvar posições e nomes" : "Preparar assinatura"}
              </button>
            ) : null}
            {signature?.status === "COMPLETED" ? (
              <a className={primaryTw} href={`/api/backend/documents/generated/${documentId}/signature/final-pdf`} download>
                <Download size={15} /> Baixar PDF final assinado
              </a>
            ) : null}
          </div>
          {active ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondaryTw} disabled={busy} onClick={() => void rotate("CONTRACTOR")}><Link2 size={15} /> Novo link do contratante</button>
              <button type="button" className={secondaryTw} disabled={busy} onClick={() => void rotate("CONTRACTED")}><Link2 size={15} /> Novo link do contratado</button>
              <button type="button" className={secondaryTw} disabled={busy} onClick={() => void cancel()}><Ban size={15} /> Cancelar assinatura</button>
            </div>
          ) : null}
          {signature?.status === "COMPLETED" ? (
            <p className={hintTw}><CheckCircle2 size={14} aria-hidden="true" /> PDF final congelado com assinaturas nos campos, hash e página de trilha de auditoria.</p>
          ) : null}
          <p className={hintTw}>Assinatura eletrônica simples com consentimento explícito e trilha de auditoria (nome cursivo ou desenho com dedo/caneta/mouse). Não é assinatura qualificada ICP-Brasil. Pagamento continua sendo um passo separado.</p>
        </div>
      </div>
    </div>
  );
}
