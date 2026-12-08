import { BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { WahaService } from "../../operations/waha.service";
import { SchoolEnrollmentsService } from "./school-enrollments.service";

const SUBMISSION_ID = "11111111-1111-4111-8111-111111111111";
const CONTRACT_DOCUMENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const FORM_DOCUMENT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function submission(overrides: Record<string, unknown> = {}) {
  return {
    id: SUBMISSION_ID,
    tenantId: "tenant-1",
    studentName: "Aluno Teste",
    studentCpf: "52998224725",
    studentEmail: "aluno@example.com",
    studentPhone: "11999999999",
    guardianName: null,
    guardianPhone: null,
    guardianEmail: null,
    addressLine: null,
    courseId: "22222222-2222-4222-8222-222222222222",
    level: null,
    instrument: null,
    startDate: null,
    weekday: null,
    startTime: "19:00",
    tuitionAmountCents: 30000,
    paymentMethod: "PIX",
    observations: null,
    signedAt: null,
    payload: {},
    link: {
      ownerName: "Escola Fermata",
      ownerPhone: "1133334444",
      ownerEmail: "escola@example.com",
      welcomeMessage: "",
      period: "NOITE",
      contractPeriod: "MONTHLY",
      startTime: "19:00",
    },
    ...overrides,
  };
}

describe("SchoolEnrollmentsService documentos e envio", () => {
  function setup(options: { signedAt?: Date | null; documents?: Array<Record<string, unknown>> } = {}) {
    const row = submission({ signedAt: options.signedAt ?? null });
    const documents = options.documents ?? [
      { id: CONTRACT_DOCUMENT_ID, tenantId: "tenant-1", submissionId: SUBMISSION_ID, kind: "CONTRACT", name: "Contrato · Aluno Teste", body: "<p>Contrato do aluno</p>", generatedAt: new Date() },
      { id: FORM_DOCUMENT_ID, tenantId: "tenant-1", submissionId: SUBMISSION_ID, kind: "ENROLLMENT_FORM", name: "Ficha de matrícula · Aluno Teste", body: "<p>Ficha do aluno</p>", generatedAt: new Date() },
    ];
    const prisma = {
      schoolEnrollmentSubmission: { findFirst: jest.fn().mockResolvedValue(row) },
      tenant: { findUnique: jest.fn().mockResolvedValue({ id: "tenant-1", name: "Escola Fermata", integrations: {} }) },
      schoolEnrollmentTemplate: {
        findMany: jest.fn().mockResolvedValue([
          { kind: "CONTRACT", bodyHtml: "<p>Contrato de {{nome_aluno}} - {{curso}}</p>", configuredAt: new Date() },
          { kind: "ENROLLMENT_FORM", bodyHtml: "<p>Ficha de {{nome_aluno}}</p>", configuredAt: new Date() },
        ]),
      },
      schoolCourse: {
        findFirst: jest.fn().mockResolvedValue({
          id: "22222222-2222-4222-8222-222222222222",
          name: "Piano",
          level: "Iniciante",
          tuitionAmountCents: 30000,
        }),
      },
      schoolEnrollmentDocument: {
        upsert: jest.fn((args: any) => Promise.resolve({
          id: args.create.kind === "CONTRACT" ? CONTRACT_DOCUMENT_ID : FORM_DOCUMENT_ID,
          kind: args.create.kind,
          name: args.create.name,
          body: args.create.body,
          generatedAt: new Date(),
        })),
        findFirst: jest.fn().mockResolvedValue({ ...documents[0], submission: { signedAt: options.signedAt ?? null, signatureRequests: [] } }),
        findMany: jest.fn().mockResolvedValue(documents),
      },
      schoolEnrollmentDelivery: {
        create: jest.fn().mockResolvedValue({ id: "delivery-1" }),
        update: jest.fn(),
      },
      channelConnection: { findFirst: jest.fn().mockResolvedValue({ id: "channel-1" }) },
      schoolSignatureRequest: { findFirst: jest.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;

    const waha = {
      assertConfigured: jest.fn(),
      sendText: jest.fn().mockResolvedValue("msg_text"),
      sendMedia: jest.fn().mockResolvedValue("msg_media"),
    } as unknown as WahaService;
    const service = new SchoolEnrollmentsService(prisma, waha);
    return { service, prisma: prisma as any, waha: waha as any };
  }

  it("gera contrato (minuta) e ficha, atualizando em vez de duplicar", async () => {
    const { service, prisma } = setup();
    const result = await service.generateDocuments(SUBMISSION_ID, "tenant-1", "OWNER");

    expect(prisma.schoolEnrollmentDocument.upsert).toHaveBeenCalledTimes(2);
    const contract = prisma.schoolEnrollmentDocument.upsert.mock.calls[0][0];
    expect(contract.where.tenantId_submissionId_kind).toEqual({
      tenantId: "tenant-1", submissionId: SUBMISSION_ID, kind: "CONTRACT",
    });
    expect(contract.create.name).toContain("(minuta)");
    expect(contract.create.name).not.toMatch(/assinado/i);
    expect(result).toMatchObject({ signed: false, missingTemplates: [] });
    expect(result.message).toMatch(/bloqueada/i);
    expect(result.documents).toHaveLength(2);
  });

  it("depois da assinatura o contrato deixa de ser minuta", async () => {
    const { service, prisma } = setup({ signedAt: new Date("2026-12-01T12:00:00.000Z") });
    const result = await service.generateDocuments(SUBMISSION_ID, "tenant-1", "OWNER");
    const contract = prisma.schoolEnrollmentDocument.upsert.mock.calls[0][0];
    expect(contract.create.name).toBe("Contrato · Aluno Teste");
    expect(result.signed).toBe(true);
  });

  it("devolve o PDF do documento montado a partir do texto salvo", async () => {
    const { service } = setup();
    const file = await service.documentFile(CONTRACT_DOCUMENT_ID, "tenant-1", "OWNER");
    expect(file).toMatchObject({ mimeType: "application/pdf", filename: "contract-matricula.pdf" });
    expect(file.bytes.subarray(0, 4).toString()).toBe("%PDF");
  });

  it("não envia nada quando os documentos ainda não foram gerados", async () => {
    const { service, waha } = setup({ documents: [] });
    await expect(service.sendDocumentsToClient(SUBMISSION_ID, "tenant-1", "OWNER"))
      .rejects.toThrow(BadRequestException);
    expect(waha.sendMedia).not.toHaveBeenCalled();
  });

  it("marca SENT somente quando o provedor devolve identificador", async () => {
    const { service, prisma } = setup();
    const result = await service.sendDocumentsToClient(SUBMISSION_ID, "tenant-1", "OWNER");
    expect(result).toMatchObject({ sent: 2, failed: 0 });
    expect(prisma.schoolEnrollmentDelivery.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "SENT", messageId: "msg_media" }),
    }));
  });

  it("não afirma envio quando o provedor não devolve identificador", async () => {
    const { service, prisma, waha } = setup();
    waha.sendMedia.mockResolvedValue(null);
    const result = await service.sendDocumentsToClient(SUBMISSION_ID, "tenant-1", "OWNER");
    expect(result).toMatchObject({ sent: 0, failed: 2 });
    expect(prisma.schoolEnrollmentDelivery.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "FAILED", sentAt: null }),
    }));
  });
});

describe("SchoolEnrollmentsService PDF final assinado", () => {
  it("download do contrato prefere o PDF final com assinaturas ao texto regenerado", async () => {
    const finalPdf = Buffer.from("%PDF-final-assinado");
    const prisma = {
      schoolEnrollmentDocument: {
        findFirst: jest.fn().mockResolvedValue({
          id: CONTRACT_DOCUMENT_ID, tenantId: "tenant-1", kind: "CONTRACT",
          name: "Contrato · Aluno Teste", body: "<p>Contrato</p>",
          submission: { signedAt: new Date(), signatureRequests: [{ finalPdf }] },
        }),
      },
      tenant: { findUnique: jest.fn().mockResolvedValue({ name: "Escola Fermata" }) },
    } as unknown as PrismaService;
    const service = new SchoolEnrollmentsService(prisma, {} as unknown as WahaService);
    const file = await service.documentFile(CONTRACT_DOCUMENT_ID, "tenant-1", "OWNER");
    expect(file.bytes.equals(finalPdf)).toBe(true);
  });
});
