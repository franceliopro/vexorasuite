"use client";

import { Award, BookOpen, ClipboardCheck, GraduationCap, UserX, UsersRound, Wallet } from "lucide-react";
import { schoolTw } from "./school-ui";
import { FaeterOps } from "./school-faeter-ops";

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

  // Cards no padrão original Véxora (schoolTw.metric): fundo branco, borda,
  // ícone Lucide em tom suave — personalização só nos dados/identidade.
  const indicators = [
    { label: "Alunos ativos", value: activeStudents, hint: "Matrículas ativas nas turmas", icon: UsersRound, tone: "bg-blue-200 text-blue-700", cardTone: "border-blue-300 bg-blue-100 hover:border-blue-500", onClick: onOpenStudents },
    { label: "Turmas", value: cohorts.length, hint: "Presencial, online, EJA e cursos teológicos", icon: BookOpen, tone: "bg-emerald-200 text-emerald-700", cardTone: "border-emerald-300 bg-emerald-100 hover:border-emerald-500", onClick: onOpenCohorts },
    { label: "Matérias pendentes", value: pendingSubjects, hint: "Para concluir ou repor no prontuário", icon: ClipboardCheck, tone: "bg-violet-200 text-violet-700", cardTone: "border-violet-300 bg-violet-100 hover:border-violet-500", onClick: onOpenStudents },
    { label: "Provas registradas", value: exams, hint: "Avaliações lançadas dos alunos", icon: GraduationCap, tone: "bg-orange-200 text-orange-700", cardTone: "border-orange-300 bg-orange-100 hover:border-orange-500", onClick: onOpenStudents },
    { label: "Desistentes", value: dropouts, hint: "Fila de recuperação (winback)", icon: UserX, tone: "bg-rose-200 text-rose-700", cardTone: "border-rose-300 bg-rose-100 hover:border-rose-500", onClick: onOpenStudents },
    { label: "Mensalidades em atraso", value: overdueCharges, hint: `Cobranças vencidas via ${providerLabel}`, icon: Wallet, tone: "bg-sky-200 text-sky-700", cardTone: "border-sky-300 bg-sky-100 hover:border-sky-500", onClick: onOpenFinance },
  ];

  return (
    <div className="grid gap-3" data-testid="faeter-home">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3" aria-label="Indicadores acadêmicos">
        {indicators.map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.label} type="button" onClick={item.onClick} className={`${schoolTw.metric} ${item.cardTone} text-left transition-control duration-control ease-token hover:-translate-y-0.5 hover:shadow-token`}>
              <span className={`${schoolTw.metricIcon} ${item.tone}`} aria-hidden="true"><Icon size={20} /></span>
              <span className={schoolTw.metricLabel}>{item.label}</span>
              <strong className={schoolTw.metricValue}>{item.value}</strong>
              <span className={schoolTw.metricHint}>{item.hint}</span>
            </button>
          );
        })}
      </div>

      <section className={schoolTw.card} aria-label="Turmas da instituição">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={schoolTw.sectionTitle}><BookOpen size={18} aria-hidden="true" />Turmas e chamada</h3>
          <button type="button" className={schoolTw.button} onClick={onOpenCohorts}>Abrir turmas e chamada</button>
        </div>
        {cohorts.length ? (
          <div className="grid gap-2 md:grid-cols-2">
            {cohorts.map((cohort) => {
              const students = enrollments.filter((item) => item.classId === cohort.id && item.status === "ACTIVE").length;
              const lastLesson = sessions
                .filter((session) => session.classId === cohort.id && session.status === "HELD")
                .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate))[0];
              return (
                <article key={cohort.id} className="grid gap-1 rounded-xl border border-gray-100 bg-white px-3.5 py-3 dark:border-slate-700 dark:bg-slate-800">
                  <strong className="text-sm font-bold text-slate-950 dark:text-white">{cohort.name}</strong>
                  <p className={schoolTw.note}>
                    {courses.find((course) => course.id === cohort.courseId)?.name || "Curso"} · {WEEKDAYS[cohort.weekday] || ""} às {cohort.startTime} · {students} aluno(s)
                  </p>
                  <p className={schoolTw.note}>
                    {lastLesson
                      ? `Última aula: ${lastLesson.title || "aula registrada"} · ${lastLesson.sessionDate.slice(0, 10).split("-").reverse().join("/")} · Prof. ${nameOf(lastLesson.substituteTeacherId || lastLesson.teacherId || cohort.teacherId)}`
                      : "Nenhuma aula registrada ainda — faça a primeira chamada da turma."}
                  </p>
                </article>
              );
            })}
          </div>
        ) : (
          <p className={schoolTw.note}>
            Nenhuma turma cadastrada ainda. Comece pela Turma 03/2025 – 2ª-feira em “Turmas e chamada”: cadastre a turma,
            matricule os alunos nela e registre cada aula por matéria numerada (ex.: Escatologia - Aula 2) com a presença coletiva.
          </p>
        )}
      </section>

      <section className={schoolTw.card} aria-label="Cursos teológicos, EJA e documentos">
        <h3 className={schoolTw.sectionTitle}><Award size={18} aria-hidden="true" />Cursos teológicos, EJA e documentos</h3>
        <p className={schoolTw.note}>
          Participante de curso teológico entra como lead (nome, e-mail e WhatsApp), sem login: fica na lista de remarketing do
          curso e sai dela ao se matricular no curso principal. Fichas, contratos e recibos ficam em Documentos, com os
          modelos da instituição. Mensalidades são geradas e acompanhadas no Financeiro ({providerLabel}).
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={schoolTw.button} onClick={onOpenStudents}>Alunos e prontuário</button>
          <button type="button" className={schoolTw.button} onClick={onOpenFinance}>Mensalidades</button>
        </div>
      </section>

      <FaeterOps people={people} courses={courses} classes={data?.classes ?? []} />
    </div>
  );
}
