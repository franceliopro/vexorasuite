"use client";

import { FaeterGlyph, type FaeterGlyphName } from "./faeter-glyphs";

/**
 * Home própria da escola acadêmica (Faeter): operação real de turmas,
 * chamada coletiva, matérias, desistentes e mensalidades. Sem widgets
 * acessórios, sem linguagem de aula particular —
 * essa experiência continua sendo a da escola de música (Fermata).
 */

type Person = { id: string; kind: string; name: string; active: boolean };
type Course = { id: string; name: string };
type ClassRow = {
  id: string; courseId: string; teacherId: string; name: string;
  weekday: number; startTime: string; active: boolean;
  modality?: string | null; startDate?: string | null;
};
type Enrollment = { id: string; classId: string; studentId: string; status: string };
type SessionRow = {
  id: string; classId: string; sessionDate: string; status: string;
  title?: string | null; teacherId?: string | null; substituteTeacherId?: string | null;
};
type Balance = { overdueInstallments?: number; tuitionCharges?: Array<{ status: string; dueDate: string }> };

export type FaeterHomeData = {
  courses: Course[];
  people: Person[];
  classes: ClassRow[];
  enrollments: Enrollment[];
  sessions: SessionRow[];
  balances: Balance[];
  subjectProgress?: Array<{ status: string }>;
  grades?: Array<{ id: string }>;
  paymentProvider?: string;
};

