"use client";

import { Award, BookOpen, ClipboardCheck, Flame, GraduationCap, ScrollText, UsersRound, Wallet } from "lucide-react";
import { profileIdentity } from "../lib/profile-identity";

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
const cardTw = "grid min-w-0 content-start gap-2 rounded-2xl border border-gray-200 bg-white p-4 shadow-token-sm dark:border-slate-700 dark:bg-slate-800";
const metaTw = "m-0 text-xs leading-relaxed text-slate-600 dark:text-slate-400";
const actionTw = "inline-flex min-h-10 items-center justify-center rounded-xl bg-blue-700 px-4 text-sm font-bold text-white transition-colors hover:bg-blue-800";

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

  const identity = profileIdentity("school");
  const indicators: Array<{ label: string; value: number; hint: string; icon: typeof UsersRound; onClick: () => void }> = [
    { label: "Alunos ativos", value: activeStudents, hint: "Matrículas ativas nas turmas", icon: UsersRound, onClick: onOpenStudents },
    { label: "Turmas", value: cohorts.length, hint: "Presencial, online, EJA e cursos soltos", icon: GraduationCap, onClick: onOpenCohorts },
    { label: "Matérias pendentes", value: pendingSubjects, hint: "Para concluir ou repor no prontuário", icon: BookOpen, onClick: onOpenStudents },
    { label: "Provas registradas", value: exams, hint: "Avaliações lançadas dos alunos", icon: ClipboardCheck, onClick: onOpenStudents },
    { label: "Desistentes", value: dropouts, hint: "Fila de recuperação (winback)", icon: ScrollText, onClick: onOpenStudents },
    { label: "Mensalidades em atraso", value: overdueCharges, hint: `Cobranças vencidas via ${providerLabel}`, icon: Wallet, onClick: onOpenFinance },
  ];

  return (
    <div className="grid gap-3" data-testid="faeter-home">
      <div
        className="flex items-center gap-3 rounded-2xl px-4 py-3 text-white shadow-token-sm"
        style={{ background: `linear-gradient(120deg, ${identity.primary} 0%, ${identity.primary} 62%, ${identity.accent} 140%)` }}
        aria-hidden="true"
      >
        <span className="grid size-11 place-items-center rounded-xl bg-white/15">
          <Flame size={24} strokeWidth={2.2} />
        </span>
        <span className="grid">
          <strong className="text-sm font-extrabold tracking-wide">Faculdade · EJA · Cursos teológicos</strong>
          <span className="text-xs text-white/85">Turmas, matérias, provas e certificados</span>
        </span>
        <Award size={22} className="ml-auto text-white/85" />
      </div>
      <section className={cardTw} aria-label="Turmas da instituição">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 text-base font-extrabold text-slate-950 dark:text-white">Turmas e chamada</h3>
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
                <article key={cohort.id} className="grid gap-1 rounded-xl border border-gray-100 bg-zinc-100 px-3.5 py-3 dark:border-slate-700 dark:bg-slate-800">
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

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Indicadores acadêmicos">
        {indicators.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={item.onClick}
            className="grid content-start gap-1 rounded-2xl border border-gray-200 bg-white p-4 text-left shadow-token-sm transition-colors hover:border-blue-600 dark:border-slate-700 dark:bg-slate-800"
          >
            <span className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {(() => { const Icon = item.icon; return <Icon size={16} aria-hidden="true" style={{ color: identity.primary }} />; })()} {item.label}
            </span>
            <strong className="text-2xl font-extrabold text-slate-950 dark:text-white">{item.value}</strong>
            <span className={metaTw}>{item.hint}</span>
          </button>
        ))}
      </div>

      <section className={cardTw} aria-label="Cursos teológicos, EJA e documentos">
        <h3 className="m-0 text-base font-extrabold text-slate-950 dark:text-white">Cursos teológicos, EJA e documentos</h3>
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
