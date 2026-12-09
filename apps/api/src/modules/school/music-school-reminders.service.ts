import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { segmentIdFromIntegrations } from "../../operations/business-templates";
import { WahaService } from "../../operations/waha.service";
import { PrismaService } from "../../prisma/prisma.service";
import {
  DEFAULT_BILLING_POLICY,
  billingPeriodKey,
  isManager,
  paymentReminderOccurrences,
  type BillingPolicy,
} from "./school-rules";

/**
 * Lembretes da escola de música (music-school): mensalidade e aula.
 *
 * Antes existia só o cálculo (paymentReminderOccurrences/teacherReminderAt
 * com executed:false no snapshot) — nenhum disparo. Este serviço executa:
 * - mensalidade: ocorrência do dia (antes/vencimento/atraso diário conforme
 *   a política), só matrícula ativa sem recebimento do período;
 * - aula: professor X minutos antes da sessão agendada (política);
 * - idempotente: school_reminder_dispatches única por (tenant, dedupeKey);
 *   corrida/repetição do scheduler não duplica envio; FAILED retenta até 3x;
 * - opt-out: integrations.schoolReminders.enabled=false desliga a empresa;
 *   metadata.remindersOptOut=true na pessoa desliga o destinatário;
 * - sem canal/telefone, registra FAILED — nunca finge envio.
 */

const MAX_ATTEMPTS = 3;

export function remindersOptedOut(integrations: unknown): boolean {
  const root = integrations && typeof integrations === "object" && !Array.isArray(integrations)
    ? integrations as Record<string, any>
    : {};
  return root.schoolReminders?.enabled === false;
}

export function personOptedOut(metadata: unknown): boolean {
  const root = metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? metadata as Record<string, unknown>
    : {};
  return root.remindersOptOut === true || root.optOut === true;
}

/** Instante UTC de uma data+hora local (fuso da empresa; padrão São Paulo). */
export function zonedDateTimeToUtc(dateIso: string, time: string, timeZone = "America/Sao_Paulo"): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [year, month, day] = dateIso.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const guess = Date.UTC(year!, month! - 1, day!, hour!, minute!);
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(guess));
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return new Date(guess + (guess - asUtc));
  } catch {
    return new Date(guess);
  }
}

export function tenantTimeZone(integrations: unknown): string {
  const root = integrations && typeof integrations === "object" && !Array.isArray(integrations)
    ? integrations as Record<string, unknown>
    : {};
  const zone = typeof root.timezone === "string" ? root.timezone : "";
  try {
    if (zone) new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone || "America/Sao_Paulo";
  } catch {
    return "America/Sao_Paulo";
  }
}

@Injectable()
export class MusicSchoolRemindersService {
  private readonly logger = new Logger(MusicSchoolRemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly waha: WahaService,
  ) {}