const WEEKDAYS = ["", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"];
// Sem caixa atrás de caixa: seções abertas separadas por fio, glifo
// colorido solto e número grande — cara de app de escola, não de painel
// genérico de cards. A cor mora no desenho e no fio, não no fundo.
const sectionTw = "grid min-w-0 content-start gap-3 border-t-2 border-[#123B7A]/15 pt-4 dark:border-white/15";
const metaTw = "m-0 text-xs leading-relaxed text-slate-600 dark:text-slate-400";
const actionTw = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-[#123B7A] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0d2c5c]";

export function FaeterHome({
  data,
  onOpenCohorts,
  onOpenStudents,
  onOpenFinance,
}: {
  data: FaeterHomeData | null;
  onOpenCohorts: () => void;
  onOpenStudents: () => void;
  onOpenFinance: () => void;
}) {
  const courses = data?.courses ?? [];
  const people = data?.people ?? [];
  const cohorts = (data?.classes ?? []).filter((item) => item.active && item.modality && item.modality !== "INDIVIDUAL");
  const enrollments = data?.enrollments ?? [];
  const sessions = data?.sessions ?? [];
  const activeStudents = new Set(enrollments.filter((item) => item.status === "ACTIVE").map((item) => item.studentId)).size;
  const dropouts = enrollments.filter((item) => item.status === "DROPPED_OUT").length;
  const pendingSubjects = (data?.subjectProgress ?? []).filter((item) => item.status === "PENDING").length;
  const exams = data?.grades?.length ?? 0;
  const today = new Date().toISOString().slice(0, 10);
  const overdueCharges = (data?.balances ?? []).reduce(
    (sum, balance) => sum + (balance.tuitionCharges ?? []).filter(
      (charge) => charge.status !== "PAID" && charge.status !== "CANCELLED" && charge.dueDate.slice(0, 10) < today,
    ).length,
    0,
  );
  const providerLabel = data?.paymentProvider === "INFINITEPAY" ? "InfinitePay" : data?.paymentProvider === "ASAAS" ? "Asaas" : "provedor contratado";
  const nameOf = (id?: string | null) => people.find((person) => person.id === id)?.name || "—";

  const indicators: Array<{ label: string; value: number; hint: string; glyph: FaeterGlyphName; color: string; accent: string; onClick: () => void }> = [
    { label: "Alunos ativos", value: activeStudents, hint: "Matrículas ativas nas turmas", glyph: "students", color: "#123B7A", accent: "#E86A17", onClick: onOpenStudents },
    { label: "Turmas", value: cohorts.length, hint: "Presencial, online, EJA e cursos teológicos", glyph: "cohorts", color: "#0F766E", accent: "#E8A317", onClick: onOpenCohorts },
    { label: "Matérias pendentes", value: pendingSubjects, hint: "Para concluir ou repor no prontuário", glyph: "subjects", color: "#7C3AED", accent: "#E86A17", onClick: onOpenStudents },
    { label: "Provas registradas", value: exams, hint: "Avaliações lançadas dos alunos", glyph: "exams", color: "#B45309", accent: "#123B7A", onClick: onOpenStudents },
    { label: "Desistentes", value: dropouts, hint: "Fila de recuperação (winback)", glyph: "dropouts", color: "#BE3455", accent: "#E8A317", onClick: onOpenStudents },
    { label: "Mensalidades em atraso", value: overdueCharges, hint: `Cobranças vencidas via ${providerLabel}`, glyph: "overdue", color: "#C2410C", accent: "#123B7A", onClick: onOpenFinance },
  ];

  return (
    <div className="grid gap-3" data-testid="faeter-home">
      <div className="flex items-end gap-3 pb-1" aria-hidden="true">
        <FaeterGlyph name="home" size={52} color="#123B7A" accentColor="#E86A17" className="shrink-0" />
        <span className="grid gap-0.5">
          <strong className="font-serif text-xl font-bold leading-tight text-[#123B7A] dark:text-blue-200">Faculdade · EJA · Cursos teológicos</strong>
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E86A17]">Turmas, matérias, provas e certificados</span>
        </span>
        <FaeterGlyph name="certificate" size={34} color="#C59B27" accentColor="#123B7A" className="ml-auto hidden shrink-0 sm:block" />
      </div>
      <section className={sectionTw} aria-label="Turmas da instituição">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 flex items-center gap-2 font-serif text-lg font-bold text-slate-950 dark:text-white"><FaeterGlyph name="cohorts" size={26} color="#0F766E" accentColor="#E8A317" />Turmas e chamada</h3>
          <button type="button" className={actionTw} onClick={onOpenCohorts}>Abrir turmas e chamada</button>
        </div>
        {cohorts.length ? (
          <div className="grid gap-2 md:grid-cols-2">
            {cohorts.map((cohort) => {
              const students = enrollments.filter((item) => item.classId === cohort.id && item.status === "ACTIVE").length;
              const lastLesson = sessions
                .filter((session) => session.classId === cohort.id && session.status === "HELD")
                .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate))[0];
              return (
                <article key={cohort.id} className="grid gap-1 border-l-4 border-[#E86A17] py-1 pl-3">
                  <strong className="text-sm font-bold text-slate-950 dark:text-white">{cohort.name}</strong>
                  <p className={metaTw}>
                    {courses.find((course) => course.id === cohort.courseId)?.name || "Curso"} · {WEEKDAYS[cohort.weekday] || ""} às {cohort.startTime} · {students} aluno(s)
                  </p>
                  <p className={metaTw}>
                    {lastLesson
                      ? `Última aula: ${lastLesson.title || "aula registrada"} · ${lastLesson.sessionDate.slice(0, 10).split("-").reverse().join("/")} · Prof. ${nameOf(lastLesson.substituteTeacherId || lastLesson.teacherId || cohort.teacherId)}`
                      : "Nenhuma aula registrada ainda — faça a primeira chamada da turma."}
                  </p>
                </article>
              );
            })}
          </div>
        ) : (
          <p className={metaTw}>
            Nenhuma turma cadastrada ainda. Comece pela Turma 03/2025 – 2ª-feira em “Turmas e chamada”: cadastre a turma,
            matricule os alunos nela e registre cada aula por matéria numerada (ex.: Escatologia - Aula 2) com a presença coletiva.
          </p>
        )}
      </section>

      <div className="grid grid-cols-2 border-t-2 border-[#123B7A]/15 dark:border-white/15 lg:grid-cols-3" aria-label="Indicadores acadêmicos">
        {indicators.map((item, index) => (
          <button
            key={item.label}
            type="button"
            onClick={item.onClick}
            className={`grid content-start gap-1 border-b border-slate-200 px-3 py-4 text-left transition-colors hover:bg-[#123B7A]/[0.04] dark:border-slate-700 dark:hover:bg-white/[0.04] ${index % 2 === 0 ? "border-r" : ""} lg:border-r lg:[&:nth-child(3n)]:border-r-0`}
          >
            <FaeterGlyph name={item.glyph} size={38} color={item.color} accentColor={item.accent} />
            <strong className="font-serif text-3xl font-bold leading-none text-slate-950 dark:text-white">{item.value}</strong>
            <span className="text-xs font-extrabold uppercase tracking-wide" style={{ color: item.color }}>{item.label}</span>
            <span className={metaTw}>{item.hint}</span>
          </button>
        ))}
      </div>

      <section className={sectionTw} aria-label="Cursos teológicos, EJA e documentos">
        <h3 className="m-0 flex items-center gap-2 font-serif text-lg font-bold text-slate-950 dark:text-white"><FaeterGlyph name="certificate" size={26} color="#C59B27" accentColor="#123B7A" />Cursos teológicos, EJA e documentos</h3>
        <p className={metaTw}>
          Participante de curso teológico entra como lead (nome, e-mail e WhatsApp), sem login: fica na lista de remarketing do
          curso e sai dela ao se matricular no curso principal. Fichas, contratos e recibos ficam em Documentos, com os
          modelos da instituição. Mensalidades são geradas e acompanhadas no Financeiro ({providerLabel}).
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={actionTw} onClick={onOpenStudents}>Alunos e prontuário</button>
          <button type="button" className={actionTw} onClick={onOpenFinance}>Mensalidades</button>
        </div>
      </section>
    </div>
  );
}
