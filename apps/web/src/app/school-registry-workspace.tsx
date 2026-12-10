"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { cpfCnpjMask, moneyDigits, moneyMask, phoneMask } from "./school-masks";
import {
  BookOpen,
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  Download,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UsersRound,
} from "lucide-react";
import { CourseCard, SchoolSheet, schoolTwFor, segmentClassName, type Course } from "./school-ui";
import { FileManager } from "./file-manager";

type RegistryTab = "cadastros" | "alunos" | "cursos" | "professores";
type Entity = "student" | "course" | "teacher";
type DialogMode = "create" | "edit" | "view";

type StudentEnrollment = {
  id: string;
  status: string;
  classId: string;
  className?: string | null;
  courseId?: string | null;
  courseName?: string | null;
  weekday?: number | null;
  startTime?: string | null;
  period?: string | null;
  tuitionAmountCents?: number | null;
  tuitionCycle?: string | null;
  contractPeriod?: string | null;
  contractedSessions?: number | null;
  asaasSubscriptionId?: string | null;
  asaasSyncStatus?: string | null;
};

type Student = {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  cpf?: string | null;
  addressLine?: string | null;
  notes?: string | null;
  active: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
  enrollments?: StudentEnrollment[];
};

type Teacher = {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  cpf?: string | null;
  formation?: string | null;
  notes?: string | null;
  active: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
};

type RegistryCourse = Course & { active: boolean; createdAt?: string | null; updatedAt?: string | null; enrolledStudents?: number; enrolledStudentList?: Array<{ id: string; name: string }> };

type Row = Student | Teacher | RegistryCourse;
type Dialog = { entity: Entity; mode: DialogMode; row?: Row } | null;
type ConfirmDelete = { entity: Entity; id: string; name: string } | null;

/** Resposta paginada do cadastro escolar: total real, não estimado na tela. */
type RegistryList<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
};

/** Tamanhos de página oferecidos, sempre de 30 em 30. */
const LIST_PAGE_SIZES = [30, 60, 90, 120];
const DEFAULT_PAGE_SIZE = 30;

/** Retorno real da importação Asaas → alunos; nenhum contador é estimado na tela. */
type AsaasImportResult = {
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  ambiguous: number;
  pages: number;
  total: number;
  environment: string;
};

const emptyStudent: Record<string, string> = {
  name: "", email: "", phone: "", cpf: "", addressLine: "", notes: "", active: "true",
};
const emptyTeacher: Record<string, string> = {
  name: "", email: "", phone: "", cpf: "", formation: "", notes: "", active: "true",
};
const emptyCourse: Record<string, string> = {
  name: "", summary: "", whatWillBeTaught: "", level: "", durationLabel: "",
  tuitionAmountCents: "", imageUrl: "", active: "true",
};

const fieldTw = "grid gap-1.5 text-xs font-bold text-slate-600";
const inputTw = "min-h-11 w-full rounded-xl border border-gray-200 bg-zinc-100 px-3 py-2 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-600";
const smallButtonTw = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-slate-700 transition-colors hover:border-blue-600 hover:text-blue-700";
const dangerButtonTw = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-red-100 bg-red-100 px-2.5 text-xs font-bold text-red-600 transition-colors hover:border-red-600";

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

const when = (value?: string | null) => {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleDateString("pt-BR");
};

const entityLabel = (entity: Entity) => entity === "student" ? "aluno" : entity === "teacher" ? "professor" : "curso";
const entityLabelCap = (entity: Entity) => entity === "student" ? "Aluno" : entity === "teacher" ? "Professor" : "Curso";
const entityPath = (entity: Entity) => entity === "student" ? "students" : entity === "teacher" ? "teachers" : "courses";

/**
 * Rodapé comum das listas: total, quantidade por página, o que já passou e o
 * que resta. O tamanho da página é escolha da pessoa, de 30 em 30.
 */
