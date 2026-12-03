import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { TelephonyMissedCallFollowupController, normalizeMissedCallFollowupConfig } from "./telephony-missed-call-followup.controller";

describe("Telephony missed-call follow-up config", () => {
  it("normaliza defaults com follow-up desligado", () => {
    const config = normalizeMissedCallFollowupConfig(undefined);
    expect(config.enabled).toBe(false);
    expect(config.channelConnectionId).toBeNull();
    expect(config.cooldownMinutes).toBe(30);
    expect(config.businessHoursOnly).toBe(false);
    expect(config.messageTemplate).toContain("Acabei de receber a sua ligação aqui");
  });

  it("limita cooldown e tamanho da mensagem", () => {
    const config = normalizeMissedCallFollowupConfig({
      enabled: true,
      channelConnectionId: "11111111-1111-4111-8111-111111111111",
      messageTemplate: "x".repeat(1200),
      cooldownMinutes: 99999,
      businessHoursOnly: true,
    });
    expect(config.cooldownMinutes).toBe(1440);
    expect(config.messageTemplate.length).toBe(1000);
    expect(config.businessHoursOnly).toBe(true);
  });
});

describe("TelephonyMissedCallFollowupController", () => {
  function setup(role = "ADMIN") {
    const request: any = { user: { tenantId: "tenant-a", sub: "user-1", role } };
    const tx: any = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      tenant: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({ integrations: {} }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma: any = {
      tenant: { findUniqueOrThrow: jest.fn().mockResolvedValue({ integrations: {} }) },
      channelConnection: { findFirst: jest.fn().mockResolvedValue({ id: "11111111-1111-4111-8111-111111111111", provider: "WAHA", isActive: true }) },
      $transaction: jest.fn(async (callback: (value: any) => unknown) => callback(tx)),
    };
    return { controller: new TelephonyMissedCallFollowupController(prisma), request, prisma, tx };
  }

  it("nega acesso a papéis sem permissão administrativa", async () => {
    const { controller, request } = setup("AGENT");
    await expect(controller.get(request)).rejects.toThrow(ForbiddenException);
    await expect(controller.put(request, {})).rejects.toThrow(ForbiddenException);
  });

  it("exige canal WAHA quando follow-up está ativado", async () => {
    const { controller, request } = setup();
    await expect(controller.put(request, { enabled: true })).rejects.toThrow(BadRequestException);
  });

  it("persiste configuração válida no tenant atual", async () => {
    const { controller, request, tx, prisma } = setup();
    const result = await controller.put(request, {
      enabled: true,
      channelConnectionId: "11111111-1111-4111-8111-111111111111",
      messageTemplate: "Oi! Recebemos sua ligação.",
      cooldownMinutes: 15,
      businessHoursOnly: false,
    });
    expect(result.enabled).toBe(true);
    expect(prisma.channelConnection.findFirst).toHaveBeenCalledWith({
      where: { id: "11111111-1111-4111-8111-111111111111", tenantId: "tenant-a" },
      select: { id: true, provider: true, isActive: true },
    });
    expect(tx.tenant.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "tenant-a" },
      data: expect.objectContaining({ integrations: expect.objectContaining({ telephonyMissedCallFollowup: expect.any(Object) }) }),
    }));
  });
});
