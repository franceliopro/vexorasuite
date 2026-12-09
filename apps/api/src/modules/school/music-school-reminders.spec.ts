import {
  MusicSchoolRemindersService,
  personOptedOut,
  remindersOptedOut,
  zonedDateTimeToUtc,
} from "./music-school-reminders.service";

const musicTenant = {
  id: "tenant-music",
  name: "Escola de Música Exemplo",
  integrations: { onboarding: { segmentId: "music-school" } },
};

function setup(overrides: Record<string, any> = {}) {
  const dispatches = new Map<string, any>();
  const prisma: any = {
    tenant: {
      findMany: jest.fn().mockResolvedValue(overrides.tenants ?? [musicTenant]),
      findUnique: jest.fn().mockResolvedValue(musicTenant),
      update: jest.fn().mockResolvedValue({}),
    },
    schoolBillingPolicy: { findUnique: jest.fn().mockResolvedValue(null) },
    channelConnection: { findFirst: jest.fn().mockResolvedValue({ id: "channel-1" }) },
    schoolEnrollment: {
      findMany: jest.fn().mockResolvedValue(overrides.enrollments ?? [{
        id: "enrollment-1",
        studentId: "student-1",
        billingMode: "STUDENT",
        billingPersonId: null,
        tuitionAmountCents: 15000,
        tuitionCycle: "MONTHLY",
        tuitionNextDueDate: new Date("2026-12-10T00:00:00.000Z"),
      }]),
    },
    schoolPaymentReceipt: { findFirst: jest.fn().mockResolvedValue(overrides.receipt ?? null) },
    schoolPerson: {
      findFirst: jest.fn(async ({ where }: any) => {
        const people: Record<string, any> = {
          "student-1": { id: "student-1", name: "Ana", phone: "65999990000", metadata: overrides.studentMetadata ?? {} },
          "teacher-1": { id: "teacher-1", name: "Prof", phone: "65988880000", metadata: {} },
        };
        return people[where.id] ?? null;
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    schoolSession: { findMany: jest.fn().mockResolvedValue(overrides.sessions ?? []) },
    schoolClass: {
      findFirst: jest.fn().mockResolvedValue({
        id: "class-1", name: "Piano", teacherId: "teacher-1", startTime: "14:00", active: true,
      }),
    },
    schoolReminderDispatch: {
      create: jest.fn(async ({ data }: any) => {
        const key = `${data.tenantId}:${data.dedupeKey}`;
        if (dispatches.has(key)) {
          const error: any = new Error("unique");
          error.code = "P2002";
          throw error;
        }
        const row = { id: `dispatch-${dispatches.size + 1}`, attempts: 1, ...data };
        dispatches.set(key, row);
        return row;
      }),
      findFirst: jest.fn(async ({ where }: any) => dispatches.get(`${where.tenantId}:${where.dedupeKey}`) ?? null),
      update: jest.fn(async ({ where, data }: any) => {
        for (const row of dispatches.values()) if (row.id === where.id) Object.assign(row, data);
        return {};
      }),
      updateMany: jest.fn(async () => ({ count: 0 })),
    },
  };
  const waha: any = {
    assertConfigured: jest.fn(),
    sendText: jest.fn().mockResolvedValue("msg-1"),
  };
  return { service: new MusicSchoolRemindersService(prisma, waha), prisma, waha, dispatches };
}

describe("lembretes escola de música", () => {
  it("envia mensalidade no vencimento uma única vez (idempotente)", async () => {
    const { service, waha } = setup();
    const now = new Date("2026-12-10T12:00:00.000Z");
    const first = await service.runCycle(now);
    const second = await service.runCycle(now);
    expect(first.sent).toBe(1);
    expect(second.sent).toBe(0);
    expect(waha.sendText).toHaveBeenCalledTimes(1);
    expect(waha.sendText.mock.calls[0][2]).toContain("vence hoje");
  });

  it("não lembra mensalidade já recebida no período", async () => {
    const { service, waha } = setup({ receipt: { id: "receipt-1" } });
    const summary = await service.runCycle(new Date("2026-12-10T12:00:00.000Z"));
    expect(summary.sent).toBe(0);
    expect(waha.sendText).not.toHaveBeenCalled();
  });

  it("respeita opt-out da empresa e do destinatário", async () => {
    const tenantOut = setup({
      tenants: [{ ...musicTenant, integrations: { onboarding: { segmentId: "music-school" }, schoolReminders: { enabled: false } } }],
    });
    expect((await tenantOut.service.runCycle(new Date("2026-12-10T12:00:00.000Z"))).sent).toBe(0);
    expect(tenantOut.waha.sendText).not.toHaveBeenCalled();

    const personOut = setup({ studentMetadata: { remindersOptOut: true } });
    expect((await personOut.service.runCycle(new Date("2026-12-10T12:00:00.000Z"))).sent).toBe(0);
    expect(personOut.waha.sendText).not.toHaveBeenCalled();
    expect(remindersOptedOut({ schoolReminders: { enabled: false } })).toBe(true);
    expect(personOptedOut({ remindersOptOut: true })).toBe(true);
  });

  it("não roda para escola acadêmica nem vehicle-tracking", async () => {
    const { service, waha } = setup({
      tenants: [
        { id: "t1", name: "Faeter", integrations: { onboarding: { segmentId: "school" } } },
        { id: "t2", name: "Rastreabem", integrations: { onboarding: { segmentId: "vehicle-tracking" } } },
      ],
    });
    const summary = await service.runCycle(new Date("2026-12-10T12:00:00.000Z"));
    expect(summary.tenants).toBe(0);
    expect(waha.sendText).not.toHaveBeenCalled();
  });

  it("lembra o professor 30 min antes da aula no fuso da empresa", async () => {
    // Aula 14:00 America/Sao_Paulo = 17:00Z; lembrete a partir de 16:30Z.
    const { service, waha } = setup({
      enrollments: [],
      sessions: [{ id: "session-1", classId: "class-1", sessionDate: new Date("2026-12-10T00:00:00.000Z"), status: "SCHEDULED" }],
    });
    expect((await service.runCycle(new Date("2026-12-10T16:00:00.000Z"))).sent).toBe(0);
    const summary = await service.runCycle(new Date("2026-12-10T16:35:00.000Z"));
    expect(summary.sent).toBe(1);
    expect(waha.sendText.mock.calls[0][1]).toBe("65988880000@c.us");
    expect(zonedDateTimeToUtc("2026-12-10", "14:00", "America/Sao_Paulo")?.toISOString()).toBe("2026-12-10T17:00:00.000Z");
    expect(zonedDateTimeToUtc("2026-12-10", "14:00", "America/Cuiaba")?.toISOString()).toBe("2026-12-10T18:00:00.000Z");
  });

  it("falha de canal registra FAILED, sem fingir envio", async () => {
    const { service, waha, dispatches } = setup();
    waha.sendText.mockRejectedValue(new Error("gateway fora"));
    const summary = await service.runCycle(new Date("2026-12-10T12:00:00.000Z"));
    expect(summary.failed).toBe(1);
    expect([...dispatches.values()][0].status).toBe("FAILED");
  });
});
