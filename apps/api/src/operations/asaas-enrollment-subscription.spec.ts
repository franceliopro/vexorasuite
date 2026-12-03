import { BadRequestException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AsaasService } from "./asaas.service";

/**
 * A assinatura da matrícula só pode nascer depois do contrato assinado, uma vez
 * por aluno/curso, e sempre com o vínculo gravado de volta na matrícula.
 */
describe("AsaasService assinatura de matrícula", () => {
  const enrollment = {
    id: "11111111-1111-4111-8111-111111111111",
    classId: "22222222-2222-4222-8222-222222222222",
    studentId: "33333333-3333-4333-8333-333333333333",
    status: "ACTIVE",
    billingMode: "STUDENT",
    billingPersonId: null,
    asaasCustomerId: null,
    asaasSubscriptionId: null,
    tuitionAmountCents: 30000,
    tuitionCycle: "MONTHLY",
    tuitionNextDueDate: new Date("2026-12-10T00:00:00.000Z"),
  };

  function setup(options: { submissionStatus?: string; duplicate?: boolean; linked?: boolean; amount?: number | null; billingMode?: string } = {}) {
    const current = {
      ...enrollment,
      asaasSubscriptionId: options.linked ? "sub_existing" : null,
      tuitionAmountCents: options.amount === undefined ? enrollment.tuitionAmountCents : options.amount,
      billingMode: options.billingMode ?? enrollment.billingMode,
      billingPersonId: options.billingMode === "GUARDIAN" ? "44444444-4444-4444-8444-444444444444" : null,
    };
    const prisma = {
      schoolEnrollment: {
        findFirst: jest.fn()
          .mockResolvedValueOnce(current)
          .mockResolvedValueOnce(options.duplicate ? { id: "another-enrollment" } : null),
        update: jest.fn().mockResolvedValue({ ...current, asaasSyncStatus: "LINKED" }),
      },
      schoolScheduleReservation: {
        findFirst: jest.fn().mockResolvedValue(
          options.submissionStatus ? { submissionId: "55555555-5555-4555-8555-555555555555" } : null,
        ),
      },
      schoolEnrollmentSubmission: {
        findFirst: jest.fn().mockResolvedValue(
          options.submissionStatus ? { status: options.submissionStatus, paymentMethod: "PIX" } : null,
        ),
      },
      schoolClass: {
        findFirst: jest.fn().mockResolvedValue({ id: enrollment.classId, courseId: "66666666-6666-4666-8666-666666666666" }),
        findMany: jest.fn().mockResolvedValue([{ id: enrollment.classId }]),
      },
      schoolCourse: {
        findFirst: jest.fn().mockResolvedValue({ id: "66666666-6666-4666-8666-666666666666", name: "Piano", tuitionAmountCents: 30000 }),
      },
      schoolPerson: {
        findFirst: jest.fn().mockResolvedValue({ id: enrollment.studentId, name: "Aluno Teste", cpf: "52998224725", email: "aluno@example.com", phone: "11999999999" }),
      },
      auditLog: { create: jest.fn() },
    } as unknown as PrismaService;
    const service = new AsaasService(prisma);
    const created = {
      subscription: {
        id: "sub_123",
        customerId: "cus_123",
        description: "Piano",
        value: 300,
        cycle: "MONTHLY",
        status: "ACTIVE",
        nextDueDate: "2026-12-10",
        endDate: null,
        billingType: "PIX",
        environment: "PRODUCTION",
        catalogItemId: null,
      },
      catalog: [],
      serviceSaved: false,
    };
    const spy = jest.spyOn(service as any, "createSubscription").mockResolvedValue(created);
    return { service, prisma: prisma as any, spy };
  }

  it("bloqueia enquanto o contrato não foi assinado", async () => {
    const { service, spy } = setup({ submissionStatus: "WAITING_SIGNATURE" });
    await expect(service.createEnrollmentSubscription("tenant-1", enrollment.id, {}, "user-1"))
      .rejects.toThrow(/ainda não foi assinado/i);
    expect(spy).not.toHaveBeenCalled();
  });

  it("libera depois de SIGNED_CONFIRMED e grava o vínculo confirmado", async () => {
    const { service, prisma, spy } = setup({ submissionStatus: "SIGNED_CONFIRMED" });
    const result = await service.createEnrollmentSubscription("tenant-1", enrollment.id, {}, "user-1");

    expect(spy).toHaveBeenCalledWith("tenant-1", expect.objectContaining({
      value: 300,
      service: "Piano",
      cycle: "MONTHLY",
      nextDueDate: "2026-12-10",
      billingType: "PIX",
      persistService: false,
    }));
    expect(prisma.schoolEnrollment.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: enrollment.id },
      data: expect.objectContaining({
        asaasCustomerId: "cus_123",
        asaasSubscriptionId: "sub_123",
        asaasSyncStatus: "LINKED",
      }),
    }));
    expect(result).toMatchObject({ environment: "PRODUCTION", subscription: { id: "sub_123" } });
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it("recusa matrícula que já tem assinatura", async () => {
    const { service, spy } = setup({ submissionStatus: "SIGNED_CONFIRMED", linked: true });
    await expect(service.createEnrollmentSubscription("tenant-1", enrollment.id, {}, "user-1"))
      .rejects.toThrow(BadRequestException);
    expect(spy).not.toHaveBeenCalled();
  });

  it("recusa segunda assinatura do mesmo aluno no mesmo curso", async () => {
    const { service, spy } = setup({ submissionStatus: "SIGNED_CONFIRMED", duplicate: true });
    await expect(service.createEnrollmentSubscription("tenant-1", enrollment.id, {}, "user-1"))
      .rejects.toThrow(/já tem assinatura/i);
    expect(spy).not.toHaveBeenCalled();
  });

  it("exige mensalidade quando nem a matrícula nem o curso têm valor", async () => {
    const { service, prisma } = setup({ submissionStatus: "SIGNED_CONFIRMED", amount: null });
    prisma.schoolCourse.findFirst.mockResolvedValue({ id: "66666666-6666-4666-8666-666666666666", name: "Piano", tuitionAmountCents: null });
    await expect(service.createEnrollmentSubscription("tenant-1", enrollment.id, {}, "user-1"))
      .rejects.toThrow(/mensalidade/i);
  });

  it("usa o responsável como cliente quando a cobrança é GUARDIAN", async () => {
    const { service, prisma } = setup({ submissionStatus: "SIGNED_CONFIRMED", billingMode: "GUARDIAN" });
    await service.createEnrollmentSubscription("tenant-1", enrollment.id, {}, "user-1");
    expect(prisma.schoolPerson.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "44444444-4444-4444-8444-444444444444", tenantId: "tenant-1" },
    }));
  });
});
