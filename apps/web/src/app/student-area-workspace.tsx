"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle, BookOpen, CalendarDays, CheckCircle2, ClipboardCheck,
  ExternalLink, FileText, GraduationCap, Lock, Play, Receipt, Wallet,
} from "lucide-react";
import { MetricTile, dateLabel, money, schoolTw } from "./school-ui";

/**
 * Área do aluno (X-ray): consome GET school/student/record e
 * GET school/student/materials. A identidade vem do login (e-mail vinculado
 * ao cadastro de aluno); nenhum :id é enviado pelo cliente.
 */

type SubjectProgress = {
  id: string; subjectId: string; status: string;
  note?: string | null; completedAt?: string | null; subjectName?: string | null;
};
type Enrollment = {
  id: string; status: string; createdAt?: string | null;
  className?: string | null; courseName?: string | null;
  dropoutAt?: string | null; dropoutReason?: string | null;
  subjectProgress: SubjectProgress[];
  subjectSummary: { pending: number; completed: number; total: number };
};
type TuitionCharge = {
  id: string; enrollmentId: string; periodKey: string; amountCents: number;
  dueDate: string; status: string; provider?: string | null;
  checkoutUrl?: string | null; paidAt?: string | null; paidMethod?: string | null;
};
type PaymentReceipt = {
  id: string; enrollmentId: string; amountCents: number; paidAt: string;
  periodKey: string; source: string; voidedAt?: string | null;
};
type ExamAttempt = {
  id: string; examId: string; score?: number | null;
  submittedAt?: string | null; pdfDeliveryStatus?: string | null; createdAt: string;
};
type StudentRecord = {
  student: { id: string; name: string; email?: string | null };
  entryDate?: string | null;
  enrollments: Enrollment[];
  attendance: {
    present: number; absences: number; percentage: number;
    history: Array<{ id: string; status: string; sessionDate?: string | null; courseName?: string | null }>;
  };
  subjectSummary: { pending: number; completed: number; total: number };
  grades: Array<{ id: string; title: string; score: number; maxScore: number; evaluationDate: string; courseName?: string | null }>;
  tuitionCharges: TuitionCharge[];
  receipts: PaymentReceipt[];
  examAttempts: ExamAttempt[];
};
type Material = {
  id: string; title: string; url: string; kind: string;
  embedUrl?: string | null; createdAt: string;
};
type StudentMaterials = {
  student: { id: string; name: string };
  online: { credits: number; unlockedSubjects: string[]; lockedSubjects: string[] } | null;
  materials: Material[];
};

const ENROLLMENT_LABEL: Record<string, string> = {
  ACTIVE: "Ativa", SUSPENDED: "Suspensa", DROPPED_OUT: "Evadido/desistente",
};
const ATTENDANCE_LABEL: Record<string, string> = {
  PRESENT: "Presente", ABSENT: "Falta", JUSTIFIED: "Falta justificada",
  MAKEUP: "Reposição", CANCELLED: "Cancelada",
};
const CHARGE_LABEL: Record<string, string> = {
  PENDING: "Em aberto", PAID: "Paga", CANCELLED: "Cancelada",
};
const RECEIPT_SOURCE_LABEL: Record<string, string> = {
  CASH: "Em espécie", INFINITEPAY: "InfinitePay", ASAAS: "Asaas", STRIPE: "Stripe",
};
const MATERIAL_KIND_LABEL: Record<string, string> = {
  YOUTUBE: "Vídeo (YouTube)", LINK: "Link", HTML: "Apostila/slides", FILE: "Arquivo",
};

async function api<T>(path: string): Promise<T> {
  const response = await fetch(`/api/backend/${path}`, { cache: "no-store" });
  const body = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok) throw new Error(body?.message || "Não foi possível carregar agora.");
  return body;
}

const periodLabel = (periodKey: string) => {
  const match = /^(\d{4})-(\d{2})$/.exec(periodKey);
  return match ? `${match[2]}/${match[1]}` : periodKey;
};