function ListPager({
  page, pages, total, pageSize, onPage, onPageSize, testId, segmentId,
}: {
  page: number;
  pages: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
  testId: string;
  segmentId?: string;
}) {
  const tw = schoolTwFor(segmentId);
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const remaining = Math.max(0, total - to);
  return (
    <div className={tw.pager} data-testid={testId}>
      <p className={tw.pagerInfo} data-testid={`${testId}-count`}>
        {from}–{to} de {total} · {pageSize} por página · restam {remaining}
      </p>
      <div className={tw.pagerGroup}>
        <label className={tw.pagerLabel}>
          Por página
          <select
            className={tw.pagerSelect}
            value={pageSize}
            onChange={(event) => onPageSize(Number(event.target.value))}
            aria-label="Registros por página"
            data-testid={`${testId}-size`}
          >
            {LIST_PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <button type="button" className={tw.pagerButton} onClick={() => onPage(page - 1)} disabled={page <= 1} data-testid={`${testId}-prev`}>
          <ChevronLeft size={14} aria-hidden="true" /> Anterior
        </button>
        <span className={tw.pagerInfo} data-testid={`${testId}-page`}>Página {page} de {pages}</span>
        <button type="button" className={tw.pagerButton} onClick={() => onPage(page + 1)} disabled={page >= pages} data-testid={`${testId}-next`}>
          Próxima <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Cadastros escolares únicos da escola: cada janela abre, edita, visualiza ou exclui um registro do tenant. */
export function SchoolRegistryWorkspace({
  schoolName = "",
  initialTab = "cadastros",
  onOpenEnrollments,
  paymentProvider = "",
  segmentId = "",
}: {
  schoolName?: string;
  initialTab?: RegistryTab;
  onOpenEnrollments?: () => void;
  paymentProvider?: string;
  segmentId?: string;
}) {
  const tw = schoolTwFor(segmentId);
  // Deny-by-default: Asaas só aparece com Asaas contratado (Fermata).
  const isAsaas = paymentProvider === "ASAAS";
  const [tab, setTab] = useState<RegistryTab>(initialTab);
  const dedicated = initialTab === "alunos" || initialTab === "cursos" || initialTab === "professores";
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [courses, setCourses] = useState<RegistryCourse[]>([]);
  const [brand, setBrand] = useState<{ logoLight?: string; logoDark?: string }>({});
  const [theme, setTheme] = useState("hybrid");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [studentPage, setStudentPage] = useState(1);
  const [coursePage, setCoursePage] = useState(1);
  const [teacherPage, setTeacherPage] = useState(1);
  const [totals, setTotals] = useState({ students: 0, courses: 0, teachers: 0 });
  const [pageCounts, setPageCounts] = useState({ students: 1, courses: 1, teachers: 1 });
  const [dialog, setDialog] = useState<Dialog>(null);
  const [showFileManager, setShowFileManager] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDelete>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<AsaasImportResult | null>(null);
  const [importError, setImportError] = useState("");
  const [enrollStudent, setEnrollStudent] = useState<Student | null>(null);
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [enrollError, setEnrollError] = useState("");
  const [enrollNotice, setEnrollNotice] = useState("");
  const [enrollForm, setEnrollForm] = useState({
    courseId: "", teacherId: "", period: "MANHA", contractedSessions: "4", contractTotalCents: "0",
    tuitionAmountCents: "", tuitionNextDueDate: "", tuitionCycle: "MONTHLY", contractPeriod: "MONTHLY",
    billingMode: "STUDENT", description: "", discountValue: "", discountType: "PERCENTAGE", discountDueDateLimitDays: "0",
    interestValue: "", fineValue: "", fineType: "PERCENTAGE", createAsaas: "no",
  });

  const listUrl = useCallback((path: string, page: number) => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (search) params.set("search", search);
    return `school-registry/${path}?${params.toString()}`;
  }, [pageSize, search]);

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setError("");
    const [studentsResult, teachersResult, coursesResult, brandResult] = await Promise.allSettled([
      api<RegistryList<Student>>(listUrl("students", studentPage)),
      api<RegistryList<Teacher>>(listUrl("teachers", teacherPage)),
      api<RegistryList<RegistryCourse>>(listUrl("courses", coursePage)),
      api<{ logoLight?: string; logoDark?: string }>("contacts/brand-settings"),
    ]);
    // Uma resposta antiga não pode sobrescrever a página atual.
    if (seq !== loadSeq.current) return;
    if (studentsResult.status === "fulfilled") {
      const value = studentsResult.value;
      setStudents(value.items || []);
      setTotals((current) => ({ ...current, students: value.total || 0 }));
      setPageCounts((current) => ({ ...current, students: value.pages || 1 }));
      if (value.page !== studentPage) setStudentPage(value.page);
    } else setError(studentsResult.reason instanceof Error ? studentsResult.reason.message : "Não foi possível carregar os alunos.");
    if (teachersResult.status === "fulfilled") {
      const value = teachersResult.value;
      setTeachers(value.items || []);
      setTotals((current) => ({ ...current, teachers: value.total || 0 }));
      setPageCounts((current) => ({ ...current, teachers: value.pages || 1 }));
      if (value.page !== teacherPage) setTeacherPage(value.page);
    } else setError(teachersResult.reason instanceof Error ? teachersResult.reason.message : "Não foi possível carregar os professores.");
    if (coursesResult.status === "fulfilled") {
      const value = coursesResult.value;
      setCourses(value.items || []);
      setTotals((current) => ({ ...current, courses: value.total || 0 }));
      setPageCounts((current) => ({ ...current, courses: value.pages || 1 }));
      if (value.page !== coursePage) setCoursePage(value.page);
    } else setError(coursesResult.reason instanceof Error ? coursesResult.reason.message : "Não foi possível carregar os cursos.");
    if (brandResult.status === "fulfilled") setBrand(brandResult.value || {});
  }, [listUrl, studentPage, teacherPage, coursePage]);

  // Mantém a recarga mais recente disponível para efeitos que rodam uma única vez.
  const reloadRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => { reloadRef.current = load; }, [load]);

  useEffect(() => { void load(); }, [load]);

  // Busca no servidor, com uma pequena espera para não consultar a cada tecla.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query.trim());
      setStudentPage(1);
      setCoursePage(1);
      setTeacherPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Capas padrão são conferidas uma única vez por abertura da tela.
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const snapshot = await api<{ defaultCoursesStale?: number }>("school/snapshot");
        if (!active || (snapshot?.defaultCoursesStale || 0) <= 0) return;
        const seeded = await api<{ updated?: number }>("school/seed-default-courses", { method: "POST" });
        if (!active) return;
        if (seeded.updated) setNotice(`${seeded.updated} capas padrão atualizadas.`);
        await reloadRef.current();
      } catch { /* seed é best-effort; a lista já foi carregada */ }
    })();
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const sync = () => setTheme(document.documentElement.dataset.theme || "hybrid");
    sync();
    window.addEventListener("vexora:brand-updated", sync);
    return () => window.removeEventListener("vexora:brand-updated", sync);
  }, []);

  const logo = theme === "light" ? brand.logoLight : brand.logoDark;
  const restoreCovers = async () => {
    if (!window.confirm("Restaurar as 9 capas padrão? A capa atual desses cursos será substituída pela arte do produto.")) return;
    setBusy(true);
    setError("");
    try {
      const seeded = await api<{ updated?: number }>("school/seed-default-courses", {
        method: "POST",
        body: JSON.stringify({ forceCovers: true }),
      });
      setNotice(seeded.updated ? `${seeded.updated} capas padrão restauradas.` : "As capas padrão já estavam atualizadas.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível restaurar as capas padrão.");
    } finally {
      setBusy(false);
    }
  };

  const openDialog = (entity: Entity, mode: DialogMode, row?: Row) => {
    setError("");
    setNotice("");
    setShowFileManager(false);
    setDialog({ entity, mode, row });
    if (mode === "view" || !row) {
      setForm(entity === "student" ? { ...emptyStudent } : entity === "teacher" ? { ...emptyTeacher } : { ...emptyCourse });
      return;
    }
    if (entity === "student") {
      const s = row as Student;
      setForm({ name: s.name || "", email: s.email || "", phone: s.phone || "", cpf: s.cpf || "", addressLine: s.addressLine || "", notes: s.notes || "", active: s.active === false ? "false" : "true" });
    } else if (entity === "teacher") {
      const t = row as Teacher;
      setForm({ name: t.name || "", email: t.email || "", phone: t.phone || "", cpf: t.cpf || "", formation: t.formation || "", notes: t.notes || "", active: t.active === false ? "false" : "true" });
    } else {
      const c = row as RegistryCourse;
      setForm({ name: c.name || "", summary: c.summary || "", whatWillBeTaught: c.whatWillBeTaught || "", level: c.level || "", durationLabel: c.durationLabel || "", tuitionAmountCents: c.tuitionAmountCents == null ? "" : String(c.tuitionAmountCents), imageUrl: c.imageUrl || "", active: c.active === false ? "false" : "true" });
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!dialog || dialog.mode === "view") return;
    const path = entityPath(dialog.entity);
    const payload = dialog.entity === "student"
      ? { name: form.name, email: form.email || null, phone: /\d/.test(form.phone || "") ? form.phone : null, cpf: form.cpf || null, addressLine: form.addressLine || null, notes: form.notes || null, active: form.active !== "false" }
      : dialog.entity === "teacher"
        ? { name: form.name, email: form.email || null, phone: /\d/.test(form.phone || "") ? form.phone : null, cpf: form.cpf || null, formation: form.formation || null, notes: form.notes || null, active: form.active !== "false" }
        : { name: form.name, summary: form.summary || null, whatWillBeTaught: form.whatWillBeTaught || null, level: form.level || null, durationLabel: form.durationLabel || null, tuitionAmountCents: form.tuitionAmountCents === "" ? null : Number(form.tuitionAmountCents), imageUrl: form.imageUrl || null, active: form.active !== "false" };
    setBusy(true);
    setError("");
    try {
      const target = dialog.mode === "create" ? `school-registry/${path}` : `school-registry/${path}/${dialog.row?.id}`;
      await api(target, { method: dialog.mode === "create" ? "POST" : "PATCH", body: JSON.stringify(payload) });
      const label = entityLabelCap(dialog.entity);
      setNotice(dialog.mode === "create" ? `${label} cadastrado nesta escola.` : `Dados do ${entityLabel(dialog.entity)} atualizados nesta escola.`);
      setDialog(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar o cadastro.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    setError("");
    try {
      await api(`school-registry/${entityPath(confirmDelete.entity)}/${confirmDelete.id}`, { method: "DELETE" });
      setNotice(`${entityLabelCap(confirmDelete.entity)} excluído do cadastro da escola.`);
      setConfirmDelete(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível excluir o cadastro.");
    } finally {
      setBusy(false);
    }
  };

  const openEnroll = (student: Student) => {
    setEnrollStudent(student);
    setEnrollError("");
    setEnrollNotice("");
    const defaultCourse = courses.find((c) => c.active !== false) || courses[0];
    setEnrollForm({
      courseId: defaultCourse?.id || "",
      teacherId: teachers.find((t) => t.active !== false)?.id || "",
      period: "MANHA",
      contractedSessions: "4",
      contractTotalCents: defaultCourse?.tuitionAmountCents != null ? String(defaultCourse.tuitionAmountCents) : "0",
      tuitionAmountCents: defaultCourse?.tuitionAmountCents != null ? String(defaultCourse.tuitionAmountCents) : "",
      tuitionNextDueDate: "",
      tuitionCycle: "MONTHLY",
      contractPeriod: "MONTHLY",
      billingMode: "STUDENT",
      description: defaultCourse?.name || "",
      discountValue: "",
      discountType: "PERCENTAGE",
      discountDueDateLimitDays: "0",
      interestValue: "",
      fineValue: "",
      fineType: "PERCENTAGE",
      createAsaas: "no",
    });
  };

  const submitEnroll = async (event: FormEvent) => {
    event.preventDefault();
    if (!enrollStudent) return;
    setEnrollBusy(true);
    setEnrollError("");
    setEnrollNotice("");
    try {
      const course = courses.find((c) => c.id === enrollForm.courseId);
      const teacher = teachers.find((t) => t.id === enrollForm.teacherId);
      const payload: Record<string, unknown> = {
        kind: "ENROLLMENT",
        studentId: enrollStudent.id,
        courseId: enrollForm.courseId,
        teacherId: enrollForm.teacherId,
        name: `${enrollStudent.name} - ${course?.name || "Curso"}`.slice(0, 120),
        weekday: 1,
        startTime: "08:00",
        durationMinutes: 60,
        period: enrollForm.period || null,
        contractedSessions: Number(enrollForm.contractedSessions || 1),
        purchasedSessions: 0,
        contractTotalCents: Number(enrollForm.contractTotalCents || 0),
        tuitionCycle: enrollForm.tuitionCycle || "MONTHLY",
        contractPeriod: enrollForm.contractPeriod || null,
        billingMode: enrollForm.billingMode || "STUDENT",
      };
      const tuition = enrollForm.tuitionAmountCents === "" ? null : Number(enrollForm.tuitionAmountCents);
      if (tuition !== null && !Number.isNaN(tuition)) payload.tuitionAmountCents = tuition;
      if (enrollForm.tuitionNextDueDate) payload.tuitionNextDueDate = enrollForm.tuitionNextDueDate;
      const created = await api<any>("school/records", { method: "POST", body: JSON.stringify(payload) });
      const enrollmentId = created?.id;
      if (isAsaas && enrollForm.createAsaas === "yes" && enrollmentId) {
        const subPayload: Record<string, unknown> = {
          description: enrollForm.description || course?.name || "Mensalidade escolar",
          cycle: enrollForm.tuitionCycle || "MONTHLY",
        };
        if (tuition !== null && !Number.isNaN(tuition)) subPayload.value = tuition / 100;
        if (enrollForm.tuitionNextDueDate) subPayload.nextDueDate = enrollForm.tuitionNextDueDate;
        const dv = Number(enrollForm.discountValue);
        if (Number.isFinite(dv) && dv > 0) subPayload.discount = { value: dv, type: enrollForm.discountType, dueDateLimitDays: Number(enrollForm.discountDueDateLimitDays || 0) };
        const iv = Number(enrollForm.interestValue);
        if (Number.isFinite(iv) && iv > 0) subPayload.interest = { value: iv };
        const fv = Number(enrollForm.fineValue);
        if (Number.isFinite(fv) && fv > 0) subPayload.fine = { value: fv, type: enrollForm.fineType };
        await api(`school/enrollments/${enrollmentId}/subscription`, { method: "POST", body: JSON.stringify(subPayload) });
        setEnrollNotice(`Matrícula criada e assinatura no Asaas solicitada para ${enrollStudent.name}. Confirme no Asaas antes de considerar cobrança ativa.`);
      } else {
        setEnrollNotice(isAsaas ? `Matrícula criada para ${enrollStudent.name}. Nenhuma assinatura/cobrança no Asaas foi criada por esta ação.` : `Matrícula criada para ${enrollStudent.name}.`);
      }
      setEnrollStudent(null);
      await load();
    } catch (caught) {
      setEnrollError(caught instanceof Error ? caught.message : "Não foi possível matricular o aluno.");
    } finally {
      setEnrollBusy(false);
    }
  };

  const openImport = () => {
    setImportResult(null);
    setImportError("");
    setImportOpen(true);
  };

  const runImport = async () => {
    setImportBusy(true);
    setImportError("");
    setImportResult(null);
    setNotice("");
    try {
      const result = await api<AsaasImportResult>("integrations/asaas/customers/sync-students", { method: "POST" });
      setImportResult(result);
      setNotice(`Importação do Asaas concluída: ${result.created} criado(s), ${result.updated} atualizado(s), ${result.skipped} ignorado(s), ${result.ambiguous} ambíguo(s).`);
      try {
        await load();
      } catch {
        /* A importação já terminou; a lista é recarregada na próxima abertura da tela. */
      }
    } catch (caught) {
      setImportError(caught instanceof Error ? caught.message : "Não foi possível importar os clientes do Asaas.");
    } finally {
      setImportBusy(false);
    }
  };

  const resetPages = () => {
    setStudentPage(1);
    setCoursePage(1);
    setTeacherPage(1);
  };

  const openTab = (next: RegistryTab) => {
    setTab(next);
    setQuery("");
    setSearch("");
    resetPages();
  };

  const changePageSize = (size: number) => {
    setPageSize(size);
    resetPages();
  };

  const tabs: Array<{ id: RegistryTab; label: string; icon: typeof ClipboardList }> = [
    { id: "cadastros", label: "Cadastros", icon: ClipboardList },
    { id: "alunos", label: "Alunos", icon: UsersRound },
    { id: "cursos", label: "Cursos", icon: BookOpen },
    { id: "professores", label: "Professores", icon: BriefcaseBusiness },
  ];
  const title = tab === "cadastros" ? "Cadastros" : tab === "alunos" ? "Alunos" : tab === "cursos" ? "Cursos" : "Professores";
  const subtitle = tab === "cadastros"
    ? "Cadastros da escola: alunos, cursos e professores em janelas separadas."
    : tab === "alunos"
      ? "Lista de alunos da escola. Abra a ficha para ver todos os detalhes."
      : tab === "cursos"
        ? "Todos os cursos cadastrados na escola, com ficha completa e gestão."
        : "Professores cadastrados na escola, com ficha completa e gestão.";

  return (
    <section className={tw.shell} aria-label="Cadastros escolares" data-testid="school-registry-workspace">
      {error ? <p role="alert" className={segmentClassName(segmentId, "rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600")}>{error}</p> : null}
      {notice ? <p role="status" className={segmentClassName(segmentId, "rounded-xl border border-emerald-100 bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-700")}>{notice}</p> : null}

      <div className={tw.pageHeader}>
        <div className="grid min-w-0 gap-1">
          <p className={segmentClassName(segmentId, "text-xs font-extrabold uppercase tracking-widest text-orange-600")}>{schoolName || "Sua escola"}</p>
          <h2 className={tw.pageHeaderTitle}>{title}</h2>
          <p className={tw.pageHeaderCopy}>{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {logo ? <img src={logo} alt="Logo da escola" className="max-h-12 max-w-40 object-contain" /> : <span className={segmentClassName(segmentId, "grid size-11 place-items-center rounded-xl bg-blue-600 text-sm font-extrabold text-white")}>{(schoolName.trim()[0]||"E").toUpperCase()}</span>}
        </div>
      </div>

      {!dedicated ? (
      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Menus de cadastro" data-testid="school-registry-tabs">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={tab === item.id ? tw.chipActive : tw.chip}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => openTab(item.id)}
              data-testid={`school-registry-tab-${item.id}`}
            >
              <Icon size={15} aria-hidden="true" /> {item.label}
            </button>
          );
        })}
      </nav>
      ) : null}

      {tab === "cadastros" ? (
        <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="school-registry-overview">
          <article className={tw.card}>
            <span className={tw.metricIcon} aria-hidden="true"><UsersRound size={20} /></span>
            <h3 className={tw.sectionTitle}>Alunos</h3>
            <p className={tw.note}>{totals.students} aluno(s) cadastrado(s) nesta escola.</p>
            <div className={tw.actions}>
              <button type="button" className={tw.buttonSoft} onClick={() => openTab("alunos")}>Abrir alunos</button>
              <button type="button" className={tw.button} onClick={() => { openTab("alunos"); openDialog("student", "create"); }} data-testid="school-registry-overview-student-create">Novo aluno</button>
            </div>
          </article>
          <article className={tw.card}>
            <span className={tw.metricIcon} aria-hidden="true"><BookOpen size={20} /></span>
            <h3 className={tw.sectionTitle}>Cursos</h3>
            <p className={tw.note}>{totals.courses} curso(s) cadastrado(s) nesta escola.</p>
            <div className={tw.actions}>
              <button type="button" className={tw.buttonSoft} onClick={() => openTab("cursos")}>Abrir cursos</button>
              <button type="button" className={tw.button} onClick={() => { openTab("cursos"); openDialog("course", "create"); }} data-testid="school-registry-overview-course-create">Novo curso</button>
            </div>
          </article>
          <article className={tw.card}>
            <span className={tw.metricIcon} aria-hidden="true"><BriefcaseBusiness size={20} /></span>
            <h3 className={tw.sectionTitle}>Professores</h3>
            <p className={tw.note}>{totals.teachers} professor(es) cadastrado(s) nesta escola.</p>
            <div className={tw.actions}>
              <button type="button" className={tw.buttonSoft} onClick={() => openTab("professores")}>Abrir professores</button>
              <button type="button" className={tw.button} onClick={() => { openTab("professores"); openDialog("teacher", "create"); }} data-testid="school-registry-overview-teacher-create">Novo professor</button>
            </div>
          </article>
        </div>
        </>
      ) : null}

      {tab === "alunos" ? (
        <div className="grid gap-3" data-testid="school-registry-students">
          <div className={tw.sectionHead}>
            <label className="relative w-full max-w-xs">
              <Search size={16} aria-hidden="true" className={segmentClassName(segmentId, "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400")} />
              <input className={`${tw.input} pl-9`} placeholder="Buscar aluno" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar aluno" data-testid="school-registry-student-search" />
            </label>
            <div className={tw.actions}>
              {isAsaas ? <button type="button" className={tw.buttonSoft} onClick={openImport} data-testid="school-registry-student-import-asaas">
                <Download size={16} aria-hidden="true" /> Importar do Asaas
              </button> : null}
              <button type="button" className={tw.button} onClick={() => openDialog("student", "create")} data-testid="school-registry-student-create">
                <Plus size={16} aria-hidden="true" /> Novo aluno
              </button>
            </div>
          </div>
          {students.length === 0 ? <p className={tw.empty}>{search ? `Nenhum aluno encontrado para "${search}".` : "Nenhum aluno cadastrado nesta escola."}</p> : (
            <div className={tw.list}>
              {students.map((student) => (
                <article key={student.id} className={tw.row} data-testid={`school-registry-student-${student.id}`}>
                  <div className="grid min-w-0 gap-1">
                    <strong className={segmentClassName(segmentId, "truncate text-sm font-extrabold text-slate-950")}>{student.name}</strong>
                    <p className={tw.note}>{student.email || "Sem e-mail"} · {student.phone || "Sem telefone"}</p>
                    <p className={tw.note}>{student.active === false ? "Inativo" : "Ativo"} · atualizado em {when(student.updatedAt)}</p>
                    {(student.enrollments?.length ?? 0) > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1.5" data-testid={`student-enrollments-${student.id}`}>
                        {student.enrollments!.map((en) => (
                          <span key={en.id} className={segmentClassName(segmentId, "inline-flex items-center rounded-full border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-[11px] font-semibold text-cyan-900")}>
                            {en.courseName || "Curso"}{en.period ? ` · ${en.period}` : ""}{en.tuitionAmountCents != null ? ` · R$ ${(en.tuitionAmountCents / 100).toFixed(2).replace(".", ",")}` : ""}{isAsaas && en.asaasSubscriptionId ? " · Asaas" : ""}
                          </span>
                        ))}
                      </div>
                    ) : <p className={tw.note}>Sem matrícula cadastrada.</p>}
                  </div>
                  <div className={tw.actions}>
                    <button type="button" className={segmentClassName(segmentId, smallButtonTw)} onClick={() => openEnroll(student)} aria-label={`Matricular ${student.name}`} data-testid={`student-enroll-${student.id}`}><Plus size={14} aria-hidden="true" /> Matricular</button>
                    <button type="button" className={segmentClassName(segmentId, smallButtonTw)} onClick={() => openDialog("student", "view", student)} aria-label={`Ver ficha de ${student.name}`} data-testid={`student-view-${student.id}`}><Eye size={14} aria-hidden="true" /> Ver ficha</button>
                    <button type="button" className={segmentClassName(segmentId, smallButtonTw)} onClick={() => openDialog("student", "edit", student)} aria-label={`Editar ${student.name}`} data-testid={`student-edit-${student.id}`}><Pencil size={14} aria-hidden="true" /> Editar</button>
                    <button type="button" className={segmentClassName(segmentId, dangerButtonTw)} onClick={() => setConfirmDelete({ entity: "student", id: student.id, name: student.name })} aria-label={`Excluir ${student.name}`} data-testid={`student-delete-${student.id}`}><Trash2 size={14} aria-hidden="true" /> Excluir</button>
                  </div>
                </article>
              ))}
            </div>
          )}
          {totals.students > 0 ? (
            <ListPager segmentId={segmentId}
              page={studentPage}
              pages={pageCounts.students}
              total={totals.students}
              pageSize={pageSize}
              onPage={setStudentPage}
              onPageSize={changePageSize}
              testId="school-registry-students-pager"
            />
          ) : null}
        </div>
      ) : null}

      {tab === "cursos" ? (
        <div className="grid gap-3" data-testid="school-registry-courses">
          <div className={tw.sectionHead}>
            <label className="relative w-full max-w-xs">
              <Search size={16} aria-hidden="true" className={segmentClassName(segmentId, "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400")} />
              <input className={`${tw.input} pl-9`} placeholder="Buscar curso" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar curso" data-testid="school-registry-course-search" />
            </label>
            <button type="button" className={tw.buttonSoft} onClick={() => void restoreCovers()} disabled={busy} data-testid="school-registry-course-restore-covers">
              <RefreshCw size={16} aria-hidden="true" /> Restaurar capas
            </button>
            <button type="button" className={tw.button} onClick={() => openDialog("course", "create")} data-testid="school-registry-course-create">
              <Plus size={16} aria-hidden="true" /> Novo curso
            </button>
          </div>
          {courses.length === 0 ? <p className={tw.empty}>{search ? `Nenhum curso encontrado para "${search}".` : "Nenhum curso cadastrado nesta escola."}</p> : (
            <div className={tw.grid}>
              {courses.map((course) => (
                <div className="grid min-w-0 gap-2" key={course.id} data-testid={`school-registry-course-${course.id}`}>
                  <CourseCard segmentId={segmentId}
                    course={course}
                    classInfo={`${course.enrolledStudents ?? 0} aluno(s) matriculado(s)`}
                    onOpen={() => openDialog("course", "view", course)}
                  />
                  <div className="flex flex-wrap gap-2" data-testid={`school-registry-course-actions-${course.id}`}>
                    {onOpenEnrollments ? <button type="button" className={segmentClassName(segmentId, smallButtonTw)} onClick={onOpenEnrollments} aria-label={`Criar link de matrícula para ${course.name}`} data-testid={`course-enroll-${course.id}`}><GraduationCap size={14} aria-hidden="true" /> Matricular</button> : null}
                    <button type="button" className={segmentClassName(segmentId, smallButtonTw)} onClick={() => openDialog("course", "edit", course)} aria-label={`Editar ${course.name}`} data-testid={`course-edit-${course.id}`}><Pencil size={14} aria-hidden="true" /> Editar</button>
                    <button type="button" className={segmentClassName(segmentId, dangerButtonTw)} onClick={() => setConfirmDelete({ entity: "course", id: course.id, name: course.name })} aria-label={`Excluir ${course.name}`} data-testid={`course-delete-${course.id}`}><Trash2 size={14} aria-hidden="true" /> Excluir</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {totals.courses > 0 ? (
            <ListPager segmentId={segmentId}
              page={coursePage}
              pages={pageCounts.courses}
              total={totals.courses}
              pageSize={pageSize}
              onPage={setCoursePage}
              onPageSize={changePageSize}
              testId="school-registry-courses-pager"
            />
          ) : null}
        </div>
      ) : null}

      {tab === "professores" ? (
        <div className="grid gap-3" data-testid="school-registry-teachers">
          <div className={tw.sectionHead}>
            <label className="relative w-full max-w-xs">
              <Search size={16} aria-hidden="true" className={segmentClassName(segmentId, "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400")} />
              <input className={`${tw.input} pl-9`} placeholder="Buscar professor" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar professor" data-testid="school-registry-teacher-search" />
            </label>
            <button type="button" className={tw.button} onClick={() => openDialog("teacher", "create")} data-testid="school-registry-teacher-create">
              <Plus size={16} aria-hidden="true" /> Novo professor
            </button>
          </div>
          {teachers.length === 0 ? <p className={tw.empty}>{search ? `Nenhum professor encontrado para "${search}".` : "Nenhum professor cadastrado nesta escola."}</p> : (
            <div className={tw.list}>
              {teachers.map((teacher) => (
                <article key={teacher.id} className={tw.row} data-testid={`school-registry-teacher-${teacher.id}`}>
                  <div className="grid min-w-0 gap-1">
                    <strong className={segmentClassName(segmentId, "truncate text-sm font-extrabold text-slate-950")}>{teacher.name}</strong>
                    <p className={tw.note}>{teacher.formation || "Formação não informada"} · {teacher.email || "Sem e-mail"}</p>
                    <p className={tw.note}>{teacher.active === false ? "Inativo" : "Ativo"} · atualizado em {when(teacher.updatedAt)}</p>
                  </div>
                  <div className={tw.actions}>
                    <button type="button" className={segmentClassName(segmentId, smallButtonTw)} onClick={() => openDialog("teacher", "view", teacher)} aria-label={`Ver ficha de ${teacher.name}`} data-testid={`teacher-view-${teacher.id}`}><Eye size={14} aria-hidden="true" /> Ver ficha</button>
                    <button type="button" className={segmentClassName(segmentId, smallButtonTw)} onClick={() => openDialog("teacher", "edit", teacher)} aria-label={`Editar ${teacher.name}`} data-testid={`teacher-edit-${teacher.id}`}><Pencil size={14} aria-hidden="true" /> Editar</button>
                    <button type="button" className={segmentClassName(segmentId, dangerButtonTw)} onClick={() => setConfirmDelete({ entity: "teacher", id: teacher.id, name: teacher.name })} aria-label={`Excluir ${teacher.name}`} data-testid={`teacher-delete-${teacher.id}`}><Trash2 size={14} aria-hidden="true" /> Excluir</button>
                  </div>
                </article>
              ))}
            </div>
          )}
          {totals.teachers > 0 ? (
            <ListPager segmentId={segmentId}
              page={teacherPage}
              pages={pageCounts.teachers}
              total={totals.teachers}
              pageSize={pageSize}
              onPage={setTeacherPage}
              onPageSize={changePageSize}
              testId="school-registry-teachers-pager"
            />
          ) : null}
        </div>
      ) : null}

      {dialog ? (
        <SchoolSheet segmentId={segmentId}
          title={dialog.mode === "create"
            ? `Novo ${entityLabel(dialog.entity)}`
            : dialog.mode === "edit"
              ? `Editar ${entityLabel(dialog.entity)}`
              : dialog.entity === "course" ? "Detalhes do curso" : `Ficha do ${entityLabel(dialog.entity)}`}
          subtitle="Cadastro único da escola — o que você salvar aqui aparece em todas as listas."
          logo={logo}
          onClose={() => setDialog(null)}
          testId="school-registry-sheet"
          footer={<>
            <button type="button" className={tw.buttonSoft} onClick={() => setDialog(null)}>Fechar</button>
            {dialog.mode === "view" ? (
              <button type="button" className={tw.button} onClick={() => openDialog(dialog.entity, "edit", dialog.row)}>Editar</button>
            ) : (
              <button type="submit" form="school-registry-form" className={tw.buttonPrimary} disabled={busy} data-testid="school-registry-save">
                {busy ? "Salvando…" : "Salvar cadastro"}
              </button>
            )}
          </>}
        >
          {dialog.mode === "view" && dialog.row ? (
            <div className="grid gap-3" data-testid="school-registry-details">
              <dl className="grid gap-3">
              {(dialog.entity === "student" ? [
                ["Nome", (dialog.row as Student).name],
                ["E-mail", (dialog.row as Student).email || "—"],
                ["Telefone", (dialog.row as Student).phone || "—"],
                ["CPF", (dialog.row as Student).cpf || "—"],
                ["Endereço", (dialog.row as Student).addressLine || "—"],
                ["Observações", (dialog.row as Student).notes || "—"],
                ["Situação", (dialog.row as Student).active === false ? "Inativo" : "Ativo"],
              ] : dialog.entity === "teacher" ? [
                ["Nome", (dialog.row as Teacher).name],
                ["E-mail", (dialog.row as Teacher).email || "—"],
                ["Telefone", (dialog.row as Teacher).phone || "—"],
                ["CPF", (dialog.row as Teacher).cpf || "—"],
                ["Formação", (dialog.row as Teacher).formation || "—"],
                ["Observações", (dialog.row as Teacher).notes || "—"],
                ["Situação", (dialog.row as Teacher).active === false ? "Inativo" : "Ativo"],
              ] : [
                ["Nome", (dialog.row as RegistryCourse).name],
                ["Descrição", (dialog.row as RegistryCourse).summary || "—"],
                ["O que será Ensinado?", (dialog.row as RegistryCourse).whatWillBeTaught || "—"],
                ["Nível", (dialog.row as RegistryCourse).level || "—"],
                ["Duração", (dialog.row as RegistryCourse).durationLabel || "—"],
                ["Mensalidade", (dialog.row as RegistryCourse).tuitionAmountCents == null ? "Sob consulta" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((dialog.row as RegistryCourse).tuitionAmountCents! / 100)],
                ["Alunos matriculados", String((dialog.row as RegistryCourse).enrolledStudents ?? 0)],
                ["Situação", (dialog.row as RegistryCourse).active === false ? "Inativo" : "Ativo"],
              ] as Array<[string, string]>).map(([label, value]) => (
                <div className={segmentClassName(segmentId, "grid gap-1 rounded-xl border border-gray-100 bg-slate-50 p-3")} key={label}>
                  <dt className={segmentClassName(segmentId, "text-[11px] font-extrabold uppercase tracking-wide text-slate-500")}>{label}</dt>
                  <dd className={segmentClassName(segmentId, "m-0 whitespace-pre-wrap text-sm leading-relaxed text-slate-800")}>{value}</dd>
                </div>
              ))}
              </dl>
              {dialog.entity === "student" ? (
                <div className={segmentClassName(segmentId, "grid gap-2 rounded-xl border border-cyan-100 bg-cyan-50/40 p-3")} data-testid="student-detail-enrollments">
                  <p className={segmentClassName(segmentId, "m-0 text-[11px] font-extrabold uppercase tracking-wide text-cyan-900")}>Matrículas / Cursos</p>
                  {(((dialog.row as Student).enrollments) ?? []).length > 0 ? ((dialog.row as Student).enrollments ?? []).map((en) => (
                    <div key={en.id} className={segmentClassName(segmentId, "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-100 bg-white px-3 py-2 text-sm")}>
                      <span className={segmentClassName(segmentId, "font-semibold text-slate-800")}>{en.courseName || "Curso"}{en.period ? ` · ${en.period}` : ""}</span>
                      <span className={segmentClassName(segmentId, "text-slate-600")}>{en.tuitionAmountCents != null ? new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(en.tuitionAmountCents/100) : "Sem valor"}{en.asaasSubscriptionId ? " · Asaas vinculado" : " · sem Asaas"}</span>
                    </div>
                  )) : <p className={segmentClassName(segmentId, "m-0 text-sm text-slate-600")}>Nenhuma matrícula cadastrada para este aluno.</p>}
                  <div><button type="button" className={segmentClassName(segmentId, smallButtonTw)} onClick={() => { const st = dialog.row as Student; setDialog(null); openEnroll(st); }} data-testid="student-detail-enroll"><Plus size={14} aria-hidden="true" /> Matricular aluno</button></div>
                </div>
              ) : null}
              {dialog.entity === "course" ? (
                <div className={segmentClassName(segmentId, "grid gap-2 rounded-xl border border-blue-100 bg-blue-50/40 p-3")} data-testid="course-detail-enrollments">
                  <p className={segmentClassName(segmentId, "m-0 text-[11px] font-extrabold uppercase tracking-wide text-blue-900")}>Alunos matriculados</p>
                  {(((dialog.row as RegistryCourse).enrolledStudentList) ?? []).length > 0 ? ((dialog.row as RegistryCourse).enrolledStudentList ?? []).map((st) => (
                    <div key={st.id} className={segmentClassName(segmentId, "rounded-lg border border-blue-100 bg-white px-3 py-2 text-sm font-semibold text-slate-800")}>{st.name}</div>
                  )) : <p className={segmentClassName(segmentId, "m-0 text-sm text-slate-600")}>Nenhum aluno matriculado neste curso.</p>}
                </div>
              ) : null}
            </div>
          ) : (
            <form id="school-registry-form" className="grid gap-3" onSubmit={(event) => void save(event)} data-testid="school-registry-form">
              <label className={segmentClassName(segmentId, fieldTw)}>Nome<input className={segmentClassName(segmentId, inputTw)} required maxLength={120} value={form.name || ""} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
              {dialog.entity === "student" || dialog.entity === "teacher" ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className={segmentClassName(segmentId, fieldTw)}>E-mail<input className={segmentClassName(segmentId, inputTw)} type="email" value={form.email || ""} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
                    <label className={segmentClassName(segmentId, fieldTw)}>Celular<input className={segmentClassName(segmentId, inputTw)} type="tel" inputMode="tel" autoComplete="tel" placeholder="+55 (66) 99999-9999" value={phoneMask(form.phone || "")} onChange={(event) => setForm({ ...form, phone: phoneMask(event.target.value) })} /></label>
                    <label className={segmentClassName(segmentId, fieldTw)}>CPF ou CNPJ<input className={segmentClassName(segmentId, inputTw)} inputMode="numeric" autoComplete="off" placeholder="999.999.999-99" value={cpfCnpjMask(form.cpf || "")} onChange={(event) => setForm({ ...form, cpf: cpfCnpjMask(event.target.value) })} /></label>
                    {dialog.entity === "teacher" ? <label className={segmentClassName(segmentId, fieldTw)}>Formação<input className={segmentClassName(segmentId, inputTw)} value={form.formation || ""} onChange={(event) => setForm({ ...form, formation: event.target.value })} /></label> : null}
                  </div>
                  {dialog.entity === "student" ? <label className={segmentClassName(segmentId, fieldTw)}>Endereço<input className={segmentClassName(segmentId, inputTw)} value={form.addressLine || ""} onChange={(event) => setForm({ ...form, addressLine: event.target.value })} /></label> : null}
                  <label className={segmentClassName(segmentId, fieldTw)}>Observações<textarea className={tw.textarea} rows={4} value={form.notes || ""} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
                </>
              ) : (
                <>
                  <label className={segmentClassName(segmentId, fieldTw)}>Descrição<textarea className={tw.textarea} rows={3} value={form.summary || ""} onChange={(event) => setForm({ ...form, summary: event.target.value })} /></label>
                  <label className={segmentClassName(segmentId, fieldTw)}>O que será Ensinado?<textarea className={tw.textarea} rows={5} value={form.whatWillBeTaught || ""} onChange={(event) => setForm({ ...form, whatWillBeTaught: event.target.value })} /></label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className={segmentClassName(segmentId, fieldTw)}>Nível<input className={segmentClassName(segmentId, inputTw)} value={form.level || ""} onChange={(event) => setForm({ ...form, level: event.target.value })} /></label>
                    <label className={segmentClassName(segmentId, fieldTw)}>Duração<input className={segmentClassName(segmentId, inputTw)} placeholder="Ex.: 24 horas" value={form.durationLabel || ""} onChange={(event) => setForm({ ...form, durationLabel: event.target.value })} /></label>
                    <label className={segmentClassName(segmentId, fieldTw)}>Mensalidade (centavos)<input className={segmentClassName(segmentId, inputTw)} type="number" min={0} value={form.tuitionAmountCents || ""} onChange={(event) => setForm({ ...form, tuitionAmountCents: event.target.value })} /></label>
                    <label className={segmentClassName(segmentId, fieldTw)}>URL da imagem<input className={segmentClassName(segmentId, inputTw)} type="url" value={form.imageUrl || ""} onChange={(event) => setForm({ ...form, imageUrl: event.target.value })} /></label>
                    <button type="button" className={tw.buttonSoft} onClick={() => setShowFileManager((v) => !v)}>{showFileManager ? "Fechar gerenciador" : "Escolher imagem do gerenciador de arquivos"}</button>
                    {showFileManager ? (
                      <div className="rounded-xl border border-line p-2">
                        <FileManager selectable onNotice={(v) => setNotice(v)} onSelect={(url) => { setForm((current) => ({ ...current, imageUrl: url })); setShowFileManager(false); }} />
                      </div>
                    ) : null}
                  </div>
                </>
              )}
              <label className={segmentClassName(segmentId, fieldTw)}>Situação
                <select className={tw.select} value={form.active || "true"} onChange={(event) => setForm({ ...form, active: event.target.value })}>
                  <option value="true">Ativo</option>
                  <option value="false">Inativo</option>
                </select>
              </label>
              <p className={tw.note}>Nenhum envio, cobrança ou publicação é executado por esta janela.</p>
            </form>
          )}
        </SchoolSheet>
      ) : null}

      {confirmDelete ? (
        <SchoolSheet segmentId={segmentId}
          title={`Excluir ${confirmDelete.name}?`}
          subtitle="A exclusão remove o cadastro da escola e de todas as listas."
          logo={logo}
          onClose={() => setConfirmDelete(null)}
          testId="school-registry-delete-sheet"
          footer={<>
            <button type="button" className={tw.buttonSoft} onClick={() => setConfirmDelete(null)}>Cancelar</button>
            <button type="button" className={tw.buttonDanger} onClick={() => void remove()} disabled={busy} data-testid="school-registry-confirm-delete">{busy ? "Excluindo…" : "Excluir definitivamente"}</button>
          </>}
        >
          <p className={segmentClassName(segmentId, "text-sm leading-relaxed text-slate-600")}>Esta ação remove o cadastro da escola. Registros com aulas, matrículas ou mensalidades vinculadas não podem ser excluídos — nesse caso, desative o cadastro.</p>
        </SchoolSheet>
      ) : null}
      {isAsaas && importOpen ? (
        <SchoolSheet segmentId={segmentId}
          title="Importar clientes do Asaas"
          subtitle="Os clientes do Asaas passam a aparecer na lista de alunos desta escola."
          logo={logo}
          onClose={() => { if (!importBusy) setImportOpen(false); }}
          testId="school-registry-asaas-import-sheet"
          footer={<>
            <button type="button" className={tw.buttonSoft} onClick={() => setImportOpen(false)} disabled={importBusy}>Fechar</button>
            <button type="button" className={tw.buttonPrimary} onClick={() => void runImport()} disabled={importBusy} data-testid="school-registry-asaas-import-run">
              {importBusy ? "Importando..." : importResult ? "Importar novamente" : "Importar agora"}
            </button>
          </>}
        >
          <div className="grid gap-3">
            <ul className={segmentClassName(segmentId, "m-0 grid list-disc gap-1.5 pl-5 text-sm leading-relaxed text-slate-600")}>
              <li>Lê todos os clientes da conta Asaas conectada, percorrendo todas as páginas.</li>
              <li>Cria ou atualiza alunos pelo identificador do Asaas, CPF, telefone ou e-mail. Nunca mescla alunos só porque o nome é igual.</li>
              <li>Não cria cobrança, assinatura, matrícula nem mensalidade — e não marca nada como pago.</li>
              <li>Quando dois alunos batem no mesmo dado, a importação não mescla e conta como ambíguo.</li>
            </ul>
            {importError ? (
              <p role="alert" className={segmentClassName(segmentId, "m-0 rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600")} data-testid="school-registry-asaas-import-error">{importError}</p>
            ) : null}
            {importResult ? (
              <div className="grid gap-2" data-testid="school-registry-asaas-import-result">
                <p className={tw.note}>
                  Conta consultada: <strong className={segmentClassName(segmentId, "text-slate-800")}>{importResult.environment === "SANDBOX" ? "sandbox" : "produção"}</strong> · {importResult.total} cliente(s) lido(s) em {importResult.pages} página(s).
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {([
                    ["Criados", importResult.created],
                    ["Atualizados", importResult.updated],
                    ["Sem alteração", importResult.unchanged],
                    ["Ignorados (sem nome)", importResult.skipped],
                    ["Ambíguos (não mesclados)", importResult.ambiguous],
                  ] as Array<[string, number]>).map(([label, value]) => (
                    <div className={segmentClassName(segmentId, "grid gap-0.5 rounded-xl border border-gray-100 bg-slate-50 p-3")} key={label}>
                      <span className={segmentClassName(segmentId, "text-[11px] font-extrabold uppercase tracking-wide text-slate-500")}>{label}</span>
                      <strong className={segmentClassName(segmentId, "text-xl font-extrabold text-slate-950")}>{value}</strong>
                    </div>
                  ))}
                </div>
                <p className={tw.note}>A lista de alunos já foi atualizada com o resultado desta importação.</p>
              </div>
            ) : null}
          </div>
        </SchoolSheet>
      ) : null}

      {enrollStudent ? (
        <SchoolSheet segmentId={segmentId}
          title={`Matricular aluno: ${enrollStudent.name}`}
          subtitle={isAsaas ? "Dados do aluno pré-preenchidos. Selecione curso, período e valores. A assinatura Asaas só será criada se você confirmar essa opção." : "Dados do aluno pré-preenchidos. Selecione curso, período e valores."}
          logo={logo}
          onClose={() => { if (!enrollBusy) setEnrollStudent(null); }}
          testId="school-enroll-sheet"
          footer={<>
            <button type="button" className={tw.buttonSoft} onClick={() => setEnrollStudent(null)} disabled={enrollBusy}>Cancelar</button>
            <button type="submit" form="school-enroll-form" className={tw.buttonPrimary} disabled={enrollBusy} data-testid="school-enroll-submit">
              {enrollBusy ? "Salvando..." : isAsaas && enrollForm.createAsaas === "yes" ? "Matricular e criar assinatura Asaas" : "Matricular aluno"}
            </button>
          </>}
        >
          <form id="school-enroll-form" className="grid gap-3" onSubmit={(e) => void submitEnroll(e)} data-testid="school-enroll-form">
            <div className={segmentClassName(segmentId, "grid gap-2 rounded-xl border border-gray-100 bg-slate-50 p-3")}>
              <p className={segmentClassName(segmentId, "m-0 text-[11px] font-extrabold uppercase tracking-wide text-slate-500")}>Aluno</p>
              <p className={segmentClassName(segmentId, "m-0 text-sm font-semibold text-slate-800")}>{enrollStudent.name}</p>
              <p className={segmentClassName(segmentId, "m-0 text-xs text-slate-600")}>{enrollStudent.email || "Sem e-mail"} · {enrollStudent.phone || "Sem telefone"} · CPF: {enrollStudent.cpf || "—"}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={segmentClassName(segmentId, fieldTw)}>Curso
                <select className={tw.select} required value={enrollForm.courseId} onChange={(e) => { const c = courses.find((x) => x.id === e.target.value); setEnrollForm({ ...enrollForm, courseId: e.target.value, description: c?.name || enrollForm.description, tuitionAmountCents: c?.tuitionAmountCents != null ? String(c.tuitionAmountCents) : enrollForm.tuitionAmountCents, contractTotalCents: c?.tuitionAmountCents != null ? String(c.tuitionAmountCents) : enrollForm.contractTotalCents }); }}>
                  <option value="">Selecione</option>
                  {courses.filter((c) => c.active !== false).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className={segmentClassName(segmentId, fieldTw)}>Professor
                <select className={tw.select} required value={enrollForm.teacherId} onChange={(e) => setEnrollForm({ ...enrollForm, teacherId: e.target.value })}>
                  <option value="">Selecione</option>
                  {teachers.filter((t) => t.active !== false).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
              <label className={segmentClassName(segmentId, fieldTw)}>Período
                <select className={tw.select} value={enrollForm.period} onChange={(e) => setEnrollForm({ ...enrollForm, period: e.target.value })}>
                  <option value="MANHA">Manhã</option><option value="TARDE">Tarde</option><option value="NOITE">Noite</option>
                </select>
              </label>
              <label className={segmentClassName(segmentId, fieldTw)}>Ciclo
                <select className={tw.select} value={enrollForm.tuitionCycle} onChange={(e) => setEnrollForm({ ...enrollForm, tuitionCycle: e.target.value })}>
                  <option value="MONTHLY">Mensal</option><option value="BIWEEKLY">Quinzenal</option><option value="WEEKLY">Semanal</option>
                </select>
              </label>
              <label className={segmentClassName(segmentId, fieldTw)}>Aulas contratadas<input className={segmentClassName(segmentId, inputTw)} type="number" min={1} value={enrollForm.contractedSessions} onChange={(e) => setEnrollForm({ ...enrollForm, contractedSessions: e.target.value })} /></label>
              <label className={segmentClassName(segmentId, fieldTw)}>Valor mensal<input className={segmentClassName(segmentId, inputTw)} inputMode="numeric" autoComplete="off" placeholder="R$ 0,00" value={moneyMask(enrollForm.tuitionAmountCents)} onChange={(e) => setEnrollForm({ ...enrollForm, tuitionAmountCents: moneyDigits(e.target.value) })} /></label>
              <label className={segmentClassName(segmentId, fieldTw)}>Valor total do contrato<input className={segmentClassName(segmentId, inputTw)} inputMode="numeric" autoComplete="off" placeholder="R$ 0,00" value={moneyMask(enrollForm.contractTotalCents)} onChange={(e) => setEnrollForm({ ...enrollForm, contractTotalCents: moneyDigits(e.target.value) })} /></label>
              <label className={segmentClassName(segmentId, fieldTw)}>Primeiro vencimento<input className={segmentClassName(segmentId, inputTw)} type="date" value={enrollForm.tuitionNextDueDate} onChange={(e) => setEnrollForm({ ...enrollForm, tuitionNextDueDate: e.target.value })} /></label>
            </div>
            <label className={segmentClassName(segmentId, fieldTw)}>{isAsaas ? "Descrição da assinatura Asaas" : "Descrição"}
              <select className={tw.select} value={enrollForm.description} onChange={(e) => setEnrollForm({ ...enrollForm, description: e.target.value })}>
                <option value="">Selecione o curso/descrição</option>
                {courses.filter((c) => c.active !== false).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
            </label>
            {isAsaas ? <><details className={segmentClassName(segmentId, "rounded-xl border border-gray-100 bg-slate-50 p-3")}>
              <summary className={segmentClassName(segmentId, "cursor-pointer text-sm font-semibold text-slate-800")}>Desconto, juros e multa (Asaas)</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className={segmentClassName(segmentId, fieldTw)}>Desconto<input className={segmentClassName(segmentId, inputTw)} type="number" min={0} step="0.01" value={enrollForm.discountValue} onChange={(e) => setEnrollForm({ ...enrollForm, discountValue: e.target.value })} /></label>
                <label className={segmentClassName(segmentId, fieldTw)}>Tipo desconto<select className={tw.select} value={enrollForm.discountType} onChange={(e) => setEnrollForm({ ...enrollForm, discountType: e.target.value })}><option value="PERCENTAGE">Percentual</option><option value="FIXED">Fixo</option></select></label>
                <label className={segmentClassName(segmentId, fieldTw)}>Dias limite desconto<input className={segmentClassName(segmentId, inputTw)} type="number" min={0} value={enrollForm.discountDueDateLimitDays} onChange={(e) => setEnrollForm({ ...enrollForm, discountDueDateLimitDays: e.target.value })} /></label>
                <label className={segmentClassName(segmentId, fieldTw)}>Juros mensal (%)<input className={segmentClassName(segmentId, inputTw)} type="number" min={0} step="0.01" value={enrollForm.interestValue} onChange={(e) => setEnrollForm({ ...enrollForm, interestValue: e.target.value })} /></label>
                <label className={segmentClassName(segmentId, fieldTw)}>Multa<input className={segmentClassName(segmentId, inputTw)} type="number" min={0} step="0.01" value={enrollForm.fineValue} onChange={(e) => setEnrollForm({ ...enrollForm, fineValue: e.target.value })} /></label>
                <label className={segmentClassName(segmentId, fieldTw)}>Tipo multa<select className={tw.select} value={enrollForm.fineType} onChange={(e) => setEnrollForm({ ...enrollForm, fineType: e.target.value })}><option value="PERCENTAGE">Percentual</option><option value="FIXED">Fixo</option></select></label>
              </div>
              <p className={tw.note}>Esses campos são enviados ao Asaas apenas ao criar a assinatura. Confirme as regras do Asaas antes de usar em produção.</p>
            </details>
            <label className={segmentClassName(segmentId, fieldTw)}>Criar assinatura no Asaas
              <select className={tw.select} value={enrollForm.createAsaas} onChange={(e) => setEnrollForm({ ...enrollForm, createAsaas: e.target.value })} data-testid="school-enroll-create-asaas">
                <option value="no">Não criar agora (apenas matrícula)</option>
                <option value="yes">Criar assinatura no Asaas após matrícula</option>
              </select>
            </label>
            <p className={tw.note}>A matrícula é salva no sistema. A assinatura Asaas só é criada se você escolher a opção acima e o Asaas confirmar; nenhuma cobrança é marcada como paga por esta ação.</p></> : null}
            {enrollError ? <p role="alert" className={segmentClassName(segmentId, "m-0 rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600")} data-testid="school-enroll-error">{enrollError}</p> : null}
            {enrollNotice ? <p role="status" className={segmentClassName(segmentId, "m-0 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700")} data-testid="school-enroll-notice">{enrollNotice}</p> : null}
          </form>
        </SchoolSheet>
      ) : null}

    </section>
  );
}
