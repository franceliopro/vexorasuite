import { BadGatewayException, Injectable, Logger } from "@nestjs/common";
import { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { EventsService } from "./events.service";
import { resolveContactIdentity } from "./contact-identity";
import { WahaService } from "./waha.service";
import { normalizeMissedCallFollowupConfig } from "./telephony-missed-call-followup.controller";

export type MissedCallFollowupInput = {
  tenantId: string;
  provider: string;
  externalCallId: string;
  callerPhone: string;
  occurredAt: string | Date;
  reason?: string | null;
};

type FollowupStatus = "SENT" | "FAILED" | "SKIPPED";

@Injectable()
export class MissedCallFollowupService {
  private readonly logger = new Logger(MissedCallFollowupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly waha: WahaService,
    private readonly events: EventsService,
  ) {}

  private normalizePhone(value: string): string | null {
    const digits = value.replace(/\D/g, "");
    return digits.length >= 10 && digits.length <= 15 ? digits : null;
  }

  async handleMissedCall(input: MissedCallFollowupInput) {
    const occurredAt = input.occurredAt instanceof Date ? input.occurredAt : new Date(input.occurredAt);
    if (Number.isNaN(occurredAt.getTime())) {
      return { ok: false, status: "FAILED" as const, error: "INVALID_OCCURRED_AT" };
    }

    const callerPhone = this.normalizePhone(input.callerPhone);
    if (!callerPhone) {
      return { ok: false, status: "FAILED" as const, error: "INVALID_CALLER_PHONE" };
    }

    const existing = await this.prisma.telephonyMissedCallFollowup.findUnique({
      where: {
        tenantId_provider_externalCallId: {
          tenantId: input.tenantId,
          provider: input.provider,
          externalCallId: input.externalCallId,
        },
      },
    });
    if (existing) {
      return { ok: true, status: existing.status as FollowupStatus, duplicate: true, id: existing.id };
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: input.tenantId },
      select: { integrations: true },
    });
    if (!tenant) return { ok: false, status: "FAILED" as const, error: "TENANT_NOT_FOUND" };

    const root = tenant.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
      ? tenant.integrations as Record<string, unknown>
      : {};
    const config = normalizeMissedCallFollowupConfig(root.telephonyMissedCallFollowup);

    const skip = async (status: FollowupStatus, error: string) => {
      const record = await this.prisma.telephonyMissedCallFollowup.create({
        data: {
          tenantId: input.tenantId,
          provider: input.provider,
          externalCallId: input.externalCallId,
          callerPhone,
          reason: input.reason?.slice(0, 120) || null,
          channelConnectionId: config.channelConnectionId,
          status,
          error,
          occurredAt,
        },
      });
      return { ok: status !== "FAILED", status, id: record.id, error };
    };

    if (!config.enabled) return skip("SKIPPED", "DISABLED");
    if (!config.channelConnectionId) return skip("SKIPPED", "CHANNEL_NOT_CONFIGURED");
    if (config.businessHoursOnly) {
      const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Cuiaba", weekday: "short", hour: "numeric", hour12: false }).formatToParts(occurredAt);
      const weekday = parts.find((x) => x.type === "weekday")?.value ?? "";
      const hour = Number(parts.find((x) => x.type === "hour")?.value ?? -1);
      if (["Sat", "Sun"].includes(weekday) || hour < 8 || hour >= 18) return skip("SKIPPED", "OUTSIDE_BUSINESS_HOURS");
    }
    const optedOut = await this.prisma.contact.findFirst({
      where: { tenantId: input.tenantId, phone: { contains: callerPhone.slice(-9) } },
      select: { metadata: true },
    });
    const meta = optedOut?.metadata && typeof optedOut.metadata === "object" && !Array.isArray(optedOut.metadata) ? optedOut.metadata as Record<string, any> : {};
    if (meta.optOut === true || meta.campaignOptOut === true || meta.communications?.whatsappOptOut === true) return skip("SKIPPED", "OPT_OUT");

    const cooldownSince = new Date(Date.now() - config.cooldownMinutes * 60_000);
    const recent = await this.prisma.telephonyMissedCallFollowup.findFirst({
      where: {
        tenantId: input.tenantId,
        callerPhone,
        status: "SENT",
        createdAt: { gte: cooldownSince },
      },
      select: { id: true },
    });
    if (recent) return skip("SKIPPED", "COOLDOWN");

    const channel = await this.prisma.channelConnection.findFirst({
      where: { id: config.channelConnectionId, tenantId: input.tenantId },
    });
    if (!channel || !channel.isActive || channel.provider !== "WAHA") {
      return skip("SKIPPED", "CHANNEL_UNAVAILABLE");
    }

    const chatId = `${callerPhone}@c.us`;
    const content = config.messageTemplate.trim().slice(0, 1000) || "Acabei de receber a sua ligação aqui. Pode falar o que você deseja que a gente continua o atendimento por aqui";

    try {
      const prepared = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${input.tenantId + ":missed-call:" + callerPhone}, 0))`;

        const already = await tx.telephonyMissedCallFollowup.findUnique({
          where: { tenantId_provider_externalCallId: { tenantId: input.tenantId, provider: input.provider, externalCallId: input.externalCallId } },
          select: { id: true, status: true },
        });
        if (already) return { duplicate: true as const, status: already.status as FollowupStatus, id: already.id };

        const recentInTx = await tx.telephonyMissedCallFollowup.findFirst({
          where: { tenantId: input.tenantId, callerPhone, status: "SENT", createdAt: { gte: cooldownSince } },
          select: { id: true },
        });
        if (recentInTx) {
          const record = await tx.telephonyMissedCallFollowup.create({
            data: { tenantId: input.tenantId, provider: input.provider, externalCallId: input.externalCallId, callerPhone, reason: input.reason?.slice(0, 120) || null, channelConnectionId: channel.id, status: "SKIPPED", error: "COOLDOWN", occurredAt },
          });
          return { duplicate: false as const, skipped: true as const, status: "SKIPPED" as FollowupStatus, id: record.id };
        }

        const contact = await resolveContactIdentity(tx, {
          tenantId: input.tenantId,
          provider: "WAHA",
          externalId: chatId,
          phone: callerPhone,
          displayName: null,
          metadata: { provider: "WAHA", source: "TELEPHONY_MISSED_CALL" } as Prisma.InputJsonValue,
          createContact: { name: callerPhone, source: "TELEPHONY_MISSED_CALL" },
        });
        if (!contact) throw new Error("CONTACT_RESOLUTION_FAILED");

        let conversation = await tx.conversation.findFirst({
          where: { tenantId: input.tenantId, contactId: contact.id, channelConnectionId: channel.id, status: { in: ["OPEN", "PENDING"] }, archivedAt: null, deletedAt: null },
          orderBy: { updatedAt: "desc" },
        });
        if (!conversation) {
          conversation = await tx.conversation.create({
            data: { tenantId: input.tenantId, contactId: contact.id, channelConnectionId: channel.id, channel: "WHATSAPP", status: "OPEN" },
          });
        }

        const queued = await tx.message.create({
          data: {
            tenantId: input.tenantId,
            conversationId: conversation.id,
            direction: "OUTBOUND",
            status: "QUEUED",
            content,
            contentType: "text",
            senderName: "Véxora",
            metadata: {
              provider: "WAHA",
              source: "TELEPHONY_MISSED_CALL",
              externalCallId: input.externalCallId,
              telephonyProvider: input.provider,
              reason: input.reason?.slice(0, 120) || null,
            } as Prisma.InputJsonValue,
            occurredAt,
          },
        });

        const followup = await tx.telephonyMissedCallFollowup.create({
          data: {
            tenantId: input.tenantId,
            provider: input.provider,
            externalCallId: input.externalCallId,
            callerPhone,
            reason: input.reason?.slice(0, 120) || null,
            channelConnectionId: channel.id,
            contactId: contact.id,
            conversationId: conversation.id,
            messageId: queued.id,
            status: "QUEUED",
            occurredAt,
          },
        });

        return { duplicate: false as const, skipped: false as const, followupId: followup.id, messageId: queued.id, conversationId: conversation.id, contactId: contact.id };
      });

      if (prepared.duplicate) return { ok: true, status: prepared.status, duplicate: true, id: prepared.id };
      if (prepared.skipped) return { ok: true, status: prepared.status, id: prepared.id, error: "COOLDOWN" };

      this.events.publish(input.tenantId, "message.queued", {
        conversationId: prepared.conversationId,
        message: { id: prepared.messageId, direction: "OUTBOUND", status: "QUEUED", content },
      });

      try {
        const providerMessageId = await this.waha.sendText(channel, chatId, content);
        const sent = await this.prisma.message.update({ where: { id: prepared.messageId }, data: { status: "SENT", providerMessageId } });
        await this.prisma.telephonyMissedCallFollowup.update({ where: { id: prepared.followupId }, data: { status: "SENT", error: null } });
        this.events.publish(input.tenantId, "message.sent", {
          conversationId: prepared.conversationId,
          message: { id: sent.id, direction: sent.direction, status: sent.status, content: sent.content, occurredAt: sent.occurredAt.toISOString() },
        });
        return { ok: true, status: "SENT" as const, id: prepared.followupId, conversationId: prepared.conversationId, messageId: prepared.messageId };
      } catch (error) {
        const message = error instanceof BadGatewayException || error instanceof Error ? error.message.slice(0, 300) : "SEND_FAILED";
        await this.prisma.message.update({ where: { id: prepared.messageId }, data: { status: "FAILED", metadata: { provider: "WAHA", source: "TELEPHONY_MISSED_CALL", externalCallId: input.externalCallId, error: message } as Prisma.InputJsonValue } }).catch(() => undefined);
        await this.prisma.telephonyMissedCallFollowup.update({ where: { id: prepared.followupId }, data: { status: "FAILED", error: message } }).catch(() => undefined);
        this.events.publish(input.tenantId, "message.failed", {
          conversationId: prepared.conversationId,
          message: { id: prepared.messageId, status: "FAILED", content },
        });
        return { ok: false, status: "FAILED" as const, id: prepared.followupId, error: message };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "FOLLOWUP_FAILED";
      this.logger.warn(`Missed-call follow-up failed tenant=${input.tenantId} call=${input.externalCallId}: ${message}`);
      try {
        await this.prisma.telephonyMissedCallFollowup.create({
          data: { tenantId: input.tenantId, provider: input.provider, externalCallId: input.externalCallId, callerPhone, reason: input.reason?.slice(0, 120) || null, channelConnectionId: config.channelConnectionId, status: "FAILED", error: message.slice(0, 300), occurredAt },
        });
      } catch { /* idempotent race */ }
      return { ok: false, status: "FAILED" as const, error: message };
    }
  }
}
