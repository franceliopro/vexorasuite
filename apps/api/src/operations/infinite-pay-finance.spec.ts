import { InfinitePayFinanceService } from "./infinite-pay-finance.service";

describe("InfinitePayFinanceService — painel local e parcial", () => {
  function setup() {
    const prisma: any = {
      payment: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      contact: { findMany: jest.fn().mockResolvedValue([]) },
      catalogItem: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
      schoolTuitionCharge: { findMany: jest.fn().mockResolvedValue([]) },
      schoolEnrollment: { findMany: jest.fn().mockResolvedValue([]) },
      schoolClass: { findMany: jest.fn().mockResolvedValue([]) },
      schoolCourse: { findMany: jest.fn().mockResolvedValue([]) },
      schoolPerson: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return { service: new InfinitePayFinanceService(prisma), prisma };
  }

  it("filtra cobranças por tenant e aliases do provedor", async () => {
    const { service, prisma } = setup();
    prisma.payment.findMany.mockResolvedValueOnce([{
      id: "payment-1", externalId: "nsu-1", amount: 150, status: "PAID", environment: "PRODUCTION",
      createdAt: new Date("2026-11-01T12:00:00.000Z"), invoiceUrl: "https://pay.test/1",
      contact: { id: "contact-1", name: "Ana", phone: null, email: "ana@teste.com" },
    }]);
    prisma.payment.count.mockResolvedValueOnce(1);
    const result = await service.listCharges("tenant-a", { offset: 0, limit: 10 });
    expect(result).toMatchObject({ source: "LOCAL_RECORDS", provider: "INFINITEPAY", total: 1 });
    expect(result.items[0]).toMatchObject({ orderNsu: "nsu-1", amount: 150, currency: "BRL", status: "PAID" });
    expect(prisma.payment.findMany.mock.calls[0]![0].where).toEqual({
      tenantId: "tenant-a",
      provider: { in: expect.arrayContaining(["INFINITEPAY", "infinitepay", "InfinitePay"]) },
    });
  });

  it("só conta como pago o status confirmado pelo payment_check", async () => {
    const { service, prisma } = setup();
    prisma.payment.findMany.mockResolvedValueOnce([
      { id: "1", amount: 100, status: "PAID", environment: "PRODUCTION", createdAt: new Date("2026-11-01T10:00:00.000Z"), contactId: "a" },
      { id: "2", amount: 200, status: "PENDING", environment: "PRODUCTION", createdAt: new Date("2026-11-02T10:00:00.000Z"), contactId: "b" },
      { id: "3", amount: 300, status: "CANCELLED", environment: "PRODUCTION", createdAt: new Date("2026-11-03T10:00:00.000Z"), contactId: "c" },
    ]);
    const result = await service.dashboard("tenant-a", {
      from: new Date("2026-11-01T00:00:00.000Z"), until: new Date("2026-11-30T23:59:59.999Z"), months: 1,
    });
    expect(result.totals).toEqual({ billed: 300, paid: 100, open: 200, count: 2, overdueCount: 0 });
    expect(result.outstandingContacts).toBe(1);
    expect(result.caveat).toMatch(/payment_check/);
  });

  it("resume mensalidades reais por curso, turma, modalidade e método", async () => {
    const { service, prisma } = setup();
    prisma.schoolTuitionCharge.findMany.mockResolvedValue([
      { id: "c1", enrollmentId: "e1", periodKey: "2026-11", amountCents: 30000, dueDate: new Date("2026-11-10T00:00:00Z"), status: "PAID", checkoutUrl: "https://pay.test/1", paidAt: new Date("2026-11-10T12:00:00Z"), paidMethod: "PIX", paidAmountCents: 30000, deliveryStatus: "SENT", duplicatePaymentAt: null, createdAt: new Date("2026-11-01T00:00:00Z") },
      { id: "c2", enrollmentId: "e2", periodKey: "2026-11", amountCents: 20000, dueDate: new Date("2026-11-15T00:00:00Z"), status: "PAID", checkoutUrl: null, paidAt: new Date("2026-11-15T12:00:00Z"), paidMethod: "CASH", paidAmountCents: 20000, deliveryStatus: null, duplicatePaymentAt: null, createdAt: new Date("2026-11-01T00:00:00Z") },
      { id: "c3", enrollmentId: "e1", periodKey: "2026-11", amountCents: 25000, dueDate: new Date("2026-11-20T00:00:00Z"), status: "PENDING", checkoutUrl: "https://pay.test/3", paidAt: null, paidMethod: null, paidAmountCents: null, deliveryStatus: "SENT", duplicatePaymentAt: null, createdAt: new Date("2026-11-01T00:00:00Z") },
      { id: "c4", enrollmentId: "e2", periodKey: "2026-12", amountCents: 25000, dueDate: new Date("2026-12-10T00:00:00Z"), status: "PENDING", checkoutUrl: null, paidAt: null, paidMethod: null, paidAmountCents: null, deliveryStatus: null, duplicatePaymentAt: null, createdAt: new Date("2026-11-01T00:00:00Z") },
    ]);
    prisma.schoolEnrollment.findMany.mockResolvedValue([
      { id: "e1", classId: "class-1", studentId: "student-1", status: "ACTIVE", tuitionAmountCents: 25000, tuitionNextDueDate: new Date("2026-12-20T00:00:00Z") },
      { id: "e2", classId: "class-2", studentId: "student-2", status: "ACTIVE", tuitionAmountCents: 20000, tuitionNextDueDate: new Date("2026-12-15T00:00:00Z") },
    ]);
    prisma.schoolClass.findMany.mockResolvedValue([
      { id: "class-1", courseId: "course-1", name: "Turma 03/2025", modality: "PRESENCIAL" },
      { id: "class-2", courseId: "course-2", name: "Turma online", modality: "ONLINE" },
    ]);
    prisma.schoolCourse.findMany.mockResolvedValue([
      { id: "course-1", name: "Teologia" },
      { id: "course-2", name: "Homilética" },
    ]);
    prisma.schoolPerson.findMany.mockResolvedValue([
      { id: "student-1", name: "Ana" },
      { id: "student-2", name: "Bruno" },
    ]);
    const result = await service.dashboard("tenant-a", {
      from: new Date("2026-11-01T00:00:00.000Z"), until: new Date("2026-11-30T23:59:59.999Z"), months: 1,
    });
    expect(result.school.summary).toMatchObject({
      receivedThisMonthCents: 50000,
      receivableCents: 25000,
      overdueCents: 25000,
      forecast30Cents: 50000,
      overdueCount: 1,
      conversionRate: 66.7,
    });
    expect(result.school.links).toMatchObject({ generated: 2, paid: 1, pending: 1, sent: 2, notGenerated: 1 });
    expect(result.school.byCourse).toEqual(expect.arrayContaining([
      { label: "Teologia", amountCents: 30000, count: 1 },
      { label: "Homilética", amountCents: 20000, count: 1 },
    ]));
    expect(result.school.byMethod).toEqual(expect.arrayContaining([
      { label: "Pix", amountCents: 30000, count: 1 },
      { label: "Espécie", amountCents: 20000, count: 1 },
    ]));
    expect(result.school.overdueStudents[0]).toMatchObject({ studentName: "Ana", cohortName: "Turma 03/2025" });
    // Sem dupla contagem: a cobrança de dezembro do Bruno já existe (10/12);
    // só a matrícula da Ana, ainda sem cobrança da competência, entra prevista.
    expect(result.school.upcoming.map((item: any) => item.dueDate)).toEqual(["2026-12-10", "2026-12-20"]);
    expect(prisma.schoolTuitionCharge.findMany.mock.calls[0][0].where.tenantId).toBe("tenant-a");
  });

  it("limita o catálogo ao catálogo local da empresa", async () => {
    const { service, prisma } = setup();
    await service.listCatalog("tenant-a", { offset: 5, limit: 20 });
    expect(prisma.catalogItem.findMany.mock.calls[0]![0].where).toEqual({ tenantId: "tenant-a", category: "INFINITEPAY", active: true });
    expect(prisma.catalogItem.findMany.mock.calls[0]![0].skip).toBe(5);
    expect(prisma.catalogItem.findMany.mock.calls[0]![0].take).toBe(20);
  });
});
