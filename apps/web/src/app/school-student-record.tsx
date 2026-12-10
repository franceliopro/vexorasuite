"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, BookOpen, CheckCircle2, ClipboardCheck, GraduationCap, RotateCcw, UserX } from "lucide-react";
import { MetricTile, dateLabel, schoolTwFor, type Course } from "./school-ui";

type Person = { id: string; kind: string; name: string; active: boolean; email?: string | null; phone?: string | null };
type ClassRow = { id: string; courseId: string; teacherId: string; name: string };
type Enrollment = {
  id: string; classId: string; studentId: string; status: string;
  dropoutAt?: string | null; dropoutReason?: string | null;
};
type SubjectProgress = {
  id: string; enrollmentId: string; subjectId: string; status: string;
  note?: string | null; completedAt?: string | null; subjectName?: string | null;
};
type RecordEnrollment = Enrollment & {
  className?: string | null; courseId?: string | null; courseName?: string | null;
  subjectProgress: SubjectProgress[];
  subjectSummary: { pending: number; completed: number; total: number };
};
type StudentRecord = {
  student: Person;
  enrollments: RecordEnrollment[];
  attendance: {
    present: number; absences: number; percentage: number;
    history: Array<{
      id: string; status: string; note?: string | null;
      sessionDate?: string | null; courseName?: string | null;
    }>;
  };
  subjectSummary: { pending: number; completed: number; total: number };
  grades: Array<{
    id: string; title: string; score: number; maxScore: number;
    evaluationDate: string; courseName?: string | null;
  }>;
};

