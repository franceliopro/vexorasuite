import { FaeterOpsController } from "./faeter-ops.controller";

const req: any = { user: { tenantId: "tenant-1", sub: "user-1", role: "ADMIN" } };

function fixture(overrides: Record<string, any> = {}) {
  const prisma: any = {
    documentTemplate: { findFirst: jest.fn(async () => null) },
    tenant: { findUnique: jest.fn(async () => ({ name: "Faeter", integrations: {} })) },
    schoolPerson: { findFirst: jest.fn(async () => ({ id: "aluno-1", name: "Ana", phone: "65999990001" })) },
    contact: { findFirst: jest.fn(async () => null), findMany: jest.fn(async () => []) },
    channelConnection: { findFirst: jest.fn(async () => null) },
    auditLog: { create: jest.fn(async () => ({})) },
    schoolDocumentIssuance: {
      findFirst: jest.fn(async () => null),
      upsert: jest.fn(async () => ({ id: "iss-1" })),
      update: jest.fn(async () => ({})),
      create: jest.fn(async () => ({ id: "iss-2" })),
      findMany: jest.fn(async () => []),
    },
    schoolEnrollment: { findFirst: jest.fn(async () => null) },
    schoolSubjectProgress: { findMany: jest.fn(async () => []) },
    schoolClass: { findFirst: jest.fn(async () => null), findMany: jest.fn(async () => []) },
    schoolCourse: { findMany: jest.fn(async () => []) },
    ...overrides,
  };
  const waha: any = { assertConfigured: jest.fn(), sendMedia: jest.fn(async () => "msg-1") };
  return { prisma, waha, controller: new FaeterOpsController(prisma, waha) };
}

describe("FaeterOpsController — EJA idempotente e falha explícita", () => {
  it("já enviado na competência não reenvia", async () => {
    const { controller, waha } = fixture({
      schoolDocumentIssuance: {
        findFirst: jest.fn(async () => ({ id: "iss-0", status: "SENT", messageId: "msg-0" })),
        upsert: jest.fn(), update: jest.fn(), create: jest.fn(), findMany: jest.fn(),
      },
    });
    const result: any = await controller.ejaApproval(req, {
      studentId: "aluno-1", course: "Ensino Médio", competence: "2026-12",
    });
    expect(result).toMatchObject({ sent: true, alreadySent: true, messageId: "msg-0" });
    expect(waha.sendMedia).not.toHaveBeenCalled();
  });

  it("sem WhatsApp conectado: sent=false, erro explícito, histórico FAILED e PDF devolvido", async () => {
    const { controller, prisma } = fixture();
    const result: any = await controller.ejaApproval(req, {
      studentId: "aluno-1", course: "Completo", competence: "2026-12",
    });
    expect(result.sent).toBe(false);
    expect(result.error).toMatch(/Nenhuma sessão de WhatsApp/);
    expect(Buffer.from(result.contentBase64, "base64").subarray(0, 4).toString()).toBe("%PDF");
    expect(prisma.schoolDocumentIssuance.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "FAILED" }) }),
    );
  });

  it("curso fora de Ensino Médio/Completo é recusado", async () => {
    const { controller } = fixture();
    await expect(controller.ejaApproval(req, { studentId: "aluno-1", course: "Fundamental" }))
      .rejects.toThrow(/Ensino Médio ou Completo/);
  });
});

describe("FaeterOpsController — certificado em lote anti-duplicação", () => {
  it("quem já tem certificado emitido é excluído e listado", async () => {
    const meta = {
      looseCourseParticipations: [{ courseName: "Homilética", edition: "2026-1", at: "2026-01-01", completedAt: "2026-06-01" }],
    };
    const { controller, prisma } = fixture({
      contact: {
        findFirst: jest.fn(async () => ({ id: "c1", name: "Ana", metadata: meta })),
        findMany: jest.fn(async () => []),
      },
      schoolDocumentIssuance: {
        findFirst: jest.fn(async () => ({ id: "iss-old", status: "GENERATED" })),
        upsert: jest.fn(), update: jest.fn(), create: jest.fn(), findMany: jest.fn(),
      },
    });
    const result: any = await controller.certificateBatch(req, {
      courseName: "Homilética", cohort: "2026-1",
      participants: [{ kind: "contact", id: "c1" }],
      calibration: {},
    });
    expect(result.generated).toBe(0);
    expect(result.duplicates).toEqual([{ id: "c1", name: "Ana", issuanceId: "iss-old" }]);
    expect(prisma.schoolDocumentIssuance.create).not.toHaveBeenCalled();
  });

  it("página teste não grava histórico", async () => {
    const { controller, prisma } = fixture();
    const result: any = await controller.certificateBatch(req, {
      courseName: "Homilética", testPage: true, calibration: {},
    });
    expect(result.testPage).toBe(true);
    expect(Buffer.from(result.contentBase64, "base64").subarray(0, 4).toString()).toBe("%PDF");
    expect(prisma.schoolDocumentIssuance.create).not.toHaveBeenCalled();
  });
});
