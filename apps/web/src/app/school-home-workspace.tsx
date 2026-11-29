"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  BriefcaseBusiness,
  FileText,
  Image as ImageIcon,
  MessageCircle,
  Palette,
  ShieldCheck,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { FileManager } from "./file-manager";
import { SchoolSheet, schoolTw, type Course } from "./school-ui";

type Person = {
  id: string;
  kind: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  cpf?: string | null;
  addressLine?: string | null;
  formation?: string | null;
  active: boolean;
  metadata?: Record<string, unknown>;
};
type ClassRow = {
  id: string;
  name: string;
  courseId: string;
  teacherId: string;
  weekday: number;
  startTime: string;
  durationMinutes: number;
  period?: string | null;
  active: boolean;
};
type Snapshot = { courses: Course[]; people: Person[]; classes: ClassRow[] };
type DocumentRow = { id: string; name: string; kind: string; createdAt: string; contactName?: string | null };
type TemplateRow = { id: string; name: string; kind: string; description?: string };
type EditTarget = { kind: "COURSE" | "STUDENT" | "TEACHER" | "CLASS"; id: string; title: string };

const sectionTw = "grid min-w-0 content-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-token-sm";
const summaryTw = "flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 text-sm font-extrabold text-slate-950";
const summaryHintTw = "m-0 text-xs font-normal text-slate-500";
const rowTw = "grid min-w-0 gap-1 rounded-xl border border-gray-100 bg-zinc-100 px-3.5 py-3";
const metaTw = "m-0 text-xs leading-relaxed text-slate-600";
const linkTw = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-xs font-bold text-blue-700 transition-colors hover:border-blue-600";
const tinyButtonTw = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-xs font-bold text-slate-700 transition-colors hover:border-amber-600 hover:text-amber-600";
const fieldTw = "grid gap-1.5 text-xs font-bold text-slate-600";
const inputTw = "min-h-11 w-full rounded-xl border border-gray-200 bg-zinc-100 px-3 py-2 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-600";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api/backend/" + path, {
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

