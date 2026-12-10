"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronDown, ClipboardCopy, FileText, Link2, RefreshCw, Send, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { schoolTwFor, segmentClassName, StateBadge, dateLabel } from "./school-ui";

type Course = { id: string; name: string; level?: string | null; imageUrl?: string | null };
type Teacher = { id: string; name: string; phone?: string | null; email?: string | null };
type LinkRow = {
  id: string; token: string; url: string; status: string; ownerName: string; courseId: string | null;
  teacherId: string | null; weekday: number | null; startTime: string | null; durationMinutes: number | null;
  contractPeriod: string | null; contractedSessions: number | null;
  expiresAt: string | null; createdAt: string; availableCount: number; totalSlots: number;
  availableSlots: ScheduleSlot[];
};
type ScheduleSlot = {
  id?: string; weekday: number; startTime: string; durationMinutes: number;
  occupied: number; available: boolean; nextDate?: string;
};
type GridSlot = {
  id: string; teacherId: string; teacherName: string | null; courseId: string | null;
  weekday: number; startTime: string; durationMinutes: number;
  active: boolean; note: string | null; occupied: number; occupiedBy: string[];
};
type Reservation = {
  id: string; teacherId: string; teacherName: string | null; courseId: string | null;
  weekday: number; startTime: string; durationMinutes: number; studentName: string;
  status: string; createdAt: string;
};
type Delivery = { id: string; recipientRole: string; status: string; error: string | null; sentAt: string | null };
type SignatureField = { role: "CONTRACTOR" | "CONTRACTED"; page: number; x: number; y: number; width: number; height: number };
type SignatureRequest = {
  id: string; status: string; title?: string; body?: string; fields: SignatureField[]; documentHash: string; finalHash: string | null;
  expiresAt: string | null; completedAt: string | null;
  signers: Array<{ role: string; name: string; status: string; method: string | null; signedAt: string | null }>;
};
type Submission = {
  id: string; studentName: string; status: string; createdAt: string; signedAt: string | null;
  signingUrl: string | null; documents: Array<{ id: string; kind: string; name: string; generatedAt?: string }>;
  deliveries: Delivery[]; envelopes: Array<{ envelopeId: string; status: string }>;
  signatureRequests?: SignatureRequest[];
  enrollmentId: string | null; subscriptionId: string | null; enrollmentStatus: string | null;
};
const DEFAULT_FIELDS: SignatureField[] = [
  { role: "CONTRACTOR", page: 1, x: 0.08, y: 0.84, width: 0.38, height: 0.07 },
  { role: "CONTRACTED", page: 1, x: 0.54, y: 0.84, width: 0.38, height: 0.07 },
];
const SIGNATURE_STATUS_LABEL: Record<string, string> = {
  WAITING_CONTRACTOR: "Aguardando contratante",
  WAITING_CONTRACTED: "Aguardando contratado",
  COMPLETED: "Assinatura concluída",
  EXPIRED: "Assinatura expirada",
  CANCELLED: "Assinatura cancelada",
};

