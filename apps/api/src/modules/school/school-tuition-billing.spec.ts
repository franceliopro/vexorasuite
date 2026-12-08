import { InfinitePayService } from "../../operations/infinitepay.service";
import {
  SchoolTuitionBillingService,
  addMonthsClamped,
  reminderStageFor,
} from "./school-tuition-billing.service";

const TENANT = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const ENROLLMENT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STUDENT = "77777777-7777-4777-8777-777777777777";

function fixture() {
  const state: any = {
    tenant: { id: TENANT, status: "ACTIVE", entitlements: { paymentProvider: "INFINITEPAY" } },
    enrollment: {
      id: ENROLLMENT, tenantId: TENANT, studentId: STUDENT, status: "ACTIVE",
      tuitionAmountCents: 15000, tuitionCycle: "MONTHLY",
      tuitionNextDueDate: new Date("2026-12-10T00:00:00.000Z"),
      billingMode: "STUDENT", billingPersonId: null, overdueInstallments: 1,
    },
    charges: [] as any[],
    receipts: [] as any[],
    audits: [] as any[],
    seq: 0,
  };
  const match = (row: any, where: any) => Object.entries(where ?? {}).every(([key, value]) => {
    if (value && typeof value === "object" && "in" in (value as any)) return (value as any).in.includes(row[key]);
    if (value && typeof value === "object" && "gte" in (value as any)) return row[key] >= (value as any).gte;
    if (value && typeof value === "object" && "not" in (value as any)) return row[key] !== (value as any).not;
    return row[key] === value;
  });
  const prisma: any = {
    tenant: {
      findUnique: jest.fn(async () => state.tenant),
      findMany: jest.fn(async () => [state.tenant]),
    },
    schoolBillingPolicy: { findFirst: jest.fn(async () => null) },
    schoolEnrollment: {
      findFirst: jest.fn(async ({ where }: any) => match(state.enrollment, where) ? state.enrollment : null),
      findMany: jest.fn(async () => [state.enrollment]),
      update: jest.fn(async ({ data }: any) => Object.assign(state.enrollment, data)),
    },
    schoolPerson: {
      findFirst: jest.fn(async () => ({ name: "Aluno", phone: "65999990000", email: "a@b.c" })),
    },
    channelConnection: { findFirst: jest.fn(async () => ({ id: "ch", sessionName: "s" })) },
    schoolTuitionCharge: {
      findFirst: jest.fn(async ({ where }: any) => state.charges.find((row: any) => match(row, where)) ?? null),
      findMany: jest.fn(async ({ where }: any) => state.charges.filter((row: any) => match(row, where))),
      create: jest.fn(async ({ data }: any) => {
        if (state.charges.some((row: any) => row.enrollmentId === data.enrollmentId && row.periodKey === data.periodKey)) {
          const error: any = new Error("unique"); error.code = "P2002"; throw error;
        }
        const row = { id: `charge-${++state.seq}`, checkoutUrl: null, orderNsu: null, ...data };
        state.charges.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const row = state.charges.find((item: any) => item.id === where.id);
        return Object.assign(row, data);
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const rows = state.charges.filter((row: any) => match(row, where));
        rows.forEach((row: any) => Object.assign(row, data));
        return { count: rows.length };
      }),
    },
    schoolPaymentReceipt: {
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `receipt-${state.receipts.length + 1}`, voidedAt: null, ...data };
        state.receipts.push(row);
        return row;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const rows = state.receipts.filter((row: any) => match(row, where));
        rows.forEach((row: any) => Object.assign(row, data));
        return { count: rows.length };
      }),
    },
    auditLog: { create: jest.fn(async ({ data }: any) => { state.audits.push(data); return data; }) },
    payment: { findFirst: jest.fn(async () => null) },
  };
  prisma.$transaction = jest.fn(async (fn: any) => fn(prisma));
  const infinitepay: any = {
    createSchoolTuitionLink: jest.fn(async (_tenantId: string, chargeId: string) => {
      const row = state.charges.find((item: any) => item.id === chargeId);
      row.checkoutUrl = "https://checkout.infinitepay.io/link";
      row.orderNsu = `school-tuition-${chargeId}`;
      return { chargeId, url: row.checkoutUrl, orderNsu: row.orderNsu };
    }),
  };
  const waha: any = {
    assertConfigured: jest.fn(),
    sendText: jest.fn(async () => "msg-1"),
  };
  const service = new SchoolTuitionBillingService(prisma, infinitepay, waha);
  return { state, prisma, infinitepay, waha, service };
}

