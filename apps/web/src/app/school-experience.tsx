"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  GraduationCap,
  LayoutDashboard,
  Link2,
  MessageSquare,
  Music2,
  Palette,
  RefreshCw,
  Search,
  Send,
  UsersRound,
  Wallet,
} from "lucide-react";
import { SchoolEnrollmentsWorkspace } from "./school-enrollments-workspace";
import { SchoolStudentRecord } from "./school-student-record";
import { SchoolHomeWorkspace } from "./school-home-workspace";
import { SchoolCohortWorkspace } from "./school-cohort-workspace";
import { FaeterHome } from "./school-faeter-home";
import {
  ActionTile,
  BarChart,
  MetricTile,
  QuickAction,
  SchoolSheet,
  dateLabel,
  money,
  schoolTwFor, segmentClassName,
  type Course,
} from "./school-ui";

export type SchoolTab = "home" | "lesson" | "history" | "students" | "finance" | "enrollments";
type Sheet = "course" | "payment" | null;

type Person = { id: string; kind: "STUDENT" | "TEACHER"; name: string; active: boolean; email?: string | null; phone?: string | null };
type ClassRow = { id: string; courseId: string; teacherId: string; name: string; weekday: number; startTime: string; durationMinutes: number; active: boolean; modality?: string | null; startDate?: string | null };
type Enrollment = { id: string; classId: string; studentId: string; contractedSessions: number; purchasedSessions: number; status: string; dropoutAt?: string | null; dropoutReason?: string | null };
type SessionRow = {
  id: string; classId: string; sessionDate: string; status: string; summaryHtml?: string | null;
  subjectId?: string | null; lessonNumber?: number | null; title?: string | null;
  teacherId?: string | null; substituteTeacherId?: string | null; attendancePhase?: string | null;
};
type Attendance = { id: string; sessionId: string; personId: string; personKind: string; status: string; note: string | null };
type LessonPlan = { id: string; classId: string; title: string; contentHtml?: string | null; version: number; createdAt: string | null };
type TuitionCharge = {
  id: string; periodKey: string; amountCents: number; dueDate: string; status: string;
  checkoutUrl?: string | null; paidMethod?: string | null; deliveryStatus?: string | null;
  deliveryError?: string | null; duplicatePaymentAt?: string | null;
};
type Balance = {
  enrollmentId: string; classId: string; studentId: string;
  contracted: number; consumed: number; balance: number; pendingMakeups: number;
  paidCents?: number; contractTotalCents?: number | null; overdueInstallments?: number;
  asaasSubscriptionId?: string | null; asaasSyncStatus?: string;
  tuition: { status: string; amountCents: number | null; nextDueDate: string | null };
  tuitionCharges?: TuitionCharge[];
};
type Snapshot = {
  courses: Course[]; defaultCourses?: Course[]; people: Person[]; classes: ClassRow[]; enrollments: Enrollment[];
  sessions: SessionRow[]; attendances: Attendance[]; lessonPlans: LessonPlan[]; balances: Balance[];
  subjectProgress?: Array<{ id: string; enrollmentId: string; subjectId: string; status: string }>;
  grades?: Array<{ id: string }>;
  paymentProvider?: string; warnings?: string[];
};
type SeedResult = { created: number; total: number };
type FinanceGroup = { label: string; amountCents: number; count: number };
type FinanceItem = { chargeId: string | null; enrollmentId: string; studentName: string; courseName: string; cohortName: string; modality: string; amountCents: number; dueDate: string; daysOverdue?: number; checkoutUrl?: string | null; deliveryStatus?: string | null };
type SchoolFinanceDashboard = {
  caveat?: string;
  school?: {
    caveat: string;
    summary: { receivedThisMonthCents: number; receivableCents: number; overdueCents: number; forecast30Cents: number; billedCents: number; paidCents: number; openCents: number; overdueCount: number; overdueStudentCount: number; conversionRate: number | null; amountConversionRate: number | null };
    links: { generated: number; paid: number; pending: number; sent: number; failed: number; notGenerated: number; duplicatePayments: number };
    monthly: Array<{ month: string; billedCents: number; paidCents: number; openCents: number; overdueCents: number }>;
    byCourse: FinanceGroup[]; byCohort: FinanceGroup[]; byModality: FinanceGroup[]; byMethod: FinanceGroup[];
    overdueStudents: FinanceItem[]; upcoming: FinanceItem[];
  };
};

const STATUS_LABEL: Record<string, string> = {
  PRESENT: "Presente",
  ABSENT: "Falta",
  JUSTIFIED: "Justificada",
  MAKEUP: "Reposição",
  CANCELLED: "Cancelada",
};
const ATTENDANCE_STATES = ["PRESENT", "ABSENT", "JUSTIFIED", "MAKEUP", "CANCELLED"] as const;

