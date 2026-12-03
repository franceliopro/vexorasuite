"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, CalendarDays, CheckCircle2, ClipboardCopy, FileText, Link2, RefreshCw, Send, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { schoolTw, StateBadge, dateLabel } from "./school-ui";

type Course = { id: string; name: string; level?: string | null; imageUrl?: string | null };
type Teacher = { id: string; name: string; phone?: string | null; email?: string | null };
type Template = { id: string; kind: string; name: string; source: string; variables: unknown; configuredAt: string | null; driveFileId: string | null };
type LinkRow = {
  id: string; token: string; url: string; status: string; ownerName: string; courseId: string | null;
  teacherId: string | null; weekday: number | null; startTime: string | null; durationMinutes: number | null;
  period: string | null; contractPeriod: string | null; contractedSessions: number | null;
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
type Submission = {
  id: string; studentName: string; status: string; createdAt: string; signedAt: string | null;
  signingUrl: string | null; documents: Array<{ id: string; kind: string; name: string; generatedAt?: string }>;
  deliveries: Delivery[]; envelopes: Array<{ envelopeId: string; status: string }>;
  enrollmentId: string | null; subscriptionId: string | null; enrollmentStatus: string | null;
};
type Overview = {
  courses: Course[]; teachers: Teacher[]; templates: Template[]; links: LinkRow[]; submissions: Submission[];
  schedule: { slots: GridSlot[]; reservations: Reservation[] };
  readiness: { course: boolean; teacher: boolean; schedule: boolean; link: boolean; contractTemplate: boolean; formTemplate: boolean; documenso: boolean; documensoWebhook: boolean; whatsapp: boolean };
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

const emptyTemplate = { kind: "CONTRACT", name: "Contrato de matrícula", bodyHtml: "", driveFileId: "" };
const emptyLink = {
  courseId: "", teacherId: "", weekday: "", startTime: "", durationMinutes: "50",
  period: "MANHA", contractPeriod: "MONTHLY", contractedSessions: "12",
  welcomeMessage: "", expiresAt: "",
};
const emptySlot = { teacherId: "", courseId: "", weekday: "", startTime: "", durationMinutes: "50", note: "" };
const weekdays = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"];
const slotKey = (slot: { weekday: number; startTime: string }) => `${slot.weekday}-${slot.startTime.slice(0, 5)}`;
const EXTERNAL_FORM_BASE = (typeof window !== "undefined" ? window.location.origin : "") + "/matricula-fermata.html";
function externalFormUrl(token: string) {
  const apiBase = (typeof window !== "undefined" ? window.location.origin : "") + "/api/backend";
  return `${EXTERNAL_FORM_BASE}?token=${encodeURIComponent(token)}&api=${encodeURIComponent(apiBase)}`;
}

export function SchoolEnrollmentsWorkspace() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [templateForm, setTemplateForm] = useState({ ...emptyTemplate });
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

  const loadFermataTemplates = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ message?: string }>("school-enrollments/templates/fermata", { method: "POST", body: "{}" });
      setNotice(result?.message || "Modelos da Fermata carregados para esta empresa. Revise antes de usar em matrículas.");
      await load();
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar os modelos da Fermata.");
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
  const readyItems = [
    { label: "Curso cadastrado", ok: Boolean(readiness?.course), icon: <FileText size={16} aria-hidden="true" /> },
    { label: "Professor cadastrado", ok: Boolean(readiness?.teacher), icon: <ShieldCheck size={16} aria-hidden="true" /> },
    { label: "Horários publicados", ok: Boolean(readiness?.schedule), icon: <CalendarDays size={16} aria-hidden="true" /> },
    { label: "Link ativo", ok: Boolean(readiness?.link), icon: <Link2 size={16} aria-hidden="true" /> },
    { label: "Modelo do contrato", ok: Boolean(readiness?.contractTemplate), icon: <FileText size={16} aria-hidden="true" /> },
    { label: "Modelo da ficha", ok: Boolean(readiness?.formTemplate), icon: <ClipboardCopy size={16} aria-hidden="true" /> },
    { label: "Assinatura Documenso", ok: Boolean(readiness?.documenso), icon: <ShieldCheck size={16} aria-hidden="true" /> },
    { label: "Retorno da assinatura", ok: Boolean(readiness?.documensoWebhook), icon: <RefreshCw size={16} aria-hidden="true" /> },
    { label: "WhatsApp conectado", ok: Boolean(readiness?.whatsapp), icon: <Send size={16} aria-hidden="true" /> },
  ];

  return (
    <section className={schoolTw.shell} aria-label="Matrículas e documentos">
      <div className={schoolTw.hero}>
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-blue-700">Matrícula externa</p>
          <h2 className={schoolTw.heroTitle}>Do link à assinatura, com estado honesto</h2>
          <p className={schoolTw.heroCopy}>Os modelos são preparados automaticamente para a Fermata. O aluno preenche o formulário, o responsável correto assina e, após a confirmação, a Véxora cria a ficha e ativa o cadastro escolar. Confira os itens pendentes abaixo antes de divulgar o link. O envio só aparece como concluído quando o WhatsApp confirmar.</p>
        </div>
        <button type="button" className={schoolTw.buttonSoft} onClick={() => void load()}><RefreshCw size={16} aria-hidden="true" /> Atualizar</button>
      </div>

      <div className={schoolTw.metricGrid}>
        {readyItems.map((item) => (
          <article key={item.label} className={schoolTw.metric} data-testid={`readiness-${item.label}`}>
            <span className={`${schoolTw.metricIcon} ${item.ok ? "" : "bg-amber-100 text-amber-600"}`} aria-hidden="true">{item.icon}</span>
            <span className={schoolTw.metricLabel}>{item.label}</span>
            <strong className="text-base font-extrabold text-slate-950">{item.ok ? "Configurado" : "Pendente"}</strong>
            <span className={schoolTw.metricHint}>{item.ok ? "Pronto para o fluxo" : "Nenhuma ação externa foi executada"}</span>
          </article>
        ))}
      </div>

      {error ? <p role="status" className="rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600">{error}</p> : null}
      {notice ? <p role="status" className="rounded-xl border border-emerald-100 bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-600">{notice}</p> : null}

      <div className={schoolTw.grid}>
        <details className={schoolTw.card} data-testid="enrollment-template-form">
          <summary className="cursor-pointer text-sm font-bold text-slate-950">Modelos do Drive com variáveis</summary>
          <form className="grid gap-3" onSubmit={(event) => void run(event, "school-enrollments/templates", templateForm, "Modelo salvo para esta escola.")}>
            <label className={schoolTw.label}>Tipo
              <select className={schoolTw.select} value={templateForm.kind} onChange={(event) => setTemplateForm({ ...templateForm, kind: event.target.value })}>
                <option value="CONTRACT">Contrato</option>
                <option value="ENROLLMENT_FORM">Ficha de matrícula</option>
              </select>
            </label>
            <label className={schoolTw.label}>Nome<input className={schoolTw.input} required value={templateForm.name} onChange={(event) => setTemplateForm({ ...templateForm, name: event.target.value })} /></label>
            <label className={schoolTw.label}>ID do arquivo no Google Drive (opcional)<input className={schoolTw.input} placeholder="Somente identifique; a importação automática não é afirmada" value={templateForm.driveFileId} onChange={(event) => setTemplateForm({ ...templateForm, driveFileId: event.target.value })} /></label>
            <label className={schoolTw.label}>Texto copiado do modelo<textarea className={schoolTw.textarea} required rows={6} placeholder={"Use variáveis como {{nome_aluno}}, {{curso}}, {{mensalidade}}"} value={templateForm.bodyHtml} onChange={(event) => setTemplateForm({ ...templateForm, bodyHtml: event.target.value })} /></label>
            <p className={schoolTw.note}>Variáveis detectadas: {(templateForm.bodyHtml.match(/\{\{[a-z0-9_]+\}\}/gi) || []).length}</p>
            <button className={schoolTw.button} type="submit" disabled={busy}>Salvar modelo</button>
          </form>
          <div className="grid gap-2 border-t border-line pt-3">
            <p className={schoolTw.note}>Modelos de referência da Fermata Music (contrato e ficha) com variáveis pré-mapeadas. Disponíveis apenas para a empresa Fermata Music; não copiam dados para outras empresas.</p>
            <button className={schoolTw.buttonSoft} type="button" disabled={busy} onClick={() => void loadFermataTemplates()} data-testid="load-fermata-templates">Carregar modelos da Fermata</button>
          </div>
        </details>

        <details className={schoolTw.card} data-testid="enrollment-link-form">
          <summary className="cursor-pointer text-sm font-bold text-slate-950">Novo link de matrícula</summary>
          <form className="grid gap-3" onSubmit={submitLink}>
            <label className={schoolTw.label}>Matéria/curso
              <select className={schoolTw.select} required value={linkForm.courseId} onChange={(event) => setLinkForm({ ...linkForm, courseId: event.target.value })}>
                <option value="">Selecione</option>
                {(data?.courses || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className={schoolTw.label}>Professor responsável
              <select className={schoolTw.select} required value={linkForm.teacherId} onChange={(event) => {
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
              <label className={schoolTw.label}>Dia da semana
                <select className={schoolTw.select} required value={linkForm.weekday} onChange={(event) => setLinkForm({ ...linkForm, weekday: event.target.value })}>
                  <option value="">Selecione</option>
                  {weekdays.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
                </select>
              </label>
              <label className={schoolTw.label}>Horário<input className={schoolTw.input} type="time" required value={linkForm.startTime} onChange={(event) => setLinkForm({ ...linkForm, startTime: event.target.value })} /></label>
              <label className={schoolTw.label}>Duração da aula (minutos)<input className={schoolTw.input} type="number" min={30} max={240} required value={linkForm.durationMinutes} onChange={(event) => setLinkForm({ ...linkForm, durationMinutes: event.target.value })} /></label>
              <label className={schoolTw.label}>Turno
                <select className={schoolTw.select} value={linkForm.period} onChange={(event) => setLinkForm({ ...linkForm, period: event.target.value })}>
                  <option value="MANHA">Manhã</option><option value="TARDE">Tarde</option><option value="NOITE">Noite</option>
                </select>
              </label>
              <label className={schoolTw.label}>Período contratual
                <select className={schoolTw.select} value={linkForm.contractPeriod} onChange={(event) => setLinkForm({ ...linkForm, contractPeriod: event.target.value })}>
                  <option value="MONTHLY">Mensal</option><option value="QUARTERLY">Trimestral</option><option value="SEMESTER">Semestral</option><option value="YEARLY">Anual</option>
                </select>
              </label>
              <label className={schoolTw.label}>Aulas contratadas<input className={schoolTw.input} type="number" min={1} max={1000} required value={linkForm.contractedSessions} onChange={(event) => setLinkForm({ ...linkForm, contractedSessions: event.target.value })} /></label>
            </div>
            <div className="grid gap-2 rounded-xl border border-line p-3" data-testid="link-slot-picker">
              <p className="text-xs font-bold text-slate-600">Horários que este link oferece</p>
              {!linkForm.teacherId ? (
                <p className={schoolTw.note}>Escolha o professor para ver a grade de horários.</p>
              ) : teacherGrid.length === 0 ? (
                <p className={schoolTw.note}>Este professor ainda não tem grade cadastrada. Cadastre os dias e horários em “Grade de horários do professor”. Sem grade, o link oferece apenas o horário principal.</p>
              ) : (
                <>
                  <p className={schoolTw.note}>A grade do professor é a fonte da verdade. Desmarque para esconder um horário só neste link; sem nenhuma marcação, o link oferece a grade inteira.</p>
                  <div className="flex flex-wrap gap-2">
                    {teacherGrid.map((slot) => {
                      const key = slotKey(slot);
                      const checked = gridSelection.includes(key);
                      const full = slot.occupied > 0;
                      return (
                        <label
                          key={key}
                          className={`flex items-center gap-2 rounded-lg border px-2 py-1 text-xs font-semibold ${full ? "border-amber-200 bg-amber-50 text-amber-700" : checked ? "border-blue-200 bg-blue-50 text-blue-700" : "border-line text-slate-500"}`}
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
            <label className={schoolTw.label}>Mensagem de boas-vindas<textarea className={schoolTw.textarea} rows={3} value={linkForm.welcomeMessage} onChange={(event) => setLinkForm({ ...linkForm, welcomeMessage: event.target.value })} /></label>
            <button className={schoolTw.button} type="submit" disabled={busy}><Link2 size={16} aria-hidden="true" /> Criar link</button>
          </form>
        </details>

        <details className={schoolTw.card} data-testid="schedule-grid-form">
          <summary className="cursor-pointer text-sm font-bold text-slate-950">Grade de horários do professor</summary>
          <form className="grid gap-3" onSubmit={(event) => void run(event, "school-enrollments/schedule/slots", slotForm, "Horário adicionado à grade.")}>
            <label className={schoolTw.label}>Professor
              <select className={schoolTw.select} required value={slotForm.teacherId} onChange={(event) => setSlotForm({ ...slotForm, teacherId: event.target.value })}>
                <option value="">Selecione</option>
                {(data?.teachers || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className={schoolTw.label}>Matéria/curso (opcional)
              <select className={schoolTw.select} value={slotForm.courseId} onChange={(event) => setSlotForm({ ...slotForm, courseId: event.target.value })}>
                <option value="">Todos os cursos deste professor</option>
                {(data?.courses || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={schoolTw.label}>Dia da semana
                <select className={schoolTw.select} required value={slotForm.weekday} onChange={(event) => setSlotForm({ ...slotForm, weekday: event.target.value })}>
                  <option value="">Selecione</option>
                  {weekdays.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
                </select>
              </label>
              <label className={schoolTw.label}>Horário de início<input className={schoolTw.input} type="time" required value={slotForm.startTime} onChange={(event) => setSlotForm({ ...slotForm, startTime: event.target.value })} /></label>
              <label className={schoolTw.label}>Duração (minutos)<input className={schoolTw.input} type="number" min={30} max={240} required value={slotForm.durationMinutes} onChange={(event) => setSlotForm({ ...slotForm, durationMinutes: event.target.value })} /></label>
            </div>
            <label className={schoolTw.label}>Observação interna (opcional)<input className={schoolTw.input} maxLength={120} placeholder="Ex.: somente a partir de fevereiro" value={slotForm.note} onChange={(event) => setSlotForm({ ...slotForm, note: event.target.value })} /></label>
            <button className={schoolTw.button} type="submit" disabled={busy}>Adicionar horário à grade</button>
          </form>
          <p className={schoolTw.note}>A grade é a única fonte de disponibilidade. Assim que uma matrícula ocupa um horário, ele sai da lista do cliente e volta se a reserva for liberada.</p>
        </details>
      </div>

      <div className={schoolTw.section}>
        <div className={schoolTw.sectionHead}>
          <h3 className={schoolTw.sectionTitle}><CalendarDays size={18} aria-hidden="true" /> Grade e ocupação</h3>
          <p className={schoolTw.sectionHint}>Disponível é o horário ativo na grade e sem reserva ativa. Nada é afirmado sem essa conferência.</p>
        </div>
        {(data?.schedule.slots || []).length === 0 ? <p className={schoolTw.empty}>Nenhum horário na grade. Cadastre os dias e horários em “Grade de horários do professor”.</p> : (
          <div className={schoolTw.list}>
            {(data?.schedule.slots || []).map((slot) => {
              const full = slot.occupied > 0;
              return (
                <article key={slot.id} className={schoolTw.row} data-testid={`schedule-slot-${slot.id}`}>
                  <div className="grid min-w-0 gap-1">
                    <strong className="truncate text-sm font-bold text-slate-950">{weekdays[slot.weekday - 1]} · {slot.startTime.slice(0, 5)} · {slot.durationMinutes} min</strong>
                    <span className={schoolTw.note}>{slot.teacherName || "Professor"} · {courseName(slot.courseId)}{slot.note ? ` · ${slot.note}` : ""}</span>
                    <div className="flex flex-wrap gap-1.5">
                      <span className={schoolTw.chip}>{slot.active ? (full ? "Ocupado" : "Disponível") : "Inativo"}</span>
                      {slot.occupied > 0 ? <span className={schoolTw.chip}>{slot.occupiedBy.join(", ")}</span> : null}
                    </div>
                  </div>
                  <div className={schoolTw.actions}>
                    <button type="button" className={schoolTw.buttonSoft} onClick={() => void run(null, `school-enrollments/schedule/slots/${slot.id}/status`, { active: !slot.active }, slot.active ? "Horário inativado." : "Horário ativado.")}>{slot.active ? "Inativar" : "Ativar"}</button>
                    <button type="button" className={schoolTw.buttonSoft} onClick={() => { if (confirm("Remover este horário da grade?")) void run(null, `school-enrollments/schedule/slots/${slot.id}/delete`, {}, "Horário removido da grade."); }}><Trash2 size={15} aria-hidden="true" /> Remover</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {(data?.schedule.reservations || []).length > 0 ? (
          <div className="grid gap-2 border-t border-line pt-3">
            <p className={schoolTw.note}>Reservas ativas que bloqueiam horários. Libere apenas quando a matrícula realmente não seguir.</p>
            {(data?.schedule.reservations || []).map((reservation) => (
              <div key={reservation.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-50 px-3 py-2">
                <span className="text-xs font-semibold text-slate-700">{weekdays[reservation.weekday - 1]} · {reservation.startTime.slice(0, 5)} · {reservation.studentName}</span>
                <button type="button" className={schoolTw.buttonSoft} onClick={() => { if (confirm("Liberar este horário? Ele volta a aparecer como disponível.")) void run(null, `school-enrollments/schedule/reservations/${reservation.id}/release`, {}, "Horário liberado."); }}>Liberar horário</button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className={schoolTw.section}>
        <div className={schoolTw.sectionHead}>
          <h3 className={schoolTw.sectionTitle}><Link2 size={18} aria-hidden="true" /> Links gerados</h3>
          <p className={schoolTw.sectionHint}>O link já chega com curso e professor responsável — nunca com dados pessoais da aluna.</p>
        </div>
        {(data?.links || []).length === 0 ? <p className={schoolTw.empty}>Nenhum link criado.</p> : (
          <div className={schoolTw.list}>
            {data!.links.map((link) => (
              <article key={link.id} className={schoolTw.row} data-testid={`enrollment-link-${link.id}`}>
                <div className="grid min-w-0 gap-1">
                  <strong className="truncate text-sm font-bold text-slate-950">{link.ownerName} · {data?.courses.find((item) => item.id === link.courseId)?.name || "Curso aberto"}</strong>
                  <code className="block truncate text-xs text-slate-500">{link.url || `/m/${link.token}`}</code>
                  <span className={schoolTw.note}>
                    {link.weekday ? weekdays[link.weekday - 1] : "Dia a definir"}{link.startTime ? ` · ${link.startTime}` : ""} · {link.contractPeriod || "período a definir"}
                    {" · "}{link.availableCount}/{link.totalSlots} horários livres
                    {" · "}Criado em {dateLabel(link.createdAt)} · status {link.status}
                  </span>
                </div>
                <div className={schoolTw.actions}>
                  <button type="button" className={schoolTw.buttonSoft} onClick={() => void copy(link.url)}><ClipboardCopy size={15} aria-hidden="true" /> Copiar link Véxora</button>
                  <button type="button" className={schoolTw.buttonSoft} onClick={() => void copy(externalFormUrl(link.token))}><ClipboardCopy size={15} aria-hidden="true" /> Copiar link formulário externo</button>
                  <button type="button" className={schoolTw.buttonSoft} onClick={() => void run(null, `school-enrollments/links/${link.id}/rotate`, {}, "Link renovado.")}><RefreshCw size={15} aria-hidden="true" /> Renovar</button>
                  <button type="button" className={schoolTw.buttonSoft} onClick={() => void run(null, `school-enrollments/links/${link.id}/status`, { status: link.status === "ACTIVE" ? "PAUSED" : "ACTIVE" }, "Status atualizado.")}>{link.status === "ACTIVE" ? "Pausar" : "Ativar"}</button>
                  <button type="button" className={schoolTw.buttonSoft} onClick={() => { if (confirm("Excluir este link? As matrículas enviadas por ele também serão removidas.")) void run(null, `school-enrollments/links/${link.id}/delete`, {}, "Link excluído."); }}><Trash2 size={15} aria-hidden="true" /> Excluir</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <div className={schoolTw.section}>
        <div className={schoolTw.sectionHead}>
          <h3 className={schoolTw.sectionTitle}><ShieldCheck size={18} aria-hidden="true" /> Matrículas e entregas</h3>
          <p className={schoolTw.sectionHint}>Assinatura confirmada, documento gerado e envio confirmado são estados diferentes.</p>
        </div>
        {(data?.submissions || []).length === 0 ? <p className={schoolTw.empty}>Nenhuma matrícula enviada pelo link yet.</p> : (
          <div className={schoolTw.list}>
            {data!.submissions.map((submission) => {
              const signed = SIGNED_STATUSES.includes(submission.status);
              return (
              <article key={submission.id} className={schoolTw.row} data-testid={`enrollment-submission-${submission.id}`}>
                <div className="grid min-w-0 gap-1.5">
                  <strong className="truncate text-sm font-bold text-slate-950">{submission.studentName}</strong>
                  <span className={schoolTw.note}>{dateLabel(submission.createdAt)} · assinado {submission.signedAt ? dateLabel(submission.signedAt) : "ainda não"}</span>
                  <div className="flex flex-wrap gap-1.5">
                    <StateBadge state={submission.status} />
                    {submission.subscriptionId ? <span className={schoolTw.chip}><Wallet size={13} aria-hidden="true" /> Assinatura no Asaas</span> : null}
                  </div>
                  {submission.documents.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {submission.documents.map((document) => (
                        <a key={document.id} className={schoolTw.chip} href={`/api/backend/school-enrollments/documents/${document.id}/file`} data-testid={`enrollment-document-${document.id}`}>
                          <FileText size={13} aria-hidden="true" /> {document.kind === "CONTRACT" ? "Contrato" : "Ficha"} · baixar
                        </a>
                      ))}
                    </div>
                  ) : null}
                  {submission.deliveries.length ? (
                    <p className={schoolTw.note}>
                      {submission.deliveries.map((delivery) => `${delivery.recipientRole}: ${delivery.status}${delivery.error ? ` (${delivery.error})` : ""}`).join(" · ")}
                    </p>
                  ) : null}
                  {!signed ? (
                    <p className={schoolTw.note}><AlertTriangle size={13} aria-hidden="true" /> Contrato ainda não assinado. A assinatura no Asaas fica bloqueada até a confirmação.</p>
                  ) : null}
                </div>
                <div className={schoolTw.actions}>
                  <button type="button" className={schoolTw.buttonSoft} disabled={busy} onClick={() => void generateDocs(submission.id)} data-testid={`enrollment-generate-${submission.id}`}>
                    <FileText size={15} aria-hidden="true" /> {submission.documents.length ? "Atualizar documentos" : "Gerar contrato e ficha"}
                  </button>
                  {submission.documents.length ? (
                    <button type="button" className={schoolTw.buttonSoft} disabled={busy} onClick={() => void sendDocs(submission.id)} data-testid={`enrollment-send-${submission.id}`}>
                      <Send size={15} aria-hidden="true" /> Enviar ao cliente
                    </button>
                  ) : null}
                  {submission.signingUrl ? <a className={schoolTw.buttonSoft} href={submission.signingUrl} target="_blank" rel="noreferrer">Abrir assinatura</a> : null}
                  {signed && submission.enrollmentId && !submission.subscriptionId ? (
                    <button type="button" className={schoolTw.button} disabled={busy} onClick={() => void createSubscription(submission.enrollmentId!)} data-testid={`enrollment-subscription-${submission.id}`}>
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

      {!readiness?.documenso ? <p className={schoolTw.note}><AlertTriangle size={14} aria-hidden="true" /> Sem Documenso configurado, o formulário registra a submissão como PREPARED e não afirma que o contrato foi enviado.</p> : null}
      {!readiness?.whatsapp ? <p className={schoolTw.note}><AlertTriangle size={14} aria-hidden="true" /> Sem WhatsApp conectado, os documentos ficam gerados e as entregas PREPARED — nenhum envio é reivindicado.</p> : null}
      {readiness?.documenso && readiness?.whatsapp ? <p className={schoolTw.note}><CheckCircle2 size={14} aria-hidden="true" /> Integrações configuradas. Ainda assim, somente uma resposta confirmada do provedor marca envio como concluído.</p> : null}
    </section>
  );
}