const ENROLLMENT_LABEL: Record<string, string> = {
  ACTIVE: "Ativa",
  SUSPENDED: "Suspensa",
  DROPPED_OUT: "Evadido/desistente",
};
const ATTENDANCE_LABEL: Record<string, string> = {
  PRESENT: "Presente",
  ABSENT: "Falta",
  JUSTIFIED: "Falta justificada",
  MAKEUP: "Reposição",
  CANCELLED: "Cancelada",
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

/**
 * Prontuário simples do aluno: presença/faltas, matérias pendentes/cumpridas
 * e evasão da matrícula. Reaproveita cursos/matérias e presença existentes.
 */
export function SchoolStudentRecord({
  people,
  courses,
  classes,
  enrollments,
  onChanged,
  segmentId = "",
}: {
  people: Person[];
  courses: Course[];
  classes: ClassRow[];
  enrollments: Enrollment[];
  onChanged: () => Promise<void> | void;
  segmentId?: string;
}) {
  const tw = schoolTwFor(segmentId);
  const students = useMemo(
    () => people.filter((person) => person.kind === "STUDENT").sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [people],
  );
  const [studentId, setStudentId] = useState("");
  const [record, setRecord] = useState<StudentRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dropoutReason, setDropoutReason] = useState<Record<string, string>>({});

  const selectedStudentId = studentId || students[0]?.id || "";

  const loadRecord = useCallback(async (id: string) => {
    if (!id) { setRecord(null); return; }
    try {
      setRecord(await api<StudentRecord>(`school/students/${id}/record`));
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar o prontuário.");
    }
  }, []);

  useEffect(() => { void loadRecord(selectedStudentId); }, [loadRecord, selectedStudentId]);

  const mutate = async (path: string, body: Record<string, unknown>, success: string) => {
    setBusy(true);
    try {
      await api(path, { method: "POST", body: JSON.stringify(body) });
      setNotice(success);
      setError("");
      await loadRecord(selectedStudentId);
      await onChanged();
    } catch (mutationError) {
      setError(mutationError instanceof Error ? mutationError.message : "Não foi possível concluir esta operação.");
    } finally {
      setBusy(false);
    }
  };

  const subjectsFor = (enrollment: RecordEnrollment) => {
    const schoolClass = classes.find((item) => item.id === enrollment.classId);
    const courseId = enrollment.courseId || schoolClass?.courseId;
    return courses.filter((course) =>
      course.kind === "SUBJECT" && (course.id === courseId || course.parentId === courseId),
    );
  };
  const fallbackEnrollments = enrollments.filter((item) => item.studentId === selectedStudentId);

  return (
    <section className={tw.section} aria-label="Prontuário do aluno">
      <div className={tw.pageHeader}>
        <div>
          <h2 className={tw.pageHeaderTitle}>Alunos e prontuário</h2>
          <p className={tw.pageHeaderCopy}>
            Presença, faltas, matérias estudadas, pendências de reposição e evasão — sem apagar histórico nem financeiro.
          </p>
        </div>
        <label className={tw.label}>
          Aluno
          <select
            className={tw.select}
            value={selectedStudentId}
            onChange={(event) => setStudentId(event.target.value)}
            data-testid="student-record-select"
          >
            {students.length ? null : <option value="">Nenhum aluno cadastrado</option>}
            {students.map((student) => (
              <option key={student.id} value={student.id}>
                {student.name}{student.active === false ? " (inativo)" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error ? <p className={tw.empty} role="alert">{error}</p> : null}
      {notice ? <p className={tw.empty} role="status">{notice}</p> : null}
      {busy && !record ? <p className={tw.empty}>Carregando prontuário…</p> : null}

      {record ? (
        <>
          <div className={tw.metricGrid}>
            <MetricTile segmentId={segmentId} icon={<ClipboardCheck size={20} />} label="Presenças" value={record.attendance.present} hint={`${record.attendance.percentage}% de presença`} testId="record-present" tone="green" />
            <MetricTile segmentId={segmentId} icon={<AlertTriangle size={20} />} label="Faltas" value={record.attendance.absences} hint="Inclui faltas justificadas" testId="record-absences" tone="red" />
            <MetricTile segmentId={segmentId} icon={<BookOpen size={20} />} label="Matérias pendentes" value={record.subjectSummary.pending} hint="Falta cumprir/repor" testId="record-pending-subjects" tone="orange" />
            <MetricTile segmentId={segmentId} icon={<GraduationCap size={20} />} label="Matérias cumpridas" value={record.subjectSummary.completed} hint="Estudadas/concluídas" testId="record-completed-subjects" tone="blue" />
          </div>

          <div className={tw.section}>
            <div className={tw.sectionHead}>
              <h3 className={tw.sectionTitle}>Matrículas e matérias</h3>
              <p className={tw.sectionHint}>Aluno que entrou depois: marque o que falta cumprir como pendente.</p>
            </div>
            {record.enrollments.length ? record.enrollments.map((enrollment) => {
              const subjects = subjectsFor(enrollment);
              return (
                <article key={enrollment.id} className={tw.card}>
                  <div className={tw.sectionHead}>
                    <div>
                      <h4 className={tw.sectionTitle}>{enrollment.courseName || enrollment.className || "Matrícula"}</h4>
                      <p className={tw.sectionHint}>
                        {ENROLLMENT_LABEL[enrollment.status] || enrollment.status}
                        {enrollment.dropoutAt ? ` · evasão em ${dateLabel(enrollment.dropoutAt)}` : ""}
                        {enrollment.dropoutReason ? ` · ${enrollment.dropoutReason}` : ""}
                      </p>
                    </div>
                    <span className={tw.badge}>{enrollment.subjectSummary.pending} pendente(s)</span>
                  </div>

                  {subjects.length ? (
                    <div className={tw.list}>
                      {subjects.map((subject) => {
                        const progress = enrollment.subjectProgress.find((item) => item.subjectId === subject.id);
                        const status = progress?.status || "UNRECORDED";
                        return (
                          <div key={subject.id} className={tw.row}>
                            <div>
                              <strong>{subject.name}</strong>
                              <p className={tw.note}>
                                {status === "PENDING" ? "Pendente — falta cumprir/repor" : status === "COMPLETED" ? `Cumprida${progress?.completedAt ? ` em ${dateLabel(progress.completedAt)}` : ""}` : "Sem registro"}
                                {progress?.note ? ` · ${progress.note}` : ""}
                              </p>
                            </div>
                            <div className={tw.actions}>
                              <button
                                type="button"
                                className={tw.buttonSoft}
                                disabled={busy || status === "PENDING"}
                                onClick={() => void mutate(
                                  `school/enrollments/${enrollment.id}/subject-progress`,
                                  { subjectId: subject.id, status: "PENDING" },
                                  `${subject.name} marcada como pendente.`,
                                )}
                              >
                                Marcar pendente
                              </button>
                              <button
                                type="button"
                                className={tw.button}
                                disabled={busy || status === "COMPLETED"}
                                onClick={() => void mutate(
                                  `school/enrollments/${enrollment.id}/subject-progress`,
                                  { subjectId: subject.id, status: "COMPLETED" },
                                  `${subject.name} marcada como cumprida.`,
                                )}
                              >
                                <CheckCircle2 size={16} aria-hidden="true" /> Marcar cumprida
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className={tw.empty}>Este curso ainda não tem matérias cadastradas. Cadastre matérias no curso para controlar pendências.</p>
                  )}

                  {enrollment.status === "DROPPED_OUT" ? (
                    <div className={tw.actions}>
                      <button
                        type="button"
                        className={tw.buttonSoft}
                        disabled={busy}
                        onClick={() => void mutate(
                          `school/enrollments/${enrollment.id}/reactivate`,
                          {},
                          "Matrícula reativada. O registro da evasão anterior foi preservado.",
                        )}
                      >
                        <RotateCcw size={16} aria-hidden="true" /> Reativar matrícula
                      </button>
                    </div>
                  ) : (
                    <div className={tw.actions}>
                      <input
                        className={tw.input}
                        placeholder="Motivo da evasão (opcional)"
                        value={dropoutReason[enrollment.id] || ""}
                        onChange={(event) => setDropoutReason((current) => ({ ...current, [enrollment.id]: event.target.value }))}
                        aria-label="Motivo da evasão"
                      />
                      <button
                        type="button"
                        className={tw.buttonDanger}
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm("Registrar evasão/desistência desta matrícula? Histórico e financeiro serão preservados.")) return;
                          void mutate(
                            `school/enrollments/${enrollment.id}/dropout`,
                            { reason: dropoutReason[enrollment.id] || "" },
                            "Evasão registrada. Histórico e financeiro preservados.",
                          );
                        }}
                      >
                        <UserX size={16} aria-hidden="true" /> Registrar evasão
                      </button>
                    </div>
                  )}
                </article>
              );
            }) : <p className={tw.empty}>Este aluno ainda não tem matrícula.</p>}
          </div>

          <div className={tw.grid}>
            <article className={tw.card}>
              <h3 className={tw.sectionTitle}>Presença e faltas</h3>
              {record.attendance.history.length ? (
                <div className={tw.list}>
                  {record.attendance.history.slice(0, 30).map((item) => (
                    <div key={item.id} className={tw.row}>
                      <span>{dateLabel(item.sessionDate)} · {item.courseName || "Aula"}</span>
                      <strong>{ATTENDANCE_LABEL[item.status] || item.status}</strong>
                    </div>
                  ))}
                </div>
              ) : <p className={tw.empty}>Nenhuma presença registrada.</p>}
            </article>
            <article className={tw.card}>
              <h3 className={tw.sectionTitle}>Notas</h3>
              {record.grades.length ? (
                <div className={tw.list}>
                  {record.grades.slice(0, 30).map((grade) => (
                    <div key={grade.id} className={tw.row}>
                      <span>{dateLabel(grade.evaluationDate)} · {grade.courseName || grade.title}</span>
                      <strong>{grade.score}/{grade.maxScore}</strong>
                    </div>
                  ))}
                </div>
              ) : <p className={tw.empty}>Nenhuma nota registrada.</p>}
            </article>
          </div>
        </>
      ) : !busy && selectedStudentId ? (
        <p className={tw.empty}>
          {fallbackEnrollments.length ? "Não foi possível carregar o prontuário agora." : "Selecione um aluno com matrícula para ver o prontuário."}
        </p>
      ) : null}
    </section>
  );
}
