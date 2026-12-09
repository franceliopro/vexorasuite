"use client";

import { useMemo, useState, type FormEvent } from "react";
import { CalendarDays, ClipboardCheck, GraduationCap, Plus, Send, UsersRound } from "lucide-react";
import { dateLabel, schoolTw, weekdayLabel, type Course } from "./school-ui";

/**
 * Turmas presenciais da escola acadêmica (Faeter): aula contada por matéria
 * numerada ("Escatologia - Aula 2"), professor titular, substituto só daquela
 * aula e chamada coletiva da turma. Não existe presença de professor nem
 * bloco individual aqui — isso é da Fermata.
 */

export type CohortPerson = { id: string; kind: string; name: string; active: boolean };
export type CohortClass = {
  id: string; courseId: string; teacherId: string; name: string; weekday: number;
  startTime: string; modality?: string | null; startDate?: string | null; active: boolean;
};
export type CohortEnrollment = { id: string; classId: string; studentId: string; status: string };
export type CohortSession = {
  id: string; classId: string; sessionDate: string; status: string;
  subjectId?: string | null; lessonNumber?: number | null; title?: string | null;
  teacherId?: string | null; substituteTeacherId?: string | null; attendancePhase?: string | null;
};
export type CohortAttendance = { id: string; sessionId: string; personId: string; personKind: string; status: string };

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

const monthsElapsed = (startDate?: string | null) => {
  if (!startDate) return null;
  const start = new Date(`${startDate.slice(0, 10)}T12:00:00`);
  const now = new Date();
  return Math.max(0, (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth()) + (now.getDate() >= start.getDate() ? 0 : -1));
};

