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
  schoolTw,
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
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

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
    }
  }, [userName]);

  useEffect(() => { void load(); }, [load]);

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

  // Escola acadêmica (acadêmica): poucos destinos claros — turmas/chamada,
  // alunos e mensalidades. Aula/Aulas/Matrículas separados só existem na
  // escola de aulas particulares (música).
  const navigation: Array<{ id: SchoolTab; label: string; icon: typeof LayoutDashboard; tone: string }> = academic
    ? [
        { id: "home", label: "Início", icon: LayoutDashboard, tone: "bg-blue-100 text-blue-700" },
        { id: "lesson", label: "Turmas", icon: BookOpen, tone: "bg-amber-100 text-amber-600" },
        { id: "students", label: "Alunos", icon: UsersRound, tone: "bg-rose-100 text-rose-600" },
        { id: "finance", label: "Mensalidades", icon: Wallet, tone: "bg-violet-100 text-violet-600" },
      ]
    : [
        { id: "home", label: "Início", icon: LayoutDashboard, tone: "bg-blue-100 text-blue-700" },
        { id: "lesson", label: "Aula", icon: BookOpen, tone: "bg-amber-100 text-amber-600" },
        { id: "history", label: "Aulas", icon: CalendarDays, tone: "bg-emerald-100 text-emerald-600" },
        { id: "students", label: "Alunos", icon: UsersRound, tone: "bg-rose-100 text-rose-600" },
        { id: "finance", label: "Financeiro", icon: Wallet, tone: "bg-violet-100 text-violet-600" },
        { id: "enrollments", label: "Matrículas", icon: Link2, tone: "bg-sky-100 text-sky-600" },
      ];

  const navTiles = (
    <nav className={schoolTw.navTiles} aria-label="Navegação principal">
      {navigation.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? schoolTw.navTileActive : schoolTw.navTile}
            onClick={() => { onTabChange(item.id); setSheet(null); }}
            aria-current={tab === item.id ? "page" : undefined}
            data-testid={`school-nav-tile-${item.id}`}
          >
            <span className={schoolTw.navTileIcon + " " + item.tone} aria-hidden="true"><Icon size={28} strokeWidth={2.2} /></span>
            <span className={schoolTw.navTileLabel}>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <section className={schoolTw.shell} aria-label="Sistema escolar móvel">
      {error ? <p role="status" className="rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600">{error}</p> : null}
      {notice ? <p role="status" className="rounded-xl border border-emerald-100 bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-600">{notice}</p> : null}
      {(snapshot?.warnings || []).map((warning) => (
        <p key={warning} role="status" className="rounded-xl border border-amber-100 bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-700">{warning}</p>
      ))}

      {tab === "home" ? (
        <>
          <div className={schoolTw.hero}>
            <div>
              <p className="text-xs font-extrabold uppercase tracking-widest text-amber-600">{schoolName || "Sua escola"}</p>
              <h2 className={schoolTw.heroTitle}>Olá, {shortName(userName || "professor")}.</h2>
              <p className={schoolTw.heroCopy}>{academic ? "Secretaria acadêmica · cursos, matrículas, agenda e mensalidades" : "Aulas, presença e mensalidades"}</p>
            </div>
            <div className="flex items-center gap-2">
              {canConfigureAppearance && onOpenAppearance ? (
                <button
                  type="button"
                  data-testid="quick-brand-button"
                  className={schoolTw.iconButton}
                  aria-label="Aparência"
                  title="Aparência"
                  onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); onOpenAppearance({ right: rect.right, bottom: rect.bottom }); }}
                >
                  <Palette size={18} aria-hidden="true" />
                </button>
              ) : null}
              {canOpenInbox && onOpenInbox ? (
                <button type="button" className={schoolTw.iconButton} aria-label="Abrir atendimento" title="Abrir atendimento" onClick={onOpenInbox}>
                  <MessageSquare size={18} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          {navTiles}

          {academic ? (
            <FaeterHome
              data={snapshot}
              onOpenCohorts={() => onTabChange("lesson")}
              onOpenStudents={() => onTabChange("students")}
              onOpenFinance={() => onTabChange("finance")}
            />
          ) : (
            <>
          <SchoolHomeWorkspace onOpenTeam={onOpenTeam} />

          <div className={schoolTw.metricGrid}>
            <MetricTile icon={<ClipboardCheck size={20} />} label="Aulas restantes" value={remaining} hint="Saldo somado dos contratos" testId="metric-remaining" tone="amber" />
            <MetricTile icon={<AlertTriangle size={20} />} label="Faltas" value={absences} hint="Ausências e justificadas" testId="metric-absences" tone="red" />
            <MetricTile icon={<GraduationCap size={20} />} label="Aulas ministradas" value={heldLessons} hint="Sessões realizadas" testId="metric-held" tone="green" />
            <MetricTile icon={<Wallet size={20} />} label="Mensalidades em atraso" value={overdue} hint="Matrículas com parcelas vencidas" testId="metric-overdue" tone="blue" />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <BarChart title="Aulas realizadas por aluno" values={classChart.map((item) => item.value)} captions={classChart.map((item) => item.caption)} testId="school-chart-classes" />
            <BarChart title="Presença e reposição" values={[presenceCount, absences, makeupCount]} captions={["Presentes", "Faltas", "Reposições"]} testId="school-chart-attendance" />
          </div>

          <div className={schoolTw.section}>
            <div className="flex flex-wrap gap-2">
              <QuickAction icon={<ClipboardCheck size={20} />} label="Cadastros" hint={academic ? "Alunos, professores e cursos da instituição" : "Alunos e cursos em janelas próprias"} onClick={() => onNavigate?.("Cadastros")} testId="school-quick-registry" />
              <QuickAction icon={<BookOpen size={20} />} label={academic ? "Turmas e chamada" : "Nova aula"} hint={academic ? "Aula da turma, matéria numerada e presença coletiva" : "Aluno, curso, conteúdo e presença"} onClick={() => onTabChange("lesson")} testId="school-quick-lesson" />
              <QuickAction icon={<CalendarDays size={20} />} label="Minhas aulas" hint="Histórico, faltas e gráficos" onClick={() => onTabChange("history")} testId="school-quick-history" />
              <QuickAction icon={<UsersRound size={20} />} label="Alunos" hint="Prontuário, pendências e evasão" onClick={() => onTabChange("students")} testId="school-quick-students" />
              <QuickAction icon={<Wallet size={20} />} label="Financeiro" hint="Por aluno e consolidado" onClick={() => onTabChange("finance")} testId="school-quick-finance" />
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
          <section className={schoolTw.card} aria-label="Registro de aula">
            <div className={schoolTw.sectionHead}>
              <h3 className={schoolTw.sectionTitle}><BookOpen size={18} aria-hidden="true" /> Registrar aula de hoje</h3>
              <p className={schoolTw.sectionHint}>Selecione o aluno e o curso que você está ministrando.</p>
            </div>
            <div className={schoolTw.progress} aria-label="Etapas">
              <span className={form.studentId ? schoolTw.progressDone : schoolTw.progressStep} />
              <span className={form.studentId && form.courseId && form.teacherId ? schoolTw.progressDone : schoolTw.progressStep} />
              <span className={form.title && form.content ? schoolTw.progressDone : schoolTw.progressStep} />
            </div>
            <form className="grid gap-4" onSubmit={(event) => void submitLesson(event)} data-testid="school-lesson-flow">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={schoolTw.label}>Aluno
                  <select className={schoolTw.select} required value={form.studentId} onChange={(event) => setForm({ ...form, studentId: event.target.value, sessionId: "new" })}>
                    <option value="">Selecione o aluno</option>
                    {students.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                  </select>
                </label>
                <label className={schoolTw.label}>Professor
                  <select className={schoolTw.select} required value={form.teacherId} onChange={(event) => setForm({ ...form, teacherId: event.target.value, courseId: "", sessionId: "new" })}>
                    <option value="">Selecione</option>
                    {teachers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                  </select>
                </label>
                <label className={schoolTw.label}>Curso do aluno
                  <select className={schoolTw.select} required value={form.courseId} onChange={(event) => setForm({ ...form, courseId: event.target.value, sessionId: "new" })}>
                    <option value="">Selecione o curso</option>
                    {courses.filter((course) => course.kind !== "SUBJECT").map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
                  </select>
                </label>
                <label className={schoolTw.label}>Aula
                  <select className={schoolTw.select} value={form.sessionId} onChange={(event) => setForm({ ...form, sessionId: event.target.value })}>
                    <option value="new">Nova aula (registrar agora)</option>
                    {classSessions.map((item) => <option key={item.id} value={item.id}>{dateLabel(item.sessionDate)} · {item.status}</option>)}
                  </select>
                </label>
                <label className={schoolTw.label}>Data
                  <input className={schoolTw.input} type="date" required value={form.sessionDate} onChange={(event) => setForm({ ...form, sessionDate: event.target.value })} />
                </label>
              </div>

              <div className="grid gap-3">
                <label className={schoolTw.label}>Título da aula
                  <input className={schoolTw.input} required maxLength={120} placeholder={academic ? "Ex.: Introdução ao tema da aula" : "Ex.: Ritmo e afinação — escala maior"} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
                </label>
                <label className={schoolTw.label}>Conteúdo da aula
                  <textarea className={schoolTw.textarea} required rows={5} placeholder="O que foi estudado, exercícios, próximos passos…" value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} />
                </label>
              </div>

              <div className="grid gap-3 rounded-2xl border border-gray-200 bg-zinc-100 p-4" data-testid="school-paired-attendance">
                <strong className="text-sm font-extrabold text-slate-950">Presença na mesma aula</strong>
                {([
                  { key: "studentStatus" as const, label: `Aluno · ${nameOf(people, form.studentId)}` },
                  { key: "teacherStatus" as const, label: `Professor · ${nameOf(people, form.teacherId)}` },
                ]).map((entry) => (
                  <div key={entry.key} className="grid gap-2">
                    <span className={schoolTw.label}>{entry.label}</span>
                    <div className="flex flex-wrap gap-2">
                      {ATTENDANCE_STATES.map((state) => (
                        <button
                          key={state}
                          type="button"
                          aria-pressed={form[entry.key] === state}
                          className={form[entry.key] === state ? schoolTw.chipActive : schoolTw.chip}
                          onClick={() => setForm({ ...form, [entry.key]: state })}
                          data-testid={`${entry.key}-${state.toLowerCase()}`}
                        >
                          {STATUS_LABEL[state]}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <label className={schoolTw.label}>Observação
                  <input className={schoolTw.input} maxLength={240} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
                </label>
              </div>

              <button type="submit" className={schoolTw.buttonPrimary} disabled={busy || !form.studentId || !form.courseId || !form.teacherId} data-testid="school-lesson-submit">
                <Send size={18} aria-hidden="true" /> {busy ? "Salvando…" : "Salvar aula e presença"}
              </button>
            </form>
          </section>

          <aside className={schoolTw.card} aria-label="Resumo do contrato do aluno">
            <h3 className={schoolTw.sectionTitle}><ClipboardCheck size={18} aria-hidden="true" /> Contrato do aluno</h3>
            {!form.studentId || !form.courseId ? <p className={schoolTw.empty}>Selecione aluno e curso para ver o saldo.</p> : (
              <div className="grid gap-3">
                <div className={schoolTw.cardSoft}>
                  <span className={schoolTw.metricLabel}>Aluno</span>
                  <strong className="text-sm font-extrabold text-slate-950">{nameOf(people, form.studentId)}</strong>
                  <span className={schoolTw.note}>{courseOf(form.courseId)?.name || "Curso"} · {nameOf(people, form.teacherId)}</span>
                </div>
                <MetricTile icon={<Clock3 size={20} />} label="Aulas restantes" value={selectedBalance?.balance ?? "—"} hint={selectedBalance ? `De ${selectedBalance.contracted} contratadas` : "Matrícula não encontrada"} testId="lesson-selected-balance" tone="amber" />
                <MetricTile icon={<AlertTriangle size={20} />} label="Faltas do aluno" value={attendances.filter((item) => item.personKind === "STUDENT" && item.personId === form.studentId && ["ABSENT", "JUSTIFIED"].includes(item.status)).length} hint="Ausências e justificadas" testId="lesson-selected-absences" tone="red" />
                {selectedEnrollment ? <button type="button" className={schoolTw.buttonSoft} onClick={() => openPayment(selectedEnrollment.id)}>Registrar pagamento</button> : null}
                {!selectedEnrollment ? <p className={schoolTw.note}>Este aluno ainda não possui matrícula neste curso.</p> : null}
              </div>
            )}
          </aside>
        </div>
      ) : null}

      {tab === "history" && !academic ? (
        <>
          <div className={schoolTw.hero}>
            <div>
              <h2 className={schoolTw.heroTitle}>Aulas, faltas e presença</h2>
              <p className={schoolTw.heroCopy}>Histórico do que foi ministrado e dos registros de presença — sem transformar configuração em envio confirmado.</p>
            </div>
          </div>
          <div className={schoolTw.metricGrid}>
            <MetricTile icon={<GraduationCap size={20} />} label="Aulas ministradas" value={heldLessons} hint="Sessões realizadas" testId="history-held" tone="green" />
            <MetricTile icon={<ClipboardCheck size={20} />} label="Presenças" value={presenceCount} hint="Alunos presentes" testId="history-present" tone="blue" />
            <MetricTile icon={<AlertTriangle size={20} />} label="Faltas" value={absences} hint="Ausências e justificadas" testId="history-absences" tone="red" />
            <MetricTile icon={<RefreshCw size={20} />} label="Reposições" value={makeupCount} hint="Aulas repostas" testId="history-makeups" tone="amber" />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <BarChart title="Aulas por aluno" values={classChart.map((item) => item.value)} captions={classChart.map((item) => item.caption)} testId="history-chart-classes" />
            <BarChart title="Presença, falta e reposição" values={[presenceCount, absences, makeupCount]} captions={["Presentes", "Faltas", "Reposições"]} testId="history-chart-attendance" />
          </div>
          <div className={schoolTw.section}>
            <h3 className={schoolTw.sectionTitle}><CalendarDays size={18} aria-hidden="true" /> Últimas aulas</h3>
            {sessions.length === 0 ? <p className={schoolTw.empty}>Nenhuma aula registrada.</p> : (
              <div className={schoolTw.list}>
                {sessions.slice(0, 20).map((session) => {
                  const records = attendances.filter((item) => item.sessionId === session.id);
                  const plan = lessonPlans.find((item) => item.classId === session.classId);
                  return (
                    <article key={session.id} className={schoolTw.row} data-testid={`school-session-${session.id}`}>
                      <div className="grid min-w-0 gap-1">
                        <strong className="truncate text-sm font-extrabold text-slate-950">{classLabel(session.classId)} · {dateLabel(session.sessionDate)}</strong>
                        <span className={schoolTw.note}>{plan?.title || "Sem título registrado"} · {records.length} presença(s)</span>
                        <div className="flex flex-wrap gap-1.5">
                          {records.slice(0, 6).map((record) => <span key={record.id} className={schoolTw.chip}>{shortName(nameOf(people, record.personId))}: {STATUS_LABEL[record.status] || record.status}</span>)}
                        </div>
                      </div>
                      <span className={session.status === "HELD" ? "text-xs font-extrabold text-emerald-600" : "text-xs font-extrabold text-slate-600"}>{session.status}</span>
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
          <div className={schoolTw.hero}>
            <div>
              <h2 className={schoolTw.heroTitle}>Financeiro por aluno e consolidado</h2>
              <p className={schoolTw.heroCopy}>Valores informados por pessoas, com recebimentos registrados. Nenhuma cobrança é reivindicada como enviada sem confirmação.</p>
            </div>
            <button type="button" className={schoolTw.buttonPrimary} disabled={!enrollments.length} onClick={() => openPayment()} data-testid="finance-register-receipt">
              <Wallet size={17} aria-hidden="true" /> Registrar recebimento
            </button>
          </div>
          <div className={schoolTw.metricGrid}>
            <MetricTile icon={<Wallet size={20} />} label="Recebido" value={money(paidCents)} hint="Soma dos recebimentos" testId="finance-paid" tone="green" />
            <MetricTile icon={<ClipboardCheck size={20} />} label="Valor contratado" value={money(contractCents)} hint="Soma dos contratos" testId="finance-contract" tone="blue" />
            <MetricTile icon={<AlertTriangle size={20} />} label="Em atraso" value={overdue} hint="Matrículas com parcelas vencidas" testId="finance-overdue" tone="red" />
            <MetricTile icon={<Clock3 size={20} />} label="Aulas restantes" value={remaining} hint="Saldo contratual" testId="finance-remaining" tone="amber" />
          </div>
          <BarChart title="Recebido por aluno (R$)" values={financeChart.map((item) => item.value)} captions={financeChart.map((item) => item.caption)} testId="finance-chart-students" />
          <div className={schoolTw.section}>
            <h3 className={schoolTw.sectionTitle}><UsersRound size={18} aria-hidden="true" /> Alunos</h3>
            {balances.length === 0 ? <p className={schoolTw.empty}>Nenhuma matrícula financeira encontrada.</p> : (
              <div className={schoolTw.list}>
                {balances.map((balance) => {
                  const student = students.find((item) => item.id === balance.studentId);
                  return (
                    <article key={balance.enrollmentId} className={schoolTw.row} data-testid={`finance-student-${balance.studentId}`}>
                      <div className="grid min-w-0 gap-1">
                        <strong className="truncate text-sm font-extrabold text-slate-950">{student?.name || "Aluno"}</strong>
                        <span className={schoolTw.note}>{classLabel(balance.classId)} · {balance.balance} aula(s) restante(s)</span>
                        <div className="flex flex-wrap gap-1.5">
                          <span className={schoolTw.chip}>Pago: {money(balance.paidCents || 0)}</span>
                          <span className={schoolTw.chip}>Mensalidade: {money(balance.tuition.amountCents)}</span>
                          {balance.tuition.nextDueDate ? <span className={schoolTw.chip}>Vence {dateLabel(balance.tuition.nextDueDate)}</span> : null}
                          {balance.asaasSubscriptionId ? <span className={schoolTw.chip}><Wallet size={13} aria-hidden="true" /> Assinatura no Asaas</span> : null}
                          {isInfinitePay ? (() => {
                            const charge = (balance.tuitionCharges || [])[0];
                            if (!charge) return <span className={schoolTw.chip}>Mensalidade InfinitePay ainda não gerada</span>;
                            if (charge.status === "PAID") return <span className={schoolTw.chip}>Pago{charge.paidMethod === "CASH" ? " em espécie" : " via InfinitePay"} · {charge.periodKey}</span>;
                            return <span className={schoolTw.chip}>Em aberto · {charge.periodKey}{charge.deliveryStatus === "FAILED" ? " · envio falhou" : charge.deliveryStatus === "SENT" ? " · link enviado" : ""}</span>;
                          })() : null}
                          {Number(balance.overdueInstallments || 0) > 0 ? <span className="rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-extrabold text-red-600">{balance.overdueInstallments} atraso(s)</span> : null}
                        </div>
                      </div>
                      <div className={schoolTw.actions}>
                        {isInfinitePay ? (
                          <>
                            <button type="button" className={schoolTw.buttonPrimary} disabled={busy} onClick={() => openPayment(balance.enrollmentId)} data-testid={`finance-cash-${balance.studentId}`}>Recebi em espécie</button>
                            <button type="button" className={schoolTw.button} disabled={busy} onClick={() => void generateTuitionCharge(balance.enrollmentId)} data-testid={`finance-tuition-link-${balance.studentId}`}>
                              <Wallet size={15} aria-hidden="true" /> Enviar link mensal
                            </button>
                            {(() => {
                              const charge = (balance.tuitionCharges || []).find((item) => item.status === "PAID" && item.paidMethod === "CASH");
                              return charge ? (
                                <button type="button" className={schoolTw.buttonSoft} disabled={busy} onClick={() => void reverseCashPayment(charge.id)}>Estornar espécie</button>
                              ) : null;
                            })()}
                          </>
                        ) : (
                          <button type="button" className={schoolTw.buttonPrimary} onClick={() => openPayment(balance.enrollmentId)}>Registrar recebimento</button>
                        )}
                        <button type="button" className={schoolTw.buttonSoft} disabled={busy} onClick={() => void markOverdue(balance.enrollmentId)}>Marcar atraso</button>
                        {!isInfinitePay && !balance.asaasSubscriptionId ? (
                          <button type="button" className={schoolTw.button} disabled={busy} onClick={() => void createSubscription(balance.enrollmentId)} data-testid={`finance-subscription-${balance.studentId}`}>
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
        <SchoolStudentRecord
          people={people}
          courses={courses}
          classes={classes}
          enrollments={enrollments}
          onChanged={() => load(false)}
        />
      ) : null}

      {tab === "enrollments" && !academic ? <SchoolEnrollmentsWorkspace /> : null}

      {sheet === "course" && selectedCourse ? (
        <SchoolSheet
          title={selectedCourse.name}
          subtitle={`${selectedCourse.level || "Curso"} · ${money(selectedCourse.tuitionAmountCents)}`}
          onClose={() => setSheet(null)}
          testId="school-course-sheet"
          footer={<button type="button" className={schoolTw.buttonPrimary} onClick={() => { setSheet(null); onTabChange("enrollments"); }}><Link2 size={17} aria-hidden="true" /> Criar link de matrícula</button>}
        >
          <div className="grid gap-3">
            <div className="grid h-40 place-items-center overflow-hidden rounded-xl border border-gray-100 bg-gradient-to-br from-amber-100 via-blue-50 to-slate-100">
              {selectedCourse.imageUrl ? (
                <img src={selectedCourse.imageUrl} alt={`Foto do curso ${selectedCourse.name}`} className="size-full object-cover" />
              ) : academic ? <GraduationCap size={44} aria-hidden="true" className="text-amber-600" /> : <Music2 size={44} aria-hidden="true" className="text-amber-600" />}
            </div>
            <p className="m-0 text-sm leading-relaxed text-slate-600">{selectedCourse.summary || "Este curso ainda não possui detalhes cadastrados."}</p>
            {selectedCourse.whatWillBeTaught ? (
              <section className="grid gap-1.5 rounded-xl border border-gray-100 bg-slate-50 p-4">
                <h3 className="m-0 text-sm font-extrabold text-slate-950">O que será Ensinado?</h3>
                <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{selectedCourse.whatWillBeTaught}</p>
              </section>
            ) : null}
            <div className="flex flex-wrap gap-1.5">
              {selectedCourse.durationLabel ? <span className={schoolTw.chip}><Clock3 size={13} aria-hidden="true" /> {selectedCourse.durationLabel}</span> : null}
              {selectedCourse.level ? <span className={schoolTw.chip}>{selectedCourse.level}</span> : null}
            </div>
            <div className={schoolTw.section}>
              <strong className="text-sm font-extrabold text-slate-950">Alunos deste curso</strong>
              {enrollments.filter((item) => classes.some((row) => row.id === item.classId && row.courseId === selectedCourse.id)).length === 0 ? (
                <p className={schoolTw.note}>Nenhum aluno matriculado neste curso.</p>
              ) : (
                <div className={schoolTw.list}>
                  {enrollments.filter((item) => classes.some((row) => row.id === item.classId && row.courseId === selectedCourse.id)).map((item) => (
                    <div key={item.id} className={schoolTw.row}>
                      <span className="text-sm font-bold text-slate-950">{nameOf(people, item.studentId)}</span>
                      <span className={schoolTw.note}>{classLabel(item.classId)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </SchoolSheet>
      ) : null}

      {sheet === "payment" ? (
        <SchoolSheet
          title={isInfinitePay ? "Recebi em espécie" : "Registrar recebimento"}
          subtitle={isInfinitePay ? "Confirme valor e data: a mensalidade fica paga e os lembretes param" : "Baixa informada por humano — nenhuma cobrança automática é executada"}
          onClose={() => setSheet(null)}
          testId="school-payment-sheet"
          footer={<button type="submit" form="school-payment-form" className={schoolTw.buttonPrimary} disabled={busy}>{busy ? "Salvando…" : isInfinitePay ? "Marcar como pago" : "Salvar recebimento"}</button>}
        >
          <form id="school-payment-form" className="grid gap-3" onSubmit={(event) => void submitPayment(event)}>
            <label className={schoolTw.label}>Matrícula
              <select className={schoolTw.select} required value={payment.enrollmentId} onChange={(event) => setPayment({ ...payment, enrollmentId: event.target.value })}>
                <option value="">Selecione</option>
                {enrollments.map((item) => <option key={item.id} value={item.id}>{nameOf(people, item.studentId)} — {classLabel(item.classId)}</option>)}
              </select>
            </label>
            {isInfinitePay ? (
              <label className={schoolTw.label}>Valor recebido em espécie (R$)
                <input className={schoolTw.input} inputMode="decimal" required value={payment.amountReais} onChange={(event) => setPayment({ ...payment, amountReais: event.target.value })} data-testid="cash-amount" />
              </label>
            ) : (
              <label className={schoolTw.label}>Valor recebido (centavos)
                <input className={schoolTw.input} type="number" min={1} required value={payment.amountCents} onChange={(event) => setPayment({ ...payment, amountCents: event.target.value })} />
              </label>
            )}
            <label className={schoolTw.label}>Data
              <input className={schoolTw.input} type="date" required value={payment.paidAt} onChange={(event) => setPayment({ ...payment, paidAt: event.target.value })} />
            </label>
            {isInfinitePay ? (
              <label className={schoolTw.label}>Observação (opcional)
                <input className={schoolTw.input} maxLength={240} value={payment.notes} onChange={(event) => setPayment({ ...payment, notes: event.target.value })} />
              </label>
            ) : (
              <>
                <label className={schoolTw.label}>Origem
                  <select className={schoolTw.select} value={payment.source} onChange={(event) => setPayment({ ...payment, source: event.target.value })}>
                    <option value="CASH">Informado por humano</option>
                    <option value="PROVIDER_CONFIRMED">Provedor confirmado</option>
                  </select>
                </label>
                <label className={schoolTw.label}>Referência externa
                  <input className={schoolTw.input} value={payment.externalReference} onChange={(event) => setPayment({ ...payment, externalReference: event.target.value })} />
                </label>
              </>
            )}
          </form>
        </SchoolSheet>
      ) : null}
    </section>
  );
}
