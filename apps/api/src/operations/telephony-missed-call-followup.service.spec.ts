import { BadGatewayException } from "@nestjs/common";
import { MissedCallFollowupService } from "./telephony-missed-call-followup.service";

describe("MissedCallFollowupService", () => {
  const baseInput = {
    tenantId: "tenant-1",
    provider: "NVOIP",
    externalCallId: "call-123",
    callerPhone: "+55 (11) 99999-9999",
    occurredAt: "2026-12-02T10:00:00.000Z",
    reason: "no_answer",
  };

  function makeService(overrides: any = {}) {
    const prisma: any = {
      telephonyMissedCallFollowup: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: "fu-1", ...data })),
        update: jest.fn().mockImplementation(async ({ where, data }: any) => ({ id: where.id, ...data })),
      },
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          integrations: { telephonyMissedCallFollowup: { enabled: true, channelConnectionId: "11111111-1111-4111-8111-111111111111", messageTemplate: "Oi", cooldownMinutes: 30, businessHoursOnly: false } },
        }),
      },
      channelConnection: {
        findFirst: jest.fn().mockResolvedValue({ id: "11111111-1111-4111-8111-111111111111", tenantId: "tenant-1", provider: "WAHA", isActive: true }),
      },
      contact: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (cb: any) => cb({
        $executeRaw: jest.fn().mockResolvedValue(0),
        $queryRaw: jest.fn().mockResolvedValue([]),
        telephonyMissedCallFollowup: {
          findUnique: jest.fn().mockResolvedValue(null),
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: data.status === "QUEUED" ? "fu-1" : "fu-skip", ...data })),
        },
        contactIdentity: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: "ident-1", contactId: "contact-1", contact: { id: "contact-1", name: "5511999999999", phone: "5511999999999" } }),
          update: jest.fn().mockResolvedValue({ id: "ident-1", contactId: "contact-1", contact: { id: "contact-1", name: "5511999999999", phone: "5511999999999" } }),
        },
        contact: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: "contact-1", name: "5511999999999", phone: "5511999999999" }),
          update: jest.fn().mockResolvedValue({ id: "contact-1", name: "5511999999999", phone: "5511999999999" }),
        },
        conversation: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: "conv-1" }),
        },
        message: {
          create: jest.fn().mockResolvedValue({ id: "msg-1" }),
        },
      })),
      message: {
        update: jest.fn().mockImplementation(async ({ where, data }: any) => ({ id: where.id, direction: "OUTBOUND", status: data.status, content: "Oi", occurredAt: new Date() })),
      },
      ...overrides.prisma,
    };
    const waha: any = { sendText: jest.fn().mockResolvedValue("wamid-1"), ...overrides.waha };
    const events: any = { publish: jest.fn(), ...overrides.events };
    const service = new MissedCallFollowupService(prisma, waha, events);
    return { service, prisma, waha, events };
  }

  it("retorna duplicado quando já existe registro idempotente", async () => {
    const { service, prisma, waha } = makeService({
      prisma: { telephonyMissedCallFollowup: { findUnique: jest.fn().mockResolvedValue({ id: "fu-old", status: "SENT" }), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() } },
    });
    const result = await service.handleMissedCall(baseInput);
    expect(result).toMatchObject({ ok: true, status: "SENT", duplicate: true, id: "fu-old" });
    expect(waha.sendText).not.toHaveBeenCalled();
  });

  it("marca SKIPPED quando follow-up está desabilitado", async () => {
    const { service, prisma, waha } = makeService({
      prisma: {
        telephonyMissedCallFollowup: {
          findUnique: jest.fn().mockResolvedValue(null),
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: "fu-skip", ...data })),
          update: jest.fn(),
        },
        tenant: { findUnique: jest.fn().mockResolvedValue({ integrations: { telephonyMissedCallFollowup: { enabled: false } } }) },
      },
    });
    const result = await service.handleMissedCall(baseInput);
    expect(result).toMatchObject({ ok: true, status: "SKIPPED", error: "DISABLED" });
    expect(waha.sendText).not.toHaveBeenCalled();
  });

  it("envia WhatsApp e marca SENT", async () => {
    const { service, waha, events, prisma } = makeService();
    const result = await service.handleMissedCall(baseInput);
    expect(result).toMatchObject({ ok: true, status: "SENT" });
    expect(waha.sendText).toHaveBeenCalledWith(expect.objectContaining({ id: "11111111-1111-4111-8111-111111111111" }), "5511999999999@c.us", "Oi");
    expect(events.publish).toHaveBeenCalledWith("tenant-1", "message.sent", expect.any(Object));
    expect(prisma.telephonyMissedCallFollowup.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "SENT" }) }));
  });

  it("marca SKIPPED quando contato fez opt-out", async () => {
    const { service, waha } = makeService({
      prisma: { contact: { findFirst: jest.fn().mockResolvedValue({ metadata: { campaignOptOut: true } }) } },
    });
    const result = await service.handleMissedCall(baseInput);
    expect(result).toMatchObject({ ok: true, status: "SKIPPED", error: "OPT_OUT" });
    expect(waha.sendText).not.toHaveBeenCalled();
  });

  it("marca FAILED quando envio WAHA falha", async () => {
    const { service, prisma } = makeService({ waha: { sendText: jest.fn().mockRejectedValue(new BadGatewayException("WAHA down")) } });
    const result = await service.handleMissedCall(baseInput);
    expect(result).toMatchObject({ ok: false, status: "FAILED" });
    expect(prisma.telephonyMissedCallFollowup.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "FAILED" }) }));
  });
});