export function SchoolCohortWorkspace({
  courses, people, classes, enrollments, sessions, attendances, onReload,
}: {
  courses: Course[];
  people: CohortPerson[];
  classes: CohortClass[];
  enrollments: CohortEnrollment[];
  sessions: CohortSession[];
  attendances: CohortAttendance[];
  onReload: () => Promise<void> | void;
}) {
  const cohorts = classes.filter((item) => item.active !== false && item.modality && item.modality !== "INDIVIDUAL");
  const students = people.filter((person) => person.kind === "STUDENT" && person.active !== false);
  const teachers = people.filter((person) => person.kind === "TEACHER" && person.active !== false);
  const courseRows = courses.filter((course) => (course.kind || "COURSE") === "COURSE");
  const nameOf = (id?: string | null) => people.find((person) => person.id === id)?.name || "—";
  const courseOf = (id?: string | null) => courses.find((course) => course.id === id) || null;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cohortForm, setCohortForm] = useState({
    courseId: "", teacherId: "", name: "Turma 03/2025 – 2ª-feira", weekday: "1", startTime: "19:00", startDate: "2025-03-03",
  });
  const [enrollForm, setEnrollForm] = useState({ classId: "", studentId: "" });
  const [lesson, setLesson] = useState({
    classId: "", subjectId: "", lessonNumber: "1", sessionDate: today(),
    teacherId: "", substituteTeacherId: "", attendancePhase: "START",
  });
  const [marks, setMarks] = useState<Record<string, string>>({});

  const selectedCohort = cohorts.find((item) => item.id === lesson.classId) || cohorts[0] || null;
  const subjects = useMemo(
    () => courses.filter((course) => course.kind === "SUBJECT" && course.parentId === selectedCohort?.courseId),
    [courses, selectedCohort?.courseId],
  );
  const roster = useMemo(
    () => enrollments
      .filter((item) => item.classId === selectedCohort?.id && item.status === "ACTIVE")
      .map((item) => ({ enrollmentId: item.id, studentId: item.studentId, studentName: nameOf(item.studentId) }))
      .sort((a, b) => a.studentName.localeCompare(b.studentName, "pt-BR")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enrollments, selectedCohort?.id, people],
  );
  const cohortSessions = sessions
    .filter((item) => item.classId === selectedCohort?.id)
    .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  const selectedSubject = subjects.find((item) => item.id === lesson.subjectId) || null;
  const lessonTitle = selectedSubject ? `${selectedSubject.name} - Aula ${lesson.lessonNumber || "?"}` : "Selecione a matéria";

  const pickCohort = (classId: string) => {
    const cohort = cohorts.find((item) => item.id === classId);
    setLesson((current) => ({
      ...current, classId, subjectId: "", lessonNumber: "1",
      teacherId: cohort?.teacherId || "", substituteTeacherId: "",
    }));
    setMarks({});
  };

  const pickSubject = (subjectId: string) => {
    const held = sessions.filter((item) => item.classId === selectedCohort?.id && item.subjectId === subjectId).length;
    setLesson((current) => ({ ...current, subjectId, lessonNumber: String(held + 1) }));
  };

  const run = async (action: () => Promise<string>) => {
    setBusy(true); setError(""); setNotice("");
    try {
      setNotice(await action());
      await onReload();
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  };

  const submitCohort = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const created = await api<{ name: string }>("school/cohorts", {
        method: "POST",
        body: JSON.stringify({ ...cohortForm, weekday: Number(cohortForm.weekday), modality: "PRESENCIAL" }),
      });
      return `Turma criada: ${created.name}.`;
    });
  };

  const submitEnroll = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const created = await api<{ studentName: string; className: string }>(
        `school/cohorts/${enrollForm.classId}/enrollments`,
        { method: "POST", body: JSON.stringify({ studentId: enrollForm.studentId }) },
      );
      return `${created.studentName} matriculado(a) em ${created.className}.`;
    });
  };

  const submitLesson = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedCohort) return;
    void run(async () => {
      const result = await api<{ title: string; present: number; absent: number }>("school/cohort-lessons", {
        method: "POST",
        body: JSON.stringify({
          classId: selectedCohort.id,
          subjectId: lesson.subjectId,
          lessonNumber: Number(lesson.lessonNumber),
          sessionDate: lesson.sessionDate,
          teacherId: lesson.teacherId || selectedCohort.teacherId,
          substituteTeacherId: lesson.substituteTeacherId || undefined,
          attendancePhase: lesson.attendancePhase,
          attendance: roster.map((item) => ({
            studentId: item.studentId,
            status: marks[item.studentId] || "PRESENT",
          })),
        }),
      });
      return `Aula registrada: ${result.title} · ${result.present} presentes, ${result.absent} ausentes/justificados.`;
    });
  };

  return (
    <div className="grid gap-4" data-testid="school-cohort-workspace">
      {error ? <p className="rounded-xl bg-red-100 px-4 py-3 text-sm font-bold text-red-700" role="alert">{error}</p> : null}
      {notice ? <p className="rounded-xl bg-emerald-100 px-4 py-3 text-sm font-bold text-emerald-800" role="status">{notice}</p> : null}

      <section className={schoolTw.card} aria-label="Turmas presenciais">
        <div className={schoolTw.sectionHead}>
          <h3 className={schoolTw.sectionTitle}><UsersRound size={18} aria-hidden="true" /> Turmas</h3>
          <p className={schoolTw.sectionHint}>Cada turma tem alunos, dia e início próprios.</p>
        </div>
        {cohorts.length === 0 ? (
          <p className={schoolTw.empty}>Nenhuma turma cadastrada ainda. Crie a primeira abaixo — ex.: Turma 03/2025 – 2ª-feira.</p>
        ) : (
          <div className={schoolTw.grid}>
            {cohorts.map((cohort) => {
              const own = sessions.filter((item) => item.classId === cohort.id && item.status === "HELD");
              const last = [...own].sort((a, b) => b.sessionDate.localeCompare(a.sessionDate))[0];
              const elapsed = monthsElapsed(cohort.startDate);
              return (
                <article key={cohort.id} className={schoolTw.cardSoft} data-testid={`cohort-card-${cohort.id}`}>
                  <strong className="text-sm font-extrabold">{cohort.name}</strong>
                  <span className={schoolTw.note}>
                    {courseOf(cohort.courseId)?.name || "Curso"} · {weekdayLabel(cohort.weekday)} {cohort.startTime}
                  </span>
                  <span className={schoolTw.note}>
                    Início {dateLabel(cohort.startDate)}{elapsed !== null ? ` · ${elapsed} ${elapsed === 1 ? "mês" : "meses"} em aula` : ""}
                  </span>
                  <span className={schoolTw.note}>
                    {enrollments.filter((item) => item.classId === cohort.id && item.status === "ACTIVE").length} alunos · {own.length} aulas registradas
                  </span>
                  <span className={schoolTw.note}>
                    {last ? `Última aula: ${last.title || "Aula"} (${dateLabel(last.sessionDate)})` : "Nenhuma aula registrada ainda."}
                  </span>
                  <button type="button" className={schoolTw.buttonSoft} onClick={() => pickCohort(cohort.id)}>
                    <ClipboardCheck size={16} aria-hidden="true" /> Fazer chamada
                  </button>
                </article>
              );
            })}
          </div>
        )}
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={submitCohort} data-testid="cohort-create-form">
          <label className={schoolTw.label}>Curso
            <select className={schoolTw.select} required value={cohortForm.courseId} onChange={(event) => setCohortForm({ ...cohortForm, courseId: event.target.value })}>
              <option value="">Selecione o curso</option>
              {courseRows.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
            </select>
          </label>
          <label className={schoolTw.label}>Professor titular
            <select className={schoolTw.select} required value={cohortForm.teacherId} onChange={(event) => setCohortForm({ ...cohortForm, teacherId: event.target.value })}>
              <option value="">Selecione o professor</option>
              {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}
            </select>
          </label>
          <label className={schoolTw.label}>Nome da turma
            <input className={schoolTw.input} required maxLength={120} value={cohortForm.name} onChange={(event) => setCohortForm({ ...cohortForm, name: event.target.value })} />
          </label>
          <label className={schoolTw.label}>Dia da semana
            <select className={schoolTw.select} value={cohortForm.weekday} onChange={(event) => setCohortForm({ ...cohortForm, weekday: event.target.value })}>
              {[1, 2, 3, 4, 5, 6, 7].map((day) => <option key={day} value={day}>{weekdayLabel(day)}</option>)}
            </select>
          </label>
          <label className={schoolTw.label}>Horário
            <input className={schoolTw.input} type="time" required value={cohortForm.startTime} onChange={(event) => setCohortForm({ ...cohortForm, startTime: event.target.value })} />
          </label>
          <label className={schoolTw.label}>Data de início da turma
            <input className={schoolTw.input} type="date" required value={cohortForm.startDate} onChange={(event) => setCohortForm({ ...cohortForm, startDate: event.target.value })} />
          </label>
          <button type="submit" className={schoolTw.buttonPrimary} disabled={busy}>
            <Plus size={18} aria-hidden="true" /> Criar turma
          </button>
        </form>
        <form className="grid gap-3 sm:grid-cols-3" onSubmit={submitEnroll} data-testid="cohort-enroll-form">
          <label className={schoolTw.label}>Matricular aluno na turma
            <select className={schoolTw.select} required value={enrollForm.classId} onChange={(event) => setEnrollForm({ ...enrollForm, classId: event.target.value })}>
              <option value="">Selecione a turma</option>
              {cohorts.map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
            </select>
          </label>
          <label className={schoolTw.label}>Aluno
            <select className={schoolTw.select} required value={enrollForm.studentId} onChange={(event) => setEnrollForm({ ...enrollForm, studentId: event.target.value })}>
              <option value="">Selecione o aluno</option>
              {students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
            </select>
          </label>
          <button type="submit" className={schoolTw.buttonSoft} disabled={busy}>
            <GraduationCap size={16} aria-hidden="true" /> Matricular
          </button>
        </form>
      </section>

      <section className={schoolTw.card} aria-label="Aula da turma e chamada">
        <div className={schoolTw.sectionHead}>
          <h3 className={schoolTw.sectionTitle}><CalendarDays size={18} aria-hidden="true" /> Aula da turma</h3>
          <p className={schoolTw.sectionHint}>Data, matéria numerada, professor e chamada coletiva.</p>
        </div>
        {!selectedCohort ? (
          <p className={schoolTw.empty}>Crie uma turma para registrar aulas e fazer a chamada.</p>
        ) : (
          <form className="grid gap-4" onSubmit={submitLesson} data-testid="cohort-lesson-form">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className={schoolTw.label}>Turma
                <select className={schoolTw.select} value={selectedCohort.id} onChange={(event) => pickCohort(event.target.value)}>
                  {cohorts.map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
                </select>
              </label>
              <label className={schoolTw.label}>Data da aula
                <input className={schoolTw.input} type="date" required value={lesson.sessionDate} onChange={(event) => setLesson({ ...lesson, sessionDate: event.target.value })} />
              </label>
              <label className={schoolTw.label}>Matéria
                <select className={schoolTw.select} required value={lesson.subjectId} onChange={(event) => pickSubject(event.target.value)}>
                  <option value="">Selecione a matéria</option>
                  {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                </select>
              </label>
              <label className={schoolTw.label}>Número da aula na matéria
                <input className={schoolTw.input} type="number" min={1} max={500} required value={lesson.lessonNumber} onChange={(event) => setLesson({ ...lesson, lessonNumber: event.target.value })} />
              </label>
              <label className={schoolTw.label}>Professor titular
                <select className={schoolTw.select} value={lesson.teacherId || selectedCohort.teacherId} onChange={(event) => setLesson({ ...lesson, teacherId: event.target.value })}>
                  {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}
                </select>
              </label>
              <label className={schoolTw.label}>Professor substituto (só esta aula)
                <select className={schoolTw.select} value={lesson.substituteTeacherId} onChange={(event) => setLesson({ ...lesson, substituteTeacherId: event.target.value })}>
                  <option value="">Sem substituto</option>
                  {teachers.filter((teacher) => teacher.id !== (lesson.teacherId || selectedCohort.teacherId)).map((teacher) => (
                    <option key={teacher.id} value={teacher.id}>{teacher.name}</option>
                  ))}
                </select>
              </label>
              <label className={schoolTw.label}>Chamada feita
                <select className={schoolTw.select} value={lesson.attendancePhase} onChange={(event) => setLesson({ ...lesson, attendancePhase: event.target.value })}>
                  <option value="START">No início da aula</option>
                  <option value="END">No fim da aula</option>
                </select>
              </label>
            </div>
            <div className={schoolTw.cardSoft} data-testid="cohort-lesson-heading">
              <span className={schoolTw.note}>{dateLabel(lesson.sessionDate)} · {selectedCohort.name}</span>
              <strong className="text-lg font-extrabold">{lessonTitle}</strong>
              <span className={schoolTw.note}>
                Professor: {nameOf(lesson.teacherId || selectedCohort.teacherId)}
                {lesson.substituteTeacherId ? ` · Substituto nesta aula: ${nameOf(lesson.substituteTeacherId)}` : ""}
              </span>
            </div>
            {roster.length === 0 ? (
              <p className={schoolTw.empty}>Esta turma ainda não tem alunos matriculados. Matricule acima para fazer a chamada.</p>
            ) : (
              <div className={schoolTw.list} data-testid="cohort-roster">
                {roster.map((item) => (
                  <div key={item.enrollmentId} className={schoolTw.row}>
                    <strong className="text-sm font-bold">{item.studentName}</strong>
                    <div className="flex flex-wrap gap-2" role="group" aria-label={`Presença de ${item.studentName}`}>
                      {([["PRESENT", "Presente"], ["ABSENT", "Ausente"], ["JUSTIFIED", "Justificada"]] as const).map(([status, label]) => (
                        <button
                          key={status}
                          type="button"
                          className={(marks[item.studentId] || "PRESENT") === status ? schoolTw.chipActive : schoolTw.chip}
                          onClick={() => setMarks({ ...marks, [item.studentId]: status })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <button type="submit" className={schoolTw.buttonPrimary} disabled={busy || !lesson.subjectId || roster.length === 0}>
              <Send size={18} aria-hidden="true" /> {busy ? "Salvando…" : "Salvar aula e chamada"}
            </button>
          </form>
        )}
        {selectedCohort && cohortSessions.length > 0 ? (
          <div className={schoolTw.list} data-testid="cohort-lesson-history">
            <h4 className="m-0 text-sm font-extrabold">Aulas registradas — {selectedCohort.name}</h4>
            {cohortSessions.slice(0, 20).map((session) => {
              const own = attendances.filter((item) => item.sessionId === session.id && item.personKind === "STUDENT");
              const present = own.filter((item) => item.status === "PRESENT").length;
              return (
                <div key={session.id} className={schoolTw.row}>
                  <div className="grid gap-0.5">
                    <span className={schoolTw.note}>{dateLabel(session.sessionDate)}</span>
                    <strong className="text-sm font-bold">{session.title || "Aula"}</strong>
                    <span className={schoolTw.note}>
                      Professor: {nameOf(session.teacherId)}
                      {session.substituteTeacherId ? ` · Substituto: ${nameOf(session.substituteTeacherId)}` : ""}
                      {session.attendancePhase ? ` · Chamada no ${session.attendancePhase === "END" ? "fim" : "início"}` : ""}
                    </span>
                  </div>
                  <span className={schoolTw.chip}>{present} presentes · {own.length - present} ausentes</span>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>
    </div>
  );
}
