import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { paymentProviderForSegment } from "../../auth/entitlements";
import { segmentIdFromIntegrations } from "../../operations/business-templates";
import { PrismaService } from "../../prisma/prisma.service";
import { InfinitePayService } from "../../operations/infinitepay.service";
import { WahaService } from "../../operations/waha.service";
import { DEFAULT_BILLING_POLICY, isManager, isoDate, utcDate } from "./school-rules";

/**
 * Motor de assinatura da mensalidade escolar quando o provedor contratado é
 * a InfinitePay. A API da InfinitePay não tem recorrência: a Véxora guarda a
 * assinatura na matrícula (valor, ciclo mensal, próximo vencimento), gera uma
 * cobrança por competência, cria o link avulso do Checkout Integrado, envia
 * pelo WhatsApp e concilia pelo webhook confirmado em /payment_check.
 * Pagamento em espécie é baixa manual equivalente: marca pago, para
 * lembretes/atraso e entra nos relatórios pelo mesmo recebimento.
 */

export function addMonthsClamped(dateIso: string, months: number): string {
  const [year = 1970, month = 1, day = 1] = dateIso.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

export function reminderStageFor(dueDateIso: string, todayIso: string, daysBefore: number): string | null {
  const due = utcDate(dueDateIso).getTime();
  const today = utcDate(todayIso).getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  if (today === due - daysBefore * dayMs) return "BEFORE_DUE";
  if (today === due) return "DUE_DATE";
  if (today > due) return `OVERDUE:${todayIso}`;
  return null;
}

@Injectable()
export class SchoolTuitionBillingService {
  private readonly logger = new Logger(SchoolTuitionBillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly infinitepay: InfinitePayService,
    private readonly waha: WahaService,
  ) {}

  private async assertInfinitePayTenant(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { entitlements: true, integrations: true },
    });
    if (!tenant) throw new NotFoundException("Empresa não encontrada.");
    if (paymentProviderForSegment(tenant.entitlements, segmentIdFromIntegrations(tenant.integrations)) !== "INFINITEPAY") {
      throw new ForbiddenException("A mensalidade por link InfinitePay só está disponível para empresa com InfinitePay contratada.");
    }
  }

  private assertManager(role: string) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem gerenciar mensalidades.");
  }

  /** Gera (ou devolve) a cobrança da competência. Idempotente por matrícula/período. */
  async ensureCharge(tenantId: string, enrollment: any, dueDateIso: string) {
    const periodKey = dueDateIso.slice(0, 7);
    const existing = await this.prisma.schoolTuitionCharge.findFirst({
      where: { tenantId, enrollmentId: enrollment.id, periodKey },
    });
    if (existing) return { charge: existing, created: false };
    try {
      const charge = await this.prisma.schoolTuitionCharge.create({
        data: {
          tenantId,
          enrollmentId: enrollment.id,
          periodKey,
          amountCents: enrollment.tuitionAmountCents,
          dueDate: utcDate(dueDateIso),
          status: "PENDING",
          provider: "INFINITEPAY",
        },
      });
      const withOrder = await this.prisma.schoolTuitionCharge.update({
        where: { id: charge.id },
        data: { orderNsu: `school-tuition-${charge.id}` },
      });
      return { charge: withOrder, created: true };
    } catch (error: any) {
      // Corrida entre agendador e ação manual: a única por competência decide.
      if (error?.code === "P2002") {
        const charge = await this.prisma.schoolTuitionCharge.findFirst({
          where: { tenantId, enrollmentId: enrollment.id, periodKey },
        });
        if (charge) return { charge, created: false };
      }
      throw error;
    }
  }

  private async billingRecipient(tenantId: string, enrollment: any) {
    const personId = enrollment.billingMode === "RESPONSIBLE" && enrollment.billingPersonId
      ? enrollment.billingPersonId
      : enrollment.studentId;
    const person = await this.prisma.schoolPerson.findFirst({
      where: { id: personId, tenantId },
      select: { name: true, phone: true, email: true },
    });
    const student = personId === enrollment.studentId
      ? person
      : await this.prisma.schoolPerson.findFirst({
          where: { id: enrollment.studentId, tenantId },
          select: { name: true, phone: true, email: true },
        });
    return { payer: person, student };
  }

  /**
   * Entrega o link pelo WhatsApp existente (WAHA). Sem canal, sem telefone ou
   * sem link, registra a falha na cobrança — nunca finge envio.
   */
  async deliverCharge(tenantId: string, charge: any, stage: string): Promise<{ sent: boolean; error?: string; messageId?: string }> {
    const fail = async (error: string) => {
      await this.prisma.schoolTuitionCharge.update({
        where: { id: charge.id },
        data: { deliveryStatus: "FAILED", deliveryError: error.slice(0, 240) },
      });
      await this.prisma.auditLog.create({
        data: {
          tenantId, action: "school_tuition.delivery_failed", entityType: "school_tuition_charge",
          entityId: charge.id, details: { stage, error: error.slice(0, 240) },
        },
      });
      return { sent: false, error };
    };
    if (charge.status !== "PENDING") return { sent: false, error: "Cobrança já paga; lembrete suspenso." };

    let link = charge.checkoutUrl as string | null;
    if (!link) {
      try {
        const created = await this.infinitepay.createSchoolTuitionLink(tenantId, charge.id);
        link = created.url;
      } catch (error) {
        return fail(error instanceof Error ? error.message : "InfinitePay não configurada.");
      }
    }
    const enrollment = await this.prisma.schoolEnrollment.findFirst({
      where: { id: charge.enrollmentId, tenantId },
    });
    if (!enrollment) return fail("Matrícula não encontrada.");
    const { payer, student } = await this.billingRecipient(tenantId, enrollment);
    const phone = (payer?.phone || "").replace(/\D/g, "");
    if (!phone) return fail("Aluno/responsável sem telefone de WhatsApp cadastrado.");
    try {
      this.waha.assertConfigured();
    } catch (error) {
      return fail(error instanceof Error ? error.message : "WhatsApp não configurado.");
    }
    const channel = await this.prisma.channelConnection.findFirst({
      where: { tenantId, isActive: true, status: "CONNECTED" },
      orderBy: { updatedAt: "desc" },
    });
    if (!channel) return fail("Nenhuma sessão de WhatsApp conectada nesta empresa.");

    const amount = (charge.amountCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const due = new Date(charge.dueDate).toISOString().slice(0, 10).split("-").reverse().join("/");
    const name = student?.name || payer?.name || "aluno";
    const text = stage === "BEFORE_DUE"
      ? `Olá! A mensalidade de ${name} (${amount}) vence em ${due}. Pague pelo link: ${link}`
      : stage === "DUE_DATE"
        ? `Olá! A mensalidade de ${name} (${amount}) vence hoje, ${due}. Pague pelo link: ${link}`
        : `Olá! A mensalidade de ${name} (${amount}) venceu em ${due} e continua em aberto. Pague pelo link: ${link}`;
    try {
      const messageId = await this.waha.sendText(channel as any, `${phone}@c.us`, text);
      if (!messageId) return fail("WhatsApp não confirmou o envio (sem id de mensagem).");
      await this.prisma.schoolTuitionCharge.update({
        where: { id: charge.id },
        data: {
          deliveryStatus: "SENT", deliveryError: null,
          lastReminderStage: stage, lastReminderAt: new Date(),
        },
      });
      await this.prisma.auditLog.create({
        data: {
          tenantId, action: "school_tuition.link_sent", entityType: "school_tuition_charge",
          entityId: charge.id, details: { stage, messageId },
        },
      });
      return { sent: true, messageId };
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Falha no envio pelo WhatsApp.");
    }
  }

  /**
   * Ciclo diário: para cada matrícula ativa de empresa InfinitePay, gera a
   * cobrança quando entra na janela de lembrete (ou já venceu), avança o
   * próximo vencimento e lembra apenas cobrança não paga, uma vez por etapa.
   */
  async runDailyCycle(today = new Date()) {
    const todayIso = today.toISOString().slice(0, 10);
    const tenants = await this.prisma.tenant.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, entitlements: true, integrations: true },
    });
    const summary = { tenants: 0, generated: 0, sent: 0, failed: 0, skippedPaid: 0 };
    for (const tenant of tenants) {
      if (paymentProviderForSegment(tenant.entitlements, segmentIdFromIntegrations(tenant.integrations)) !== "INFINITEPAY") continue;
      summary.tenants += 1;
      const policyRow = await this.prisma.schoolBillingPolicy.findFirst({ where: { tenantId: tenant.id } });
      const policy = { ...DEFAULT_BILLING_POLICY, ...(policyRow ?? {}) };
      const daysBefore = Number(policy.paymentReminderDaysBefore ?? DEFAULT_BILLING_POLICY.paymentReminderDaysBefore);
      const enrollments = await this.prisma.schoolEnrollment.findMany({
        where: {
          tenantId: tenant.id, status: "ACTIVE", tuitionCycle: "MONTHLY",
          tuitionAmountCents: { gte: 100 }, tuitionNextDueDate: { not: null },
        },
        take: 1000,
      });
      for (const enrollment of enrollments) {
        let dueIso = enrollment.tuitionNextDueDate!.toISOString().slice(0, 10);
        // Alcança competências atrasadas sem gerar além da janela de lembrete.
        for (let guard = 0; guard < 24; guard += 1) {
          const stage = reminderStageFor(dueIso, todayIso, daysBefore);
          const withinWindow = utcDate(dueIso).getTime() <= utcDate(todayIso).getTime() + daysBefore * 86400000;
          if (!withinWindow) break;
          const { charge, created } = await this.ensureCharge(tenant.id, enrollment, dueIso);
          if (created) summary.generated += 1;
          const nextDue = addMonthsClamped(dueIso, 1);
          if (enrollment.tuitionNextDueDate!.toISOString().slice(0, 10) === dueIso) {
            await this.prisma.schoolEnrollment.update({
              where: { id: enrollment.id },
              data: { tuitionNextDueDate: utcDate(nextDue) },
            });
            enrollment.tuitionNextDueDate = utcDate(nextDue);
          }
          if (charge.status !== "PENDING") { summary.skippedPaid += 1; dueIso = nextDue; continue; }
          const chargeStage = reminderStageFor(dueIso, todayIso, daysBefore)
            ?? (utcDate(dueIso) < utcDate(todayIso) ? `OVERDUE:${todayIso}` : null);
          const shouldRemind = chargeStage && charge.lastReminderStage !== chargeStage
            && (chargeStage !== "DUE_DATE" || policy.remindOnDueDate)
            && (!chargeStage.startsWith("OVERDUE") || policy.remindDailyWhenOverdue);
          if (shouldRemind) {
            const result = await this.deliverCharge(tenant.id, charge, chargeStage);
            if (result.sent) summary.sent += 1; else summary.failed += 1;
          }
          dueIso = nextDue;
          if (!stage && utcDate(dueIso) > utcDate(todayIso)) break;
        }
      }
      // Lembretes de cobranças já geradas e ainda não pagas.
      const open = await this.prisma.schoolTuitionCharge.findMany({
        where: { tenantId: tenant.id, status: "PENDING" },
        take: 1000,
      });
      for (const charge of open) {
        const dueIso = new Date(charge.dueDate).toISOString().slice(0, 10);
        const stage = reminderStageFor(dueIso, todayIso, daysBefore);
        if (!stage || charge.lastReminderStage === stage) continue;
        if (stage === "DUE_DATE" && !policy.remindOnDueDate) continue;
        if (stage.startsWith("OVERDUE") && !policy.remindDailyWhenOverdue) continue;
        const result = await this.deliverCharge(tenant.id, charge, stage);
        if (result.sent) summary.sent += 1; else summary.failed += 1;
      }
    }
    return summary;
  }

  /** Ação manual: gerar/enviar a cobrança do próximo vencimento agora. */
  async generateAndSend(tenantId: string, role: string, enrollmentId: string) {
    this.assertManager(role);
    await this.assertInfinitePayTenant(tenantId);
    const enrollment = await this.prisma.schoolEnrollment.findFirst({ where: { id: enrollmentId, tenantId } });
    if (!enrollment) throw new NotFoundException("Matrícula não encontrada nesta empresa.");
    if (enrollment.status !== "ACTIVE") throw new BadRequestException("Matrícula não está ativa.");
    if (!enrollment.tuitionAmountCents || enrollment.tuitionAmountCents < 100) {
      throw new BadRequestException("Informe a mensalidade da matrícula (mínimo R$ 1,00 para link InfinitePay).");
    }
    if (!enrollment.tuitionNextDueDate) throw new BadRequestException("Informe o próximo vencimento da matrícula.");
    const dueIso = enrollment.tuitionNextDueDate.toISOString().slice(0, 10);
    const { charge, created } = await this.ensureCharge(tenantId, enrollment, dueIso);
    if (charge.status === "PAID") {
      return { charge, created, sent: false, message: "Competência já paga; nenhum link enviado." };
    }
    const delivery = await this.deliverCharge(tenantId, charge, "MANUAL");
    const fresh = await this.prisma.schoolTuitionCharge.findFirst({ where: { id: charge.id, tenantId } });
    return {
      charge: fresh, created, sent: delivery.sent,
      message: delivery.sent
        ? "Link InfinitePay enviado pelo WhatsApp."
        : `Cobrança gerada, mas o envio falhou: ${delivery.error}`,
    };
  }

  /** Ajuste auditável do valor de UMA competência (ex.: mês de curso teológico). */
  async adjustChargeAmount(tenantId: string, role: string, userId: string, chargeId: string, input: { amountCents?: unknown; reason?: unknown }) {
    this.assertManager(role);
    await this.assertInfinitePayTenant(tenantId);
    const amountCents = Number(input.amountCents);
    if (!Number.isSafeInteger(amountCents) || amountCents < 100) throw new BadRequestException("Informe o novo valor da mensalidade (mínimo R$ 1,00).");
    const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 240) : "";
    if (!reason) throw new BadRequestException("Informe o motivo do ajuste da mensalidade.");
    const charge = await this.prisma.schoolTuitionCharge.findFirst({ where: { id: chargeId, tenantId } });
    if (!charge) throw new NotFoundException("Cobrança não encontrada nesta empresa.");
    if (charge.status !== "PENDING") throw new BadRequestException("Somente mensalidade em aberto pode ter o valor ajustado.");
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.schoolTuitionCharge.update({
        where: { id: charge.id },
        data: { amountCents, checkoutUrl: null, deliveryStatus: null, deliveryError: null, lastReminderStage: null },
      });
      await tx.auditLog.create({
        data: { tenantId, userId, action: "school_tuition.amount_adjusted", entityType: "school_tuition_charge", entityId: charge.id,
          details: { periodKey: charge.periodKey, oldAmountCents: charge.amountCents, newAmountCents: amountCents, reason, checkoutInvalidated: Boolean(charge.checkoutUrl) } },
      });
      return row;
    });
    return { charge: updated, message: "Valor ajustado somente nesta competência; link anterior invalidado e novo link será gerado no próximo envio." };
  }

  /** Lembrete manual de uma cobrança já gerada, sem criar outra competência. */
  async remindCharge(tenantId: string, role: string, chargeId: string) {
    this.assertManager(role);
    await this.assertInfinitePayTenant(tenantId);
    const charge = await this.prisma.schoolTuitionCharge.findFirst({ where: { id: chargeId, tenantId } });
    if (!charge) throw new NotFoundException("Cobrança não encontrada nesta empresa.");
    if (charge.status === "PAID") {
      return { charge, sent: false, message: "Mensalidade já paga; lembrete suspenso." };
    }
    if (charge.status !== "PENDING") throw new BadRequestException("Esta cobrança não está em aberto.");
    const delivery = await this.deliverCharge(tenantId, charge, "MANUAL");
    const fresh = await this.prisma.schoolTuitionCharge.findFirst({ where: { id: charge.id, tenantId } });
    return {
      charge: fresh,
      sent: delivery.sent,
      message: delivery.sent
        ? "Lembrete com link InfinitePay enviado pelo WhatsApp."
        : `Lembrete não enviado: ${delivery.error}`,
    };
  }

  /**
   * "Recebi em espécie": baixa manual com valor e data confirmados. Marca a
   * cobrança como paga para todos os fins (atraso, lembretes e relatórios).
   */
  async recordCashPayment(
    tenantId: string, role: string, userId: string,
    input: { chargeId?: unknown; enrollmentId?: unknown; amountCents?: unknown; paidAt?: unknown; notes?: unknown },
  ) {
    this.assertManager(role);
    await this.assertInfinitePayTenant(tenantId);
    const amountCents = Number(input.amountCents);
    if (!Number.isSafeInteger(amountCents) || amountCents < 1) {
      throw new BadRequestException("Confirme o valor recebido em espécie.");
    }
    const paidAtIso = isoDate(input.paidAt);
    if (!paidAtIso) throw new BadRequestException("Informe a data do recebimento em espécie.");
    const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 240) || null : null;

    let charge: any = null;
    if (typeof input.chargeId === "string" && input.chargeId) {
      charge = await this.prisma.schoolTuitionCharge.findFirst({ where: { id: input.chargeId, tenantId } });
      if (!charge) throw new NotFoundException("Cobrança não encontrada nesta empresa.");
    } else if (typeof input.enrollmentId === "string" && input.enrollmentId) {
      const enrollment = await this.prisma.schoolEnrollment.findFirst({
        where: { id: input.enrollmentId, tenantId },
      });
      if (!enrollment) throw new NotFoundException("Matrícula não encontrada nesta empresa.");
      if (!enrollment.tuitionAmountCents) throw new BadRequestException("Matrícula sem mensalidade informada.");
      const dueIso = enrollment.tuitionNextDueDate?.toISOString().slice(0, 10) ?? paidAtIso;
      charge = (await this.ensureCharge(tenantId, enrollment, dueIso)).charge;
    } else {
      throw new BadRequestException("Informe a cobrança ou a matrícula.");
    }
    if (charge.status === "PAID") throw new BadRequestException("Esta mensalidade já está paga.");
    if (charge.status === "CANCELLED") throw new BadRequestException("Esta cobrança foi cancelada.");

    const paidAt = new Date(`${paidAtIso}T12:00:00.000Z`);
    const updated = await this.prisma.$transaction(async (tx: any) => {
      const changed = await tx.schoolTuitionCharge.updateMany({
        where: { id: charge.id, tenantId, status: "PENDING" },
        data: {
          status: "PAID", paidAt, paidMethod: "CASH", paidAmountCents: amountCents,
          paidByUserId: userId, notes,
        },
      });
      if (!changed.count) throw new BadRequestException("Esta mensalidade já está paga.");
      const receipt = await tx.schoolPaymentReceipt.create({
        data: {
          tenantId, enrollmentId: charge.enrollmentId, chargeId: charge.id,
          amountCents, paidAt: utcDate(paidAtIso), periodKey: charge.periodKey,
          source: "CASH", notes, recordedById: userId,
        },
      });
      const enrollment = await tx.schoolEnrollment.findFirst({ where: { id: charge.enrollmentId, tenantId } });
      if (enrollment && utcDate(charge.dueDate.toISOString().slice(0, 10)) < utcDate(paidAtIso)
        && Number(enrollment.overdueInstallments) > 0) {
        await tx.schoolEnrollment.update({
          where: { id: enrollment.id },
          data: { overdueInstallments: Number(enrollment.overdueInstallments) - 1 },
        });
      }
      await tx.auditLog.create({
        data: {
          tenantId, userId, action: "school_tuition.cash_payment", entityType: "school_tuition_charge",
          entityId: charge.id,
          details: { amountCents, paidAt: paidAtIso, periodKey: charge.periodKey, receiptId: receipt.id },
        },
      });
      return tx.schoolTuitionCharge.findFirst({ where: { id: charge.id, tenantId } });
    });
    return { charge: updated, paid: true, method: "CASH", message: "Recebido em espécie e marcado como pago." };
  }

  /** Estorno auditável de baixa em espécie: reabre a cobrança, mantém o registro. */
  async reverseCashPayment(
    tenantId: string, role: string, userId: string, chargeId: string, reason?: unknown,
  ) {
    this.assertManager(role);
    await this.assertInfinitePayTenant(tenantId);
    const charge = await this.prisma.schoolTuitionCharge.findFirst({ where: { id: chargeId, tenantId } });
    if (!charge) throw new NotFoundException("Cobrança não encontrada nesta empresa.");
    if (charge.status !== "PAID" || charge.paidMethod !== "CASH") {
      throw new BadRequestException("Somente baixa em espécie pode ser estornada por aqui.");
    }
    const voidReason = typeof reason === "string" ? reason.trim().slice(0, 240) || null : null;
    return this.prisma.$transaction(async (tx: any) => {
      await tx.schoolPaymentReceipt.updateMany({
        where: { tenantId, chargeId: charge.id, source: "CASH", voidedAt: null },
        data: { voidedAt: new Date(), voidedById: userId, voidReason },
      });
      const reopened = await tx.schoolTuitionCharge.update({
        where: { id: charge.id },
        data: {
          status: "PENDING", paidAt: null, paidMethod: null, paidAmountCents: null,
          paidByUserId: null, lastReminderStage: null,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId, userId, action: "school_tuition.cash_payment_reversed",
          entityType: "school_tuition_charge", entityId: charge.id,
          details: { reason: voidReason, periodKey: charge.periodKey },
        },
      });
      return { charge: reopened, reversed: true };
    });
  }
}
