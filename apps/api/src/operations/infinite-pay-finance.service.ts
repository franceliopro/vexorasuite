import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { paymentProviderAliases } from "./payment-providers";

const CAVEAT = "Dados das cobranças e links gerados pela Véxora e reconciliados por payment_check ou baixa em espécie. Não representa saldo, vendas avulsas nem a conta InfinitePay.";
const PAID = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "PAID"]);
const EXCLUDED = new Set(["REFUNDED", "CANCELLED", "DELETED"]);

type Pagination = { offset: number; limit: number };
type DashboardRange = { from: Date; until: Date; months: number };

@Injectable()
export class InfinitePayFinanceService {
  constructor(private readonly prisma: PrismaService) {}

  private where(tenantId: string) {
    return { tenantId, provider: { in: paymentProviderAliases("INFINITEPAY") } };
  }

  private pagination(input: Partial<Pagination>): Pagination {
    const offset = Number.isSafeInteger(input.offset) && input.offset! >= 0 ? input.offset! : 0;
    const requested = Number.isSafeInteger(input.limit) && input.limit! > 0 ? input.limit! : 50;
    return { offset, limit: Math.min(requested, 100) };
  }

  async listCharges(tenantId: string, input: Partial<Pagination> = {}) {
    const { offset, limit } = this.pagination(input);
    const where = this.where(tenantId);
    const [items, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        select: {
          id: true,
          externalId: true,
          amount: true,
          status: true,
          invoiceUrl: true,
          environment: true,
          createdAt: true,
          contact: { select: { id: true, name: true, phone: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
      }),
      this.prisma.payment.count({ where }),
    ]);
    return {
      source: "LOCAL_RECORDS",
      provider: "INFINITEPAY",
      caveat: CAVEAT,
      total,
      offset,
      limit,
      items: items.map((payment) => ({
        id: payment.id,
        externalId: payment.externalId || null,
        orderNsu: payment.externalId || payment.id,
        amount: Number(payment.amount),
        currency: "BRL",
        status: payment.status,
        environment: payment.environment,
        invoiceUrl: payment.invoiceUrl || null,
        createdAt: payment.createdAt.toISOString(),
        contact: {
          id: payment.contact.id,
          name: payment.contact.name,
          phone: payment.contact.phone || null,
          email: payment.contact.email || null,
        },
      })),
    };
  }