export function StudentAreaWorkspace() {
  const [record, setRecord] = useState<StudentRecord | null>(null);
  const [materials, setMaterials] = useState<StudentMaterials | null>(null);
  const [error, setError] = useState("");
  const [materialsError, setMaterialsError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const [recordResult, materialsResult] = await Promise.allSettled([
      api<StudentRecord>("school/student/record"),
      api<StudentMaterials>("school/student/materials"),
    ]);
    if (recordResult.status === "fulfilled") { setRecord(recordResult.value); setError(""); }
    else setError(recordResult.reason instanceof Error ? recordResult.reason.message : "Não foi possível carregar sua ficha.");
    if (materialsResult.status === "fulfilled") { setMaterials(materialsResult.value); setMaterialsError(""); }
    else setMaterialsError(materialsResult.reason instanceof Error ? materialsResult.reason.message : "Não foi possível carregar os materiais.");
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const openCharges = (record?.tuitionCharges ?? []).filter((charge) => charge.status === "PENDING");
  const openTotalCents = openCharges.reduce((sum, charge) => sum + charge.amountCents, 0);

  return (
    <section className={schoolTw.section} aria-label="Área do aluno">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-950 dark:text-white">
          <GraduationCap size={20} aria-hidden="true" /> Área do aluno
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {record
            ? `${record.student.name}${record.entryDate ? ` · aluno desde ${dateLabel(record.entryDate)}` : ""}. Sua ficha completa: matrículas, presença, matérias, notas, mensalidades, recibos, provas e materiais.`
            : "Sua ficha completa: matrículas, presença, matérias, notas, mensalidades, recibos, provas e materiais."}
        </p>
      </header>

      {loading && !record ? <p className={schoolTw.empty} role="status">Carregando sua ficha…</p> : null}
      {error ? <p className={schoolTw.empty} role="alert">{error}</p> : null}

      {record ? (
        <>
          <div className={schoolTw.metricGrid}>
            <MetricTile icon={<ClipboardCheck size={20} />} label="Presença" value={`${record.attendance.percentage}%`} hint={`${record.attendance.present} presença(s)`} testId="student-area-presence" tone="green" />
            <MetricTile icon={<AlertTriangle size={20} />} label="Faltas" value={record.attendance.absences} hint="Inclui faltas justificadas" testId="student-area-absences" tone="red" />
            <MetricTile icon={<BookOpen size={20} />} label="Matérias cumpridas" value={record.subjectSummary.completed} hint={`${record.subjectSummary.pending} pendente(s)`} testId="student-area-subjects" tone="blue" />
            <MetricTile icon={<Wallet size={20} />} label="Mensalidades em aberto" value={openCharges.length} hint={openCharges.length ? money(openTotalCents) : "Nada em aberto"} testId="student-area-open-charges" tone="orange" />
          </div>

          <div className={schoolTw.section}>
            <div className={schoolTw.sectionHead}>
              <h2 className={schoolTw.sectionTitle}><GraduationCap size={18} aria-hidden="true" /> Matrículas e matérias</h2>
            </div>
            {record.enrollments.length ? record.enrollments.map((enrollment) => (
              <article key={enrollment.id} className={schoolTw.card}>
                <div className={schoolTw.sectionHead}>
                  <div>
                    <h3 className={schoolTw.sectionTitle}>{enrollment.courseName || enrollment.className || "Matrícula"}</h3>
                    <p className={schoolTw.sectionHint}>
                      {ENROLLMENT_LABEL[enrollment.status] || enrollment.status}
                      {enrollment.className && enrollment.courseName ? ` · ${enrollment.className}` : ""}
                      {enrollment.createdAt ? ` · desde ${dateLabel(enrollment.createdAt)}` : ""}
                      {enrollment.dropoutAt ? ` · evasão em ${dateLabel(enrollment.dropoutAt)}` : ""}
                    </p>
                  </div>
                  <span className={schoolTw.badge}>
                    {enrollment.subjectSummary.completed}/{enrollment.subjectSummary.total} matéria(s)
                  </span>
                </div>
                {enrollment.subjectProgress.length ? (
                  <div className={schoolTw.list}>
                    {enrollment.subjectProgress.map((progress) => (
                      <div key={progress.id} className={schoolTw.row}>
                        <span>{progress.subjectName || "Matéria"}</span>
                        <strong>
                          {progress.status === "COMPLETED"
                            ? `Cumprida${progress.completedAt ? ` em ${dateLabel(progress.completedAt)}` : ""}`
                            : progress.status === "PENDING" ? "Pendente — falta cumprir/repor" : progress.status}
                        </strong>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={schoolTw.empty}>Nenhuma matéria registrada nesta matrícula ainda.</p>
                )}
              </article>
            )) : <p className={schoolTw.empty}>Você ainda não tem matrícula registrada.</p>}
          </div>

          <div className={schoolTw.grid}>
            <article className={schoolTw.card}>
              <h2 className={schoolTw.sectionTitle}><CalendarDays size={18} aria-hidden="true" /> Presença e faltas</h2>
              {record.attendance.history.length ? (
                <div className={schoolTw.list}>
                  {record.attendance.history.slice(0, 30).map((item) => (
                    <div key={item.id} className={schoolTw.row}>
                      <span>{dateLabel(item.sessionDate)} · {item.courseName || "Aula"}</span>
                      <strong>{ATTENDANCE_LABEL[item.status] || item.status}</strong>
                    </div>
                  ))}
                </div>
              ) : <p className={schoolTw.empty}>Nenhuma presença registrada.</p>}
            </article>

            <article className={schoolTw.card}>
              <h2 className={schoolTw.sectionTitle}><CheckCircle2 size={18} aria-hidden="true" /> Notas</h2>
              {record.grades.length ? (
                <div className={schoolTw.list}>
                  {record.grades.slice(0, 30).map((grade) => (
                    <div key={grade.id} className={schoolTw.row}>
                      <span>{dateLabel(grade.evaluationDate)} · {grade.courseName || grade.title}</span>
                      <strong>{grade.score}/{grade.maxScore}</strong>
                    </div>
                  ))}
                </div>
              ) : <p className={schoolTw.empty}>Nenhuma nota registrada.</p>}
            </article>

            <article className={schoolTw.card}>
              <h2 className={schoolTw.sectionTitle}><ClipboardCheck size={18} aria-hidden="true" /> Provas</h2>
              {record.examAttempts.length ? (
                <div className={schoolTw.list}>
                  {record.examAttempts.slice(0, 30).map((attempt) => (
                    <div key={attempt.id} className={schoolTw.row}>
                      <span>
                        {attempt.submittedAt ? `Entregue em ${dateLabel(attempt.submittedAt)}` : "Não entregue"}
                        {attempt.pdfDeliveryStatus === "SENT" ? " · PDF enviado no WhatsApp" : ""}
                      </span>
                      <strong>{attempt.score === null || attempt.score === undefined ? "—" : `Nota ${attempt.score}`}</strong>
                    </div>
                  ))}
                </div>
              ) : <p className={schoolTw.empty}>Nenhuma prova registrada. As provas liberadas ficam em “Prova da matéria”.</p>}
            </article>
          </div>

          <div className={schoolTw.grid}>
            <article className={schoolTw.card}>
              <h2 className={schoolTw.sectionTitle}><Wallet size={18} aria-hidden="true" /> Mensalidades</h2>
              {record.tuitionCharges.length ? (
                <div className={schoolTw.list}>
                  {record.tuitionCharges.slice(0, 24).map((charge) => (
                    <div key={charge.id} className={schoolTw.row}>
                      <span>
                        {periodLabel(charge.periodKey)} · vence {dateLabel(charge.dueDate)} · {money(charge.amountCents)}
                        {charge.status === "PAID" && charge.paidAt ? ` · paga em ${dateLabel(charge.paidAt)}` : ""}
                      </span>
                      {charge.status === "PENDING" && charge.checkoutUrl ? (
                        <a className={schoolTw.buttonGhost} href={charge.checkoutUrl} target="_blank" rel="noreferrer">
                          Pagar <ExternalLink size={14} aria-hidden="true" />
                        </a>
                      ) : (
                        <strong>{CHARGE_LABEL[charge.status] || charge.status}</strong>
                      )}
                    </div>
                  ))}
                </div>
              ) : <p className={schoolTw.empty}>Nenhuma mensalidade gerada ainda.</p>}
            </article>

            <article className={schoolTw.card}>
              <h2 className={schoolTw.sectionTitle}><Receipt size={18} aria-hidden="true" /> Recibos</h2>
              {record.receipts.length ? (
                <div className={schoolTw.list}>
                  {record.receipts.slice(0, 24).map((receipt) => (
                    <div key={receipt.id} className={schoolTw.row}>
                      <span>
                        {periodLabel(receipt.periodKey)} · {dateLabel(receipt.paidAt)} · {RECEIPT_SOURCE_LABEL[receipt.source] || receipt.source}
                        {receipt.voidedAt ? " · estornado" : ""}
                      </span>
                      <strong>{money(receipt.amountCents)}</strong>
                    </div>
                  ))}
                </div>
              ) : <p className={schoolTw.empty}>Nenhum recibo registrado.</p>}
            </article>
          </div>
        </>
      ) : null}

      <div className={schoolTw.section}>
        <div className={schoolTw.sectionHead}>
          <h2 className={schoolTw.sectionTitle}><BookOpen size={18} aria-hidden="true" /> Materiais e aulas</h2>
        </div>
        {materialsError ? <p className={schoolTw.empty} role="alert">{materialsError}</p> : null}
        {materials?.online ? (
          <p className={schoolTw.note}>
            Modalidade online: {materials.online.credits} mensalidade(s) paga(s) liberam{" "}
            {materials.online.unlockedSubjects.length} matéria(s)
            {materials.online.unlockedSubjects.length ? ` (${materials.online.unlockedSubjects.join(", ")})` : ""}.
            {materials.online.lockedSubjects.length
              ? ` Ainda bloqueadas: ${materials.online.lockedSubjects.join(", ")}.`
              : " Todas as matérias estão liberadas."}
          </p>
        ) : null}
        {materials && materials.materials.length ? (
          <div className={schoolTw.grid}>
            {materials.materials.map((material) => (
              <article key={material.id} className={schoolTw.card}>
                <h3 className={schoolTw.sectionTitle}>
                  {material.kind === "YOUTUBE"
                    ? <Play size={18} aria-hidden="true" />
                    : <FileText size={18} aria-hidden="true" />}
                  {material.title}
                </h3>
                <p className={schoolTw.sectionHint}>{MATERIAL_KIND_LABEL[material.kind] || material.kind}</p>
                {material.kind === "YOUTUBE" && material.embedUrl ? (
                  <iframe
                    className="aspect-video w-full rounded-xl border border-gray-200 dark:border-slate-700"
                    src={material.embedUrl}
                    title={material.title}
                    loading="lazy"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : null}
                <a className={schoolTw.buttonGhost} href={material.url} target="_blank" rel="noreferrer">
                  Abrir material <ExternalLink size={14} aria-hidden="true" />
                </a>
              </article>
            ))}
          </div>
        ) : materials && !materialsError ? (
          <p className={schoolTw.empty}>
            <Lock size={16} aria-hidden="true" /> Nenhum material liberado para as suas matrículas no momento.
          </p>
        ) : null}
      </div>
    </section>
  );
}