const today = () => {
  const value = new Date();
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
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

const nameOf = (people: Person[], id?: string | null) => people.find((person) => person.id === id)?.name || "—";
const shortName = (value: string) => value.trim().split(/\s+/)[0] || value;

export function SchoolExperience({
  userName = "",
  schoolName = "",
  segmentId = "",
  tab,
  onTabChange,
  canConfigureAppearance = false,
  canOpenInbox = false,
  onOpenAppearance,
  onOpenInbox,
  onOpenTeam,
  onNavigate,
}: {
  userName?: string;
  schoolName?: string;
  /** Segmento da empresa: "school" é a escola acadêmica; "music-school", aulas particulares. */
  segmentId?: string;
  tab: SchoolTab;
  onTabChange: (tab: SchoolTab) => void;
  canConfigureAppearance?: boolean;
  canOpenInbox?: boolean;
  onOpenAppearance?: (anchor: { right: number; bottom: number }) => void;
  onOpenInbox?: () => void;
  onOpenTeam?: () => void;
  onNavigate?: (target: string) => void;
}) {

  const academic = segmentId === "school";
  const tw = schoolTwFor(segmentId);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [financeDashboard, setFinanceDashboard] = useState<SchoolFinanceDashboard | null>(null);
  const [financeMonths, setFinanceMonths] = useState(6);
  const [financeLoading, setFinanceLoading] = useState(false);

  const [sheet, setSheet] = useState<Sheet>(null);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [payment, setPayment] = useState({ enrollmentId: "", chargeId: "", amountCents: "", amountReais: "", paidAt: today(), source: "CASH", externalReference: "", notes: "" });
  const [form, setForm] = useState({
    studentId: "", teacherId: "", courseId: "", sessionId: "new",
    sessionDate: today(), title: "", content: "", studentStatus: "PRESENT" as typeof ATTENDANCE_STATES[number],
    teacherStatus: "PRESENT" as typeof ATTENDANCE_STATES[number], note: "",
  });

  const load = useCallback(async (seedDefaults = true) => {
    try {
      const data = await api<Snapshot>("school/snapshot");
      const existing = new Set((data.courses || []).map((course) => course.name));
      const defaults = data.defaultCourses || [];
      if (seedDefaults && defaults.some((course) => !existing.has(course.name))) {
        const seeded = await api<SeedResult>("school/seed-default-courses", { method: "POST" });
        setNotice(`${seeded.created} cursos padrão adicionados ao catálogo desta empresa.`);
        await load(false);
        return;
      }
      setSnapshot(data);
      setForm((current) => {
        if (current.teacherId) return current;
        const rows = data.people || [];
        const teachers = rows.filter((person) => person.kind === "TEACHER" && person.active !== false);
        const preferred = teachers.find((person) => person.name.toLowerCase() === userName.trim().toLowerCase()) || teachers[0];
        return { ...current, teacherId: preferred?.id || "" };
      });
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar os dados da escola.");
    } finally {
      setSnapshotLoading(false);
    }
  }, [userName]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (tab !== "finance" || !academic || snapshot?.paymentProvider !== "INFINITEPAY") return;
    let live = true;
    setFinanceLoading(true);
    api<SchoolFinanceDashboard>(`finance/INFINITEPAY/dashboard?months=${financeMonths}`)
      .then((data) => { if (live) setFinanceDashboard(data); })
      .catch((loadError) => { if (live) setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar o dashboard InfinitePay."); })
      .finally(() => { if (live) setFinanceLoading(false); });
    return () => { live = false; };
  }, [tab, academic, snapshot?.paymentProvider, financeMonths, notice]);

  const people = snapshot?.people || [];
  const courses = snapshot?.courses || [];
  const classes = snapshot?.classes || [];
  const sessions = snapshot?.sessions || [];
  const attendances = snapshot?.attendances || [];
  const enrollments = snapshot?.enrollments || [];
  const balances = snapshot?.balances || [];
  const isInfinitePay = snapshot?.paymentProvider === "INFINITEPAY";
  const lessonPlans = snapshot?.lessonPlans || [];
  const students = people.filter((person) => person.kind === "STUDENT" && person.active !== false);
  const teachers = people.filter((person) => person.kind === "TEACHER" && person.active !== false);
  const courseOf = (id?: string | null) => courses.find((course) => course.id === id) || null;

  /** O servidor cria o vínculo individual aluno/curso/professor. Aqui só localizamos o registro para exibição. */
  const individualClassFor = (studentId: string, courseId: string, teacherId: string) => {
    const student = people.find((person) => person.id === studentId);
    const course = courseOf(courseId);
    if (!student || !course) return null;
    const name = `${student.name} · ${course.name}`;
    return classes.find((item) => item.courseId === courseId && item.teacherId === teacherId && item.name === name)
      || classes.find((item) => item.courseId === courseId && item.teacherId === teacherId)
      || null;
  };
  const classLabel = (classId?: string | null) => {
    const row = classes.find((item) => item.id === classId);
    if (!row) return "—";
    const studentId = enrollments.find((item) => item.classId === row.id)?.studentId;
    return `${nameOf(people, studentId)} · ${courseOf(row.courseId)?.name || "Curso"}`;
  };
  const selectedClass = individualClassFor(form.studentId, form.courseId, form.teacherId);
  const classSessions = sessions.filter((item) => item.classId === selectedClass?.id);
  const selectedEnrollment = enrollments.find((item) => item.classId === selectedClass?.id && item.studentId === form.studentId) || null;
  const selectedBalance = balances.find((item) => item.enrollmentId === selectedEnrollment?.id) || null;

  const remaining = balances.reduce((sum, item) => sum + Math.max(0, Number(item.balance || 0)), 0);
  const absences = attendances.filter((item) => item.personKind === "STUDENT" && ["ABSENT", "JUSTIFIED"].includes(item.status)).length;
  const heldLessons = sessions.filter((item) => item.status === "HELD").length;
  const overdue = balances.filter((item) => Number(item.overdueInstallments || 0) > 0).length;
  const paidCents = balances.reduce((sum, item) => sum + Number(item.paidCents || 0), 0);
  const contractCents = balances.reduce((sum, item) => sum + Number(item.contractTotalCents || 0), 0);
  const presenceCount = attendances.filter((item) => item.personKind === "STUDENT" && item.status === "PRESENT").length;
  const makeupCount = attendances.filter((item) => item.status === "MAKEUP").length;

  const classChart = classes.slice(0, 6).map((item) => ({
    caption: shortName(classLabel(item.id)),
    value: sessions.filter((session) => session.classId === item.id && session.status === "HELD").length,
  }));
  const financeChart = students.slice(0, 6).map((student) => ({
    caption: shortName(student.name),
    value: Math.round(balances
      .filter((item) => item.studentId === student.id)
      .reduce((sum, item) => sum + Number(item.paidCents || 0), 0) / 100),
  }));

  const submitLesson = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    setError("");
    try {
      let sessionId = form.sessionId;
      if (!sessionId || sessionId === "new") {
        const created = await api<{ id: string }>("school/records", {
          method: "POST",
          body: JSON.stringify({
            kind: "SESSION", studentId: form.studentId, courseId: form.courseId, teacherId: form.teacherId,
            sessionDate: form.sessionDate, status: "HELD",
          }),
        });
        sessionId = created.id;
      }
      await api("school/records", {
        method: "POST",
        body: JSON.stringify({
          kind: "LESSON_PLAN", studentId: form.studentId, courseId: form.courseId, teacherId: form.teacherId, title: form.title,
          objectiveHtml: "", contentHtml: form.content, activitiesHtml: "", observationsHtml: "", materials: [],
        }),
      });
      await api("school/attendances", {
        method: "POST",
        body: JSON.stringify({
          paired: true, sessionId, studentId: form.studentId, courseId: form.courseId, teacherId: form.teacherId,
          studentStatus: form.studentStatus, teacherStatus: form.teacherStatus, note: form.note,
        }),
      });
      setNotice("Aula registrada: título, conteúdo e presença de aluno e professor salvos.");
      setForm((current) => ({ ...current, sessionId, title: "", content: "", note: "" }));
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Não foi possível salvar a aula.");
    } finally {
      setBusy(false);
    }
  };

  const submitPayment = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (isInfinitePay) {
        const amountCents = Math.round(Number(String(payment.amountReais).replace(",", ".")) * 100);
        if (!amountCents || amountCents < 1) throw new Error("Confirme o valor recebido em espécie.");
        await api("school/tuition-charges/cash-payment", {
          method: "POST",
          body: JSON.stringify({
            chargeId: payment.chargeId || undefined, enrollmentId: payment.enrollmentId,
            amountCents, paidAt: payment.paidAt, notes: payment.notes || undefined,
          }),
        });
        setNotice("Recebido em espécie e marcado como pago. Lembretes desta mensalidade foram suspensos.");
      } else {
        await api("school/records", {
          method: "POST",
          body: JSON.stringify({
            kind: "PAYMENT_RECEIPT", enrollmentId: payment.enrollmentId,
            amountCents: Number(payment.amountCents), paidAt: payment.paidAt,
            source: payment.source, externalReference: payment.externalReference,
          }),
        });
        setNotice("Recebimento registrado. Nenhuma cobrança automática foi enviada.");
      }
      setSheet(null);
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Não foi possível registrar o recebimento.");
    } finally {
      setBusy(false);
    }
  };

  const markOverdue = async (enrollmentId: string) => {
    setBusy(true);
    setError("");
    try {
      await api("school/records", {
        method: "POST", body: JSON.stringify({ kind: "MARK_OVERDUE", enrollmentId }),
      });
      setNotice("Atraso marcado. Nenhuma mensagem foi enviada.");
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Não foi possível marcar o atraso.");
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
      const result = await api<{ environment: string; subscription: { nextDueDate: string } }>(
        `integrations/asaas/enrollments/${enrollmentId}/subscription`,
        { method: "POST", body: "{}" },
      );
      setNotice(`Assinatura criada no Asaas. Primeiro vencimento ${dateLabel(result.subscription.nextDueDate)}. Ambiente: ${result.environment === "SANDBOX" ? "Sandbox (teste)" : "Produção"}. Nenhuma cobrança foi paga com esta ação.`);
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Não foi possível criar a assinatura no Asaas.");
    } finally {
      setBusy(false);
    }
  };

  const openPayment = (enrollmentId = "") => {
    const balance = balances.find((item) => item.enrollmentId === enrollmentId);
    const openCharge = (balance?.tuitionCharges || []).find((charge) => charge.status === "PENDING");
    const amountCents = openCharge?.amountCents ?? balance?.tuition.amountCents ?? null;
    setPayment({
      enrollmentId, chargeId: openCharge?.id || "",
      amountCents: amountCents ? String(amountCents) : "",
      amountReais: amountCents ? (amountCents / 100).toFixed(2).replace(".", ",") : "",
      paidAt: today(), source: "CASH", externalReference: "", notes: "",
    });
    setSheet("payment");
  };

  const generateTuitionCharge = async (enrollmentId: string) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ sent: boolean; message: string }>(
        `school/enrollments/${enrollmentId}/tuition-charge`, { method: "POST", body: "{}" },
      );
      setNotice(result.message);
      await load();
    } catch (chargeError) {
      setError(chargeError instanceof Error ? chargeError.message : "Não foi possível gerar a mensalidade InfinitePay.");
    } finally { setBusy(false); }
  };

  const remindTuitionCharge = async (chargeId: string) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ sent: boolean; message: string }>(`school/tuition-charges/${chargeId}/remind`, { method: "POST", body: "{}" });
      setNotice(result.message);
      await load(false);
    } catch (remindError) {
      setError(remindError instanceof Error ? remindError.message : "Não foi possível lembrar esta mensalidade.");
    } finally { setBusy(false); }
  };

  const reverseCashPayment = async (chargeId: string) => {
    if (!confirm("Estornar a baixa em espécie? A mensalidade volta a ficar em aberto e o registro fica auditado.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`school/tuition-charges/${chargeId}/reverse-cash-payment`, { method: "POST", body: "{}" });
      setNotice("Baixa em espécie estornada. Mensalidade em aberto novamente.");
      await load();
    } catch (reverseError) {
      setError(reverseError instanceof Error ? reverseError.message : "Não foi possível estornar a baixa.");
    } finally { setBusy(false); }
  };

  const financeSchool = financeDashboard?.school;
  const financeMaxMonthly = Math.max(1, ...(financeSchool?.monthly || []).flatMap((row) => [row.billedCents, row.paidCents, row.openCents, row.overdueCents]));
  const financeGroupMax = (rows: FinanceGroup[] = []) => Math.max(1, ...rows.map((row) => row.amountCents));
  const modalityLabel = (value: string) => ({ PRESENCIAL: "Presencial", ONLINE: "Online", EJA: "EJA", CURSO_SOLTO: "Cursos teológicos", INDIVIDUAL: "Individual" } as Record<string, string>)[value] || value;

  // Escola acadêmica (acadêmica): poucos destinos claros — turmas/chamada,
  // alunos e mensalidades. Aula/Aulas/Matrículas separados só existem na
  // escola de aulas particulares (música).
  const navigation: Array<{ id: SchoolTab; label: string; icon: typeof LayoutDashboard; tone: string; cardTone: string }> = academic
    ? [
        { id: "home", label: "Início", icon: LayoutDashboard, tone: "bg-blue-200 text-blue-700", cardTone: "border-blue-300 bg-blue-100 hover:border-blue-500" },
        { id: "lesson", label: "Turmas", icon: BookOpen, tone: "bg-emerald-200 text-emerald-700", cardTone: "border-emerald-300 bg-emerald-100 hover:border-emerald-500" },
        { id: "students", label: "Alunos", icon: UsersRound, tone: "bg-rose-200 text-rose-700", cardTone: "border-rose-300 bg-rose-100 hover:border-rose-500" },
        { id: "finance", label: "Mensalidades", icon: Wallet, tone: "bg-violet-200 text-violet-700", cardTone: "border-violet-300 bg-violet-100 hover:border-violet-500" },
      ]
    : [
        { id: "home", label: "Início", icon: LayoutDashboard, tone: "bg-neutral-900 text-white", cardTone: "border-neutral-900 bg-white hover:border-neutral-600" },
        { id: "lesson", label: "Aula", icon: BookOpen, tone: "bg-neutral-900 text-white", cardTone: "border-neutral-900 bg-white hover:border-neutral-600" },
        { id: "history", label: "Aulas", icon: CalendarDays, tone: "bg-neutral-900 text-white", cardTone: "border-neutral-900 bg-white hover:border-neutral-600" },
        { id: "students", label: "Alunos", icon: UsersRound, tone: "bg-neutral-900 text-white", cardTone: "border-neutral-900 bg-white hover:border-neutral-600" },
        { id: "finance", label: "Financeiro", icon: Wallet, tone: "bg-neutral-900 text-white", cardTone: "border-neutral-900 bg-white hover:border-neutral-600" },
        { id: "enrollments", label: "Matrículas", icon: Link2, tone: "bg-neutral-900 text-white", cardTone: "border-neutral-900 bg-white hover:border-neutral-600" },
      ];

  // Mesmo formato de cards/ícones Lucide do branding original Véxora nas
  // duas escolas; a acadêmica só tem menos destinos.
  const navTiles = (
    <nav className={academic ? "hidden grid-cols-4 gap-3 lg:grid" : tw.navTiles} aria-label="Navegação principal">
      {navigation.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            className={`${tab === item.id ? tw.navTileActive : tw.navTile} ${item.cardTone}`}
            onClick={() => { onTabChange(item.id); setSheet(null); }}
            aria-current={tab === item.id ? "page" : undefined}
            data-testid={`school-nav-tile-${item.id}`}
          >
            <span className={tw.navTileIcon + " " + item.tone} aria-hidden="true"><Icon size={28} strokeWidth={2.2} /></span>
            <span className={tw.navTileLabel}>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <section className={tw.shell} aria-label="Sistema escolar móvel">
      {error ? <p role="alert" className={segmentClassName(segmentId, "rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600")}>{error}</p> : null}
      {notice ? <p role="status" className={segmentClassName(segmentId, "rounded-xl border border-emerald-100 bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-600")}>{notice}</p> : null}
      {(snapshot?.warnings || []).map((warning) => (
        <p key={warning} role="status" className={segmentClassName(segmentId, "rounded-xl border border-orange-100 bg-orange-100 px-4 py-3 text-sm font-semibold text-orange-700")}>{warning}</p>
      ))}

      {tab === "home" && !snapshot && snapshotLoading ? (
        <div className="grid gap-3" aria-busy="true" aria-label="Carregando a escola">
          <p role="status" className={tw.note}>Carregando as prioridades da escola…</p>
          <span className="h-24 animate-pulse rounded-xl bg-zinc-200 dark:bg-slate-800" aria-hidden="true" />
          <span className="h-24 animate-pulse rounded-xl bg-zinc-200 dark:bg-slate-800" aria-hidden="true" />
        </div>
      ) : tab === "home" && !snapshot && error ? (
        <div className={tw.section}>
          <h2 className={tw.sectionTitle}>Não foi possível carregar a escola</h2>
          <p className={tw.note}>Nenhum dado foi alterado. Tente de novo; se continuar, verifique a conexão.</p>
          <button type="button" className={tw.button} onClick={() => { setSnapshotLoading(true); void load(); }}>Tentar de novo</button>
        </div>
      ) : tab === "home" ? (
        <>
          {academic ? null : (
          <div className={tw.hero}>
            <div>
              <p className={segmentClassName(segmentId, "text-xs font-extrabold uppercase tracking-widest text-orange-600")}>{schoolName || "Sua escola"}</p>
              <h2 className={tw.heroTitle}>Olá, {shortName(userName || "professor")}.</h2>
              <p className={tw.heroCopy}>Aulas, presença e mensalidades</p>
            </div>
            <div className="flex items-center gap-2">
              {canConfigureAppearance && onOpenAppearance ? (
                <button
                  type="button"
                  data-testid="quick-brand-button"
                  className={tw.iconButton}
                  aria-label="Aparência"
                  title="Aparência"
                  onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); onOpenAppearance({ right: rect.right, bottom: rect.bottom }); }}
                >
                  <Palette size={18} aria-hidden="true" />
                </button>
              ) : null}
              {canOpenInbox && onOpenInbox ? (
                <button type="button" className={tw.iconButton} aria-label="Abrir atendimento" title="Abrir atendimento" onClick={onOpenInbox}>
                  <MessageSquare size={18} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>
          )}

          {academic ? (
            <>
            <FaeterHome
              data={snapshot}
              onOpenCohorts={() => onTabChange("lesson")}
              onOpenStudents={() => onTabChange("students")}
              onOpenFinance={() => onTabChange("finance")}
            />
            {navTiles}
            </>
          ) : (
            <>
          {navTiles}
          <SchoolHomeWorkspace onOpenTeam={onOpenTeam} segmentId={segmentId} />

          <div className={tw.metricGrid}>
            <MetricTile segmentId={segmentId} icon={<ClipboardCheck size={20} />} label="Aulas restantes" value={remaining} hint="Saldo somado dos contratos" testId="metric-remaining" tone={academic ? "orange" : "mono"} />
            <MetricTile segmentId={segmentId} icon={<AlertTriangle size={20} />} label="Faltas" value={absences} hint="Ausências e justificadas" testId="metric-absences" tone={academic ? "red" : "mono"} />
            <MetricTile segmentId={segmentId} icon={<GraduationCap size={20} />} label="Aulas ministradas" value={heldLessons} hint="Sessões realizadas" testId="metric-held" tone={academic ? "green" : "mono"} />
            <MetricTile segmentId={segmentId} icon={<Wallet size={20} />} label="Mensalidades em atraso" value={overdue} hint="Matrículas com parcelas vencidas" testId="metric-overdue" tone={academic ? "blue" : "mono"} />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <BarChart segmentId={segmentId} title="Aulas realizadas por aluno" values={classChart.map((item) => item.value)} captions={classChart.map((item) => item.caption)} testId="school-chart-classes" />
            <BarChart segmentId={segmentId} title="Presença e reposição" values={[presenceCount, absences, makeupCount]} captions={["Presentes", "Faltas", "Reposições"]} testId="school-chart-attendance" />
          </div>

          <div className={tw.section}>
            <div className="flex flex-wrap gap-2">
              <QuickAction segmentId={segmentId} icon={<ClipboardCheck size={20} />} label="Cadastros" hint={academic ? "Alunos, professores e cursos da instituição" : "Alunos e cursos em janelas próprias"} onClick={() => onNavigate?.("Cadastros")} testId="school-quick-registry" />
              <QuickAction segmentId={segmentId} icon={<BookOpen size={20} />} label={academic ? "Turmas e chamada" : "Nova aula"} hint={academic ? "Aula da turma, matéria numerada e presença coletiva" : "Aluno, curso, conteúdo e presença"} onClick={() => onTabChange("lesson")} testId="school-quick-lesson" />
              <QuickAction segmentId={segmentId} icon={<CalendarDays size={20} />} label="Minhas aulas" hint="Histórico, faltas e gráficos" onClick={() => onTabChange("history")} testId="school-quick-history" />
              <QuickAction segmentId={segmentId} icon={<UsersRound size={20} />} label="Alunos" hint="Prontuário, pendências e evasão" onClick={() => onTabChange("students")} testId="school-quick-students" />
              <QuickAction segmentId={segmentId} icon={<Wallet size={20} />} label="Financeiro" hint="Por aluno e consolidado" onClick={() => onTabChange("finance")} testId="school-quick-finance" />
            </div>
          </div>
            </>
          )}
        </>
      ) : null}

      {tab !== "home" ? navTiles : null}

      {(tab === "lesson" || tab === "history" || tab === "enrollments") && academic ? (
        <SchoolCohortWorkspace
          courses={courses}
          people={people}
          classes={classes}
          enrollments={enrollments}
          sessions={sessions}
          attendances={attendances}
          onReload={() => load(false)}
        />
      ) : null}

      {tab === "lesson" && !academic ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section className={tw.card} aria-label="Registro de aula">
            <div className={tw.sectionHead}>
              <h3 className={tw.sectionTitle}><BookOpen size={18} aria-hidden="true" /> Registrar aula de hoje</h3>
              <p className={tw.sectionHint}>Selecione o aluno e o curso que você está ministrando.</p>
            </div>
            <div className={tw.progress} aria-label="Etapas">
              <span className={form.studentId ? tw.progressDone : tw.progressStep} />
              <span className={form.studentId && form.courseId && form.teacherId ? tw.progressDone : tw.progressStep} />
              <span className={form.title && form.content ? tw.progressDone : tw.progressStep} />
            </div>
            <form className="grid gap-4" onSubmit={(event) => void submitLesson(event)} data-testid="school-lesson-flow">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={tw.label}>Aluno
                  <select className={tw.select} required value={form.studentId} onChange={(event) => setForm({ ...form, studentId: event.target.value, sessionId: "new" })}>
                    <option value="">Selecione o aluno</option>
                    {students.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                  </select>
                </label>
                <label className={tw.label}>Professor
                  <select className={tw.select} required value={form.teacherId} onChange={(event) => setForm({ ...form, teacherId: event.target.value, courseId: "", sessionId: "new" })}>
                    <option value="">Selecione</option>
                    {teachers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                  </select>
                </label>
                <label className={tw.label}>Curso do aluno
                  <select className={tw.select} required value={form.courseId} onChange={(event) => setForm({ ...form, courseId: event.target.value, sessionId: "new" })}>
                    <option value="">Selecione o curso</option>
                    {courses.filter((course) => course.kind !== "SUBJECT").map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
                  </select>
                </label>
                <label className={tw.label}>Aula
                  <select className={tw.select} value={form.sessionId} onChange={(event) => setForm({ ...form, sessionId: event.target.value })}>
                    <option value="new">Nova aula (registrar agora)</option>
                    {classSessions.map((item) => <option key={item.id} value={item.id}>{dateLabel(item.sessionDate)} · {item.status}</option>)}
                  </select>
                </label>
                <label className={tw.label}>Data
                  <input className={tw.input} type="date" required value={form.sessionDate} onChange={(event) => setForm({ ...form, sessionDate: event.target.value })} />
                </label>
              </div>

              <div className="grid gap-3">
                <label className={tw.label}>Título da aula
                  <input className={tw.input} required maxLength={120} placeholder={academic ? "Ex.: Introdução ao tema da aula" : "Ex.: Ritmo e afinação — escala maior"} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
                </label>
                <label className={tw.label}>Conteúdo da aula
                  <textarea className={tw.textarea} required rows={5} placeholder="O que foi estudado, exercícios, próximos passos…" value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} />
                </label>
              </div>

              <div className={segmentClassName(segmentId, "grid gap-3 rounded-2xl border border-gray-200 bg-zinc-100 p-4")} data-testid="school-paired-attendance">
                <strong className={segmentClassName(segmentId, "text-sm font-extrabold text-slate-950")}>Presença na mesma aula</strong>
                {([
                  { key: "studentStatus" as const, label: `Aluno · ${nameOf(people, form.studentId)}` },
                  { key: "teacherStatus" as const, label: `Professor · ${nameOf(people, form.teacherId)}` },
                ]).map((entry) => (
                  <div key={entry.key} className="grid gap-2">
                    <span className={tw.label}>{entry.label}</span>
                    <div className="flex flex-wrap gap-2">
                      {ATTENDANCE_STATES.map((state) => (
                        <button
                          key={state}
                          type="button"
                          aria-pressed={form[entry.key] === state}
                          className={form[entry.key] === state ? tw.chipActive : tw.chip}
                          onClick={() => setForm({ ...form, [entry.key]: state })}
                          data-testid={`${entry.key}-${state.toLowerCase()}`}
                        >
                          {STATUS_LABEL[state]}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <label className={tw.label}>Observação
                  <input className={tw.input} maxLength={240} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
                </label>
              </div>

              <button type="submit" className={tw.buttonPrimary} disabled={busy || !form.studentId || !form.courseId || !form.teacherId} data-testid="school-lesson-submit">
                <Send size={18} aria-hidden="true" /> {busy ? "Salvando…" : "Salvar aula e presença"}
              </button>
            </form>
          </section>

          <aside className={tw.card} aria-label="Resumo do contrato do aluno">
            <h3 className={tw.sectionTitle}><ClipboardCheck size={18} aria-hidden="true" /> Contrato do aluno</h3>
            {!form.studentId || !form.courseId ? <p className={tw.empty}>Selecione aluno e curso para ver o saldo.</p> : (
              <div className="grid gap-3">
                <div className={tw.cardSoft}>
                  <span className={tw.metricLabel}>Aluno</span>
                  <strong className={segmentClassName(segmentId, "text-sm font-extrabold text-slate-950")}>{nameOf(people, form.studentId)}</strong>
                  <span className={tw.note}>{courseOf(form.courseId)?.name || "Curso"} · {nameOf(people, form.teacherId)}</span>
                </div>
                <MetricTile segmentId={segmentId} icon={<Clock3 size={20} />} label="Aulas restantes" value={selectedBalance?.balance ?? "—"} hint={selectedBalance ? `De ${selectedBalance.contracted} contratadas` : "Matrícula não encontrada"} testId="lesson-selected-balance" tone={academic ? "orange" : "mono"} />
                <MetricTile segmentId={segmentId} icon={<AlertTriangle size={20} />} label="Faltas do aluno" value={attendances.filter((item) => item.personKind === "STUDENT" && item.personId === form.studentId && ["ABSENT", "JUSTIFIED"].includes(item.status)).length} hint="Ausências e justificadas" testId="lesson-selected-absences" tone={academic ? "red" : "mono"} />
                {selectedEnrollment ? <button type="button" className={tw.buttonSoft} onClick={() => openPayment(selectedEnrollment.id)}>Registrar pagamento</button> : null}
                {!selectedEnrollment ? <p className={tw.note}>Este aluno ainda não possui matrícula neste curso.</p> : null}
              </div>
            )}
          </aside>
        </div>
      ) : null}

      {tab === "history" && !academic ? (
        <>
          <div className={tw.hero}>
            <div>
              <h2 className={tw.heroTitle}>Aulas, faltas e presença</h2>
              <p className={tw.heroCopy}>Histórico do que foi ministrado e dos registros de presença — sem transformar configuração em envio confirmado.</p>
            </div>
          </div>
          <div className={tw.metricGrid}>
            <MetricTile segmentId={segmentId} icon={<GraduationCap size={20} />} label="Aulas ministradas" value={heldLessons} hint="Sessões realizadas" testId="history-held" tone={academic ? "green" : "mono"} />
            <MetricTile segmentId={segmentId} icon={<ClipboardCheck size={20} />} label="Presenças" value={presenceCount} hint="Alunos presentes" testId="history-present" tone={academic ? "blue" : "mono"} />
            <MetricTile segmentId={segmentId} icon={<AlertTriangle size={20} />} label="Faltas" value={absences} hint="Ausências e justificadas" testId="history-absences" tone={academic ? "red" : "mono"} />
            <MetricTile segmentId={segmentId} icon={<RefreshCw size={20} />} label="Reposições" value={makeupCount} hint="Aulas repostas" testId="history-makeups" tone={academic ? "orange" : "mono"} />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <BarChart segmentId={segmentId} title="Aulas por aluno" values={classChart.map((item) => item.value)} captions={classChart.map((item) => item.caption)} testId="history-chart-classes" />
            <BarChart segmentId={segmentId} title="Presença, falta e reposição" values={[presenceCount, absences, makeupCount]} captions={["Presentes", "Faltas", "Reposições"]} testId="history-chart-attendance" />
          </div>
          <div className={tw.section}>
            <h3 className={tw.sectionTitle}><CalendarDays size={18} aria-hidden="true" /> Últimas aulas</h3>
            {sessions.length === 0 ? <p className={tw.empty}>Nenhuma aula registrada.</p> : (
              <div className={tw.list}>
                {sessions.slice(0, 20).map((session) => {
                  const records = attendances.filter((item) => item.sessionId === session.id);
                  const plan = lessonPlans.find((item) => item.classId === session.classId);
                  return (
                    <article key={session.id} className={tw.row} data-testid={`school-session-${session.id}`}>
                      <div className="grid min-w-0 gap-1">
                        <strong className={segmentClassName(segmentId, "truncate text-sm font-extrabold text-slate-950")}>{classLabel(session.classId)} · {dateLabel(session.sessionDate)}</strong>
                        <span className={tw.note}>{plan?.title || "Sem título registrado"} · {records.length} presença(s)</span>
                        <div className="flex flex-wrap gap-1.5">
                          {records.slice(0, 6).map((record) => <span key={record.id} className={tw.chip}>{shortName(nameOf(people, record.personId))}: {STATUS_LABEL[record.status] || record.status}</span>)}
                        </div>
                      </div>
                      <span className={segmentClassName(segmentId, session.status === "HELD" ? "text-xs font-extrabold text-emerald-600" : "text-xs font-extrabold text-slate-600")}>{session.status}</span>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : null}

      {tab === "finance" ? (
        <>
          <div className={tw.hero}>
            <div>
              <h2 className={tw.heroTitle}>{academic && isInfinitePay ? "Mensalidades InfinitePay" : "Financeiro por aluno e consolidado"}</h2>
              <p className={tw.heroCopy}>{academic && isInfinitePay ? "Dashboard das mensalidades geradas nesta instituição: links InfinitePay reconciliados e baixas em espécie. Não é saldo nem extrato da conta InfinitePay." : "Valores informados por pessoas, com recebimentos registrados. Nenhuma cobrança é reivindicada como enviada sem confirmação."}</p>
            </div>
            <button type="button" className={tw.buttonPrimary} disabled={!enrollments.length} onClick={() => openPayment()} data-testid="finance-register-receipt">
              <Wallet size={17} aria-hidden="true" /> Registrar recebimento
            </button>
          </div>
          {academic && isInfinitePay ? (
            <section className="grid gap-3" data-testid="faeter-infinitepay-dashboard" aria-label="Dashboard InfinitePay">
              <div className={segmentClassName(segmentId, "overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-token-sm dark:border-slate-700 dark:bg-slate-800")}>
                <div className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div>
                    <p className={segmentClassName(segmentId, "m-0 text-xs font-extrabold uppercase tracking-widest text-blue-700 dark:text-blue-400")}>{schoolName || "Instituição"} · InfinitePay</p>
                    <h3 className={segmentClassName(segmentId, "m-0 mt-1 text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white")}>{financeSchool ? money(financeSchool.summary.receivedThisMonthCents) : "—"}</h3>
                    <p className={segmentClassName(segmentId, "m-0 mt-1 text-sm text-slate-600 dark:text-slate-400")}>Recebido neste mês nas cobranças geradas aqui</p>
                  </div>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Período do dashboard">
                    {[3, 6, 12].map((value) => <button key={value} type="button" aria-pressed={financeMonths === value} onClick={() => setFinanceMonths(value)} className={financeMonths === value ? tw.chipActive : tw.chip}>{value} meses</button>)}
                  </div>
                </div>
                {financeSchool ? <div className={segmentClassName(segmentId, "grid grid-cols-2 gap-px bg-gray-200 dark:bg-slate-700 lg:grid-cols-4")}>
                  {[
                    ["A receber", money(financeSchool.summary.receivableCents)],
                    ["Vencido", money(financeSchool.summary.overdueCents)],
                    ["Previsão 30 dias", money(financeSchool.summary.forecast30Cents)],
                    ["Conversão", financeSchool.summary.conversionRate === null ? "—" : `${financeSchool.summary.conversionRate}%`],
                  ].map(([label, value]) => <div key={label} className={segmentClassName(segmentId, "bg-zinc-100 p-4 dark:bg-slate-900")}><span className={segmentClassName(segmentId, "block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400")}>{label}</span><strong className={segmentClassName(segmentId, "text-xl font-extrabold text-slate-950 dark:text-white")}>{value}</strong></div>)}
                </div> : <p className={segmentClassName(segmentId, "m-0 p-5 text-sm text-slate-600 dark:text-slate-400")} role="status">{financeLoading ? "Carregando mensalidades…" : "Sem dados de mensalidades ainda. Gere o primeiro link em um aluno abaixo."}</p>}
              </div>
              {financeSchool ? <>
                <p className={tw.note}>{financeSchool.caveat}</p>
                <div className={tw.metricGrid}>
                  <MetricTile segmentId={segmentId} icon={<Wallet size={20} />} label="Recebido no período" value={money(financeSchool.summary.paidCents)} hint={`Faturado ${money(financeSchool.summary.billedCents)}`} testId="finance-period-paid" tone={academic ? "green" : "mono"} />
                  <MetricTile segmentId={segmentId} icon={<AlertTriangle size={20} />} label="Inadimplência" value={money(financeSchool.summary.overdueCents)} hint={`${financeSchool.summary.overdueStudentCount} aluno(s) · ${financeSchool.summary.overdueCount} cobrança(s)`} testId="finance-overdue-value" tone={academic ? "red" : "mono"} />
                  <MetricTile segmentId={segmentId} icon={<Link2 size={20} />} label="Links gerados" value={financeSchool.links.generated} hint={`${financeSchool.links.paid} pagos · ${financeSchool.links.pending} pendentes`} testId="finance-links" tone={academic ? "blue" : "mono"} />
                  <MetricTile segmentId={segmentId} icon={<ClipboardCheck size={20} />} label="Conversão em valor" value={financeSchool.summary.amountConversionRate === null ? "—" : `${financeSchool.summary.amountConversionRate}%`} hint="Cobranças vencidas até hoje" testId="finance-conversion" tone={academic ? "orange" : "mono"} />
                </div>
                <div className="grid gap-3 xl:grid-cols-2">
                  <section className={tw.card} aria-label="Evolução mensal">
                    <h3 className={tw.sectionTitle}>Evolução mensal</h3>
                    <div className="flex h-44 items-end gap-2 overflow-x-auto pb-1" role="img" aria-label="Barras de faturado, recebido, em aberto e vencido por mês">
                      {financeSchool.monthly.map((row) => <div key={row.month} className="grid min-w-14 flex-1 justify-items-center gap-1" title={`${row.month}: faturado ${money(row.billedCents)}, recebido ${money(row.paidCents)}, aberto ${money(row.openCents)}, vencido ${money(row.overdueCents)}`}>
                        <div className="flex h-32 items-end gap-1">
                          <span className={segmentClassName(segmentId, "w-2.5 rounded-t bg-blue-700")} style={{ height: `${Math.max(3, row.billedCents / financeMaxMonthly * 100)}%` }} />
                          <span className={segmentClassName(segmentId, "w-2.5 rounded-t bg-emerald-500")} style={{ height: `${Math.max(3, row.paidCents / financeMaxMonthly * 100)}%` }} />
                          <span className={segmentClassName(segmentId, "w-2.5 rounded-t bg-orange-500")} style={{ height: `${Math.max(3, row.openCents / financeMaxMonthly * 100)}%` }} />
                          <span className={segmentClassName(segmentId, "w-2.5 rounded-t bg-red-500")} style={{ height: `${Math.max(3, row.overdueCents / financeMaxMonthly * 100)}%` }} />
                        </div>
                        <small className={segmentClassName(segmentId, "text-[10px] font-bold text-slate-500")}>{row.month.slice(5)}/{row.month.slice(2, 4)}</small>
                      </div>)}
                    </div>
                    <p className={tw.note}><span className={segmentClassName(segmentId, "text-blue-700")}>■</span> Faturado <span className={segmentClassName(segmentId, "text-emerald-500")}>■</span> Recebido <span className={segmentClassName(segmentId, "text-orange-500")}>■</span> Em aberto <span className={segmentClassName(segmentId, "text-red-500")}>■</span> Vencido</p>
                  </section>
                  <section className={tw.card} aria-label="Links InfinitePay">
                    <h3 className={tw.sectionTitle}>Links e envios</h3>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {[["Gerados", financeSchool.links.generated], ["Pagos", financeSchool.links.paid], ["Pendentes", financeSchool.links.pending], ["Enviados", financeSchool.links.sent], ["Falha no envio", financeSchool.links.failed], ["Sem link", financeSchool.links.notGenerated]].map(([label, value]) => <div key={label} className={segmentClassName(segmentId, "rounded-xl bg-zinc-100 p-3 dark:bg-slate-900")}><span className={segmentClassName(segmentId, "block text-[11px] font-extrabold uppercase tracking-wide text-slate-500")}>{label}</span><strong className={segmentClassName(segmentId, "text-2xl font-extrabold text-slate-950 dark:text-white")}>{value}</strong></div>)}
                    </div>
                    {financeSchool.links.duplicatePayments ? <p className={tw.note}>{financeSchool.links.duplicatePayments} pagamento(s) duplicado(s) auditado(s), sem duplicar receita.</p> : null}
                  </section>
                </div>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  {[
                    ["Recebido por curso", financeSchool.byCourse],
                    ["Recebido por turma", financeSchool.byCohort],
                    ["Recebido por modalidade", financeSchool.byModality.map((row) => ({ ...row, label: modalityLabel(row.label) }))],
                    ["Pix, cartão e espécie", financeSchool.byMethod],
                  ].map(([title, rows]) => <section key={title as string} className={tw.card} aria-label={title as string}>
                    <h3 className={segmentClassName(segmentId, "m-0 text-sm font-extrabold text-slate-950 dark:text-white")}>{title as string}</h3>
                    {(rows as FinanceGroup[]).length ? (rows as FinanceGroup[]).slice(0, 6).map((row) => <div key={row.label} className="grid gap-1">
                      <div className="flex items-center justify-between gap-2 text-xs"><span className={segmentClassName(segmentId, "truncate font-bold text-slate-700 dark:text-slate-300")}>{row.label}</span><strong className={segmentClassName(segmentId, "tabular-nums text-slate-950 dark:text-white")}>{money(row.amountCents)}</strong></div>
                      <div className={segmentClassName(segmentId, "h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-slate-700")}><div className="h-full rounded-full" style={{ width: `${Math.max(4, row.amountCents / financeGroupMax(rows as FinanceGroup[]) * 100)}%`, background: "#2563EB" }} /></div>
                      <small className={segmentClassName(segmentId, "text-[11px] text-slate-500")}>{row.count} pagamento(s)</small>
                    </div>) : <p className={tw.note}>Sem recebimentos no período.</p>}
                  </section>)}
                </div>
                <div className="grid gap-3 xl:grid-cols-2">
                  <section className={tw.card} aria-label="Alunos em atraso">
                    <h3 className={tw.sectionTitle}><AlertTriangle size={18} aria-hidden="true" /> Alunos em atraso</h3>
                    {financeSchool.overdueStudents.length ? financeSchool.overdueStudents.map((item) => <article key={`${item.enrollmentId}-${item.chargeId}`} className={tw.row}>
                      <div className="grid min-w-0 gap-1"><strong className={segmentClassName(segmentId, "truncate text-sm font-extrabold text-slate-950 dark:text-white")}>{item.studentName}</strong><span className={tw.note}>{item.courseName} · {item.cohortName} · {modalityLabel(item.modality)} · venceu {dateLabel(item.dueDate)} ({item.daysOverdue || 0} dia(s))</span><strong className={segmentClassName(segmentId, "text-sm text-red-600")}>{money(item.amountCents)}</strong></div>
                      <div className={tw.actions}>
                        {item.chargeId ? <button type="button" className={tw.buttonSoft} disabled={busy} onClick={() => void remindTuitionCharge(item.chargeId!)}><Send size={15} aria-hidden="true" /> Lembrar</button> : null}
                        <button type="button" className={tw.button} disabled={busy} onClick={() => void generateTuitionCharge(item.enrollmentId)}>Gerar link</button>
                        <button type="button" className={tw.buttonPrimary} disabled={busy} onClick={() => openPayment(item.enrollmentId)}>Recebi em espécie</button>
                      </div>
                    </article>) : <p className={tw.empty}>Nenhum aluno em atraso.</p>}
                  </section>
                  <section className={tw.card} aria-label="Próximos vencimentos">
                    <h3 className={tw.sectionTitle}><CalendarDays size={18} aria-hidden="true" /> Próximos vencimentos</h3>
                    {financeSchool.upcoming.length ? financeSchool.upcoming.slice(0, 12).map((item) => <article key={`${item.enrollmentId}-${item.dueDate}-${item.chargeId || "forecast"}`} className={tw.row}>
                      <div className="grid min-w-0 gap-1"><strong className={segmentClassName(segmentId, "truncate text-sm font-extrabold text-slate-950 dark:text-white")}>{item.studentName}</strong><span className={tw.note}>{item.courseName} · {item.cohortName} · vence {dateLabel(item.dueDate)}{item.chargeId ? "" : " · ainda sem cobrança gerada"}</span><strong className={segmentClassName(segmentId, "text-sm text-blue-800 dark:text-blue-300")}>{money(item.amountCents)}</strong></div>
                      <div className={tw.actions}>
                        {item.chargeId ? <button type="button" className={tw.buttonSoft} disabled={busy} onClick={() => void remindTuitionCharge(item.chargeId!)}><Send size={15} aria-hidden="true" /> Lembrar</button> : null}
                        <button type="button" className={tw.button} disabled={busy} onClick={() => void generateTuitionCharge(item.enrollmentId)}>Gerar link</button>
                        <button type="button" className={tw.buttonPrimary} disabled={busy} onClick={() => openPayment(item.enrollmentId)}>Recebi em espécie</button>
                      </div>
                    </article>) : <p className={tw.empty}>Nenhum vencimento próximo.</p>}
                  </section>
                </div>
              </> : null}
            </section>
          ) : null}
          {!(academic && isInfinitePay) ? <><div className={tw.metricGrid}>
            <MetricTile segmentId={segmentId} icon={<Wallet size={20} />} label="Recebido" value={money(paidCents)} hint="Soma dos recebimentos" testId="finance-paid" tone={academic ? "green" : "mono"} />
            <MetricTile segmentId={segmentId} icon={<ClipboardCheck size={20} />} label="Valor contratado" value={money(contractCents)} hint="Soma dos contratos" testId="finance-contract" tone={academic ? "blue" : "mono"} />
            <MetricTile segmentId={segmentId} icon={<AlertTriangle size={20} />} label="Em atraso" value={overdue} hint="Matrículas com parcelas vencidas" testId="finance-overdue" tone={academic ? "red" : "mono"} />
            <MetricTile segmentId={segmentId} icon={<Clock3 size={20} />} label="Aulas restantes" value={remaining} hint="Saldo contratual" testId="finance-remaining" tone={academic ? "orange" : "mono"} />
          </div>
          <BarChart segmentId={segmentId} title="Recebido por aluno (R$)" values={financeChart.map((item) => item.value)} captions={financeChart.map((item) => item.caption)} testId="finance-chart-students" /></> : null}
          <div className={tw.section}>
            <h3 className={tw.sectionTitle}><UsersRound size={18} aria-hidden="true" /> Alunos</h3>
            {balances.length === 0 ? <p className={tw.empty}>Nenhuma matrícula financeira encontrada.</p> : (
              <div className={tw.list}>
                {balances.map((balance) => {
                  const student = students.find((item) => item.id === balance.studentId);
                  return (
                    <article key={balance.enrollmentId} className={tw.row} data-testid={`finance-student-${balance.studentId}`}>
                      <div className="grid min-w-0 gap-1">
                        <strong className={segmentClassName(segmentId, "truncate text-sm font-extrabold text-slate-950")}>{student?.name || "Aluno"}</strong>
                        <span className={tw.note}>{academic ? `${courseOf(classes.find((item) => item.id === balance.classId)?.courseId)?.name || "Curso"} · ${classes.find((item) => item.id === balance.classId)?.name || "Turma"}` : `${classLabel(balance.classId)} · ${balance.balance} aula(s) restante(s)`}</span>
                        <div className="flex flex-wrap gap-1.5">
                          <span className={tw.chip}>Pago: {money(balance.paidCents || 0)}</span>
                          <span className={tw.chip}>Mensalidade: {money(balance.tuition.amountCents)}</span>
                          {balance.tuition.nextDueDate ? <span className={tw.chip}>Vence {dateLabel(balance.tuition.nextDueDate)}</span> : null}
                          {!isInfinitePay && balance.asaasSubscriptionId ? <span className={tw.chip}><Wallet size={13} aria-hidden="true" /> Assinatura no Asaas</span> : null}
                          {isInfinitePay ? (() => {
                            const charge = (balance.tuitionCharges || [])[0];
                            if (!charge) return <span className={tw.chip}>Mensalidade InfinitePay ainda não gerada</span>;
                            if (charge.status === "PAID") return <span className={tw.chip}>Pago{charge.paidMethod === "CASH" ? " em espécie" : " via InfinitePay"} · {charge.periodKey}</span>;
                            return <span className={tw.chip}>Em aberto · {charge.periodKey}{charge.deliveryStatus === "FAILED" ? " · envio falhou" : charge.deliveryStatus === "SENT" ? " · link enviado" : ""}</span>;
                          })() : null}
                          {Number(balance.overdueInstallments || 0) > 0 ? <span className={segmentClassName(segmentId, "rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-extrabold text-red-600")}>{balance.overdueInstallments} atraso(s)</span> : null}
                        </div>
                      </div>
                      <div className={tw.actions}>
                        {isInfinitePay ? (
                          <>
                            <button type="button" className={tw.buttonPrimary} disabled={busy} onClick={() => openPayment(balance.enrollmentId)} data-testid={`finance-cash-${balance.studentId}`}>Recebi em espécie</button>
                            <button type="button" className={tw.button} disabled={busy} onClick={() => void generateTuitionCharge(balance.enrollmentId)} data-testid={`finance-tuition-link-${balance.studentId}`}>
                              <Wallet size={15} aria-hidden="true" /> Gerar link
                            </button>
                            {(() => {
                              const charge = (balance.tuitionCharges || []).find((item) => item.status === "PENDING" && item.checkoutUrl);
                              return charge ? <button type="button" className={tw.buttonSoft} disabled={busy} onClick={() => void remindTuitionCharge(charge.id)}><Send size={15} aria-hidden="true" /> Lembrar</button> : null;
                            })()}
                            {(() => {
                              const charge = (balance.tuitionCharges || []).find((item) => item.status === "PAID" && item.paidMethod === "CASH");
                              return charge ? (
                                <button type="button" className={tw.buttonSoft} disabled={busy} onClick={() => void reverseCashPayment(charge.id)}>Estornar espécie</button>
                              ) : null;
                            })()}
                          </>
                        ) : (
                          <button type="button" className={tw.buttonPrimary} onClick={() => openPayment(balance.enrollmentId)}>Registrar recebimento</button>
                        )}
                        <button type="button" className={tw.buttonSoft} disabled={busy} onClick={() => void markOverdue(balance.enrollmentId)}>Marcar atraso</button>
                        {!isInfinitePay && !balance.asaasSubscriptionId ? (
                          <button type="button" className={tw.button} disabled={busy} onClick={() => void createSubscription(balance.enrollmentId)} data-testid={`finance-subscription-${balance.studentId}`}>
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
        </>
      ) : null}

      {tab === "students" ? (
        <SchoolStudentRecord segmentId={segmentId}
          people={people}
          courses={courses}
          classes={classes}
          enrollments={enrollments}
          onChanged={() => load(false)}
        />
      ) : null}

      {tab === "enrollments" && !academic ? <SchoolEnrollmentsWorkspace paymentProvider={snapshot?.paymentProvider || ""} segmentId={segmentId} /> : null}

      {sheet === "course" && selectedCourse ? (
        <SchoolSheet segmentId={segmentId}
          title={selectedCourse.name}
          subtitle={`${selectedCourse.level || "Curso"} · ${money(selectedCourse.tuitionAmountCents)}`}
          onClose={() => setSheet(null)}
          testId="school-course-sheet"
          footer={<button type="button" className={tw.buttonPrimary} onClick={() => { setSheet(null); onTabChange("enrollments"); }}><Link2 size={17} aria-hidden="true" /> Criar link de matrícula</button>}
        >
          <div className="grid gap-3">
            <div className={segmentClassName(segmentId, "grid h-40 place-items-center overflow-hidden rounded-xl border border-gray-100 bg-gradient-to-br from-orange-100 via-blue-50 to-slate-100")}>
              {selectedCourse.imageUrl ? (
                <img src={selectedCourse.imageUrl} alt={`Foto do curso ${selectedCourse.name}`} className="size-full object-cover" />
              ) : academic ? <GraduationCap size={44} aria-hidden="true" className={segmentClassName(segmentId, "text-orange-600")} /> : <Music2 size={44} aria-hidden="true" className={segmentClassName(segmentId, "text-orange-600")} />}
            </div>
            <p className={segmentClassName(segmentId, "m-0 text-sm leading-relaxed text-slate-600")}>{selectedCourse.summary || "Este curso ainda não possui detalhes cadastrados."}</p>
            {selectedCourse.whatWillBeTaught ? (
              <section className={segmentClassName(segmentId, "grid gap-1.5 rounded-xl border border-gray-100 bg-slate-50 p-4")}>
                <h3 className={segmentClassName(segmentId, "m-0 text-sm font-extrabold text-slate-950")}>O que será Ensinado?</h3>
                <p className={segmentClassName(segmentId, "m-0 whitespace-pre-wrap text-sm leading-relaxed text-slate-600")}>{selectedCourse.whatWillBeTaught}</p>
              </section>
            ) : null}
            <div className="flex flex-wrap gap-1.5">
              {selectedCourse.durationLabel ? <span className={tw.chip}><Clock3 size={13} aria-hidden="true" /> {selectedCourse.durationLabel}</span> : null}
              {selectedCourse.level ? <span className={tw.chip}>{selectedCourse.level}</span> : null}
            </div>
            <div className={tw.section}>
              <strong className={segmentClassName(segmentId, "text-sm font-extrabold text-slate-950")}>Alunos deste curso</strong>
              {enrollments.filter((item) => classes.some((row) => row.id === item.classId && row.courseId === selectedCourse.id)).length === 0 ? (
                <p className={tw.note}>Nenhum aluno matriculado neste curso.</p>
              ) : (
                <div className={tw.list}>
                  {enrollments.filter((item) => classes.some((row) => row.id === item.classId && row.courseId === selectedCourse.id)).map((item) => (
                    <div key={item.id} className={tw.row}>
                      <span className={segmentClassName(segmentId, "text-sm font-bold text-slate-950")}>{nameOf(people, item.studentId)}</span>
                      <span className={tw.note}>{classLabel(item.classId)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </SchoolSheet>
      ) : null}

      {sheet === "payment" ? (
        <SchoolSheet segmentId={segmentId}
          title={isInfinitePay ? "Recebi em espécie" : "Registrar recebimento"}
          subtitle={isInfinitePay ? "Confirme valor e data: a mensalidade fica paga e os lembretes param" : "Baixa informada por humano — nenhuma cobrança automática é executada"}
          onClose={() => setSheet(null)}
          testId="school-payment-sheet"
          footer={<button type="submit" form="school-payment-form" className={tw.buttonPrimary} disabled={busy}>{busy ? "Salvando…" : isInfinitePay ? "Marcar como pago" : "Salvar recebimento"}</button>}
        >
          <form id="school-payment-form" className="grid gap-3" onSubmit={(event) => void submitPayment(event)}>
            <label className={tw.label}>Matrícula
              <select className={tw.select} required value={payment.enrollmentId} onChange={(event) => setPayment({ ...payment, enrollmentId: event.target.value })}>
                <option value="">Selecione</option>
                {enrollments.map((item) => <option key={item.id} value={item.id}>{nameOf(people, item.studentId)} — {classLabel(item.classId)}</option>)}
              </select>
            </label>
            {isInfinitePay ? (
              <label className={tw.label}>Valor recebido em espécie (R$)
                <input className={tw.input} inputMode="decimal" required value={payment.amountReais} onChange={(event) => setPayment({ ...payment, amountReais: event.target.value })} data-testid="cash-amount" />
              </label>
            ) : (
              <label className={tw.label}>Valor recebido (centavos)
                <input className={tw.input} type="number" min={1} required value={payment.amountCents} onChange={(event) => setPayment({ ...payment, amountCents: event.target.value })} />
              </label>
            )}
            <label className={tw.label}>Data
              <input className={tw.input} type="date" required value={payment.paidAt} onChange={(event) => setPayment({ ...payment, paidAt: event.target.value })} />
            </label>
            {isInfinitePay ? (
              <label className={tw.label}>Observação (opcional)
                <input className={tw.input} maxLength={240} value={payment.notes} onChange={(event) => setPayment({ ...payment, notes: event.target.value })} />
              </label>
            ) : (
              <>
                <label className={tw.label}>Origem
                  <select className={tw.select} value={payment.source} onChange={(event) => setPayment({ ...payment, source: event.target.value })}>
                    <option value="CASH">Informado por humano</option>
                    <option value="PROVIDER_CONFIRMED">Provedor confirmado</option>
                  </select>
                </label>
                <label className={tw.label}>Referência externa
                  <input className={tw.input} value={payment.externalReference} onChange={(event) => setPayment({ ...payment, externalReference: event.target.value })} />
                </label>
              </>
            )}
          </form>
        </SchoolSheet>
      ) : null}
    </section>
  );
}