function SignatureEditor({ submission, busy, onPrepare, onRotate, onCancel, segmentId }: {
  submission: Submission; busy: boolean;
  onPrepare: (id: string, fields: SignatureField[]) => void;
  onRotate: (id: string, role: string) => void;
  onCancel: (id: string) => void;
  segmentId?: string;
}) {
  const tw = schoolTwFor(segmentId);
  const request = submission.signatureRequests?.[0];
  const [fields, setFields] = useState<SignatureField[]>(() =>
    DEFAULT_FIELDS.map((base) => request?.fields?.find((field) => field.role === base.role) ?? base));
  const pageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ role: string; mode: "move" | "resize"; startX: number; startY: number; origin: SignatureField } | null>(null);
  const locked = Boolean(request?.signers.some((signer) => signer.status === "SIGNED")) || request?.status === "COMPLETED";
  const active = request && ["WAITING_CONTRACTOR", "WAITING_CONTRACTED"].includes(request.status);

  const begin = (event: ReactPointerEvent, field: SignatureField, mode: "move" | "resize") => {
    if (locked) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dragRef.current = { role: field.role, mode, startX: event.clientX, startY: event.clientY, origin: { ...field } };
  };
  const move = (event: ReactPointerEvent) => {
    const drag = dragRef.current; const page = pageRef.current;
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
  return (
    <details className={segmentClassName(segmentId, "grid gap-3 rounded-xl border border-gray-200 bg-zinc-50 p-3")} data-testid={`signature-editor-${submission.id}`}>
      <summary className={segmentClassName(segmentId, "cursor-pointer text-sm font-extrabold text-slate-950")}>
        Assinatura do contrato{request ? ` · ${SIGNATURE_STATUS_LABEL[request.status] || request.status}` : " · não preparada"}
      </summary>
      {request ? (
        <p className={tw.note}>
          {request.signers.map((signer) => `${signer.role === "CONTRACTOR" ? "Contratante" : "Contratado"} (${signer.name}): ${signer.status === "SIGNED" ? "assinado" : "aguardando"}`).join(" · ")}
          {request.finalHash ? ` · hash final ${request.finalHash.slice(0, 16)}…` : ""}
        </p>
      ) : null}
      <p className={tw.note}>Arraste cada caixa sobre o texto real do contrato e redimensione pelo canto inferior direito. As posições são salvas em coordenadas normalizadas da página.</p>
      <div ref={pageRef} className={segmentClassName(segmentId, "relative mx-auto aspect-[210/297] w-full max-w-sm touch-none overflow-hidden rounded-lg border border-gray-300 bg-white shadow-token-sm")}
        onPointerMove={move} onPointerUp={() => { dragRef.current = null; }} onPointerCancel={() => { dragRef.current = null; }}>
        <div className={segmentClassName(segmentId, "absolute inset-0 overflow-hidden whitespace-pre-wrap p-5 text-[8px] leading-relaxed text-slate-600")} aria-hidden="true">
          {request?.body || "Prepare a assinatura para posicionar os campos sobre o texto real do contrato de matrícula."}
        </div>
        {fields.map((field) => (
          <div key={field.role} data-testid={`signature-field-${field.role.toLowerCase()}`}
            className={segmentClassName(segmentId, `absolute grid place-items-center rounded border-2 text-[11px] font-extrabold ${field.role === "CONTRACTOR" ? "border-blue-600 bg-blue-100/80 text-blue-800" : "border-emerald-600 bg-emerald-100/80 text-emerald-800"} ${locked ? "" : "cursor-move"}`)}
            style={{ left: `${field.x * 100}%`, top: `${field.y * 100}%`, width: `${field.width * 100}%`, height: `${field.height * 100}%` }}
            onPointerDown={(event) => begin(event, field, "move")}>
            {field.role === "CONTRACTOR" ? "Contratante" : "Contratado"} · pág. {field.page}
            {!locked ? (
              <span aria-hidden="true" className={segmentClassName(segmentId, "absolute -bottom-1 -right-1 size-4 cursor-nwse-resize rounded-full border-2 border-white bg-slate-700")}
                onPointerDown={(event) => { event.stopPropagation(); begin(event, field, "resize"); }} />
            ) : null}
          </div>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {fields.map((field) => (
          <label key={field.role} className={tw.label}>
            Página · {field.role === "CONTRACTOR" ? "contratante" : "contratado"}
            <input className={tw.input} type="number" min={1} max={200} disabled={locked} value={field.page}
              onChange={(event) => setFields((current) => current.map((item) => item.role === field.role
                ? { ...item, page: Math.min(200, Math.max(1, Number(event.target.value) || 1)) } : item))} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {!locked ? (
          <button type="button" className={tw.button} disabled={busy} onClick={() => onPrepare(submission.id, fields)}>
            <ShieldCheck size={15} aria-hidden="true" /> {request ? "Salvar posições" : "Preparar assinatura"}
          </button>
        ) : null}
        {active ? (
          <>
            <button type="button" className={tw.buttonSoft} disabled={busy} onClick={() => onRotate(submission.id, "CONTRACTOR")}>Novo link do contratante</button>
            <button type="button" className={tw.buttonSoft} disabled={busy} onClick={() => onRotate(submission.id, "CONTRACTED")}>Novo link do contratado</button>
            <button type="button" className={tw.buttonSoft} disabled={busy} onClick={() => { if (confirm("Cancelar esta assinatura? Os links deixam de funcionar.")) onCancel(submission.id); }}>Cancelar assinatura</button>
          </>
        ) : null}
      </div>
      <p className={tw.note}>Assinatura eletrônica simples com trilha de auditoria (nome cursivo ou desenho). Não é assinatura qualificada ICP-Brasil.</p>
    </details>
  );
}
type Overview = {
  courses: Course[]; teachers: Teacher[]; links: LinkRow[]; submissions: Submission[];
  schedule: { slots: GridSlot[]; reservations: Reservation[] };
  readiness: { course: boolean; teacher: boolean; schedule: boolean; link: boolean; contractTemplate: boolean; formTemplate: boolean; signature: boolean; whatsapp: boolean };
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/backend/${path}`, {
    cache: "no-store",
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
  });
  const body = await response.json().catch(() => ({})) as T & { message?: string };
  if (!response.ok) throw new Error(body?.message || "Não foi possível concluir esta operação.");
  return body;
}

const emptyLink = {
  courseId: "", teacherId: "", weekday: "", startTime: "", durationMinutes: "50",
  contractPeriod: "", contractedSessions: "",
  welcomeMessage: "Olá! Que bom ter você conosco. Preencha seus dados para iniciar sua matrícula. Após o envio, você receberá o contrato para assinatura. Se tiver dúvidas, fale conosco por este canal.", expiresAt: "",
};
const emptySlot = { teacherId: "", courseId: "", weekday: "", startTime: "", durationMinutes: "50", note: "" };
const weekdays = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"];
const contractLabel = (value: string | null | undefined) => ({ MONTHLY: "1 mês", QUARTERLY: "3 meses", SEMESTER: "6 meses", YEARLY: "12 meses" } as Record<string, string>)[value || ""] || "prazo a definir";
const slotKey = (slot: { weekday: number; startTime: string }) => `${slot.weekday}-${slot.startTime.slice(0, 5)}`;
const EXTERNAL_FORM_BASE = (typeof window !== "undefined" ? window.location.origin : "") + "/matricula-fermata.html";
function externalFormUrl(token: string) {
  const apiBase = (typeof window !== "undefined" ? window.location.origin : "") + "/api/backend";
  return `${EXTERNAL_FORM_BASE}?token=${encodeURIComponent(token)}&api=${encodeURIComponent(apiBase)}`;
}

export function SchoolEnrollmentsWorkspace({ paymentProvider = "", segmentId = "" }: { paymentProvider?: string; segmentId?: string } = {}) {
  const tw = schoolTwFor(segmentId);
  const isAsaas = paymentProvider === "ASAAS";
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [linkForm, setLinkForm] = useState({ ...emptyLink });
  const [linkSlotSelection, setLinkSlotSelection] = useState<string[] | null>(null);
  const [slotForm, setSlotForm] = useState({ ...emptySlot });

  const load = useCallback(async () => {
    try {
      const result = await api<Overview>("school-enrollments/overview");
      setData(result);
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar as matrículas.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const run = async (event: FormEvent | null, path: string, payload: Record<string, unknown>, message: string) => {
    event?.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      await api(path, { method: "POST", body: JSON.stringify(payload) });
      setNotice(message);
      await load();
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : "Falha na operação.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async (url: string) => {
    if (!url) return;
    try { await navigator.clipboard.writeText(url); setNotice("Link copiado. Confira antes de enviar ao cliente."); }
    catch { setNotice("Copie o link manualmente quando o navegador não permitir a área de transferência."); }
  };

  const generateDocs = async (submissionId: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ documents: Array<{ id: string }>; message: string }>(
        `school-enrollments/submissions/${submissionId}/documents`,
        { method: "POST", body: "{}" },
      );
      setNotice(result.message || `${result.documents.length} documento(s) prontos para enviar.`);
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Não foi possível gerar o contrato e a ficha.");
    } finally {
      setBusy(false);
    }
  };

  const sendDocs = async (submissionId: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ sent: number; failed: number; message: string }>(
        `school-enrollments/submissions/${submissionId}/documents/send`,
        { method: "POST", body: "{}" },
      );
      setNotice(result.message || `${result.sent} enviado(s), ${result.failed} falha(s).`);
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Não foi possível enviar os documentos ao cliente.");
    } finally {
      setBusy(false);
    }
  };

  const prepareSignature = async (submissionId: string, fields: SignatureField[]) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ message: string; contractorUrl: string | null; contractedUrl: string | null }>(
        `school-enrollments/submissions/${submissionId}/signature/prepare`,
        { method: "POST", body: JSON.stringify({ fields }) },
      );
      setNotice(result.message);
      if (result.contractorUrl) await copy(result.contractorUrl);
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Não foi possível preparar a assinatura.");
    } finally { setBusy(false); }
  };

  const rotateSignerLink = async (submissionId: string, role: string) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ signingUrl: string; message: string }>(
        `school-enrollments/submissions/${submissionId}/signature/signers/${role}/link`,
        { method: "POST", body: "{}" },
      );
      await copy(result.signingUrl);
      setNotice(`${result.message} Link copiado para enviar somente a este signatário.`);
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Não foi possível gerar o link do signatário.");
    } finally { setBusy(false); }
  };

  const cancelSignature = async (submissionId: string) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ message: string }>(
        `school-enrollments/submissions/${submissionId}/signature/cancel`,
        { method: "POST", body: "{}" },
      );
      setNotice(result.message);
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Não foi possível cancelar a assinatura.");
    } finally { setBusy(false); }
  };

  const createSubscription = async (enrollmentId: string) => {
    if (!confirm("Criar a assinatura recorrente desta matrícula no Asaas? A recorrência passa a existir no provedor; nenhuma mensalidade é paga por esta ação.")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ environment: string; subscription: { nextDueDate: string }; message?: string }>(
        `integrations/asaas/enrollments/${enrollmentId}/subscription`,
        { method: "POST", body: "{}" },
      );
      setNotice(`${result.message || "Assinatura criada no Asaas."} Ambiente: ${result.environment === "SANDBOX" ? "Sandbox (teste)" : "Produção"}.`);
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Não foi possível criar a assinatura no Asaas.");
    } finally {
      setBusy(false);
    }
  };

  const SIGNED_STATUSES = ["SIGNED_CONFIRMED", "GENERATED", "COMPLETED", "DELIVERY_FAILED"];

  const readiness = data?.readiness;
  const teacherGrid = (data?.schedule.slots || []).filter((slot) => slot.teacherId === linkForm.teacherId && slot.active);
  const gridSelection = linkSlotSelection ?? teacherGrid.map(slotKey);
  const courseName = (courseId: string | null | undefined) => data?.courses.find((item) => item.id === courseId)?.name || "Todos os cursos";

  const submitLink = (event: FormEvent) => {
    const availableSlots = teacherGrid
      .filter((slot) => gridSelection.includes(slotKey(slot)))
      .map((slot) => ({ weekday: slot.weekday, startTime: slot.startTime, durationMinutes: slot.durationMinutes }));
    void run(event, "school-enrollments/links", { ...linkForm, availableSlots }, "Link criado. Copie e envie ao cliente.");
  };


  return (
    <section className={tw.shell} aria-label="Matrículas e documentos">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <h2 className={tw.pageHeaderTitle}>Matrículas</h2>
          <p className={tw.note}>Crie links públicos e gerencie os documentos enviados pelos alunos.</p>
        </div>
        <button type="button" className={tw.buttonSoft} onClick={() => void load()}><RefreshCw size={16} aria-hidden="true" /> Atualizar</button>
      </div>

      {error ? <p role="status" className={segmentClassName(segmentId, "rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600")}>{error}</p> : null}
      {notice ? <p role="status" className={segmentClassName(segmentId, "rounded-xl border border-emerald-100 bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-600")}>{notice}</p> : null}
      <div className={segmentClassName(segmentId, "flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white p-3 shadow-token-sm")}>
        <p className={tw.note}><ShieldCheck size={14} aria-hidden="true" /> Assinatura própria da Véxora: posicione contratante e contratado no canvas de cada matrícula; cada signatário recebe link próprio e assina com nome cursivo ou desenhando.</p>
      </div>

      <div className={tw.grid}>
        <details className={tw.card} data-testid="enrollment-link-form" open>
          <summary className={segmentClassName(segmentId, "flex cursor-pointer list-none items-center gap-3 rounded-xl bg-blue-50 p-3 [&::-webkit-details-marker]:hidden")}>
            <span className={segmentClassName(segmentId, "grid size-10 shrink-0 place-items-center rounded-xl bg-blue-600 text-white")}><Link2 size={19} aria-hidden="true" /></span>
            <span className="grid min-w-0 flex-1 gap-0.5"><strong className={segmentClassName(segmentId, "text-sm font-extrabold text-slate-950")}>Criar link de matrícula</strong><span className={segmentClassName(segmentId, "text-xs font-medium text-slate-600")}>Configure curso, professor, prazo e horários para enviar ao aluno.</span></span>
            <span className={segmentClassName(segmentId, "hidden items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white sm:inline-flex")}>Novo link <ChevronDown size={14} aria-hidden="true" /></span>
            <ChevronDown className="sm:hidden" size={17} aria-hidden="true" />
          </summary>
          <form className="grid gap-3" onSubmit={submitLink}>
            <label className={tw.label}>Matéria/curso
              <select className={tw.select} required value={linkForm.courseId} onChange={(event) => setLinkForm({ ...linkForm, courseId: event.target.value })}>
                <option value="">Selecione</option>
                {(data?.courses || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className={tw.label}>Professor responsável
              <select className={tw.select} required value={linkForm.teacherId} onChange={(event) => {
                const teacherId = event.target.value;
                const first = (data?.schedule.slots || []).find((slot) => slot.teacherId === teacherId && slot.active);
                setLinkSlotSelection(null);
                setLinkForm({
                  ...linkForm,
                  teacherId,
                  ...(first ? { weekday: String(first.weekday), startTime: first.startTime.slice(0, 5), durationMinutes: String(first.durationMinutes) } : {}),
                });
              }}>
                <option value="">Selecione</option>
                {(data?.teachers || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={tw.label}>Dia da semana
                <select className={tw.select} required value={linkForm.weekday} onChange={(event) => setLinkForm({ ...linkForm, weekday: event.target.value })}>
                  <option value="">Selecione</option>
                  {weekdays.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
                </select>
              </label>
              <label className={tw.label}>Horário<input className={tw.input} type="time" required value={linkForm.startTime} onChange={(event) => setLinkForm({ ...linkForm, startTime: event.target.value })} /></label>
              <label className={tw.label}>Duração da aula (minutos)<input className={tw.input} type="number" min={30} max={240} required value={linkForm.durationMinutes} onChange={(event) => setLinkForm({ ...linkForm, durationMinutes: event.target.value })} /></label>
              <label className={tw.label}>Prazo do contrato
                <select className={tw.select} required value={linkForm.contractPeriod} onChange={(event) => setLinkForm({ ...linkForm, contractPeriod: event.target.value })}>
                  <option value="">Selecione o prazo</option><option value="MONTHLY">1 mês</option><option value="QUARTERLY">3 meses</option><option value="SEMESTER">6 meses</option><option value="YEARLY">12 meses</option>
                </select>
                <span className={tw.note}>Por quanto tempo este contrato vale. O ciclo de cobrança da mensalidade é definido separadamente no Financeiro.</span>
              </label>
              <label className={tw.label}>Total de aulas neste contrato<input className={tw.input} type="number" min={1} max={1000} required value={linkForm.contractedSessions} onChange={(event) => setLinkForm({ ...linkForm, contractedSessions: event.target.value })} /><span className={tw.note}>Quantidade total de aulas incluídas no prazo acima. Ex.: 12 aulas ao longo de 3 meses.</span></label>
            </div>
            <div className="grid gap-2 rounded-xl border border-line p-3" data-testid="link-slot-picker">
              <p className={segmentClassName(segmentId, "text-xs font-bold text-slate-600")}>Horários que este link oferece</p>
              {!linkForm.teacherId ? (
                <p className={tw.note}>Escolha o professor para ver a grade de horários.</p>
              ) : teacherGrid.length === 0 ? (
                <p className={tw.note}>Este professor ainda não tem grade cadastrada. Cadastre os dias e horários em “Grade de horários do professor”. Sem grade, o link oferece apenas o horário principal.</p>
              ) : (
                <>
                  <p className={tw.note}>A grade do professor é a fonte da verdade. Desmarque para esconder um horário só neste link; sem nenhuma marcação, o link oferece a grade inteira.</p>
                  <div className="flex flex-wrap gap-2">
                    {teacherGrid.map((slot) => {
                      const key = slotKey(slot);
                      const checked = gridSelection.includes(key);
                      const full = slot.occupied > 0;
                      return (
                        <label
                          key={key}
                          className={segmentClassName(segmentId, `flex items-center gap-2 rounded-lg border px-2 py-1 text-xs font-semibold ${full ? "border-orange-200 bg-orange-50 text-orange-700" : checked ? "border-blue-200 bg-blue-50 text-blue-700" : "border-line text-slate-500"}`)}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={full}
                            onChange={() => {
                              const next = checked ? gridSelection.filter((value) => value !== key) : [...gridSelection, key];
                              setLinkSlotSelection(next);
                            }}
                          />
                          {weekdays[slot.weekday - 1]?.slice(0, 3)} {slot.startTime.slice(0, 5)}
                          {full ? " · ocupado" : ""}
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
            <label className={tw.label}>Mensagem de boas-vindas<textarea className={tw.textarea} rows={3} value={linkForm.welcomeMessage} onChange={(event) => setLinkForm({ ...linkForm, welcomeMessage: event.target.value })} /><span className={tw.note}>Exibida no topo do formulário público. O contrato e os avisos de assinatura usam mensagens próprias.</span></label>
            <button className={tw.button} type="submit" disabled={busy}><Link2 size={16} aria-hidden="true" /> Criar link</button>
          </form>
        </details>

        <details className={tw.card} data-testid="schedule-grid-form">
          <summary className={segmentClassName(segmentId, "flex cursor-pointer list-none items-center gap-3 rounded-xl bg-slate-50 p-3 [&::-webkit-details-marker]:hidden")}>
            <span className={segmentClassName(segmentId, "grid size-10 shrink-0 place-items-center rounded-xl bg-orange-100 text-orange-700")}><CalendarDays size={19} aria-hidden="true" /></span>
            <span className="grid min-w-0 flex-1 gap-0.5"><strong className={segmentClassName(segmentId, "text-sm font-extrabold text-slate-950")}>Configurar grade de horários</strong><span className={segmentClassName(segmentId, "text-xs font-medium text-slate-600")}>Defina quando cada professor pode receber alunos.</span></span>
            <span className={segmentClassName(segmentId, "hidden items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 sm:inline-flex")}>Abrir grade <ChevronDown size={14} aria-hidden="true" /></span>
            <ChevronDown className="sm:hidden" size={17} aria-hidden="true" />
          </summary>
          <form className="grid gap-3" onSubmit={(event) => void run(event, "school-enrollments/schedule/slots", slotForm, "Horário adicionado à grade.")}>
            <label className={tw.label}>Professor
              <select className={tw.select} required value={slotForm.teacherId} onChange={(event) => setSlotForm({ ...slotForm, teacherId: event.target.value })}>
                <option value="">Selecione</option>
                {(data?.teachers || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className={tw.label}>Matéria/curso (opcional)
              <select className={tw.select} value={slotForm.courseId} onChange={(event) => setSlotForm({ ...slotForm, courseId: event.target.value })}>
                <option value="">Todos os cursos deste professor</option>
                {(data?.courses || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={tw.label}>Dia da semana
                <select className={tw.select} required value={slotForm.weekday} onChange={(event) => setSlotForm({ ...slotForm, weekday: event.target.value })}>
                  <option value="">Selecione</option>
                  {weekdays.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
                </select>
              </label>
              <label className={tw.label}>Horário de início<input className={tw.input} type="time" required value={slotForm.startTime} onChange={(event) => setSlotForm({ ...slotForm, startTime: event.target.value })} /></label>
              <label className={tw.label}>Duração (minutos)<input className={tw.input} type="number" min={30} max={240} required value={slotForm.durationMinutes} onChange={(event) => setSlotForm({ ...slotForm, durationMinutes: event.target.value })} /></label>
            </div>
            <label className={tw.label}>Observação interna (opcional)<input className={tw.input} maxLength={120} placeholder="Ex.: somente a partir de fevereiro" value={slotForm.note} onChange={(event) => setSlotForm({ ...slotForm, note: event.target.value })} /></label>
            <button className={tw.button} type="submit" disabled={busy}>Adicionar horário à grade</button>
          </form>
          <p className={tw.note}>A grade é a única fonte de disponibilidade. Assim que uma matrícula ocupa um horário, ele sai da lista do cliente e volta se a reserva for liberada.</p>
        </details>
      </div>

      <div className={tw.section}>
        <div className={tw.sectionHead}>
          <h3 className={tw.sectionTitle}><CalendarDays size={18} aria-hidden="true" /> Grade e ocupação</h3>
          <p className={tw.sectionHint}>Disponível é o horário ativo na grade e sem reserva ativa. Nada é afirmado sem essa conferência.</p>
        </div>
        {(data?.schedule.slots || []).length === 0 ? <p className={tw.empty}>Nenhum horário na grade. Cadastre os dias e horários em “Grade de horários do professor”.</p> : (
          <div className={tw.list}>
            {(data?.schedule.slots || []).map((slot) => {
              const full = slot.occupied > 0;
              return (
                <article key={slot.id} className={tw.row} data-testid={`schedule-slot-${slot.id}`}>
                  <div className="grid min-w-0 gap-1">
                    <strong className={segmentClassName(segmentId, "truncate text-sm font-bold text-slate-950")}>{weekdays[slot.weekday - 1]} · {slot.startTime.slice(0, 5)} · {slot.durationMinutes} min</strong>
                    <span className={tw.note}>{slot.teacherName || "Professor"} · {courseName(slot.courseId)}{slot.note ? ` · ${slot.note}` : ""}</span>
                    <div className="flex flex-wrap gap-1.5">
                      <span className={tw.chip}>{slot.active ? (full ? "Ocupado" : "Disponível") : "Inativo"}</span>
                      {slot.occupied > 0 ? <span className={tw.chip}>{slot.occupiedBy.join(", ")}</span> : null}
                    </div>
                  </div>
                  <div className={tw.actions}>
                    <button type="button" className={tw.buttonSoft} onClick={() => void run(null, `school-enrollments/schedule/slots/${slot.id}/status`, { active: !slot.active }, slot.active ? "Horário inativado." : "Horário ativado.")}>{slot.active ? "Inativar" : "Ativar"}</button>
                    <button type="button" className={tw.buttonSoft} onClick={() => { if (confirm("Remover este horário da grade?")) void run(null, `school-enrollments/schedule/slots/${slot.id}/delete`, {}, "Horário removido da grade."); }}><Trash2 size={15} aria-hidden="true" /> Remover</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {(data?.schedule.reservations || []).length > 0 ? (
          <div className="grid gap-2 border-t border-line pt-3">
            <p className={tw.note}>Reservas ativas que bloqueiam horários. Libere apenas quando a matrícula realmente não seguir.</p>
            {(data?.schedule.reservations || []).map((reservation) => (
              <div key={reservation.id} className={segmentClassName(segmentId, "flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-50 px-3 py-2")}>
                <span className={segmentClassName(segmentId, "text-xs font-semibold text-slate-700")}>{weekdays[reservation.weekday - 1]} · {reservation.startTime.slice(0, 5)} · {reservation.studentName}</span>
                <button type="button" className={tw.buttonSoft} onClick={() => { if (confirm("Liberar este horário? Ele volta a aparecer como disponível.")) void run(null, `school-enrollments/schedule/reservations/${reservation.id}/release`, {}, "Horário liberado."); }}>Liberar horário</button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className={tw.section}>
        <div className={tw.sectionHead}>
          <h3 className={tw.sectionTitle}><Link2 size={18} aria-hidden="true" /> Links gerados</h3>
          <p className={tw.sectionHint}>O link já chega com curso e professor responsável — nunca com dados pessoais da aluna.</p>
        </div>
        {(data?.links || []).length === 0 ? <p className={tw.empty}>Nenhum link criado.</p> : (
          <div className={tw.list}>
            {data!.links.map((link) => (
              <article key={link.id} className={tw.row} data-testid={`enrollment-link-${link.id}`}>
                <div className="grid min-w-0 gap-1">
                  <strong className={segmentClassName(segmentId, "truncate text-sm font-bold text-slate-950")}>{link.ownerName} · {data?.courses.find((item) => item.id === link.courseId)?.name || "Curso aberto"}</strong>
                  <code className={segmentClassName(segmentId, "block truncate text-xs text-slate-500")}>{link.url || `/m/${link.token}`}</code>
                  <span className={tw.note}>
                    {link.weekday ? weekdays[link.weekday - 1] : "Dia a definir"}{link.startTime ? ` · ${link.startTime}` : ""} · Contrato {contractLabel(link.contractPeriod)}{link.contractedSessions ? ` · ${link.contractedSessions} aulas` : ""}
                    {" · "}{link.availableCount}/{link.totalSlots} horários livres
                    {" · "}Criado em {dateLabel(link.createdAt)} · status {link.status}
                  </span>
                </div>
                <div className={tw.actions}>
                  <button type="button" className={tw.buttonSoft} onClick={() => void copy(link.url)}><ClipboardCopy size={15} aria-hidden="true" /> Copiar link Véxora</button>
                  <button type="button" className={tw.buttonSoft} onClick={() => void copy(externalFormUrl(link.token))}><ClipboardCopy size={15} aria-hidden="true" /> Copiar link formulário externo</button>
                  <button type="button" className={tw.buttonSoft} onClick={() => void run(null, `school-enrollments/links/${link.id}/rotate`, {}, "Link renovado.")}><RefreshCw size={15} aria-hidden="true" /> Renovar</button>
                  <button type="button" className={tw.buttonSoft} onClick={() => void run(null, `school-enrollments/links/${link.id}/status`, { status: link.status === "ACTIVE" ? "PAUSED" : "ACTIVE" }, "Status atualizado.")}>{link.status === "ACTIVE" ? "Pausar" : "Ativar"}</button>
                  <button type="button" className={tw.buttonSoft} onClick={() => { if (confirm("Excluir este link? As matrículas enviadas por ele também serão removidas.")) void run(null, `school-enrollments/links/${link.id}/delete`, {}, "Link excluído."); }}><Trash2 size={15} aria-hidden="true" /> Excluir</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <div className={tw.section}>
        <div className={tw.sectionHead}>
          <h3 className={tw.sectionTitle}><ShieldCheck size={18} aria-hidden="true" /> Matrículas e entregas</h3>
          <p className={tw.sectionHint}>Assinatura confirmada, documento gerado e envio confirmado são estados diferentes.</p>
        </div>
        {(data?.submissions || []).length === 0 ? <p className={tw.empty}>Nenhuma matrícula enviada pelo link yet.</p> : (
          <div className={tw.list}>
            {data!.submissions.map((submission) => {
              const signed = SIGNED_STATUSES.includes(submission.status);
              return (
              <article key={submission.id} className={tw.row} data-testid={`enrollment-submission-${submission.id}`}>
                <div className="grid min-w-0 gap-1.5">
                  <strong className={segmentClassName(segmentId, "truncate text-sm font-bold text-slate-950")}>{submission.studentName}</strong>
                  <span className={tw.note}>{dateLabel(submission.createdAt)} · assinado {submission.signedAt ? dateLabel(submission.signedAt) : "ainda não"}</span>
                  <div className="flex flex-wrap gap-1.5">
                    <StateBadge segmentId={segmentId} state={submission.status} />
                    {isAsaas && submission.subscriptionId ? <span className={tw.chip}><Wallet size={13} aria-hidden="true" /> Assinatura no Asaas</span> : null}
                  </div>
                  {submission.documents.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {submission.documents.map((document) => (
                        <a key={document.id} className={tw.chip} href={`/api/backend/school-enrollments/documents/${document.id}/file`} data-testid={`enrollment-document-${document.id}`}>
                          <FileText size={13} aria-hidden="true" /> {document.kind === "CONTRACT" ? "Contrato" : "Ficha"} · baixar
                        </a>
                      ))}
                    </div>
                  ) : null}
                  {submission.deliveries.length ? (
                    <p className={tw.note}>
                      {submission.deliveries.map((delivery) => `${delivery.recipientRole}: ${delivery.status}${delivery.error ? ` (${delivery.error})` : ""}`).join(" · ")}
                    </p>
                  ) : null}
                  <SignatureEditor segmentId={segmentId} key={`${submission.id}-${submission.signatureRequests?.[0]?.id ?? "new"}-${submission.signatureRequests?.[0]?.status ?? ""}`} submission={submission} busy={busy}
                    onPrepare={(id, fields) => void prepareSignature(id, fields)}
                    onRotate={(id, role) => void rotateSignerLink(id, role)}
                    onCancel={(id) => void cancelSignature(id)} />
                  {isAsaas && !signed ? (
                    <p className={tw.note}><AlertTriangle size={13} aria-hidden="true" /> Contrato ainda não assinado. A assinatura no Asaas fica bloqueada até a confirmação.</p>
                  ) : null}
                </div>
                <div className={tw.actions}>
                  <button type="button" className={tw.buttonSoft} disabled={busy} onClick={() => void generateDocs(submission.id)} data-testid={`enrollment-generate-${submission.id}`}>
                    <FileText size={15} aria-hidden="true" /> {submission.documents.length ? "Atualizar documentos" : "Gerar contrato e ficha"}
                  </button>
                  {submission.documents.length ? (
                    <button type="button" className={tw.buttonSoft} disabled={busy} onClick={() => void sendDocs(submission.id)} data-testid={`enrollment-send-${submission.id}`}>
                      <Send size={15} aria-hidden="true" /> Enviar ao cliente
                    </button>
                  ) : null}
                  {submission.signingUrl ? <a className={tw.buttonSoft} href={submission.signingUrl} target="_blank" rel="noreferrer">Abrir assinatura</a> : null}
                  {isAsaas && signed && submission.enrollmentId && !submission.subscriptionId ? (
                    <button type="button" className={tw.button} disabled={busy} onClick={() => void createSubscription(submission.enrollmentId!)} data-testid={`enrollment-subscription-${submission.id}`}>
                      <Wallet size={15} aria-hidden="true" /> Criar assinatura no Asaas
                    </button>
                  ) : null}
                </div>
              </article>
              );
            })}
          </div>
        )}
      </div>

      {!readiness?.contractTemplate ? <p className={tw.note}><AlertTriangle size={14} aria-hidden="true" /> Sem modelo de contrato configurado, o formulário registra a submissão como PREPARED e não afirma que o contrato foi enviado para assinatura.</p> : null}
      {!readiness?.whatsapp ? <p className={tw.note}><AlertTriangle size={14} aria-hidden="true" /> Sem WhatsApp conectado, os documentos ficam gerados e as entregas PREPARED — nenhum envio é reivindicado.</p> : null}
      {readiness?.signature && readiness?.whatsapp ? <p className={tw.note}><CheckCircle2 size={14} aria-hidden="true" /> Assinatura Véxora e WhatsApp prontos. Ainda assim, somente uma resposta confirmada do provedor marca envio como concluído.</p> : null}
    </section>
  );
}