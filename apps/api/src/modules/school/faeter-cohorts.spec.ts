import {
  FAETER_FIRST_COHORT,
  cohortProgress,
  collectiveAttendanceRoster,
  onlineUnlock,
  type Cohort,
} from "./faeter-cohorts";

const curriculum = ["Introdução", "Antigo Testamento", "Novo Testamento", "Homilética", "Escatologia", "Missiologia"];
const cohort: Cohort = { id: "turma-1", ...FAETER_FIRST_COHORT };

describe("Faeter turmas e modalidades", () => {
  it("primeira turma é a Turma 03/2025 de segunda, com início editável e progresso", () => {
    expect(FAETER_FIRST_COHORT.name).toBe("Turma 03/2025 – 2ª-feira");
    const progress = cohortProgress(cohort, curriculum, new Date("2025-06-10T12:00:00"));
    expect(progress.monthsElapsed).toBe(3);
    expect(progress.currentSubject).toBe("Homilética");
    expect(progress.completedSubjects).toHaveLength(3);
    expect(progress.forecastEndDate).toBe("2025-09-03");
  });

  it("chamada coletiva só com alunos da turma, sem presença de professor", () => {
    const roster = collectiveAttendanceRoster([
      { enrollmentId: "e1", studentId: "s1", studentName: "Aluno A", classId: "turma-1" },
      { enrollmentId: "e2", studentId: "s2", studentName: "Aluno B", classId: "turma-2" },
    ], "turma-1");
    expect(roster).toEqual([{ enrollmentId: "e1", studentName: "Aluno A", present: null }]);
    expect(JSON.stringify(roster)).not.toContain("professor");
  });

  it("turmas presenciais distintas ficam isoladas", () => {
    const outra: Cohort = { id: "turma-2", courseName: "Bacharel em Teologia", modality: "PRESENCIAL", name: "Turma 06/2027 – 4ª-feira", weekday: 3, startDate: "2027-06-02" };
    expect(cohortProgress(outra, curriculum, new Date("2027-06-02T12:00:00")).monthsElapsed).toBe(0);
    expect(cohortProgress(cohort, curriculum, new Date("2027-06-02T12:00:00")).monthsElapsed).toBeGreaterThan(12);
  });

  it("online: 0, 2 e 5 mensalidades pagas liberam 0, 2 e 5 matérias na ordem", () => {
    const charge = (n: number) => ({ periodKey: `2026-${String(n).padStart(2, "0")}`, status: "PAID", paidAt: "2026-01-10" });
    expect(onlineUnlock(curriculum, []).unlockedSubjects).toHaveLength(0);
    expect(onlineUnlock(curriculum, [charge(1), charge(2)]).unlockedSubjects).toEqual(curriculum.slice(0, 2));
    expect(onlineUnlock(curriculum, [1, 2, 3, 4, 5].map(charge)).unlockedSubjects).toEqual(curriculum.slice(0, 5));
    // pendente não libera; duplicada do mesmo período conta uma vez
    expect(onlineUnlock(curriculum, [{ periodKey: "2026-01", status: "PENDING" }, charge(1), charge(1)]).credits).toBe(1);
  });

  it("estorno/inadimplência não apaga matéria concluída", () => {
    const unlock = onlineUnlock(curriculum, [], ["Introdução", "Antigo Testamento"]);
    expect(unlock.unlockedSubjects).toEqual(["Introdução", "Antigo Testamento"]);
    expect(unlock.lockedSubjects).toContain("Novo Testamento");
  });
});
