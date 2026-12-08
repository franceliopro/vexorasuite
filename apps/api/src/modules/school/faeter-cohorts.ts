/**
 * Faeter: Curso -> Modalidade -> Turma/coorte (presencial) -> Matrícula
 * -> Matérias/progresso/presença/financeiro.
 *
 * Presencial NÃO é aula individual (diferente da Fermata): a chamada é
 * coletiva, só com os alunos daquela turma, sem presença de professor.
 * Online: uma matéria liberada por mensalidade paga confirmada, na
 * ordem curricular; inadimplência/estorno não apaga matéria concluída.
 */

export type SchoolModality = "PRESENCIAL" | "ONLINE" | "EJA" | "CURSO_SOLTO";

export type Cohort = {
  id: string;
  courseName: string;
  modality: SchoolModality;
  name: string;
  weekday: number; // 1 = segunda … 7 = domingo
  startDate: string; // ISO yyyy-mm-dd, editável
};

/** Primeira turma presencial a cadastrar na Faeter (em andamento). */
export const FAETER_FIRST_COHORT: Omit<Cohort, "id"> = {
  courseName: "Bacharel em Teologia",
  modality: "PRESENCIAL",
  name: "Turma 03/2025 – 2ª-feira",
  weekday: 1,
  startDate: "2025-03-03",
};

const monthsBetween = (start: Date, end: Date) =>
  Math.max(0, (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + (end.getDate() >= start.getDate() ? 0 : -1));

export type CohortProgress = {
  monthsElapsed: number;
  currentSubject: string | null;
  completedSubjects: string[];
  remainingSubjects: string[];
};

/**
 * Tempo em aula e progresso da turma presencial. Presencial NÃO é uma
 * matéria por mês: matéria atual/concluídas vêm das aulas registradas e
 * do progresso marcado, nunca do calendário sozinho.
 */
export function cohortProgress(
  cohort: Cohort,
  curriculum: string[],
  today = new Date(),
  completedSubjects: string[] = [],
): CohortProgress {
  const start = new Date(`${cohort.startDate}T12:00:00`);
  const monthsElapsed = monthsBetween(start, today);
  const completed = curriculum.filter((subject) => completedSubjects.includes(subject));
  const remainingSubjects = curriculum.filter((subject) => !completed.includes(subject));
  return {
    monthsElapsed,
    currentSubject: remainingSubjects[0] ?? null,
    completedSubjects: completed,
    remainingSubjects: remainingSubjects.slice(1),
  };
}

/** Nome da aula presencial: "Escatologia - Aula 2". */
export function lessonTitle(subjectName: string, lessonNumber: number): string {
  if (!subjectName.trim()) throw new Error("Informe a matéria da aula.");
  if (!Number.isInteger(lessonNumber) || lessonNumber < 1 || lessonNumber > 500) {
    throw new Error("Informe o número da aula na matéria (1 a 500).");
  }
  return `${subjectName.trim()} - Aula ${lessonNumber}`;
}

export type CohortAttendanceEntry = { studentId: string; status: string };

/**
 * Valida a chamada coletiva: todo aluno ativo da turma marcado uma vez,
 * ninguém de fora, status somente presente/ausente/justificado.
 */
export function validateCollectiveAttendance(
  rosterStudentIds: string[],
  entries: CohortAttendanceEntry[],
): CohortAttendanceEntry[] {
  const allowed = new Set(["PRESENT", "ABSENT", "JUSTIFIED"]);
  const roster = new Set(rosterStudentIds);
  if (!roster.size) throw new Error("A turma ainda não tem alunos matriculados para a chamada.");
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!roster.has(entry.studentId)) throw new Error("A chamada contém aluno que não pertence a esta turma.");
    if (seen.has(entry.studentId)) throw new Error("A chamada contém aluno repetido.");
    if (!allowed.has(entry.status)) throw new Error("Status de presença inválido na chamada da turma.");
    seen.add(entry.studentId);
  }
  if (seen.size !== roster.size) throw new Error("Marque presença ou ausência de todos os alunos da turma.");
  return entries;
}

export type RosterStudent = { enrollmentId: string; studentId: string; studentName: string; classId: string };

/**
 * Chamada coletiva da turma: somente alunos matriculados naquela turma.
 * Não existe presença de professor nem bloco individual neste formato.
 */
export function collectiveAttendanceRoster(students: RosterStudent[], classId: string) {
  return students
    .filter((student) => student.classId === classId)
    .map((student) => ({ enrollmentId: student.enrollmentId, studentName: student.studentName, present: null as boolean | null }));
}

export type TuitionCredit = { periodKey: string; status: string; paidAt?: string | null };

/** Créditos = mensalidades pagas confirmadas (baixa auditável conta). */
export function paidCredits(charges: TuitionCredit[]): number {
  const periods = new Set(
    charges.filter((charge) => charge.status === "PAID" && charge.paidAt).map((charge) => charge.periodKey),
  );
  return periods.size;
}

export type OnlineUnlock = {
  credits: number;
  unlockedSubjects: string[];
  lockedSubjects: string[];
};

/**
 * Online: N mensalidades pagas liberam as N primeiras matérias.
 * Matéria já concluída nunca volta a bloquear (estorno/inadimplência
 * só impede liberar matéria futura sem crédito).
 */
export function onlineUnlock(curriculum: string[], charges: TuitionCredit[], completedSubjects: string[] = []): OnlineUnlock {
  const credits = paidCredits(charges);
  const completed = new Set(completedSubjects);
  const unlockedSubjects = curriculum.filter((subject, index) => index < credits || completed.has(subject));
  const lockedSubjects = curriculum.filter((subject) => !unlockedSubjects.includes(subject));
  return { credits, unlockedSubjects, lockedSubjects };
}