  async listCustomers(tenantId: string, input: Partial<Pagination> = {}) {
    const { offset, limit } = this.pagination(input);
    const rows = await this.prisma.payment.findMany({
      where: this.where(tenantId),
      select: { contactId: true, amount: true, status: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 10000,
    });
    const grouped = new Map<string, { charges: number; outstandingCents: number; lastChargeAt: Date | null }>();
    for (const row of rows) {
      const current = grouped.get(row.contactId) || { charges: 0, outstandingCents: 0, lastChargeAt: null };
      current.charges += 1;
      if (!PAID.has(row.status.toUpperCase()) && !EXCLUDED.has(row.status.toUpperCase())) {
        current.outstandingCents += Math.round(Number(row.amount) * 100);
      }
      if (!current.lastChargeAt || row.createdAt > current.lastChargeAt) current.lastChargeAt = row.createdAt;
      grouped.set(row.contactId, current);
    }
    const ids = [...grouped.keys()].slice(offset, offset + limit);
    const contacts = await this.prisma.contact.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, name: true, phone: true, email: true, createdAt: true },
    });
    const byId = new Map(contacts.map((contact) => [contact.id, contact]));
    return {
      source: "LOCAL_RECORDS",
      provider: "INFINITEPAY",
      caveat: "Contatos da Véxora com links InfinitePay. A API da InfinitePay não expõe clientes da conta.",
      total: grouped.size,
      offset,
      limit,
      items: ids.map((id) => {
        const contact = byId.get(id);
        const summary = grouped.get(id)!;
        return {
          id,
          name: contact?.name || "Contato removido",
          phone: contact?.phone || null,
          email: contact?.email || null,
          createdAt: contact?.createdAt.toISOString() || null,
          charges: summary.charges,
          outstandingCents: summary.outstandingCents,
          lastChargeAt: summary.lastChargeAt?.toISOString() || null,
        };
      }),
    };
  }

  async listCatalog(tenantId: string, input: Partial<Pagination> = {}) {
    const { offset, limit } = this.pagination(input);
    const where = { tenantId, category: "INFINITEPAY", active: true };
    const [items, total] = await Promise.all([
      this.prisma.catalogItem.findMany({
        where,
        select: { id: true, kind: true, name: true, description: true, sku: true, priceCents: true, currency: true, unit: true, imageUrl: true, category: true },
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
      }),
      this.prisma.catalogItem.count({ where }),
    ]);
    return {
      source: "LOCAL_RECORDS",
      provider: "INFINITEPAY",
      caveat: "Catálogo local da Vexora. A InfinitePay recebe apenas descrição, preço e quantidade de cada item no link.",
      total,
      offset,
      limit,
      items,
    };
  }

  async dashboard(tenantId: string, range: DashboardRange) {
    const [rows, charges, enrollments, classes, courses, people] = await Promise.all([
      this.prisma.payment.findMany({
        where: { ...this.where(tenantId), createdAt: { gte: range.from, lte: range.until } },
        select: { id: true, amount: true, status: true, environment: true, createdAt: true, contactId: true },
        orderBy: { createdAt: "desc" },
        take: 10000,
      }),
      this.prisma.schoolTuitionCharge.findMany({
        where: { tenantId, provider: { in: paymentProviderAliases("INFINITEPAY") } },
        select: {
          id: true, enrollmentId: true, periodKey: true, amountCents: true, dueDate: true,
          status: true, checkoutUrl: true, paidAt: true, paidMethod: true,
          paidAmountCents: true, deliveryStatus: true, duplicatePaymentAt: true, createdAt: true,
        },
        orderBy: { dueDate: "desc" },
        take: 10000,
      }),
      this.prisma.schoolEnrollment.findMany({
        where: { tenantId },
        select: {
          id: true, classId: true, studentId: true, status: true,
          tuitionAmountCents: true, tuitionNextDueDate: true,
        },
        take: 10000,
      }),
      this.prisma.schoolClass.findMany({
        where: { tenantId },
        select: { id: true, courseId: true, name: true, modality: true },
        take: 10000,
      }),
      this.prisma.schoolCourse.findMany({
        where: { tenantId },
        select: { id: true, name: true },
        take: 10000,
      }),
      this.prisma.schoolPerson.findMany({
        where: { tenantId },
        select: { id: true, name: true },
        take: 10000,
      }),
    ]);
    const eligible = rows.filter((row) => !EXCLUDED.has(row.status.toUpperCase()));
    const totals = { billed: 0, paid: 0, open: 0, count: eligible.length, overdueCount: 0 };
    const buckets = Array.from({ length: range.months }, (_, index) => {
      const date = new Date(Date.UTC(range.from.getUTCFullYear(), range.from.getUTCMonth() + index, 1));
      return { month: date.toISOString().slice(0, 7), billed: 0, paid: 0, open: 0 };
    });
    for (const row of eligible) {
      const amount = Number(row.amount);
      const paid = PAID.has(row.status.toUpperCase());
      totals.billed += amount;
      if (paid) totals.paid += amount; else totals.open += amount;
      const bucket = buckets.find((candidate) => candidate.month === row.createdAt.toISOString().slice(0, 7));
      if (bucket) {
        bucket.billed += amount;
        if (paid) bucket.paid += amount; else bucket.open += amount;
      }
    }
    const outstanding = new Set(eligible.filter((row) => !PAID.has(row.status.toUpperCase())).map((row) => row.contactId));

    const enrollmentById = new Map(enrollments.map((row) => [row.id, row]));
    const classById = new Map(classes.map((row) => [row.id, row]));
    const courseById = new Map(courses.map((row) => [row.id, row]));
    const personById = new Map(people.map((row) => [row.id, row]));
    const reference = range.until;
    const today = new Date(Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth(), reference.getUTCDate()));
    const in30Days = new Date(today.getTime() + 30 * 86400000);
    const monthKey = (date: Date) => date.toISOString().slice(0, 7);
    const paidAmount = (charge: typeof charges[number]) => charge.paidAmountCents ?? charge.amountCents;
    const validCharges = charges.filter((charge) => charge.status !== "CANCELLED");
    const paidCharges = validCharges.filter((charge) => charge.status === "PAID");
    const pendingCharges = validCharges.filter((charge) => charge.status === "PENDING");
    const overdueCharges = pendingCharges.filter((charge) => charge.dueDate < today);
    const futureCharges = pendingCharges.filter((charge) => charge.dueDate >= today);
    const chargeKeys = new Set(validCharges.map((charge) => `${charge.enrollmentId}:${charge.periodKey}`));
    const forecastEnrollments = enrollments.filter((enrollment) =>
      enrollment.status === "ACTIVE"
      && enrollment.tuitionAmountCents
      && enrollment.tuitionNextDueDate
      && enrollment.tuitionNextDueDate >= today
      && enrollment.tuitionNextDueDate <= in30Days
      && !chargeKeys.has(`${enrollment.id}:${monthKey(enrollment.tuitionNextDueDate)}`));
    const dueEligible = validCharges.filter((charge) => charge.dueDate <= today);
    const duePaid = dueEligible.filter((charge) => charge.status === "PAID");
    const receivedInRange = paidCharges.filter((charge) =>
      charge.paidAt && charge.paidAt >= range.from && charge.paidAt <= range.until);

    const groupReceived = (keyOf: (charge: typeof charges[number]) => string) => {
      const grouped = new Map<string, { label: string; amountCents: number; count: number }>();
      for (const charge of receivedInRange) {
        const label = keyOf(charge) || "Não informado";
        const current = grouped.get(label) || { label, amountCents: 0, count: 0 };
        current.amountCents += paidAmount(charge);
        current.count += 1;
        grouped.set(label, current);
      }
      return [...grouped.values()].sort((a, b) => b.amountCents - a.amountCents);
    };
    const contextOf = (enrollmentId: string) => {
      const enrollment = enrollmentById.get(enrollmentId);
      const classRow = enrollment ? classById.get(enrollment.classId) : undefined;
      const course = classRow ? courseById.get(classRow.courseId) : undefined;
      return {
        enrollment,
        studentName: enrollment ? personById.get(enrollment.studentId)?.name || "Aluno" : "Aluno",
        courseName: course?.name || "Curso não informado",
        cohortName: classRow?.name || "Turma não informada",
        modality: classRow?.modality || "Não informada",
      };
    };
    const methodLabel = (method?: string | null) => {
      const normalized = String(method || "").toUpperCase();
      if (normalized === "CASH") return "Espécie";
      if (normalized.includes("PIX")) return "Pix";
      if (normalized.includes("DEBIT")) return "Débito";
      if (normalized.includes("CREDIT") || normalized.includes("CARD")) return "Cartão";
      return "Método não informado";
    };
    const schoolSeries = buckets.map((bucket) => ({
      month: bucket.month,
      billedCents: validCharges
        .filter((charge) => monthKey(charge.dueDate) === bucket.month)
        .reduce((sum, charge) => sum + charge.amountCents, 0),
      paidCents: paidCharges
        .filter((charge) => charge.paidAt && monthKey(charge.paidAt) === bucket.month)
        .reduce((sum, charge) => sum + paidAmount(charge), 0),
      openCents: pendingCharges
        .filter((charge) => monthKey(charge.dueDate) === bucket.month)
        .reduce((sum, charge) => sum + charge.amountCents, 0),
      overdueCents: overdueCharges
        .filter((charge) => monthKey(charge.dueDate) === bucket.month)
        .reduce((sum, charge) => sum + charge.amountCents, 0),
    }));
    const chargeItem = (charge: typeof charges[number]) => {
      const context = contextOf(charge.enrollmentId);
      return {
        chargeId: charge.id,
        enrollmentId: charge.enrollmentId,
        studentName: context.studentName,
        courseName: context.courseName,
        cohortName: context.cohortName,
        modality: context.modality,
        amountCents: charge.amountCents,
        dueDate: charge.dueDate.toISOString().slice(0, 10),
        periodKey: charge.periodKey,
        status: charge.status,
        checkoutUrl: charge.checkoutUrl,
        deliveryStatus: charge.deliveryStatus,
        daysOverdue: Math.max(0, Math.floor((today.getTime() - charge.dueDate.getTime()) / 86400000)),
      };
    };
    const upcoming = [
      ...futureCharges.map(chargeItem),
      ...forecastEnrollments.map((enrollment) => {
        const context = contextOf(enrollment.id);
        return {
          chargeId: null,
          enrollmentId: enrollment.id,
          studentName: context.studentName,
          courseName: context.courseName,
          cohortName: context.cohortName,
          modality: context.modality,
          amountCents: enrollment.tuitionAmountCents || 0,
          dueDate: enrollment.tuitionNextDueDate!.toISOString().slice(0, 10),
          periodKey: monthKey(enrollment.tuitionNextDueDate!),
          status: "NOT_GENERATED",
          checkoutUrl: null,
          deliveryStatus: null,
          daysOverdue: 0,
        };
      }),
    ].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 20);

    const school = {
      source: "VEXORA_TUITION_CHARGES",
      caveat: "Mensalidades geradas pela Véxora: pagamento por link confirmado em payment_check ou baixa em espécie registrada pela equipe.",
      summary: {
        receivedThisMonthCents: paidCharges
          .filter((charge) => charge.paidAt && monthKey(charge.paidAt) === monthKey(reference))
          .reduce((sum, charge) => sum + paidAmount(charge), 0),
        receivableCents: futureCharges.reduce((sum, charge) => sum + charge.amountCents, 0),
        overdueCents: overdueCharges.reduce((sum, charge) => sum + charge.amountCents, 0),
        forecast30Cents: futureCharges
          .filter((charge) => charge.dueDate <= in30Days)
          .reduce((sum, charge) => sum + charge.amountCents, 0)
          + forecastEnrollments.reduce((sum, enrollment) => sum + (enrollment.tuitionAmountCents || 0), 0),
        billedCents: validCharges
          .filter((charge) => charge.dueDate >= range.from && charge.dueDate <= range.until)
          .reduce((sum, charge) => sum + charge.amountCents, 0),
        paidCents: receivedInRange.reduce((sum, charge) => sum + paidAmount(charge), 0),
        openCents: pendingCharges
          .filter((charge) => charge.dueDate >= range.from && charge.dueDate <= range.until)
          .reduce((sum, charge) => sum + charge.amountCents, 0),
        overdueCount: overdueCharges.length,
        overdueStudentCount: new Set(overdueCharges.map((charge) => contextOf(charge.enrollmentId).enrollment?.studentId || charge.enrollmentId)).size,
        conversionRate: dueEligible.length
          ? Math.round((duePaid.length / dueEligible.length) * 1000) / 10
          : null,
        amountConversionRate: dueEligible.length
          ? Math.round((duePaid.reduce((sum, charge) => sum + paidAmount(charge), 0)
            / dueEligible.reduce((sum, charge) => sum + charge.amountCents, 0)) * 1000) / 10
          : null,
      },
      links: {
        generated: validCharges.filter((charge) => charge.checkoutUrl).length,
        paid: paidCharges.filter((charge) => charge.checkoutUrl && charge.paidMethod !== "CASH").length,
        pending: pendingCharges.filter((charge) => charge.checkoutUrl).length,
        sent: validCharges.filter((charge) => charge.deliveryStatus === "SENT").length,
        failed: validCharges.filter((charge) => charge.deliveryStatus === "FAILED").length,
        notGenerated: pendingCharges.filter((charge) => !charge.checkoutUrl).length,
        duplicatePayments: validCharges.filter((charge) => charge.duplicatePaymentAt).length,
      },
      monthly: schoolSeries,
      series: schoolSeries,
      byCourse: groupReceived((charge) => contextOf(charge.enrollmentId).courseName),
      byCohort: groupReceived((charge) => contextOf(charge.enrollmentId).cohortName),
      byModality: groupReceived((charge) => contextOf(charge.enrollmentId).modality),
      byMethod: groupReceived((charge) => methodLabel(charge.paidMethod)),
      overdueStudents: overdueCharges
        .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
        .slice(0, 20)
        .map(chargeItem),
      upcoming,
    };

    return {
      source: "LOCAL_RECORDS",
      provider: "INFINITEPAY",
      partial: rows.length === 10000 || charges.length === 10000 || enrollments.length === 10000,
      caveat: CAVEAT,
      environment: [...new Set(rows.map((row) => row.environment))],
      months: range.months,
      from: range.from.toISOString().slice(0, 10),
      to: range.until.toISOString().slice(0, 10),
      totals,
      series: buckets,
      outstandingContacts: outstanding.size,
      collectionRate: totals.billed > 0 ? Math.round((totals.paid / totals.billed) * 1000) / 10 : null,
      school,
    };
  }

}