describe("mensalidade InfinitePay da Faeter", () => {
  it("gera cobrança mensal idempotente por competência", async () => {
    const { state, service } = fixture();
    const first = await service.ensureCharge(TENANT, state.enrollment, "2026-12-10");
    const second = await service.ensureCharge(TENANT, state.enrollment, "2026-12-10");
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.charge.id).toBe(first.charge.id);
    expect(state.charges).toHaveLength(1);
    expect(first.charge.orderNsu).toBe(`school-tuition-${first.charge.id}`);
  });

  it("espécie marca pago, registra quem/quando e para lembrete e atraso", async () => {
    const { state, service, waha } = fixture();
    const { charge } = await service.ensureCharge(TENANT, state.enrollment, "2026-12-10");
    const result = await service.recordCashPayment(TENANT, "OWNER", USER, {
      chargeId: charge.id, amountCents: 15000, paidAt: "2026-12-12", notes: "pago na secretaria",
    });
    expect(result.charge.status).toBe("PAID");
    expect(result.charge.paidMethod).toBe("CASH");
    expect(result.charge.paidByUserId).toBe(USER);
    expect(state.receipts).toHaveLength(1);
    expect(state.receipts[0]).toMatchObject({ source: "CASH", amountCents: 15000, chargeId: charge.id });
    expect(state.enrollment.overdueInstallments).toBe(0);
    const delivery = await service.deliverCharge(TENANT, result.charge, "OVERDUE:2026-12-13");
    expect(delivery.sent).toBe(false);
    expect(waha.sendText).not.toHaveBeenCalled();
    await expect(service.recordCashPayment(TENANT, "OWNER", USER, {
      chargeId: charge.id, amountCents: 15000, paidAt: "2026-12-12",
    })).rejects.toThrow("já está paga");
  });

  it("estorno de espécie reabre e mantém registro fora dos relatórios", async () => {
    const { state, service } = fixture();
    const { charge } = await service.ensureCharge(TENANT, state.enrollment, "2026-12-10");
    await service.recordCashPayment(TENANT, "OWNER", USER, {
      chargeId: charge.id, amountCents: 15000, paidAt: "2026-12-10",
    });
    const reversed = await service.reverseCashPayment(TENANT, "OWNER", USER, charge.id, "valor errado");
    expect(reversed.charge.status).toBe("PENDING");
    expect(state.receipts[0].voidedAt).toBeTruthy();
    expect(state.audits.some((row: any) => row.action === "school_tuition.cash_payment_reversed")).toBe(true);
  });

  it("ciclo diário gera, envia uma vez por etapa e avança vencimento", async () => {
    const { state, service, waha } = fixture();
    const summary = await service.runDailyCycle(new Date("2026-12-05T12:00:00.000Z"));
    expect(summary.generated).toBe(1);
    expect(summary.sent).toBe(1);
    expect(state.enrollment.tuitionNextDueDate.toISOString().slice(0, 10)).toBe("2027-01-10");
    const again = await service.runDailyCycle(new Date("2026-12-05T13:00:00.000Z"));
    expect(again.generated).toBe(0);
    expect(waha.sendText).toHaveBeenCalledTimes(1);
  });

  it("regras de data do vencimento e lembrete", () => {
    expect(addMonthsClamped("2026-01-31", 1)).toBe("2026-02-28");
    expect(reminderStageFor("2026-12-10", "2026-12-05", 5)).toBe("BEFORE_DUE");
    expect(reminderStageFor("2026-12-10", "2026-12-10", 5)).toBe("DUE_DATE");
    expect(reminderStageFor("2026-12-10", "2026-12-12", 5)).toBe("OVERDUE:2026-12-12");
    expect(reminderStageFor("2026-12-10", "2026-12-01", 5)).toBeNull();
  });
});

describe("webhook InfinitePay da mensalidade", () => {
  function webhookFixture(check: any) {
    const base = fixture();
    const charge = {
      id: "charge-1", tenantId: TENANT, enrollmentId: ENROLLMENT, periodKey: "2026-12",
      amountCents: 15000, dueDate: new Date("2026-12-10T00:00:00.000Z"),
      status: "PENDING", orderNsu: "school-tuition-charge-1", checkoutUrl: "https://x",
      paidMethod: null as string | null, duplicatePaymentAt: null as Date | null,
    };
    base.state.charges.push(charge);
    const infinitepay = new InfinitePayService(base.prisma);
    (infinitepay as any).paymentCheck = jest.fn(async () => check);
    return { ...base, charge, infinitepay };
  }
  const body = { order_nsu: "school-tuition-charge-1", transaction_nsu: "tx-1", slug: "slug-1", event: "paid" };

  it("webhook não confirmado pelo payment_check não baixa", async () => {
    const { charge, infinitepay, state } = webhookFixture({ success: true, paid: false, amount: 15000 });
    await expect(infinitepay.settleWebhook(TENANT, body)).resolves.toBeNull();
    expect(charge.status).toBe("PENDING");
    expect(state.receipts).toHaveLength(0);
  });

  it("webhook confirmado baixa e cria recebimento do provedor", async () => {
    const { charge, infinitepay, state } = webhookFixture({
      success: true, paid: true, amount: 15000, paid_amount: 15000, capture_method: "pix",
    });
    const result: any = await infinitepay.settleWebhook(TENANT, body);
    expect(result.duplicate).toBe(false);
    expect(charge.status).toBe("PAID");
    expect(charge.paidMethod).toBe("INFINITEPAY");
    expect(state.receipts[0]).toMatchObject({ source: "PROVIDER_CONFIRMED", externalReference: "tx-1" });
  });

  it("link pago depois de espécie vira duplicidade auditável sem sobrescrever", async () => {
    const { charge, infinitepay, state } = webhookFixture({
      success: true, paid: true, amount: 15000, paid_amount: 15000,
    });
    charge.status = "PAID";
    charge.paidMethod = "CASH";
    const result: any = await infinitepay.settleWebhook(TENANT, body);
    expect(result.duplicate).toBe(true);
    expect(charge.paidMethod).toBe("CASH");
    expect(charge.duplicatePaymentAt).toBeTruthy();
    expect(state.receipts).toHaveLength(0);
    expect(state.audits.some((row: any) => row.action === "school_tuition.duplicate_payment")).toBe(true);
  });
});
