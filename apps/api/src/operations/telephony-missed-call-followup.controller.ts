import { BadRequestException, Body, Controller, ForbiddenException, Get, Put, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../auth/auth.guard";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { mutateTenantSetting } from "../prisma/tenant-settings";

export type MissedCallFollowupConfig = {
  enabled: boolean;
  channelConnectionId: string | null;
  messageTemplate: string;
  cooldownMinutes: number;
  businessHoursOnly: boolean;
};

const DEFAULT_MESSAGE =
  "Acabei de receber a sua ligação aqui. Pode falar o que você deseja que a gente continua o atendimento por aqui";

export function normalizeMissedCallFollowupConfig(value: unknown): MissedCallFollowupConfig {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const channelConnectionId =
    typeof raw.channelConnectionId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw.channelConnectionId)
      ? raw.channelConnectionId
      : null;
  const messageTemplate =
    typeof raw.messageTemplate === "string" && raw.messageTemplate.trim()
      ? raw.messageTemplate.trim().slice(0, 1000)
      : DEFAULT_MESSAGE;
  const cooldownMinutesRaw = Number(raw.cooldownMinutes);
  const cooldownMinutes = Number.isFinite(cooldownMinutesRaw)
    ? Math.min(1440, Math.max(5, Math.trunc(cooldownMinutesRaw)))
    : 30;
  return {
    enabled: raw.enabled === true,
    channelConnectionId,
    messageTemplate,
    cooldownMinutes,
    businessHoursOnly: raw.businessHoursOnly === true,
  };
}

/** Configuração do follow-up por WhatsApp quando uma ligação não é atendida. Não envia nada por si só. */
@Controller("telephony/missed-call-followup")
@UseGuards(AuthGuard)
export class TelephonyMissedCallFollowupController {
  constructor(private readonly prisma: PrismaService) {}

  private assertRole(req: AuthenticatedRequest) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) {
      throw new ForbiddenException("Somente administradores podem configurar o follow-up de chamadas perdidas.");
    }
  }

  private async read(tenantId: string): Promise<MissedCallFollowupConfig> {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { integrations: true },
    });
    const root = tenant.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
      ? tenant.integrations as Record<string, unknown>
      : {};
    return normalizeMissedCallFollowupConfig(root.telephonyMissedCallFollowup);
  }

  @Get()
  async get(@Req() req: AuthenticatedRequest) {
    this.assertRole(req);
    return this.read(req.user.tenantId);
  }

  @Put()
  async put(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    this.assertRole(req);
    const config = normalizeMissedCallFollowupConfig(body);

    if (config.enabled && !config.channelConnectionId) {
      throw new BadRequestException("Selecione um canal WhatsApp conectado para enviar o follow-up.");
    }

    if (config.channelConnectionId) {
      const channel = await this.prisma.channelConnection.findFirst({
        where: { id: config.channelConnectionId, tenantId: req.user.tenantId },
        select: { id: true, provider: true, isActive: true },
      });
      if (!channel) {
        throw new BadRequestException("Canal WhatsApp não encontrado nesta empresa.");
      }
      if (channel.provider !== "WAHA") {
        throw new BadRequestException("O follow-up de chamada perdida suporta apenas canais WhatsApp (WAHA).");
      }
      if (!channel.isActive) {
        throw new BadRequestException("O canal WhatsApp selecionado está inativo.");
      }
    }

    await mutateTenantSetting(
      this.prisma,
      req.user.tenantId,
      "telephonyMissedCallFollowup",
      () => config as unknown as Prisma.InputJsonValue,
    );
    return config;
  }
}
