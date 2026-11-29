"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  BookOpen,
  ClipboardList,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
  UsersRound,
} from "lucide-react";
import { CourseCard, SchoolSheet, schoolTw, type Course } from "./school-ui";

type RegistryTab = "cadastros" | "alunos" | "cursos";
type Entity = "student" | "course";
type DialogMode = "create" | "edit" | "view";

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
};

type RegistryCourse = Course & { active: boolean; createdAt?: string | null; updatedAt?: string | null };

type Dialog = { entity: Entity; mode: DialogMode; row?: Student | RegistryCourse } | null;
type ConfirmDelete = { entity: Entity; id: string; name: string } | null;

const emptyStudent: Record<string, string> = {
  name: "", email: "", phone: "", cpf: "", addressLine: "", notes: "", active: "true",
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

const isStudent = (row: Student | RegistryCourse): row is Student => "email" in row || "cpf" in row;

/** Cadastros escolares próprios: cada janela abre, edita, visualiza ou exclui um registro do tenant. */
export function SchoolRegistryWorkspace({
  initialTab = "cadastros",
  onOpenEnrollments,
}: {
  initialTab?: RegistryTab;
  onOpenEnrollments?: () => void;
}) {
  const [tab, setTab] = useState<RegistryTab>(initialTab);
  const [students, setStudents] = useState<Student[]>([]);
  const [courses, setCourses] = useState<RegistryCourse[]>([]);
  const [brand, setBrand] = useState<{ logoLight?: string; logoDark?: string }>({});
  const [theme, setTheme] = useState("hybrid");
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDelete>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    const [studentsResult, coursesResult, brandResult] = await Promise.allSettled([
      api<{ items: Student[] }>("school-registry/students"),
      api<{ items: RegistryCourse[] }>("school-registry/courses"),
      api<{ logoLight?: string; logoDark?: string }>("contacts/brand-settings"),
    ]);
    if (studentsResult.status === "fulfilled") setStudents(studentsResult.value.items || []);
    else setError(studentsResult.reason instanceof Error ? studentsResult.reason.message : "Não foi possível carregar os alunos.");
    if (coursesResult.status === "fulfilled") setCourses(coursesResult.value.items || []);
    else setError(coursesResult.reason instanceof Error ? coursesResult.reason.message : "Não foi possível carregar os cursos.");
    if (brandResult.status === "fulfilled") setBrand(brandResult.value || {});
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const sync = () => setTheme(document.documentElement.dataset.theme || "hybrid");
    sync();
    window.addEventListener("vexora:brand-updated", sync);
    return () => window.removeEventListener("vexora:brand-updated", sync);
  }, []);

  const logo = theme === "light" ? brand.logoLight : brand.logoDark;
  const filteredStudents = useMemo(() => students.filter((student) =>
    [student.name, student.email, student.phone, student.cpf].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  ), [students, query]);
  const filteredCourses = useMemo(() => courses.filter((course) =>
    [course.name, course.summary, course.level].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  ), [courses, query]);

  const openDialog = (entity: Entity, mode: DialogMode, row?: Student | RegistryCourse) => {
    setError("");
    setNotice("");
    setDialog({ entity, mode, row });
    if (mode === "view" || !row) {
      setForm(entity === "student" ? emptyStudent : emptyCourse);
      return;
    }
    if (isStudent(row)) {
      setForm({
        name: row.name || "", email: row.email || "", phone: row.phone || "", cpf: row.cpf || "",
        addressLine: row.addressLine || "", notes: row.notes || "", active: row.active === false ? "false" : "true",
      });
    } else {
      setForm({
        name: row.name || "", summary: row.summary || "", whatWillBeTaught: row.whatWillBeTaught || "",
        level: row.level || "", durationLabel: row.durationLabel || "",
        tuitionAmountCents: row.tuitionAmountCents == null ? "" : String(row.tuitionAmountCents),
        imageUrl: row.imageUrl || "", active: row.active === false ? "false" : "true",
      });
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!dialog || dialog.mode === "view") return;
    const path = dialog.entity === "student" ? "students" : "courses";
    const payload = dialog.entity === "student"
      ? {
        name: form.name, email: form.email || null, phone: form.phone || null, cpf: form.cpf || null,
        addressLine: form.addressLine || null, notes: form.notes || null, active: form.active !== "false",
      }
      : {
        name: form.name, summary: form.summary || null, whatWillBeTaught: form.whatWillBeTaught || null,
        level: form.level || null, durationLabel: form.durationLabel || null,
        tuitionAmountCents: form.tuitionAmountCents === "" ? null : Number(form.tuitionAmountCents),
        imageUrl: form.imageUrl || null, active: form.active !== "false",
      };
    setBusy(true);
    setError("");
    try {
      const target = dialog.mode === "create" ? `school-registry/${path}` : `school-registry/${path}/${dialog.row?.id}`;
      await api(target, {
        method: dialog.mode === "create" ? "POST" : "PATCH",
        body: JSON.stringify(payload),
      });
      setNotice(dialog.mode === "create"
        ? (dialog.entity === "student" ? "Aluno cadastrado nesta empresa." : "Curso cadastrado nesta empresa.")
        : (dialog.entity === "student" ? "Dados do aluno atualizados nesta empresa." : "Dados do curso atualizados nesta empresa."));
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
      const path = confirmDelete.entity === "student" ? "students" : "courses";
      await api(`school-registry/${path}/${confirmDelete.id}`, { method: "DELETE" });
      setNotice(`${confirmDelete.entity === "student" ? "Aluno" : "Curso"} excluído somente do cadastro escolar desta empresa.`);
      setConfirmDelete(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível excluir o cadastro.");
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: RegistryTab; label: string; icon: typeof ClipboardList }> = [
    { id: "cadastros", label: "Cadastros", icon: ClipboardList },
    { id: "alunos", label: "Alunos", icon: UsersRound },
    { id: "cursos", label: "Cursos", icon: BookOpen },
  ];
  const title = tab === "cadastros" ? "Cadastros" : tab === "alunos" ? "Alunos" : "Cursos";
  const subtitle = tab === "cadastros"
    ? "Área única para abrir os cadastros escolares deste tenant."
    : tab === "alunos"
      ? "Alunos individually cadastrados nesta empresa, sem vínculo com contatos da Véxora."
      : "Catálogo próprio desta empresa, com conteúdo programático e valores informados.";

  return (
    <section className={schoolTw.shell} aria-label="Cadastros escolares" data-testid="school-registry-workspace">
      {error ? <p role="alert" className="rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600">{error}</p> : null}
      {notice ? <p role="status" className="rounded-xl border border-emerald-100 bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-700">{notice}</p> : null}

      <div className={schoolTw.hero}>
        <div className="grid min-w-0 gap-1">
          <p className="text-xs font-extrabold uppercase tracking-widest text-amber-600">Fermato Music</p>
          <h2 className={schoolTw.heroTitle}>{title}</h2>
          <p className={schoolTw.heroCopy}>{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {logo ? <img src={logo} alt="Logo da empresa" className="max-h-12 max-w-40 object-contain" /> : <span className="grid size-11 place-items-center rounded-xl bg-blue-600 text-sm font-extrabold text-white">V</span>}
        </div>
      </div>

      <nav className="grid grid-cols-3 gap-2" aria-label="Menus de cadastro" data-testid="school-registry-tabs">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={tab === item.id ? schoolTw.chipActive : schoolTw.chip}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => { setTab(item.id); setQuery(""); }}
              data-testid={`school-registry-tab-${item.id}`}
            >
              <Icon size={15} aria-hidden="true" /> {item.label}
            </button>
          );
        })}
      </nav>

      {tab === "cadastros" ? (
        <div className="grid gap-3 lg:grid-cols-2" data-testid="school-registry-overview">
          <article className={schoolTw.card}>
            <span className={schoolTw.metricIcon} aria-hidden="true"><UsersRound size={20} /></span>
            <h3 className={schoolTw.sectionTitle}>Alunos</h3>
            <p className={schoolTw.note}>{students.length} aluno(s) cadastrado(s) nesta empresa.</p>
            <button type="button" className={schoolTw.buttonSoft} onClick={() => setTab("alunos")}>Abrir cadastro de alunos</button>
          </article>
          <article className={schoolTw.card}>
            <span className={schoolTw.metricIcon} aria-hidden="true"><BookOpen size={20} /></span>
            <h3 className={schoolTw.sectionTitle}>Cursos</h3>
            <p className={schoolTw.note}>{courses.length} curso(s) cadastrado(s) nesta empresa.</p>
            <button type="button" className={schoolTw.buttonSoft} onClick={() => setTab("cursos")}>Abrir cadastro de cursos</button>
          </article>
        </div>
      ) : null}

      {tab === "alunos" ? (
        <div className="grid gap-3" data-testid="school-registry-students">
          <div className={schoolTw.sectionHead}>
            <label className="relative w-full max-w-xs">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className={`${schoolTw.input} pl-9`} placeholder="Buscar aluno" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar aluno" data-testid="school-registry-student-search" />
            </label>
            <button type="button" className={schoolTw.button} onClick={() => openDialog("student", "create")} data-testid="school-registry-student-create">
              <Plus size={16} aria-hidden="true" /> Novo aluno
            </button>
          </div>
          {filteredStudents.length === 0 ? <p className={schoolTw.empty}>Nenhum aluno cadastrado nesta empresa.</p> : (
            <div className={schoolTw.list}>
              {filteredStudents.map((student) => (
                <article key={student.id} className={schoolTw.row} data-testid={`school-registry-student-${student.id}`}>
                  <div className="grid min-w-0 gap-1">
                    <strong className="truncate text-sm font-extrabold text-slate-950">{student.name}</strong>
                    <p className={schoolTw.note}>{student.email || "Sem e-mail"} · {student.phone || "Sem telefone"}</p>
                    <p className={schoolTw.note}>{student.active === false ? "Inativo" : "Ativo"} · atualizado em {when(student.updatedAt)}</p>
                  </div>
                  <div className={schoolTw.actions}>
                    <button type="button" className={smallButtonTw} onClick={() => openDialog("student", "view", student)} aria-label={`Ver ${student.name}`} data-testid={`student-view-${student.id}`}><Eye size={14} aria-hidden="true" /> Ver</button>
                    <button type="button" className={smallButtonTw} onClick={() => openDialog("student", "edit", student)} aria-label={`Editar ${student.name}`} data-testid={`student-edit-${student.id}`}><Pencil size={14} aria-hidden="true" /> Editar</button>
                    <button type="button" className={dangerButtonTw} onClick={() => setConfirmDelete({ entity: "student", id: student.id, name: student.name })} aria-label={`Excluir ${student.name}`} data-testid={`student-delete-${student.id}`}><Trash2 size={14} aria-hidden="true" /> Excluir</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === "cursos" ? (
        <div className="grid gap-3" data-testid="school-registry-courses">
          <div className={schoolTw.sectionHead}>
            <label className="relative w-full max-w-xs">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className={`${schoolTw.input} pl-9`} placeholder="Buscar curso" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar curso" data-testid="school-registry-course-search" />
            </label>
            <button type="button" className={schoolTw.button} onClick={() => openDialog("course", "create")} data-testid="school-registry-course-create">
              <Plus size={16} aria-hidden="true" /> Novo curso
            </button>
          </div>
          {filteredCourses.length === 0 ? <p className={schoolTw.empty}>Nenhum curso cadastrado nesta empresa.</p> : (
            <div className={schoolTw.grid}>
              {filteredCourses.map((course) => (
                <div className="grid min-w-0 gap-2" key={course.id} data-testid={`school-registry-course-${course.id}`}>
                  <CourseCard
                    course={course}
                    onOpen={() => openDialog("course", "view", course)}
                    onEnroll={onOpenEnrollments}
                  />
                  <div className={schoolTw.actions}>
                    <button type="button" className={smallButtonTw} onClick={() => openDialog("course", "edit", course)} aria-label={`Editar ${course.name}`} data-testid={`course-edit-${course.id}`}><Pencil size={14} aria-hidden="true" /> Editar</button>
                    <button type="button" className={dangerButtonTw} onClick={() => setConfirmDelete({ entity: "course", id: course.id, name: course.name })} aria-label={`Excluir ${course.name}`} data-testid={`course-delete-${course.id}`}><Trash2 size={14} aria-hidden="true" /> Excluir</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {dialog ? (
        <SchoolSheet
          title={dialog.mode === "create"
            ? (dialog.entity === "student" ? "Novo aluno" : "Novo curso")
            : dialog.mode === "edit"
              ? (dialog.entity === "student" ? "Editar aluno" : "Editar curso")
              : (dialog.entity === "student" ? "Detalhes do aluno" : "Detalhes do curso")}
          subtitle="Janela própria do cadastro escolar — somente esta empresa é afetada."
          logo={logo}
          onClose={() => setDialog(null)}
          testId="school-registry-sheet"
          footer={<>
            <button type="button" className={schoolTw.buttonSoft} onClick={() => setDialog(null)}>Fechar</button>
            {dialog.mode === "view" ? (
              <button type="button" className={schoolTw.button} onClick={() => openDialog(dialog.entity, "edit", dialog.row)}>Editar</button>
            ) : (
              <button type="submit" form="school-registry-form" className={schoolTw.buttonPrimary} disabled={busy} data-testid="school-registry-save">
                {busy ? "Salvando…" : "Salvar cadastro"}
              </button>
            )}
          </>}
        >
          {dialog.mode === "view" && dialog.row ? (
            <dl className="grid gap-3" data-testid="school-registry-details">
              {(dialog.entity === "student" ? [
                ["Nome", (dialog.row as Student).name],
                ["E-mail", (dialog.row as Student).email || "—"],
                ["Telefone", (dialog.row as Student).phone || "—"],
                ["CPF", (dialog.row as Student).cpf || "—"],
                ["Endereço", (dialog.row as Student).addressLine || "—"],
                ["Observações", (dialog.row as Student).notes || "—"],
                ["Situação", (dialog.row as Student).active === false ? "Inativo" : "Ativo"],
              ] : [
                ["Nome", (dialog.row as RegistryCourse).name],
                ["Descrição", (dialog.row as RegistryCourse).summary || "—"],
                ["O que será Ensinado?", (dialog.row as RegistryCourse).whatWillBeTaught || "—"],
                ["Nível", (dialog.row as RegistryCourse).level || "—"],
                ["Duração", (dialog.row as RegistryCourse).durationLabel || "—"],
                ["Mensalidade", (dialog.row as RegistryCourse).tuitionAmountCents == null ? "Sob consulta" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((dialog.row as RegistryCourse).tuitionAmountCents! / 100)],
                ["Situação", (dialog.row as RegistryCourse).active === false ? "Inativo" : "Ativo"],
              ] as Array<[string, string]>).map(([label, value]) => (
                <div className="grid gap-1 rounded-xl border border-gray-100 bg-slate-50 p-3" key={label}>
                  <dt className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">{label}</dt>
                  <dd className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <form id="school-registry-form" className="grid gap-3" onSubmit={(event) => void save(event)} data-testid="school-registry-form">
              <label className={fieldTw}>Nome<input className={inputTw} required maxLength={120} value={form.name || ""} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
              {dialog.entity === "student" ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className={fieldTw}>E-mail<input className={inputTw} type="email" value={form.email || ""} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
                    <label className={fieldTw}>Telefone<input className={inputTw} value={form.phone || ""} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
                    <label className={fieldTw}>CPF<input className={inputTw} value={form.cpf || ""} onChange={(event) => setForm({ ...form, cpf: event.target.value })} /></label>
                  </div>
                  <label className={fieldTw}>Endereço<input className={inputTw} value={form.addressLine || ""} onChange={(event) => setForm({ ...form, addressLine: event.target.value })} /></label>
                  <label className={fieldTw}>Observações<textarea className={schoolTw.textarea} rows={4} value={form.notes || ""} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
                </>
              ) : (
                <>
                  <label className={fieldTw}>Descrição<textarea className={schoolTw.textarea} rows={3} value={form.summary || ""} onChange={(event) => setForm({ ...form, summary: event.target.value })} /></label>
                  <label className={fieldTw}>O que será Ensinado?<textarea className={schoolTw.textarea} rows={5} value={form.whatWillBeTaught || ""} onChange={(event) => setForm({ ...form, whatWillBeTaught: event.target.value })} /></label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className={fieldTw}>Nível<input className={inputTw} value={form.level || ""} onChange={(event) => setForm({ ...form, level: event.target.value })} /></label>
                    <label className={fieldTw}>Duração<input className={inputTw} placeholder="Ex.: 24 horas" value={form.durationLabel || ""} onChange={(event) => setForm({ ...form, durationLabel: event.target.value })} /></label>
                    <label className={fieldTw}>Mensalidade (centavos)<input className={inputTw} type="number" min={0} value={form.tuitionAmountCents || ""} onChange={(event) => setForm({ ...form, tuitionAmountCents: event.target.value })} /></label>
                    <label className={fieldTw}>URL da imagem<input className={inputTw} type="url" value={form.imageUrl || ""} onChange={(event) => setForm({ ...form, imageUrl: event.target.value })} /></label>
                  </div>
                </>
              )}
              <label className={fieldTw}>Situação
                <select className={schoolTw.select} value={form.active || "true"} onChange={(event) => setForm({ ...form, active: event.target.value })}>
                  <option value="true">Ativo</option>
                  <option value="false">Inativo</option>
                </select>
              </label>
              <p className={schoolTw.note}>Nenhum envio, cobrança ou publicação é executado por esta janela.</p>
            </form>
          )}
        </SchoolSheet>
      ) : null}

      {confirmDelete ? (
        <SchoolSheet
          title={`Excluir ${confirmDelete.name}?`}
          subtitle="A exclusão remove apenas o registro escolar deste tenant."
          logo={logo}
          onClose={() => setConfirmDelete(null)}
          testId="school-registry-delete-sheet"
          footer={<>
            <button type="button" className={schoolTw.buttonSoft} onClick={() => setConfirmDelete(null)}>Cancelar</button>
            <button type="button" className={schoolTw.buttonDanger} onClick={() => void remove()} disabled={busy} data-testid="school-registry-confirm-delete">{busy ? "Excluindo…" : "Excluir definitivamente"}</button>
          </>}
        >
          <p className="text-sm leading-relaxed text-slate-600">Esta ação remove o cadastro do banco escolar desta empresa. Nenhum contato, documento ou sessão da Véxora é alterado.</p>
        </SchoolSheet>
      ) : null}
    </section>
  );
}