  /** Opt-out da empresa (gestão). enabled=false desliga todos os lembretes. */
  async setTenantOptOut(tenantId: string, role: string, enabled: unknown) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem alterar os lembretes.");
    if (typeof enabled !== "boolean") throw new BadRequestException("Informe enabled (true/false).");
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { integrations: true } });
    if (!tenant) throw new NotFoundException("Empresa não encontrada.");
    if (segmentIdFromIntegrations(tenant.integrations) !== "music-school") {
      throw new ForbiddenException("Lembretes de aulas particulares só para o segmento escola de música.");
    }
    const root = tenant.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
      ? tenant.integrations as Record<string, unknown>
      : {};
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { integrations: { ...root, schoolReminders: { enabled } } as any },
    });
    return { enabled, executed: false, confirmed: false };
  }

  /** Opt-out do destinatário (aluno/responsável/professor). */
  async setPersonOptOut(tenantId: string, role: string, personId: unknown, optOut: unknown) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem alterar os lembretes.");
    if (typeof personId !== "string" || typeof optOut !== "boolean") {
      throw new BadRequestException("Informe personId e optOut (true/false).");
    }
    const person = await this.prisma.schoolPerson.findFirst({ where: { id: personId, tenantId } });
    if (!person) throw new NotFoundException("Pessoa não encontrada nesta empresa.");
    const metadata = person.metadata && typeof person.metadata === "object" && !Array.isArray(person.metadata)
      ? person.metadata as Record<string, unknown>
      : {};
    await this.prisma.schoolPerson.update({
      where: { id: person.id },
      data: { metadata: { ...metadata, remindersOptOut: optOut } as any },
    });
    return { personId: person.id, remindersOptOut: optOut };
  }

  private async policyFor(tenantId: string): Promise<BillingPolicy> {
    const row = await this.prisma.schoolBillingPolicy.findUnique({ where: { tenantId } }).catch(() => null);
    if (!row) return DEFAULT_BILLING_POLICY;
    return {
      ...DEFAULT_BILLING_POLICY,
      paymentReminderDaysBefore: row.paymentReminderDaysBefore,
      remindOnDueDate: row.remindOnDueDate,
      remindDailyWhenOverdue: row.remindDailyWhenOverdue,
      channels: Array.isArray(row.channels) ? row.channels.map(String) : DEFAULT_BILLING_POLICY.channels,
      consentRequired: row.consentRequired,
      teacherReminderMinutesBefore: row.teacherReminderMinutesBefore,
    };
  }

  /**
   * Reivindica o disparo. Retorna a linha quando este ciclo deve enviar;
   * null quando já enviado/reivindicado ou tentativas esgotadas.
   */
  private async claim(tenantId: string, dedupeKey: string, kind: string, recipientPersonId: string | null) {
    try {
      return await this.prisma.schoolReminderDispatch.create({
        data: { tenantId, dedupeKey, kind, recipientPersonId, status: "CLAIMED" },
      });
    } catch (error: any) {
      if (error?.code !== "P2002") throw error;
    }
    const existing = await this.prisma.schoolReminderDispatch.findFirst({ where: { tenantId, dedupeKey } });
    if (!existing || existing.status !== "FAILED" || existing.attempts >= MAX_ATTEMPTS) return null;
    const claimed = await this.prisma.schoolReminderDispatch.updateMany({
      where: { id: existing.id, status: "FAILED", attempts: existing.attempts },
      data: { status: "CLAIMED", attempts: existing.attempts + 1, error: null },
    });
    return claimed.count === 1 ? { ...existing, status: "CLAIMED", attempts: existing.attempts + 1 } : null;
  }

  private async dispatch(
    tenantId: string,
    channel: any,
    input: { dedupeKey: string; kind: string; person: any; text: string },
    summary: { sent: number; failed: number; skipped: number },
  ) {
    if (!input.person || personOptedOut(input.person.metadata)) { summary.skipped += 1; return; }
    const phone = String(input.person.phone || "").replace(/\D/g, "");
    if (!phone) { summary.skipped += 1; return; }
    const claim = await this.claim(tenantId, input.dedupeKey, input.kind, input.person.id);
    if (!claim) { summary.skipped += 1; return; }
    try {
      if (!channel) throw new Error("Nenhuma sessão de WhatsApp conectada nesta empresa.");
      this.waha.assertConfigured();
      const messageId = await this.waha.sendText(channel, `${phone}@c.us`, input.text);
      if (!messageId) throw new Error("WhatsApp não confirmou o envio (sem id de mensagem).");
      await this.prisma.schoolReminderDispatch.update({
        where: { id: claim.id },
        data: { status: "SENT", messageId, error: null },
      });
      summary.sent += 1;
    } catch (error) {
      await this.prisma.schoolReminderDispatch.update({
        where: { id: claim.id },
        data: { status: "FAILED", error: (error instanceof Error ? error.message : "Falha no envio.").slice(0, 240) },
      }).catch(() => undefined);
      summary.failed += 1;
    }
  }

  async runCycle(now = new Date()) {
    const summary = { tenants: 0, sent: 0, failed: 0, skipped: 0 };
    const todayIso = now.toISOString().slice(0, 10);
    const tenants = await this.prisma.tenant.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, name: true, integrations: true },
      take: 500,
    });
    for (const tenant of tenants) {
      if (segmentIdFromIntegrations(tenant.integrations) !== "music-school") continue;
      if (remindersOptedOut(tenant.integrations)) { summary.skipped += 1; continue; }
      summary.tenants += 1;
      try {
        await this.runTenant(tenant, now, todayIso, summary);
      } catch (error) {
        this.logger.warn(`Lembretes escola de música tenant=${tenant.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return summary;
  }

  private async runTenant(
    tenant: { id: string; name: string; integrations: unknown },
    now: Date,
    todayIso: string,
    summary: { sent: number; failed: number; skipped: number },
  ) {
    const tenantId = tenant.id;
    const policy = await this.policyFor(tenantId);
    if (!policy.channels.map((c) => c.toUpperCase()).includes("WHATSAPP")) { summary.skipped += 1; return; }
    const channel = await this.prisma.channelConnection.findFirst({
      where: { tenantId, isActive: true, status: "CONNECTED" },
      orderBy: { updatedAt: "desc" },
    });

    // Mensalidade: ocorrência de hoje, matrícula ativa, sem recebimento do período.
    const enrollments = await this.prisma.schoolEnrollment.findMany({
      where: { tenantId, status: "ACTIVE", tuitionNextDueDate: { not: null } },
      take: 1000,
    });
    for (const enrollment of enrollments) {
      const dueIso = enrollment.tuitionNextDueDate!.toISOString().slice(0, 10);
      const occurrence = paymentReminderOccurrences(dueIso, policy, now)
        .find((item) => item.scheduledFor === todayIso)
        // Atraso diário: a ocorrência de hoje não está na lista histórica
        // (que para ontem); gera quando venceu e a política permite.
        ?? (policy.remindDailyWhenOverdue && dueIso < todayIso
          ? { kind: "OVERDUE_DAILY" as const, scheduledFor: todayIso, channels: policy.channels }
          : null);
      if (!occurrence) continue;
      const periodKey = billingPeriodKey(dueIso, enrollment.tuitionCycle ?? "MONTHLY");
      if (periodKey) {
        const receipt = await this.prisma.schoolPaymentReceipt.findFirst({
          where: { tenantId, enrollmentId: enrollment.id, periodKey, voidedAt: null },
          select: { id: true },
        });
        if (receipt) { summary.skipped += 1; continue; }
      }
      const payerId = enrollment.billingMode === "RESPONSIBLE" && enrollment.billingPersonId
        ? enrollment.billingPersonId
        : enrollment.studentId;
      const [payer, student] = await Promise.all([
        this.prisma.schoolPerson.findFirst({ where: { id: payerId, tenantId } }),
        this.prisma.schoolPerson.findFirst({ where: { id: enrollment.studentId, tenantId } }),
      ]);
      const amount = enrollment.tuitionAmountCents != null
        ? ` (${(enrollment.tuitionAmountCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`
        : "";
      const dueLabel = dueIso.split("-").reverse().join("/");
      const name = student?.name || payer?.name || "aluno";
      const text = occurrence.kind === "BEFORE_DUE"
        ? `Olá! A mensalidade de ${name}${amount} vence em ${dueLabel}.`
        : occurrence.kind === "DUE_DATE"
          ? `Olá! A mensalidade de ${name}${amount} vence hoje, ${dueLabel}.`
          : `Olá! A mensalidade de ${name}${amount} venceu em ${dueLabel} e continua em aberto.`;
      await this.dispatch(tenantId, channel, {
        dedupeKey: `tuition:${enrollment.id}:${dueIso}:${occurrence.kind}:${todayIso}`,
        kind: "TUITION",
        person: payer,
        text,
      }, summary);
    }

    // Aula: professor minutos antes da sessão agendada (janela do ciclo).
    const timeZone = tenantTimeZone(tenant.integrations);
    const sessions = await this.prisma.schoolSession.findMany({
      where: { tenantId, status: "SCHEDULED", sessionDate: { gte: new Date(`${todayIso}T00:00:00.000Z`), lte: new Date(now.getTime() + 48 * 60 * 60 * 1000) } },
      take: 1000,
    });
    for (const session of sessions) {
      const schoolClass = await this.prisma.schoolClass.findFirst({ where: { id: session.classId, tenantId } });
      if (!schoolClass || schoolClass.active === false) continue;
      const sessionDateIso = session.sessionDate.toISOString().slice(0, 10);
      const startsAt = zonedDateTimeToUtc(sessionDateIso, schoolClass.startTime, timeZone);
      if (!startsAt) continue;
      const remindAt = new Date(startsAt.getTime() - policy.teacherReminderMinutesBefore * 60_000);
      // Janela: já chegou a hora de lembrar e a aula ainda não começou.
      if (now < remindAt || now >= startsAt) continue;
      const teacher = await this.prisma.schoolPerson.findFirst({ where: { id: schoolClass.teacherId, tenantId } });
      await this.dispatch(tenantId, channel, {
        dedupeKey: `lesson:${session.id}:teacher:${schoolClass.teacherId}`,
        kind: "LESSON",
        person: teacher,
        text: `Lembrete: aula ${schoolClass.name} hoje às ${schoolClass.startTime} (${policy.teacherReminderMinutesBefore} min).`,
      }, summary);
    }
  }
}
