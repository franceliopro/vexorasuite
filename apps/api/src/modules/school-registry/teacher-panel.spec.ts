import { TeacherPanelController } from "./teacher-panel.controller";

const TENANT = "tenant-a";
const questions = [
  { id: "q1", prompt: "Um?", options: ["A", "B"], correctIndex: 1 },
  { id: "q2", prompt: "Dois?", options: ["A", "B", "C"], correctIndex: 0 },
];

function harness(overrides: Record<string, any> = {}) {
  const exam: any = {
    id: "exam-1", tenantId: TENANT, classId: "class-1", subjectTitle: "Escatologia",
    title: "Prova 1", questions, status: "RELEASED", releasedAt: new Date(), closedAt: null,
  };
  const attempt: any = { id: "attempt-1", tenantId: TENANT, examId: exam.id, studentId: "student-1", answers: {}, score: null, submittedAt: null };
  const prisma: any = {
    schoolExam: {
      findFirst: jest.fn(async ({ where }: any) => (where.id === exam.id && where.tenantId === TENANT ? exam : null)),
      findMany: jest.fn(async () => [exam]),
      create: jest.fn(async ({ data }: any) => ({ id: "exam-2", ...data })),
      update: jest.fn(async ({ data }: any) => Object.assign(exam, data)),
    },
    schoolClass: { findFirst: jest.fn(async ({ where }: any) => (where.tenantId === TENANT ? { id: where.id, name: "Turma 03/2025" } : null)) },
    schoolCourse: { findMany: jest.fn(async () => []) },
    schoolPerson: {
      findFirst: jest.fn(async ({ where }: any) => {
        if (where.tenantId !== TENANT) return null;
        if (where.email) return where.email.equals === "aluno@faeter.test" ? { id: "student-1", name: "Aluno Um", phone: "65999990000", email: "aluno@faeter.test" } : null;
        return where.id === "student-1" ? { id: "student-1", name: "Aluno Um", phone: "65999990000" } : null;
      }),
      findMany: jest.fn(async () => [{ id: "student-1", name: "Aluno Um", phone: "65999990000" }]),
    },
    schoolEnrollment: {
      findFirst: jest.fn(async ({ where }: any) => (where.tenantId === TENANT && where.studentId === "student-1" ? { id: "enr-1" } : null)),
      findMany: jest.fn(async () => [{ classId: "class-1" }]),
    },
    schoolExamAttempt: {
      upsert: jest.fn(async ({ create, update }: any) => Object.assign(attempt, attempt.submittedAt ? update : create)),
      findFirst: jest.fn(async () => attempt),
      findMany: jest.fn(async () => (attempt.submittedAt ? [attempt] : [])),
      update: jest.fn(async ({ data }: any) => Object.assign(attempt, data)),
    },
    channelConnection: { findFirst: jest.fn(async () => ({ id: "channel-1", sessionName: "faeter" })) },
    user: { findUnique: jest.fn(async () => ({ email: "aluno@faeter.test" })) },
    auditLog: { create: jest.fn(async () => ({})) },
    schoolPresentationSession: {
      create: jest.fn(async ({ data }: any) => ({ id: "session-1", ...data })),
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async () => null),
      update: jest.fn(async () => ({})),
    },
    ...overrides,
  };
  const waha: any = {
    assertConfigured: jest.fn(() => undefined),
    sendMedia: jest.fn(async () => "waha-message-1"),
  };
  return { controller: new TeacherPanelController(prisma, waha), prisma, waha, exam, attempt };
}

const manager: any = { user: { sub: "user-1", tenantId: TENANT, role: "ADMIN" } };
const student: any = { user: { sub: "user-2", tenantId: TENANT, role: "AGENT" } };
const otherTenantStudent: any = { user: { sub: "user-2", tenantId: "tenant-b", role: "AGENT" } };

describe("TeacherPanelController (prova/apresentação Faeter)", () => {
  it("aluno vê prova liberada sem gabarito; gabarito só após encerrar", async () => {
    const { controller, exam } = harness();
    const open: any = await controller.getExam(student, exam.id);
    expect(open.questions[0]).not.toHaveProperty("correctIndex");
    exam.status = "CLOSED";
    const closed: any = await controller.getExam(student, exam.id);
    expect(closed.questions[0].correctIndex).toBe(1);
  });

  it("isolamento: prova de outra empresa não existe para o aluno", async () => {
    const { controller } = harness();
    await expect(controller.getExam(otherTenantStudent, "exam-1")).rejects.toThrow("não encontrada");
    await expect(controller.submitExam(otherTenantStudent, "exam-1", { answers: { q1: 1 } })).rejects.toThrow("não encontrada");
  });

  it("submit resolve o aluno pelo login, ignora studentId alheio e envia PDF uma vez (idempotente)", async () => {
    const { controller, waha, attempt, prisma } = harness();
    const first: any = await controller.submitExam(student, "exam-1", { studentId: "student-999", answers: { q1: 1, q2: 2 } });
    expect(first.studentId).toBe("student-1");
    expect(first.score).toBe(5);
    expect(first.pdfDelivery.sent).toBe(true);
    expect(waha.sendMedia).toHaveBeenCalledTimes(1);
    expect(waha.sendMedia.mock.calls[0][2]).toBe("file");
    expect(waha.sendMedia.mock.calls[0][3].mimetype).toBe("application/pdf");
    expect(attempt.pdfDeliveryStatus).toBe("SENT");
    const again: any = await controller.submitExam(student, "exam-1", { answers: { q1: 1, q2: 2 } });
    expect(again.pdfDelivery.alreadySent).toBe(true);
    expect(waha.sendMedia).toHaveBeenCalledTimes(1);
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "school_exam.pdf_sent" }) }));
  });

  it("falha de WhatsApp fica registrada e não finge envio nem derruba a entrega", async () => {
    const { controller, waha, attempt } = harness();
    waha.sendMedia.mockRejectedValueOnce(new Error("WAHA fora do ar"));
    const result: any = await controller.submitExam(student, "exam-1", { answers: { q1: 1, q2: 0 } });
    expect(result.score).toBe(10);
    expect(result.pdfDelivery).toEqual({ sent: false, error: "WAHA fora do ar" });
    expect(attempt.pdfDeliveryStatus).toBe("FAILED");
    expect(attempt.pdfDeliveryError).toContain("WAHA");
  });

  it("editor valida questão sem gabarito válido e turma de outra empresa", async () => {
    const { controller } = harness();
    await expect(controller.createExam(manager, { subjectTitle: "X", title: "Y", questions: [{ prompt: "?", options: ["A", "B"], correctIndex: 5 }] }))
      .rejects.toThrow("alternativa correta");
    await expect(controller.createExam(manager, { subjectTitle: "X", title: "Y", classId: "class-1", questions }))
      .resolves.toMatchObject({ classId: "class-1" });
  });

  it("não responsável não cria prova nem vê resultados", async () => {
    const { controller } = harness();
    await expect(controller.createExam(student, { questions })).rejects.toThrow("responsáveis");
    await expect(controller.examResults(student, "exam-1")).rejects.toThrow("responsáveis");
  });

  it("sessão de apresentação devolve link de pareamento com código para o QR", async () => {
    const { controller } = harness();
    const session: any = await controller.createSession(manager, { title: "Escatologia - Aula 2", slideCount: 20 });
    expect(session.controlPath).toBe(`/controle-apresentacao/session-1?code=${session.code}`);
    expect(session.code).toMatch(/^\d{6}$/);
  });
});