/** Área única da escola: cadastros, arquivos, documentos e acessos no mesmo tenant da sessão. */
export function SchoolHomeWorkspace({ onOpenTeam }: { onOpenTeam?: () => void }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [brandLogo, setBrandLogo] = useState<{ logoLight?: string; logoDark?: string }>({});
  const [theme, setTheme] = useState("hybrid");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<EditTarget | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [imagePicker, setImagePicker] = useState(false);
  const [newTeacher, setNewTeacher] = useState({ name: "", email: "", phone: "", formation: "" });
  const [docFilter, setDocFilter] = useState<"ALL" | "FICHA" | "CONTRACT">("ALL");
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const [whatsappName, setWhatsappName] = useState("WhatsApp da escola");
  const [whatsappId, setWhatsappId] = useState("");
  const [whatsappQr, setWhatsappQr] = useState("");
  const [whatsappStatus, setWhatsappStatus] = useState("");
  const [whatsappError, setWhatsappError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [school, docs, brand] = await Promise.allSettled([
        request<Snapshot>("school/snapshot"),
        request<{ documents: DocumentRow[]; templates: TemplateRow[] }>("documents/recent"),
        request<{ logoLight?: string; logoDark?: string }>("contacts/brand-settings"),
      ]);
      if (school.status === "fulfilled") setSnapshot(school.value);
      else setError(school.reason instanceof Error ? school.reason.message : "Não foi possível carregar os cadastros.");
      if (docs.status === "fulfilled") {
        setDocuments(Array.isArray(docs.value?.documents) ? docs.value.documents : []);
        setTemplates(Array.isArray(docs.value?.templates) ? docs.value.templates : []);
      }
      if (brand.status === "fulfilled") setBrandLogo(brand.value || {});
      try {
        const templates = await request<{ templates: TemplateRow[] }>("documents/templates");
        if (Array.isArray(templates.templates)) setTemplates(templates.templates);
      } catch { /* a listagem recente já traz os modelos disponíveis */ }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível carregar a área escolar.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const sync = () => setTheme(document.documentElement.dataset.theme || "hybrid");
    sync();
    window.addEventListener("vexora:brand-updated", sync);
    return () => window.removeEventListener("vexora:brand-updated", sync);
  }, []);

  const people = snapshot?.people ?? [];
  const courses = snapshot?.courses ?? [];
  const classes = snapshot?.classes ?? [];
  const students = people.filter((person) => person.kind === "STUDENT");
  const teachers = people.filter((person) => person.kind === "TEACHER");
  const visibleDocuments = documents.filter((doc) => {
    if (docFilter === "FICHA") return /ficha/i.test(doc.kind + " " + doc.name);
    if (docFilter === "CONTRACT") return /contrato|contract/i.test(doc.kind + " " + doc.name);
    return true;
  });
  const previewLogo = theme === "light" ? brandLogo.logoLight : brandLogo.logoDark;

  const openEdit = (target: EditTarget, values: Record<string, string>) => {
    setError("");
    setImagePicker(false);
    setEdit(target);
    setForm(values);
  };

  const saveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!edit) return;
    setBusy(true);
    setError("");
    try {
      const payload: Record<string, unknown> = { kind: edit.kind, id: edit.id };
      if (edit.kind === "COURSE") {
        payload.name = form.name;
        payload.summary = form.summary || null;
        payload.whatWillBeTaught = form.whatWillBeTaught || null;
        payload.imageUrl = form.imageUrl || null;
        payload.active = form.active !== "false";
      } else if (edit.kind === "STUDENT" || edit.kind === "TEACHER") {
        payload.name = form.name;
        payload.email = form.email || null;
        payload.phone = form.phone || null;
        payload.cpf = form.cpf || null;
        payload.addressLine = form.addressLine || null;
        payload.active = form.active !== "false";
        if (edit.kind === "TEACHER") payload.formation = form.formation || null;
      } else {
        payload.name = form.name;
        payload.courseId = form.courseId;
        payload.teacherId = form.teacherId;
        payload.weekday = Number(form.weekday);
        payload.startTime = form.startTime;
        payload.durationMinutes = Number(form.durationMinutes);
        payload.period = form.period || null;
        payload.active = form.active !== "false";
      }
      await request("school/records", { method: "PATCH", body: JSON.stringify(payload) });
      setNotice("Cadastro atualizado nesta empresa.");
      setEdit(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar o cadastro.");
    } finally {
      setBusy(false);
    }
  };

  const addTeacher = async (event: FormEvent) => {
    event.preventDefault();
    if (!newTeacher.name.trim()) return;
    setBusy(true);
    setError("");
    try {
      await request("school/records", {
        method: "POST",
        body: JSON.stringify({
          kind: "TEACHER",
          name: newTeacher.name.trim(),
          email: newTeacher.email || null,
          phone: newTeacher.phone || null,
          formation: newTeacher.formation || null,
        }),
      });
      setNotice("Professor cadastrado nesta empresa. Use 'Dar acesso ao sistema' para criar o usuário e limitar módulos.");
      setNewTeacher({ name: "", email: "", phone: "", formation: "" });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível cadastrar o professor.");
    } finally {
      setBusy(false);
    }
  };

  const connectWhatsapp = async () => {
    setBusy(true);
    setWhatsappError("");
    setWhatsappStatus("Criando a conexão nesta empresa…");
    try {
      const created = await request<{ id: string; name: string; status: string }>("channels/waha", {
        method: "POST",
        body: JSON.stringify({ name: whatsappName.trim() || "WhatsApp da escola" }),
      });
      setWhatsappId(created.id);
      const qr = await request<{ qrDataUrl?: string }>(`channels/${created.id}/qr`);
      setWhatsappQr(qr.qrDataUrl || "");
      setWhatsappStatus("Conexão criada. Escaneie o QR Code no WhatsApp para confirmar. Nenhuma mensagem foi enviada.");
    } catch (caught) {
      setWhatsappId("");
      setWhatsappQr("");
      setWhatsappStatus("");
      setWhatsappError(caught instanceof Error ? caught.message : "Não foi possível iniciar a conexão.");
    } finally {
      setBusy(false);
    }
  };

  const refreshWhatsapp = async () => {
    if (!whatsappId) return;
    setBusy(true);
    setWhatsappError("");
    try {
      const status = await request<{ status?: string }>(`channels/${whatsappId}/status`);
      const confirmed = String(status.status || "").toUpperCase() === "CONNECTED";
      setWhatsappStatus(confirmed
        ? "Conexão confirmada pelo WhatsApp nesta empresa."
        : "Conexão ainda não confirmada. Escaneie o QR Code e atualize novamente.");
      if (!confirmed) {
        const qr = await request<{ qrDataUrl?: string }>(`channels/${whatsappId}/qr`);
        setWhatsappQr(qr.qrDataUrl || "");
      }
    } catch (caught) {
      setWhatsappError(caught instanceof Error ? caught.message : "Não foi possível consultar o status.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-3" data-testid="school-home-workspace">
      {error ? <p role="alert" className="rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600">{error}</p> : null}
      {notice ? <p role="status" className="rounded-xl border border-emerald-100 bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-600">{notice}</p> : null}

      <details className={sectionTw} open>
        <summary className={summaryTw}>
          <span className="inline-flex items-center gap-2"><UsersRound size={18} aria-hidden="true" className="text-blue-600" /> Alunos e professores</span>
          <small className={summaryHintTw}>{students.length} aluno(s) · {teachers.length} professor(es) · somente desta empresa</small>
        </summary>
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="grid gap-2">
            <strong className="text-xs font-extrabold uppercase tracking-wide text-slate-600">Alunos</strong>
            {students.length ? students.map((person) => (
              <article key={person.id} className={rowTw}>
                <strong className="m-0 text-sm font-bold text-slate-950">{person.name}</strong>
                <p className={metaTw}>{person.email || "Sem e-mail"} · {person.phone || "Sem telefone"}</p>
                <button type="button" className={tinyButtonTw} onClick={() => openEdit(
                  { kind: "STUDENT", id: person.id, title: `Editar ${person.name}` },
                  { name: person.name, email: person.email || "", phone: person.phone || "", cpf: person.cpf || "", addressLine: person.addressLine || "", active: String(person.active) },
                )}>Ver e editar dados</button>
              </article>
            )) : <p className={schoolTw.empty}>Nenhum aluno cadastrado nesta empresa.</p>}
          </div>
          <div className="grid gap-2">
            <strong className="text-xs font-extrabold uppercase tracking-wide text-slate-600">Professores</strong>
            {teachers.length ? teachers.map((person) => (
              <article key={person.id} className={rowTw}>
                <strong className="m-0 text-sm font-bold text-slate-950">{person.name}</strong>
                <p className={metaTw}>{person.formation || "Formação não informada"} · {person.email || "Sem e-mail"}</p>
                <button type="button" className={tinyButtonTw} onClick={() => openEdit(
                  { kind: "TEACHER", id: person.id, title: `Editar ${person.name}` },
                  { name: person.name, email: person.email || "", phone: person.phone || "", cpf: person.cpf || "", addressLine: person.addressLine || "", formation: person.formation || "", active: String(person.active) },
                )}>Ver e editar dados</button>
              </article>
            )) : <p className={schoolTw.empty}>Nenhum professor cadastrado nesta empresa.</p>}
            <form className="grid gap-2 rounded-xl border border-dashed border-gray-300 p-3" onSubmit={(event) => void addTeacher(event)}>
              <strong className="text-xs font-bold text-slate-950">Cadastrar professor</strong>
              <label className={fieldTw}>Nome<input className={inputTw} required maxLength={120} value={newTeacher.name} onChange={(event) => setNewTeacher({ ...newTeacher, name: event.target.value })} /></label>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className={fieldTw}>E-mail<input className={inputTw} type="email" value={newTeacher.email} onChange={(event) => setNewTeacher({ ...newTeacher, email: event.target.value })} /></label>
                <label className={fieldTw}>Telefone<input className={inputTw} value={newTeacher.phone} onChange={(event) => setNewTeacher({ ...newTeacher, phone: event.target.value })} /></label>
              </div>
              <label className={fieldTw}>Formação<input className={inputTw} value={newTeacher.formation} onChange={(event) => setNewTeacher({ ...newTeacher, formation: event.target.value })} /></label>
              <div className="flex flex-wrap gap-2">
                <button className={schoolTw.button} disabled={busy} type="submit"><UserPlus size={16} aria-hidden="true" /> Salvar professor</button>
                {onOpenTeam ? <button type="button" className={tinyButtonTw} onClick={onOpenTeam}>Dar acesso ao sistema e limitar módulos</button> : null}
              </div>
            </form>
          </div>
        </div>
      </details>

      <details className={sectionTw}>
        <summary className={summaryTw}>
          <span className="inline-flex items-center gap-2"><Palette size={18} aria-hidden="true" className="text-violet-600" /> Cursos e planos individuais</span>
          <small className={summaryHintTw}>{courses.length} curso(s) · {classes.length} plano(s)</small>
        </summary>
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="grid gap-2">
            <strong className="text-xs font-extrabold uppercase tracking-wide text-slate-600">Cursos</strong>
            {courses.length ? courses.map((course) => (
              <article key={course.id} className={rowTw}>
                <strong className="m-0 text-sm font-bold text-slate-950">{course.name}</strong>
                <p className={metaTw}>{course.summary || "Sem descrição"}</p>
                {course.whatWillBeTaught ? <p className={metaTw}><strong>O que será ensinado:</strong> {course.whatWillBeTaught}</p> : null}
                <button type="button" className={tinyButtonTw} onClick={() => openEdit(
                  { kind: "COURSE", id: course.id, title: `Editar ${course.name}` },
                  { name: course.name, summary: course.summary || "", whatWillBeTaught: course.whatWillBeTaught || "", imageUrl: course.imageUrl || "", active: "true" },
                )}>Ver e editar curso</button>
              </article>
            )) : <p className={schoolTw.empty}>Nenhum curso cadastrado nesta empresa.</p>}
          </div>
          <div className="grid gap-2">
            <strong className="text-xs font-extrabold uppercase tracking-wide text-slate-600">Planos individuais</strong>
            {classes.length ? classes.map((item) => (
              <article key={item.id} className={rowTw}>
                <strong className="m-0 text-sm font-bold text-slate-950">{item.name}</strong>
                <p className={metaTw}>{courses.find((course) => course.id === item.courseId)?.name || "Curso"} · {teachers.find((person) => person.id === item.teacherId)?.name || "Professor"} · {item.startTime}</p>
                <button type="button" className={tinyButtonTw} onClick={() => openEdit(
                  { kind: "CLASS", id: item.id, title: `Editar ${item.name}` },
                  { name: item.name, courseId: item.courseId, teacherId: item.teacherId, weekday: String(item.weekday), startTime: item.startTime, durationMinutes: String(item.durationMinutes), period: item.period || "", active: String(item.active) },
                )}>Ver e editar plano</button>
              </article>
            )) : <p className={schoolTw.empty}>Nenhum plano individual cadastrado.</p>}
          </div>
        </div>
      </details>

      <details className={sectionTw}>
        <summary className={summaryTw}>
          <span className="inline-flex items-center gap-2"><FileText size={18} aria-hidden="true" className="text-amber-600" /> Fichas, contratos e modelos</span>
          <small className={summaryHintTw}>PDFs gerados nesta empresa · nenhum envio é presumido</small>
        </summary>
        <div className="flex flex-wrap gap-2">
          {([["ALL", "Todos"], ["FICHA", "Fichas"], ["CONTRACT", "Contratos"]] as const).map(([value, label]) => (
            <button key={value} type="button" className={docFilter === value ? schoolTw.chipActive : schoolTw.chip} onClick={() => setDocFilter(value)}>{label}</button>
          ))}
        </div>
        <div className="grid gap-2 lg:grid-cols-2">
          <div className="grid gap-2">
            <strong className="text-xs font-extrabold uppercase tracking-wide text-slate-600">Documentos gerados</strong>
            {visibleDocuments.length ? visibleDocuments.map((doc) => (
              <article key={doc.id} className={rowTw}>
                <strong className="m-0 text-sm font-bold text-slate-950">{doc.name}</strong>
                <p className={metaTw}>{doc.kind} · {doc.contactName || "Sem destinatário"} · {when(doc.createdAt)}</p>
                <a className={linkTw} href={`/api/backend/documents/${doc.id}/pdf`} download>Baixar PDF</a>
              </article>
            )) : <p className={schoolTw.empty}>Nenhum documento deste tipo foi gerado até agora.</p>}
          </div>
          <div className="grid gap-2">
            <strong className="text-xs font-extrabold uppercase tracking-wide text-slate-600">Modelos configurados</strong>
            {templates.length ? templates.map((template) => (
              <article key={template.id} className={rowTw}>
                <strong className="m-0 text-sm font-bold text-slate-950">{template.name}</strong>
                <p className={metaTw}>{template.kind} · {template.description || "Modelo salvo nesta empresa"}</p>
              </article>
            )) : <p className={schoolTw.empty}>Nenhum modelo de ficha ou contrato configurado.</p>}
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-100 bg-slate-50 p-3">
              {previewLogo ? <img src={previewLogo} alt="Logo desta empresa" className="max-h-12 max-w-40 object-contain" /> : <span className="grid size-12 place-items-center rounded-lg bg-blue-600 text-sm font-extrabold text-white">V</span>}
              <p className={metaTw}>A logo exibida segue o tema atual. Ajuste em Aparência.</p>
            </div>
          </div>
        </div>
      </details>

      <details className={sectionTw}>
        <summary className={summaryTw}>
          <span className="inline-flex items-center gap-2"><ImageIcon size={18} aria-hidden="true" className="text-emerald-600" /> Drive e imagens do sistema</span>
          <small className={summaryHintTw}>Imagens atuais e futuras, inclusive fotos dos cursos</small>
        </summary>
        <FileManager onNotice={(message) => setNotice(message)} />
      </details>

      <details className={sectionTw}>
        <summary className={summaryTw}>
          <span className="inline-flex items-center gap-2"><MessageCircle size={18} aria-hidden="true" className="text-sky-600" /> WhatsApp e acessos</span>
          <small className={summaryHintTw}>Conexões e permissões ficam nesta empresa</small>
        </summary>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={schoolTw.button} onClick={() => setWhatsappOpen(true)}><MessageCircle size={16} aria-hidden="true" /> Conectar número WhatsApp</button>
          {onOpenTeam ? <button type="button" className={tinyButtonTw} onClick={onOpenTeam}><ShieldCheck size={16} aria-hidden="true" /> Professor com acesso e módulos limitados</button> : null}
        </div>
      </details>

      {edit ? (
        <SchoolSheet title={edit.title} subtitle="Alterações valem somente para esta empresa." onClose={() => setEdit(null)} testId="school-edit-sheet"
          footer={<>
            <button type="button" className={schoolTw.buttonSoft} onClick={() => { setEdit(null); setImagePicker(false); }}>Cancelar</button>
            <button type="submit" form="school-edit-form" className={schoolTw.button} disabled={busy}>{busy ? "Salvando…" : "Salvar alterações"}</button>
          </>}>
          <form id="school-edit-form" className="grid gap-3" onSubmit={(event) => void saveEdit(event)}>
            <label className={fieldTw}>Nome<input className={inputTw} required maxLength={120} value={form.name || ""} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
            {edit.kind === "COURSE" ? <>
              <label className={fieldTw}>Descrição<textarea className={schoolTw.textarea} rows={3} maxLength={2000} value={form.summary || ""} onChange={(event) => setForm({ ...form, summary: event.target.value })} /></label>
              <label className={fieldTw}>O que será Ensinado?<textarea className={schoolTw.textarea} rows={5} maxLength={5000} value={form.whatWillBeTaught || ""} onChange={(event) => setForm({ ...form, whatWillBeTaught: event.target.value })} /></label>
              <label className={fieldTw}>Foto do curso<input className={inputTw} value={form.imageUrl || ""} onChange={(event) => setForm({ ...form, imageUrl: event.target.value })} /></label>
              <button type="button" className={tinyButtonTw} onClick={() => setImagePicker((value) => !value)}>{imagePicker ? "Fechar drive" : "Escolher foto no drive"}</button>
              {imagePicker ? <FileManager selectable onSelect={(url) => { setForm((current) => ({ ...current, imageUrl: url })); setImagePicker(false); }} /> : null}
            </> : null}
            {edit.kind === "STUDENT" || edit.kind === "TEACHER" ? <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={fieldTw}>E-mail<input className={inputTw} type="email" value={form.email || ""} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
                <label className={fieldTw}>Telefone<input className={inputTw} value={form.phone || ""} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
                <label className={fieldTw}>CPF<input className={inputTw} value={form.cpf || ""} onChange={(event) => setForm({ ...form, cpf: event.target.value })} /></label>
                {edit.kind === "TEACHER" ? <label className={fieldTw}>Formação<input className={inputTw} value={form.formation || ""} onChange={(event) => setForm({ ...form, formation: event.target.value })} /></label> : null}
              </div>
              <label className={fieldTw}>Endereço<input className={inputTw} value={form.addressLine || ""} onChange={(event) => setForm({ ...form, addressLine: event.target.value })} /></label>
            </> : null}
            {edit.kind === "CLASS" ? <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={fieldTw}>Curso<select className={schoolTw.select} value={form.courseId || ""} onChange={(event) => setForm({ ...form, courseId: event.target.value })}>{courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}</select></label>
                <label className={fieldTw}>Professor<select className={schoolTw.select} value={form.teacherId || ""} onChange={(event) => setForm({ ...form, teacherId: event.target.value })}>{teachers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
                <label className={fieldTw}>Dia da semana<select className={schoolTw.select} value={form.weekday || "1"} onChange={(event) => setForm({ ...form, weekday: event.target.value })}>{["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"].map((label, index) => <option key={label} value={index + 1}>{label}</option>)}</select></label>
                <label className={fieldTw}>Horário<input className={inputTw} type="time" value={form.startTime || ""} onChange={(event) => setForm({ ...form, startTime: event.target.value })} /></label>
                <label className={fieldTw}>Duração (min)<input className={inputTw} type="number" min={30} max={240} value={form.durationMinutes || "50"} onChange={(event) => setForm({ ...form, durationMinutes: event.target.value })} /></label>
                <label className={fieldTw}>Período<input className={inputTw} value={form.period || ""} onChange={(event) => setForm({ ...form, period: event.target.value })} /></label>
              </div>
            </> : null}
            <label className={fieldTw}>Situação<select className={schoolTw.select} value={form.active || "true"} onChange={(event) => setForm({ ...form, active: event.target.value })}><option value="true">Ativo</option><option value="false">Inativo</option></select></label>
          </form>
        </SchoolSheet>
      ) : null}

      {whatsappOpen ? (
        <SchoolSheet title="Conectar WhatsApp" subtitle="A conexão é criada apenas nesta empresa." onClose={() => setWhatsappOpen(false)} testId="school-whatsapp-sheet"
          footer={<>
            <button type="button" className={schoolTw.buttonSoft} onClick={() => setWhatsappOpen(false)}>Fechar</button>
            {whatsappId ? <button type="button" className={schoolTw.button} onClick={() => void refreshWhatsapp()} disabled={busy}>Atualizar status</button> : <button type="button" className={schoolTw.button} onClick={() => void connectWhatsapp()} disabled={busy}>{busy ? "Preparando…" : "Criar conexão"}</button>}
          </>}>
          <div className="grid gap-3">
            <label className={fieldTw}>Nome da conexão<input className={inputTw} maxLength={100} value={whatsappName} onChange={(event) => setWhatsappName(event.target.value)} disabled={Boolean(whatsappId)} /></label>
            {whatsappStatus ? <p role="status" className="m-0 rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm text-blue-800">{whatsappStatus}</p> : null}
            {whatsappError ? <p role="alert" className="m-0 rounded-xl border border-red-100 bg-red-100 p-3 text-sm text-red-600">{whatsappError}</p> : null}
            {whatsappQr ? <img src={whatsappQr} alt="QR Code para conectar o WhatsApp" className="mx-auto max-h-72 object-contain" /> : null}
            <p className={schoolTw.note}>O QR Code precisa ser escaneado no celular. Esta tela não afirma envio, cobrança ou conexão confirmada sem consulta ao provedor.</p>
          </div>
        </SchoolSheet>
      ) : null}
    </div>
  );
}
