import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { buildPdf } from "../../operations/document-helpers";
import { WahaService } from "../../operations/waha.service";
import { isManager } from "../school/school-rules";
import { segmentIdFromIntegrations } from "../../operations/business-templates";
import {
  TEMPLATE_KINDS,
  WEEKDAYS,
  cpf,
  enrollmentValues,
  hhmm,
  inList,
  integer,
  isoDate,
  optionalInList,
  optionalInteger,
  optionalText,
  phone,
  renderVariables,
  stripHtml,
  text,
  variablesOf,
} from "./enrollment-rules";
import {
  MUSIC_SCHOOL_CONTRACT_TEMPLATE,
  MUSIC_SCHOOL_STUDENT_FORM_TEMPLATE,
} from "./fermata-default-templates";
import {
  availabilityOf,
  minutesOf,
  slotsOverlap,
  slotLabel,
  type ScheduleAvailability,
  type ScheduleOccupancyInput,
} from "./schedule-rules";
import {
  SIGNER_ROLES,
  SIGNER_TOKEN_RE,
  buildSignedPdf,
  hashSignerToken,
  newSignerToken,
  normalizeSignatureFields,
  parseSignatureImage,
  signatureStatus,
  type SignerRole,
} from "./signature";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN_RE = /^[a-f0-9]{48}$/;
const attempts = new Map<string, number[]>();
const CONTRACT_PERIODS = ["MONTHLY", "QUARTERLY", "SEMESTER", "YEARLY"] as const;
const PERIOD_LABEL: Record<string, string> = { MANHA: "Manhã", TARDE: "Tarde", NOITE: "Noite" };
const CONTRACT_LABEL: Record<string, string> = {
  MONTHLY: "1 mês", QUARTERLY: "3 meses", SEMESTER: "6 meses", YEARLY: "12 meses",
};
const DEFAULT_ENROLLMENT_WELCOME_MESSAGE = "Olá! Que bom ter você conosco. Preencha seus dados para iniciar sua matrícula. Após o envio, você receberá o contrato para assinatura. Se tiver dúvidas, fale conosco por este canal.";

/**
 * Matrícula externa da escola de música. Toda leitura/escrita começa pelo tenant
 * dono do link; o visitante nunca informa tenant, empresa ou credencial.
 */
@Injectable()
export class SchoolEnrollmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly waha: WahaService,
  ) {}

  private assertManager(role: string) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela escola podem configurar matrículas.");
  }

  private uuid(value: unknown, label: string): string | null {
    if (value === undefined || value === null || value === "") return null;
    const raw = typeof value === "string" ? value.trim() : "";
    if (!UUID_RE.test(raw)) throw new NotFoundException(`${label} inválido nesta empresa.`);
    return raw;
  }

  private publicBase(): string {
    return (process.env.WEB_PUBLIC_URL || process.env.PUBLIC_APP_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "https://app.vexorasuite.com.br").trim().replace(/\/$/, "");
  }

  private async tenantCourse(tenantId: string, courseId: string | null) {
    if (!courseId) return null;
    const course = await this.prisma.schoolCourse.findFirst({ where: { id: courseId, tenantId } });
    if (!course) throw new NotFoundException("Curso não encontrado nesta empresa.");
    return course;
  }

  /** Turno derivado do horário informado no formulário da matrícula. */
  private periodOf(startTime: string | null): "MANHA" | "TARDE" | "NOITE" | null {
    if (!startTime || !/^\d{2}:\d{2}$/.test(startTime)) return null;
    const hour = Number(startTime.slice(0, 2));
    if (hour < 12) return "MANHA";
    if (hour < 18) return "TARDE";
    return "NOITE";
  }

  private async findOrCreatePerson(
    tx: any,
    tenantId: string,
    kind: "STUDENT" | "TEACHER" | "RESPONSIBLE",
    name: string,
    email: string | null,
    phone: string | null,
    cpf: string | null,
    addressLine: string | null,
    source: string,
    submissionId: string | null,
    createdById: string,
  ) {
    // CPF identifica a mesma pessoa em papéis diferentes: alguém pode ser aluno
    // e responsável por outro aluno. E-mail/telefone só reaproveitam dentro do mesmo papel.
    const filters: Array<Record<string, unknown>> = [];
    if (cpf) filters.push(kind === "TEACHER" ? { cpf, kind } : { cpf });
    const sameKind: Record<string, string> = { kind };
    if (email) sameKind.email = email;
    if (phone) sameKind.phone = phone;
    if (email || phone) filters.push(sameKind);
    const existing = filters.length
      ? await tx.schoolPerson.findFirst({ where: { tenantId, OR: filters } })
      : null;
    if (existing) {
      const metadata = existing.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata)
        ? existing.metadata as Record<string, unknown>
        : {};
      const roles = Array.isArray(metadata.roles) ? metadata.roles.filter((value): value is string => typeof value === "string") : [existing.kind];
      if (!roles.includes(kind)) roles.push(kind);
      const updated = await tx.schoolPerson.update({
        where: { id: existing.id },
        data: { metadata: { ...metadata, roles } },
      });
      return updated;
    }
    return tx.schoolPerson.create({
      data: {
        tenantId, kind, name, email, phone, cpf, addressLine,
        metadata: { source, submissionId, roles: [kind] }, createdById,
      },
    });
  }

  /** Após a assinatura confirmada, os dados do PDF viram cadastro individual do aluno.
   * Nenhum cliente é enviado ao Asaas: o vínculo fica PENDING até confirmação do provedor.
   */
  private async materializeSignedRecords(
    tx: any,
    submission: any,
    tenantId: string,
    createdById: string,
  ) {
    const link = submission.link;
    const course = submission.courseId
      ? await tx.schoolCourse.findFirst({ where: { id: submission.courseId, tenantId } })
      : null;
    if (!course) return { reason: "course_missing" as const };

    const payload = submission.payload && typeof submission.payload === "object" && !Array.isArray(submission.payload)
      ? submission.payload as Record<string, unknown>
      : {};
    const read = (key: string, fallback: unknown) => payload[key] === undefined || payload[key] === "" ? fallback : payload[key];
    const numberOr = (value: unknown, min: number, max: number, fallback: number) => {
      try { return integer(value, min, max, "Configuração da aula"); } catch { return fallback; }
    };
    const weekdayValue = numberOr(read("weekday", link.weekday ?? submission.weekday ?? 1), 1, 7, 1);
    const startTime = typeof read("startTime", link.startTime ?? submission.startTime ?? "19:00") === "string"
      ? String(read("startTime", link.startTime ?? submission.startTime ?? "19:00")).slice(0, 5)
      : "19:00";
    const durationMinutes = numberOr(read("durationMinutes", link.durationMinutes ?? 50), 30, 240, 50);
    const period = typeof read("period", link.period ?? this.periodOf(startTime)) === "string"
      ? String(read("period", link.period ?? this.periodOf(startTime)))
      : this.periodOf(startTime);
    const contractPeriod = CONTRACT_PERIODS.includes(read("contractPeriod", link.contractPeriod) as typeof CONTRACT_PERIODS[number])
      ? String(read("contractPeriod", link.contractPeriod))
      : null;
    const contractedSessions = numberOr(read("contractedSessions", link.contractedSessions), 1, 1000, 0) || null;

    const student = await this.findOrCreatePerson(
      tx, tenantId, "STUDENT", submission.studentName,
      submission.studentEmail, submission.studentPhone, submission.studentCpf, submission.addressLine,
      "CONTRACT_SIGNED", submission.id, createdById,
    );
    const guardian = submission.guardianName
      ? await this.findOrCreatePerson(
          tx, tenantId, "RESPONSIBLE", submission.guardianName,
          submission.guardianEmail, submission.guardianPhone, null, submission.addressLine,
          "CONTRACT_SIGNED", submission.id, createdById,
        )
      : null;
    const requestedBillingMode = payload.billingMode;
    const billingMode = requestedBillingMode === "GUARDIAN" && guardian ? "GUARDIAN" : "STUDENT";

    let teacher: any = null;
    if (link.teacherId) {
      teacher = await tx.schoolPerson.findFirst({
        where: { id: link.teacherId, tenantId, active: true },
      });
    }
    teacher ??= await this.findOrCreatePerson(
      tx, tenantId, "TEACHER", link.ownerName,
      link.ownerEmail, link.ownerPhone, null, null,
      "PUBLIC_ENROLLMENT_LINK", null, createdById,
    );

    // Plano individual: uma linha interna por aluno/curso/professor. Nunca é chamado de turma na interface.
    const name = `${student.name} · ${course.name}`.slice(0, 120);
    const existingClass = await tx.schoolClass.findFirst({
      where: { tenantId, courseId: course.id, teacherId: teacher.id, name },
    });
    const schoolClass = existingClass
      ? await tx.schoolClass.update({
          where: { id: existingClass.id },
          data: { weekday: weekdayValue, startTime, durationMinutes, period },
        })
      : await tx.schoolClass.create({
          data: {
            tenantId, courseId: course.id, teacherId: teacher.id, name,
            weekday: weekdayValue, startTime, durationMinutes, period, active: true, createdById,
          },
        });

    await tx.schoolGuardian.create({
      data: {
        tenantId,
        studentId: student.id,
        personId: guardian?.id ?? null,
        name: guardian?.name ?? submission.guardianName ?? submission.studentName,
        relationship: submission.guardianRelationship,
        phone: guardian?.phone ?? submission.guardianPhone ?? null,
        email: guardian?.email ?? submission.guardianEmail ?? null,
        isBillingClient: billingMode === "GUARDIAN",
        createdById,
      },
    });

    let enrollmentId: string | null = null;
    if (contractedSessions !== null && contractPeriod) {
      const existingEnrollment = await tx.schoolEnrollment.findFirst({
        where: { tenantId, classId: schoolClass.id, studentId: student.id },
      });
      if (existingEnrollment) enrollmentId = existingEnrollment.id;
      else {
        const enrollment = await tx.schoolEnrollment.create({
          data: {
            tenantId, classId: schoolClass.id, studentId: student.id,
            contractedSessions, purchasedSessions: 0, status: "ACTIVE",
            tuitionStatus: "SCHEDULED", contractTotalCents: 0,
            contractPeriod, billingMode,
            billingPersonId: billingMode === "GUARDIAN" && guardian ? guardian.id : student.id,
            asaasCustomerId: null, asaasSyncStatus: "PENDING", createdById,
          },
        });
        enrollmentId = enrollment.id;
      }
    }

    if (enrollmentId) {
      await tx.schoolScheduleReservation.updateMany({
        where: { submissionId: submission.id, status: "ACTIVE" },
        data: { enrollmentId },
      });
    }

    return {
      studentId: student.id,
      guardianPersonId: guardian?.id ?? null,
      teacherPersonId: teacher.id,
      classId: schoolClass.id,
      enrollmentId,
      period,
      contractPeriod,
      contractedSessions,
      billingMode,
      asaasSyncStatus: "PENDING" as const,
    };
  }

  /**
   * Dados da contratada para os modelos: vêm do cadastro da própria empresa
   * (integrations.organization), qualquer que seja o nome dela. Nenhum dado
   * de um cliente específico é constante no código — a migração
   * 20261209130000 moveu os defaults históricos para o tenant dono deles.
   */
  private companyDefaults(tenantName: string, integrations: unknown): {
    companyCnpj: string;
    companyPhone: string;
    companyAddress: string;
    teacherName: string;
    teacherCpf: string;
    teacherFormation: string;
  } {
    const root = integrations && typeof integrations === "object" && !Array.isArray(integrations)
      ? integrations as Record<string, any>
      : {};
    const org = root.organization && typeof root.organization === "object" && !Array.isArray(root.organization)
      ? root.organization as Record<string, unknown>
      : {};
    const text = (value: unknown) => typeof value === "string" ? value.trim().slice(0, 240) : "";
    const address = text(org.address) || [text(org.street), text(org.number), text(org.district), text(org.city), text(org.state), text(org.zipCode)]
      .filter(Boolean).join(", ");
    return {
      companyCnpj: text(org.cnpj),
      companyPhone: text(org.phone),
      companyAddress: address,
      teacherName: text(org.teacherName) || tenantName,
      teacherCpf: text(org.teacherCpf),
      teacherFormation: text(org.teacherFormation),
    };
  }

  private parseAvailableSlots(value: unknown): Array<{ weekday: number; startTime: string; durationMinutes: number }> {
    if (!Array.isArray(value)) return [];
    const slots: Array<{ weekday: number; startTime: string; durationMinutes: number }> = [];
    for (const item of value) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const row = item as Record<string, unknown>;
      const weekday = typeof row.weekday === "number" ? row.weekday : Number(row.weekday);
      const startTime = typeof row.startTime === "string" ? row.startTime.trim() : "";
      const durationMinutes = typeof row.durationMinutes === "number" ? row.durationMinutes : Number(row.durationMinutes);
      if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) continue;
      if (minutesOf(startTime) === null) continue;
      if (!Number.isInteger(durationMinutes) || durationMinutes < 30 || durationMinutes > 240) continue;
      slots.push({ weekday, startTime: startTime.slice(0, 5), durationMinutes });
    }
    return slots;
  }

  /**
   * Agenda: a grade do professor é a fonte da verdade. O link só pode restringir
   * a grade a um subconjunto; sem grade cadastrada, usa os horários do próprio link.
   */
  private async scheduleOccupancy(tenantId: string, teacherId: string | null, client: any = this.prisma): Promise<ScheduleOccupancyInput[]> {
    if (!teacherId) return [];
    const rows = await client.schoolScheduleReservation.findMany({
      where: { tenantId, teacherId, status: "ACTIVE" },
      select: { weekday: true, startTime: true, durationMinutes: true },
    });
    return rows.map((row: any) => ({
      weekday: Number(row.weekday),
      startTime: String(row.startTime).slice(0, 5),
      durationMinutes: Number(row.durationMinutes),
    }));
  }

  private async teacherScheduleSlots(tenantId: string, teacherId: string | null, courseId: string | null, client: any = this.prisma) {
    if (!teacherId) return [];
    return client.schoolScheduleSlot.findMany({
      where: {
        tenantId,
        teacherId,
        active: true,
        ...(courseId ? { OR: [{ courseId: null }, { courseId }] } : {}),
      },
      orderBy: [{ weekday: "asc" }, { startTime: "asc" }],
    });
  }

  /** Disponibilidade real exibida ao cliente, já descontando reservas ativas. */
  private async availabilityFor(link: {
    tenantId: string;
    teacherId: string | null;
    courseId: string | null;
    availableSlots: unknown;
  }): Promise<ScheduleAvailability[]> {
    const [grid, occupancy] = await Promise.all([
      this.teacherScheduleSlots(link.tenantId, link.teacherId, link.courseId),
      this.scheduleOccupancy(link.tenantId, link.teacherId),
    ]);
    const legacy = this.parseAvailableSlots(link.availableSlots);
    if (grid.length === 0) return availabilityOf(legacy, occupancy);
    const restricted = legacy.length > 0
      ? grid.filter((slot: any) => legacy.some((entry) => entry.weekday === slot.weekday && entry.startTime === slot.startTime))
      : grid;
    return availabilityOf(restricted, occupancy);
  }

  /**
   * Reserva o horário dentro da transação da matrícula. O índice único parcial
   * do banco é a garantia final contra duas pessoas escolherem o mesmo horário.
   */
  private async reserveSlot(
    tx: any,
    input: {
      tenantId: string;
      teacherId: string | null;
      courseId: string | null;
      weekday: number | null;
      startTime: string | null;
      durationMinutes: number | null;
      studentName: string;
      studentCpf: string | null;
      submissionId: string;
      createdById: string;
    },
  ) {
    if (!input.teacherId || !input.weekday || !input.startTime) return null;
    const startMinute = minutesOf(input.startTime);
    if (startMinute === null) return null;
    const duration = Number(input.durationMinutes) > 0 ? Number(input.durationMinutes) : 50;
    const endMinute = startMinute + duration;

    const overlapping = await tx.schoolScheduleReservation.findFirst({
      where: {
        tenantId: input.tenantId,
        teacherId: input.teacherId,
        weekday: input.weekday,
        status: "ACTIVE",
        startMinute: { lt: endMinute },
        endMinute: { gt: startMinute },
      },
    });
    if (overlapping) {
      const owner = overlapping.submissionId
        ? await tx.schoolEnrollmentSubmission.findUnique({ where: { id: overlapping.submissionId }, select: { studentCpf: true } })
        : null;
      // Reenvio da mesma pessoa (ex.: contrato falhou antes): libera a reserva antiga.
      if (!input.studentCpf || owner?.studentCpf !== input.studentCpf) {
        throw new BadRequestException("Esse horário acabou de ser ocupado por outra matrícula. Escolha outro horário disponível.");
      }
      await tx.schoolScheduleReservation.update({
        where: { id: overlapping.id },
        data: { status: "RELEASED" },
      });
    }

    const slot = await tx.schoolScheduleSlot.findFirst({
      where: {
        tenantId: input.tenantId,
        teacherId: input.teacherId,
        weekday: input.weekday,
        startTime: input.startTime,
        active: true,
      },
    });
    return tx.schoolScheduleReservation.create({
      data: {
        tenantId: input.tenantId,
        slotId: slot?.id ?? null,
        submissionId: input.submissionId,
        teacherId: input.teacherId,
        courseId: input.courseId,
        weekday: input.weekday,
        startTime: input.startTime,
        durationMinutes: duration,
        startMinute,
        endMinute,
        studentName: input.studentName.slice(0, 120),
        status: "ACTIVE",
        createdById: input.createdById,
      },
    });
  }

  private async releaseReservationsFor(submissionId: string, client: any = this.prisma) {
    await client.schoolScheduleReservation.updateMany({
      where: { submissionId, status: "ACTIVE" },
      data: { status: "RELEASED" },
    });
  }

  private brandOf(integrations: unknown) {
    const root = integrations && typeof integrations === "object" && !Array.isArray(integrations)
      ? integrations as Record<string, any>
      : {};
    const brand = root.brand && typeof root.brand === "object" && !Array.isArray(root.brand) ? root.brand : {};
    return {
      primaryColor: typeof brand.primaryColor === "string" && /^#[0-9a-f]{6}$/i.test(brand.primaryColor) ? brand.primaryColor : "#4F46E5",
      schoolName: typeof brand.companyName === "string" ? brand.companyName.slice(0, 120) : "",
      logoUrl: typeof brand.logoLight === "string" && /^https:\/\//.test(brand.logoLight) ? brand.logoLight : "",
    };
  }

  private rateLimited(token: string, ip: string) {
    const key = `${token}:${ip}`;
    const now = Date.now();
    const recent = (attempts.get(key) || []).filter((value) => now - value < 10 * 60_000);
    if (recent.length >= 5) {
      attempts.set(key, recent);
      return true;
    }
    recent.push(now);
    attempts.set(key, recent);
    return false;
  }

  private async findActiveLink(token: string) {
    if (!TOKEN_RE.test(token)) throw new NotFoundException("Link de matrícula inválido.");
    const link = await this.prisma.schoolEnrollmentLink.findUnique({ where: { token } });
    if (!link || link.status !== "ACTIVE" || (link.expiresAt && link.expiresAt.getTime() < Date.now())) {
      throw new NotFoundException("Link de matrícula indisponível.");
    }
    return link;
  }

  private pdfHeader(tenantName: string, signed = true) {
    return {
      title: tenantName,
      subtitle: "Matrícula · Contrato e Ficha",
      line: signed
        ? "Documento gerado após confirmação de assinatura"
        : "Minuta gerada antes da assinatura — não substitui o contrato assinado",
    };
  }

  /** Valores dos modelos a partir da submissão. Fonte única do PDF de contrato e ficha. */
  private submissionValues(
    submission: any,
    tenant: { name: string; integrations: unknown },
    course: any,
  ) {
    const schedule = submission.payload && typeof submission.payload === "object" && !Array.isArray(submission.payload)
      ? submission.payload as Record<string, unknown>
      : {};
    const period = typeof schedule.period === "string"
      ? schedule.period
      : submission.link.period ?? this.periodOf(submission.startTime ?? submission.link.startTime);
    const contractPeriod = typeof schedule.contractPeriod === "string" ? schedule.contractPeriod : submission.link.contractPeriod;
    const defaults = this.companyDefaults(tenant.name, tenant.integrations);
    return enrollmentValues({
      tenantName: tenant.name,
      ownerName: submission.link.ownerName,
      studentName: submission.studentName,
      studentCpf: submission.studentCpf,
      studentEmail: submission.studentEmail,
      studentPhone: submission.studentPhone,
      guardianName: submission.guardianName,
      guardianPhone: submission.guardianPhone,
      guardianEmail: submission.guardianEmail,
      addressLine: submission.addressLine,
      birthDate: typeof schedule.birthDate === "string" ? schedule.birthDate : null,
      ageGroup: typeof schedule.ageGroup === "string" ? schedule.ageGroup : null,
      cep: typeof schedule.cep === "string" ? schedule.cep : null,
      city: typeof schedule.city === "string" ? schedule.city : null,
      addressNumber: typeof schedule.addressNumber === "string" ? schedule.addressNumber : null,
      attendanceLocation: typeof schedule.attendanceLocation === "string" ? schedule.attendanceLocation : null,
      guardianCpf: typeof schedule.guardianCpf === "string" ? schedule.guardianCpf : null,
      courseName: course?.name ?? null,
      courseLevel: submission.level ?? course?.level ?? null,
      teacherName: defaults.teacherName || submission.link.ownerName,
      teacherCpf: defaults.teacherCpf,
      teacherFormation: defaults.teacherFormation,
      instrument: submission.instrument,
      startDate: submission.startDate?.toISOString().slice(0, 10) ?? null,
      weekdayLabel: submission.weekday === null ? null : WEEKDAYS[submission.weekday - 1] ?? null,
      startTime: submission.startTime ?? submission.link.startTime ?? null,
      periodLabel: period ? PERIOD_LABEL[period] ?? null : null,
      contractPeriodLabel: contractPeriod ? CONTRACT_LABEL[contractPeriod] ?? null : null,
      tuitionAmountCents: submission.tuitionAmountCents ?? course?.tuitionAmountCents ?? null,
      paymentMethod: submission.paymentMethod,
      observations: submission.observations,
      signerName: typeof schedule.signerName === "string" ? schedule.signerName : submission.studentName,
      signerCpf: typeof schedule.signerCpf === "string" ? schedule.signerCpf : submission.studentCpf,
      companyCnpj: defaults.companyCnpj,
      companyPhone: defaults.companyPhone,
      companyAddress: defaults.companyAddress,
    });
  }

  async overview(tenantId: string, userId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, integrations: true } });
    if (tenant) await this.ensureMusicSchoolTemplates(tenantId, tenant.integrations, userId);
    const [courses, teachers, templates, links, submissions, scheduleSlots, reservations, enrollments] = await Promise.all([
      this.prisma.schoolCourse.findMany({ where: { tenantId, active: true }, orderBy: { name: "asc" }, take: 200 }),
      this.prisma.schoolPerson.findMany({
        where: { tenantId, kind: "TEACHER", active: true }, orderBy: { name: "asc" }, take: 200,
        select: { id: true, name: true, phone: true, email: true },
      }),
      this.prisma.schoolEnrollmentTemplate.findMany({ where: { tenantId }, orderBy: [{ kind: "asc" }, { name: "asc" }], take: 100 }),
      this.prisma.schoolEnrollmentLink.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 50 }),
      this.prisma.schoolEnrollmentSubmission.findMany({
        where: { tenantId },
        orderBy: { createdAt: "desc" },
        take: 30,
        include: {
          documents: { select: { id: true, kind: true, name: true, generatedAt: true } },
          deliveries: { select: { id: true, recipientRole: true, status: true, error: true, sentAt: true } },
          envelopes: { select: { envelopeId: true, status: true, signingUrl: true } },
          signatureRequests: {
            orderBy: { createdAt: "desc" }, take: 1,
            select: {
              id: true, status: true, title: true, body: true, fields: true, documentHash: true, finalHash: true,
              expiresAt: true, completedAt: true,
              signers: { select: { role: true, name: true, status: true, method: true, signedAt: true } },
            },
          },
        },
      }),
      this.prisma.schoolScheduleSlot.findMany({ where: { tenantId }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }], take: 500 }),
      this.prisma.schoolScheduleReservation.findMany({ where: { tenantId, status: "ACTIVE" }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }], take: 500 }),
      this.prisma.schoolEnrollment.findMany({
        where: { tenantId },
        select: { id: true, status: true, asaasSubscriptionId: true, asaasSyncStatus: true },
        take: 5000,
      }),
    ]);
    let whatsappConfigured = false;
    try {
      this.waha.assertConfigured();
      whatsappConfigured = Boolean(await this.prisma.channelConnection.findFirst({
        where: { tenantId, isActive: true, status: "CONNECTED" },
        select: { id: true },
      }));
    } catch { whatsappConfigured = false; }
    const teacherName = new Map(teachers.map((item) => [item.id, item.name]));
    const occupancy = reservations.map((item) => ({
      teacherId: item.teacherId,
      weekday: item.weekday,
      startTime: item.startTime,
      durationMinutes: item.durationMinutes,
    }));
    const availabilityForLink = (link: (typeof links)[number]) => {
      const grid = scheduleSlots.filter((slot) => slot.teacherId === link.teacherId && slot.active
        && (!slot.courseId || slot.courseId === link.courseId));
      const legacy = this.parseAvailableSlots(link.availableSlots);
      const base = grid.length === 0
        ? legacy
        : legacy.length > 0
          ? grid.filter((slot) => legacy.some((entry) => entry.weekday === slot.weekday && entry.startTime === slot.startTime))
          : grid;
      return availabilityOf(base, occupancy.filter((entry) => entry.teacherId === link.teacherId));
    };
    return {
      courses: courses.map((course) => ({
        id: course.id,
        name: course.name,
        kind: course.kind,
        parentId: course.parentId,
        imageUrl: course.imageUrl,
        summary: course.summary,
        level: course.level,
        durationLabel: course.durationLabel,
        tuitionAmountCents: course.tuitionAmountCents,
      })),
      teachers: teachers.map((item) => ({ id: item.id, name: item.name, phone: item.phone, email: item.email })),
      templates: templates.map((item) => ({
        id: item.id,
        kind: item.kind,
        name: item.name,
        bodyHtml: item.bodyHtml,
        source: item.source,
        driveFileId: item.driveFileId,
        variables: item.variables,
        configuredAt: item.configuredAt,
      })),
      links: links.map((item) => {
        const availability = availabilityForLink(item);
        return {
          id: item.id,
          token: item.token,
          url: `${this.publicBase()}/m/${item.token}`,
          status: item.status,
          ownerName: item.ownerName,
          courseId: item.courseId,
          teacherId: item.teacherId,
          weekday: item.weekday,
          startTime: item.startTime,
          durationMinutes: item.durationMinutes,
          period: item.period,
          contractPeriod: item.contractPeriod,
          contractedSessions: item.contractedSessions,
          availableSlots: availability,
          availableCount: availability.filter((slot) => slot.available).length,
          totalSlots: availability.length,
          expiresAt: item.expiresAt,
          createdAt: item.createdAt,
        };
      }),
      schedule: {
        slots: scheduleSlots.map((slot) => {
          const occupiedBy = reservations
            .filter((reservation) => reservation.teacherId === slot.teacherId && slotsOverlap(slot, reservation))
            .map((reservation) => reservation.studentName);
          return {
            id: slot.id,
            teacherId: slot.teacherId,
            teacherName: teacherName.get(slot.teacherId) ?? null,
            courseId: slot.courseId,
            weekday: slot.weekday,
            startTime: slot.startTime,
            durationMinutes: slot.durationMinutes,
            active: slot.active,
            note: slot.note,
            occupied: occupiedBy.length,
            occupiedBy,
          };
        }),
        reservations: reservations.map((reservation) => ({
          id: reservation.id,
          teacherId: reservation.teacherId,
          teacherName: teacherName.get(reservation.teacherId) ?? null,
          courseId: reservation.courseId,
          weekday: reservation.weekday,
          startTime: reservation.startTime,
          durationMinutes: reservation.durationMinutes,
          studentName: reservation.studentName,
          status: reservation.status,
          createdAt: reservation.createdAt,
        })),
      },
      submissions: submissions.map((item) => {
        const enrollmentId = reservations.find((reservation) => reservation.submissionId === item.id)?.enrollmentId ?? null;
        const enrollment = enrollmentId ? enrollments.find((row) => row.id === enrollmentId) : null;
        return {
          ...item,
          signatureRequests: item.signatureRequests.map((request) => ({
            ...request,
            fields: normalizeSignatureFields(request.fields),
          })),
          enrollmentId,
          subscriptionId: enrollment?.asaasSubscriptionId ?? null,
          enrollmentStatus: enrollment?.status ?? null,
        };
      }),
      readiness: {
        course: courses.length > 0,
        teacher: teachers.length > 0,
        schedule: scheduleSlots.some((slot) => slot.active),
        link: links.some((item) => item.status === "ACTIVE"),
        contractTemplate: templates.some((item) => item.kind === "CONTRACT" && item.configuredAt),
        formTemplate: templates.some((item) => item.kind === "ENROLLMENT_FORM" && item.configuredAt),
        signature: true,
        whatsapp: whatsappConfigured,
      },
    };
  }


  async saveTemplate(body: Record<string, unknown>, tenantId: string, role: string, userId: string) {
    this.assertManager(role);
    const kind = inList(body?.kind, TEMPLATE_KINDS, "Tipo de modelo");
    const name = text(body?.name, 80, "Nome do modelo");
    const bodyHtml = text(body?.bodyHtml, 40_000, "Conteúdo do modelo");
    if (bodyHtml.length < 20) throw new NotFoundException("O modelo deve ter pelo menos 20 caracteres.");
    const driveFileId = optionalText(body?.driveFileId, 200, "ID do arquivo no Drive");
    const source = body?.driveFileId ? "DRIVE_MANUAL" : "DRIVE_MANUAL";
    const variables = variablesOf(bodyHtml);
    const row = await this.prisma.schoolEnrollmentTemplate.upsert({
      where: { tenantId_kind_name: { tenantId, kind, name } },
      create: {
        tenantId, kind, name, bodyHtml, variables, source,
        driveFileId, configuredAt: new Date(), createdById: userId,
      },
      update: { bodyHtml, variables, source, driveFileId, configuredAt: new Date() },
    });
    return {
      id: row.id,
      kind: row.kind,
      name: row.name,
      variables,
      source: row.source,
      configured: true,
      importedFromDrive: false,
      message: "Modelo salvo para esta escola. A importação automática do Drive ainda não foi executada.",
    };
  }

  async loadMusicSchoolTemplates(tenantId: string, role: string, userId: string) {
    this.assertManager(role);
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true, integrations: true } });
    if (!tenant) throw new NotFoundException("Empresa indisponível.");
    if (segmentIdFromIntegrations(tenant.integrations) !== "music-school") {
      throw new ForbiddenException("Modelos de aulas particulares estão disponíveis apenas para o segmento escola de música.");
    }
    const saved: Array<{ kind: string; name: string; variables: string[] }> = [];
    for (const [kind, bodyHtml] of [
      ["CONTRACT", MUSIC_SCHOOL_CONTRACT_TEMPLATE],
      ["ENROLLMENT_FORM", MUSIC_SCHOOL_STUDENT_FORM_TEMPLATE],
    ] as const) {
      const name = kind === "CONTRACT" ? "Contrato de aulas particulares" : "Ficha de matrícula de aulas particulares";
      const variables = variablesOf(bodyHtml);
      await this.prisma.schoolEnrollmentTemplate.upsert({
        where: { tenantId_kind_name: { tenantId, kind, name } },
        create: {
          tenantId, kind, name, bodyHtml, variables, source: "DRIVE_MANUAL",
          configuredAt: new Date(), createdById: userId,
        },
        update: {},
      });
      saved.push({ kind, name, variables });
    }
    return {
      company: this.companyDefaults(tenant.name, tenant.integrations),
      saved,
      message: "Modelos de aulas particulares carregados para esta empresa. Revise antes de usar em matrículas.",
    };
  }

  async createLink(body: Record<string, unknown>, tenantId: string, role: string, userId: string) {
    this.assertManager(role);
    const courseId = this.uuid(body?.courseId, "Matéria/curso");
    const teacherId = this.uuid(body?.teacherId, "Professor");
    if (!courseId || !teacherId) throw new BadRequestException("Informe a matéria/curso e o professor da aula.");
    const course = await this.tenantCourse(tenantId, courseId);
    if (!course) throw new NotFoundException("Matéria/curso não encontrado nesta empresa.");
    const teacher = await this.prisma.schoolPerson.findFirst({
      where: { id: teacherId, tenantId, kind: "TEACHER", active: true },
    });
    if (!teacher) throw new NotFoundException("Professor não encontrado nesta empresa.");
    const ownerName = optionalText(body?.ownerName, 120, "Nome do professor responsável") || teacher.name;
    const ownerPhone = phone(body?.ownerPhone, "WhatsApp do professor") ?? phone(teacher.phone, "WhatsApp do professor");
    const ownerEmail = optionalText(body?.ownerEmail, 160, "E-mail do professor") ?? optionalText(teacher.email, 160, "E-mail do professor");
    const welcomeMessage = optionalText(body?.welcomeMessage, 2000, "Mensagem de boas-vindas") || DEFAULT_ENROLLMENT_WELCOME_MESSAGE;
    const weekdayValue = integer(body?.weekday, 1, 7, "Dia da semana");
    const startTime = hhmm(body?.startTime, "Horário");
    if (!startTime) throw new BadRequestException("Informe o horário da aula.");
    const durationMinutes = integer(body?.durationMinutes, 30, 240, "Duração da aula");
    const contractPeriod = inList(body?.contractPeriod, CONTRACT_PERIODS, "Prazo do contrato");
    const contractedSessions = integer(body?.contractedSessions, 1, 1000, "Aulas contratadas");
    const expiresAt = isoDate(body?.expiresAt, "Validade do link");
    if (expiresAt && expiresAt.getTime() <= Date.now()) throw new NotFoundException("A validade do link deve ser futura.");
    const availableSlots = this.parseAvailableSlots(body?.availableSlots);
    const row = await this.prisma.schoolEnrollmentLink.create({
      data: {
        tenantId,
        token: randomBytes(24).toString("hex"),
        courseId: course.id,
        classId: null,
        teacherId: teacher.id,
        weekday: weekdayValue,
        startTime,
        durationMinutes,
        availableSlots,
        period: this.periodOf(startTime),
        contractPeriod,
        contractedSessions,
        ownerName,
        ownerPhone,
        ownerEmail,
        welcomeMessage,
        status: "ACTIVE",
        expiresAt,
        createdById: userId,
      },
    });
    return { ...row, url: `${this.publicBase()}/m/${row.token}` };
  }

  async rotateLink(id: string, tenantId: string, role: string) {
    this.assertManager(role);
    const link = await this.prisma.schoolEnrollmentLink.findFirst({ where: { id, tenantId } });
    if (!link) throw new NotFoundException("Link não encontrado nesta empresa.");
    const row = await this.prisma.schoolEnrollmentLink.update({
      where: { id: link.id },
      data: { token: randomBytes(24).toString("hex"), status: "ACTIVE" },
    });
    return { ...row, url: `${this.publicBase()}/m/${row.token}` };
  }

  async setLinkStatus(id: string, tenantId: string, role: string, body: Record<string, unknown>) {
    this.assertManager(role);
    const status = inList(body?.status, ["ACTIVE", "PAUSED"], "Status do link");
    const link = await this.prisma.schoolEnrollmentLink.findFirst({ where: { id, tenantId } });
    if (!link) throw new NotFoundException("Link não encontrado nesta empresa.");
    return this.prisma.schoolEnrollmentLink.update({ where: { id: link.id }, data: { status } });
  }

  async deleteLink(id: string, tenantId: string, role: string) {
    this.assertManager(role);
    const link = await this.prisma.schoolEnrollmentLink.findFirst({ where: { id, tenantId } });
    if (!link) throw new NotFoundException("Link não encontrado nesta empresa.");
    await this.prisma.schoolEnrollmentLink.delete({ where: { id: link.id } });
    return { id: link.id, removed: true, message: "Link excluído. Matrículas enviadas por este link também foram removidas." };
  }

  /** O dono define a grade; o cliente nunca cria disponibilidade. */
  async saveScheduleSlot(body: Record<string, unknown>, tenantId: string, role: string, userId: string) {
    this.assertManager(role);
    const teacherId = this.uuid(body?.teacherId, "Professor");
    if (!teacherId) throw new BadRequestException("Escolha o professor do horário.");
    const courseId = this.uuid(body?.courseId, "Matéria/curso");
    const teacher = await this.prisma.schoolPerson.findFirst({
      where: { id: teacherId, tenantId, kind: "TEACHER", active: true },
      select: { id: true },
    });
    if (!teacher) throw new NotFoundException("Professor não encontrado nesta empresa.");
    if (courseId) await this.tenantCourse(tenantId, courseId);
    const weekday = integer(body?.weekday, 1, 7, "Dia da semana");
    const startTime = hhmm(body?.startTime, "Horário");
    if (!startTime) throw new BadRequestException("Informe o horário de início da aula.");
    const durationMinutes = integer(body?.durationMinutes ?? 50, 30, 240, "Duração da aula");
    const note = optionalText(body?.note, 120, "Observação");
    const startMinute = minutesOf(startTime);
    if (startMinute === null) throw new BadRequestException("Horário inválido.");
    const candidate = { weekday, startTime, durationMinutes };
    const existing = await this.prisma.schoolScheduleSlot.findFirst({
      where: { tenantId, teacherId, weekday, startTime },
    });
    const others = await this.prisma.schoolScheduleSlot.findMany({
      where: { tenantId, teacherId, weekday, active: true, ...(existing ? { id: { not: existing.id } } : {}) },
      select: { id: true, weekday: true, startTime: true, durationMinutes: true },
    });
    const clash = others.find((slot) => slotsOverlap(slot, candidate));
    if (clash) {
      throw new BadRequestException(
        `Já existe um horário às ${clash.startTime} (${clash.durationMinutes} min) nesse dia para este professor.`,
      );
    }
    const data = {
      courseId,
      durationMinutes,
      startMinute,
      endMinute: startMinute + durationMinutes,
      note,
      active: true,
    };
    // Reaproveita o registro: o índice único impede duplicar dia/horário.
    const saved = existing
      ? await this.prisma.schoolScheduleSlot.update({ where: { id: existing.id }, data })
      : await this.prisma.schoolScheduleSlot.create({
        data: { tenantId, teacherId, weekday, startTime, createdById: userId, ...data },
      });
    return {
      ...saved,
      message: existing?.active
        ? `Horário de ${slotLabel(saved)} atualizado na grade.`
        : `Horário de ${slotLabel(saved)} disponível na grade.`,
    };
  }

  async setScheduleSlotStatus(id: string, tenantId: string, role: string, body: Record<string, unknown>) {
    this.assertManager(role);
    let active: boolean;
    if (typeof body?.active === "boolean") active = body.active;
    else if (body?.status === "ACTIVE") active = true;
    else if (body?.status === "PAUSED") active = false;
    else throw new BadRequestException("Informe se o horário fica ativo ou inativo.");
    const slot = await this.prisma.schoolScheduleSlot.findFirst({ where: { id, tenantId } });
    if (!slot) throw new NotFoundException("Horário não encontrado nesta empresa.");
    await this.prisma.schoolScheduleSlot.update({ where: { id: slot.id }, data: { active } });
    return { id: slot.id, active, message: active ? "Horário ativo e disponível para matrícula." : "Horário inativo: não aparece mais para o cliente." };
  }

  async deleteScheduleSlot(id: string, tenantId: string, role: string) {
    this.assertManager(role);
    const slot = await this.prisma.schoolScheduleSlot.findFirst({ where: { id, tenantId } });
    if (!slot) throw new NotFoundException("Horário não encontrado nesta empresa.");
    await this.prisma.schoolScheduleSlot.delete({ where: { id: slot.id } });
    return { id: slot.id, removed: true, message: "Horário removido da grade. Reservas já existentes continuam registradas." };
  }

  /** Libera um horário ocupado (cancelamento, desistência, erro de cadastro). */
  async releaseScheduleReservation(id: string, tenantId: string, role: string) {
    this.assertManager(role);
    const reservation = await this.prisma.schoolScheduleReservation.findFirst({ where: { id, tenantId } });
    if (!reservation) throw new NotFoundException("Reserva não encontrada nesta empresa.");
    if (reservation.status !== "ACTIVE") return { id: reservation.id, status: reservation.status, message: "Esta reserva já não ocupava o horário." };
    await this.prisma.schoolScheduleReservation.update({ where: { id: reservation.id }, data: { status: "RELEASED" } });
    return { id: reservation.id, status: "RELEASED", message: "Horário liberado. Ele volta a aparecer como disponível para o cliente." };
  }

  /** Capa do curso guardada no drive da empresa. A página pública não tem sessão,
   * então ela recebe um endereço por token; a foto enviada pelo dono (https/data)
   * continua sendo usada diretamente. */
  private tenantCoverAssetId(imageUrl: string | null | undefined): string | null {
    const match = /^\/api\/backend\/sites\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/content$/i.exec((imageUrl ?? "").trim());
    return match ? match[1] ?? null : null;
  }

  publicCoverUrl(token: string, imageUrl: string | null | undefined): string | null {
    return this.tenantCoverAssetId(imageUrl)
      ? `${this.publicBase()}/api/backend/school-enrollments/public/${token}/cover`
      : imageUrl ?? null;
  }

  /** Bytes da capa do curso escolhido no link, restritos ao tenant do próprio link. */
  async publicCourseCover(token: string) {
    const link = await this.findActiveLink(token);
    const course = await this.tenantCourse(link.tenantId, link.courseId);
    const assetId = course ? this.tenantCoverAssetId(course.imageUrl) : null;
    if (!assetId) throw new NotFoundException("Capa do curso não encontrada.");
    const asset = await this.prisma.siteAsset.findFirst({
      where: { id: assetId, tenantId: link.tenantId },
      select: { bytes: true, mimeType: true },
    });
    if (!asset) throw new NotFoundException("Capa do curso não encontrada.");
    return { bytes: Buffer.from(asset.bytes), mimeType: asset.mimeType };
  }

  /** Deixa a matrícula de aulas particulares pronta antes de o link chegar ao aluno.
   * Gate é o segmento music-school (não o nome da empresa). Só cria os
   * modelos que ainda não existem; personalizações da escola são preservadas.
   */
  private async ensureMusicSchoolTemplates(tenantId: string, integrations: unknown, userId: string) {
    if (segmentIdFromIntegrations(integrations) !== "music-school") return;

    for (const [kind, bodyHtml] of [
      ["CONTRACT", MUSIC_SCHOOL_CONTRACT_TEMPLATE],
      ["ENROLLMENT_FORM", MUSIC_SCHOOL_STUDENT_FORM_TEMPLATE],
    ] as const) {
      const configured = await this.prisma.schoolEnrollmentTemplate.findFirst({
        where: { tenantId, kind, configuredAt: { not: null } },
        select: { id: true },
      });
      if (configured) continue;
      const name = kind === "CONTRACT" ? "Contrato de aulas particulares" : "Ficha de matrícula de aulas particulares";
      const variables = variablesOf(bodyHtml);
      await this.prisma.schoolEnrollmentTemplate.upsert({
        where: { tenantId_kind_name: { tenantId, kind, name } },
        create: { tenantId, kind, name, bodyHtml, variables, source: "DRIVE_MANUAL", configuredAt: new Date(), createdById: userId },
        update: { bodyHtml, variables, source: "DRIVE_MANUAL", configuredAt: new Date() },
      });
    }
  }

  async publicForm(token: string) {
    const link = await this.findActiveLink(token);
    const tenant = await this.prisma.tenant.findUnique({ where: { id: link.tenantId }, select: { id: true, name: true, slug: true, status: true, integrations: true } });
    if (!tenant || tenant.status !== "ACTIVE") throw new NotFoundException("Link de matrícula indisponível.");
    await this.ensureMusicSchoolTemplates(link.tenantId, tenant.integrations, link.createdById);
    const [course, teacher, templates, availability] = await Promise.all([
      this.tenantCourse(link.tenantId, link.courseId),
      link.teacherId
        ? this.prisma.schoolPerson.findFirst({ where: { id: link.teacherId, tenantId: link.tenantId, active: true }, select: { id: true, name: true } })
        : Promise.resolve(null),
      this.prisma.schoolEnrollmentTemplate.findMany({ where: { tenantId: link.tenantId }, select: { kind: true, configuredAt: true } }),
      this.availabilityFor(link),
    ]);
    const gridSlots = await this.teacherScheduleSlots(link.tenantId, link.teacherId, link.courseId);
    return {
      tenantName: tenant.name,
      tenantSlug: tenant.slug,
      brand: this.brandOf(tenant.integrations),
      ownerName: link.ownerName,
      welcomeMessage: link.welcomeMessage || DEFAULT_ENROLLMENT_WELCOME_MESSAGE,
      course: course ? {
        id: course.id,
        name: course.name,
        imageUrl: this.publicCoverUrl(token, course.imageUrl),
        summary: course.summary,
        level: course.level,
        durationLabel: course.durationLabel,
        tuitionAmountCents: course.tuitionAmountCents,
      } : null,
      lesson: {
        teacherId: teacher?.id ?? link.teacherId ?? null,
        teacherName: teacher?.name ?? link.ownerName,
        weekday: link.weekday,
        startTime: link.startTime,
        durationMinutes: link.durationMinutes,
        period: link.period ?? this.periodOf(link.startTime),
        contractPeriod: link.contractPeriod,
        contractedSessions: link.contractedSessions,
        availableSlots: availability,
        slotsSource: gridSlots.length > 0 ? "GRID" : "LINK",
        availableCount: availability.filter((slot) => slot.available).length,
      },
      templateStatus: {
        contract: templates.some((item) => item.kind === "CONTRACT" && item.configuredAt),
        enrollmentForm: templates.some((item) => item.kind === "ENROLLMENT_FORM" && item.configuredAt),
      },
      /** Dados pessoais da aluna do PDF de referência NÃO são pré-preenchidos. */
      prefilled: {},
    };
  }

  async submit(token: string, body: Record<string, unknown>, ip: string) {
    const link = await this.findActiveLink(token);
    if (typeof body?.website === "string" && body.website.trim()) throw new BadRequestException("Submissão recusada.");
    if (this.rateLimited(token, ip)) throw new BadRequestException("Muitas tentativas neste link. Aguarde alguns minutos.");

    const studentName = text(body?.studentName, 120, "Nome da aluna ou aluno");
    const studentCpf = cpf(body?.studentCpf, "CPF");
    const studentEmail = optionalText(body?.studentEmail, 160, "E-mail");
    if (studentEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(studentEmail)) throw new BadRequestException("E-mail inválido.");
    const studentPhone = phone(body?.studentPhone, "WhatsApp");
    const guardianName = optionalText(body?.guardianName, 120, "Responsável");
    const guardianCpf = cpf(body?.guardianCpf, "CPF do responsável");
    const guardianRelationship = optionalInList(body?.guardianRelationship, ["MAE", "PAI", "RESPONSAVEL", "OUTRO"], "Parentesco");
    const guardianPhone = phone(body?.guardianPhone, "WhatsApp do responsável");
    const guardianEmail = optionalText(body?.guardianEmail, 160, "E-mail do responsável");
    if (guardianEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail)) throw new BadRequestException("E-mail do responsável inválido.");
    const birthDate = isoDate(body?.birthDate, "Data de nascimento");
    const ageGroup = optionalText(body?.ageGroup, 80, "Faixa etária");
    const currentDate = new Date();
    const birth = birthDate ? new Date(Date.UTC(birthDate.getUTCFullYear(), birthDate.getUTCMonth(), birthDate.getUTCDate())) : null;
    let age = birth ? currentDate.getUTCFullYear() - birth.getUTCFullYear() : null;
    if (birth && (currentDate.getUTCMonth() < birth.getUTCMonth() || (currentDate.getUTCMonth() === birth.getUTCMonth() && currentDate.getUTCDate() < birth.getUTCDate()))) age = (age ?? 0) - 1;
    const minorStudent = /infantil|adolescente/i.test(ageGroup ?? "") || (age !== null && age < 18);
    if (minorStudent && (!guardianName || !guardianEmail)) throw new BadRequestException("Para aluno menor de idade, informe o nome e o e-mail do responsável legal para assinar o contrato.");
    const signerName = minorStudent ? guardianName! : studentName;
    const signerEmail = minorStudent ? guardianEmail! : studentEmail;
    if (!signerEmail) throw new BadRequestException(minorStudent ? "Informe o e-mail do responsável legal para assinatura." : "Informe o e-mail do aluno para receber o contrato.");
    const addressLine = optionalText(body?.addressLine, 300, "Endereço");
    const instrument = optionalText(body?.instrument, 80, "Instrumento");
    const level = optionalText(body?.level, 80, "Nível");
    const startDate = isoDate(body?.startDate, "Data de início");
    const weekday = optionalInteger(body?.weekday, 1, 7, "Dia da semana") ?? link.weekday;
    const startTime = hhmm(body?.startTime, "Horário") ?? link.startTime;
    let durationMinutes = optionalInteger(body?.durationMinutes, 30, 240, "Duração da aula") ?? link.durationMinutes;
    const availability = await this.availabilityFor(link);
    if (availability.length > 0) {
      const chosen = availability.find((slot) =>
        slot.weekday === weekday && slot.startTime === (startTime ?? "").slice(0, 5));
      if (!chosen) {
        throw new BadRequestException(
          `Horário indisponível. Escolha um dos horários oferecidos pela escola: ${availability.filter((slot) => slot.available).map((slot) => slotLabel(slot)).join("; ") || "nenhum horário livre no momento"}.`,
        );
      }
      if (!chosen.available) {
        throw new BadRequestException(`O horário de ${slotLabel(chosen)} já está ocupado. Escolha outro horário disponível.`);
      }
      // A duração vem da grade, não do que o visitante enviou.
      durationMinutes = chosen.durationMinutes;
    }
    const contractPeriod = optionalInList(body?.contractPeriod, CONTRACT_PERIODS, "Prazo do contrato") ?? link.contractPeriod;
    const contractedSessions = optionalInteger(body?.contractedSessions, 1, 1000, "Total de aulas neste contrato") ?? link.contractedSessions;
    const period = link.period ?? this.periodOf(startTime);
    const paymentMethod = optionalInList(body?.paymentMethod, ["BOLETO", "PIX", "CASH", "TRANSFER"], "Forma de pagamento");
    const observations = optionalText(body?.observations, 4000, "Observações");
    const billingMode = body?.billingMode === "STUDENT" || body?.billingMode === "GUARDIAN"
      ? body.billingMode
      : guardianName ? "GUARDIAN" : "STUDENT";
    // Curso, professor e horário vêm do link: o visitante não escolhe tenant nem plano interno.
    const course = await this.tenantCourse(link.tenantId, link.courseId);

    const tenant = await this.prisma.tenant.findUnique({ where: { id: link.tenantId }, select: { id: true, name: true, slug: true, integrations: true } });
    if (!tenant) throw new NotFoundException("Escola indisponível.");
    const template = await this.prisma.schoolEnrollmentTemplate.findFirst({
      where: { tenantId: link.tenantId, kind: "CONTRACT", configuredAt: { not: null } },
      orderBy: { updatedAt: "desc" },
    });

    let submission: any;
    try {
      submission = await this.prisma.$transaction(async (tx: any) => {
        const created = await tx.schoolEnrollmentSubmission.create({
          data: {
            tenantId: link.tenantId,
            linkId: link.id,
            studentName,
            studentCpf,
            studentEmail,
            studentPhone: studentPhone ?? guardianPhone,
            guardianName,
            guardianRelationship,
            guardianPhone,
            guardianEmail,
            addressLine,
            courseId: course?.id ?? null,
            instrument,
            level: level ?? course?.level ?? null,
            startDate,
            weekday,
            startTime,
            tuitionAmountCents: course?.tuitionAmountCents ?? null,
            paymentMethod,
            observations,
            payload: {
              source: "PUBLIC_MOBILE_FORM",
              schoolTenantId: null,
              submittedName: studentName,
              linkTokenPrefix: token.slice(0, 8),
              billingMode,
              signerName,
              signerCpf: minorStudent ? guardianCpf : studentCpf,
              weekday,
              startTime,
              durationMinutes,
              period,
              contractPeriod,
              contractedSessions,
              birthDate: birthDate?.toISOString().slice(0, 10) ?? null,
              ageGroup,
              cep: body?.cep ?? null,
              city: body?.city ?? null,
              addressNumber: body?.addressNumber ?? null,
              attendanceLocation: body?.attendanceLocation ?? null,
              guardianCpf,
            },
            status: "PREPARED",
          },
        });
        // O horário é bloqueado no mesmo commit da submissão: se duas pessoas
        // escolherem o mesmo horário, o índice único do banco recusa a segunda.
        await this.reserveSlot(tx, {
          tenantId: link.tenantId,
          teacherId: link.teacherId,
          courseId: course?.id ?? null,
          weekday,
          startTime,
          durationMinutes,
          studentName,
          studentCpf,
          submissionId: created.id,
          createdById: link.createdById,
        });
        return created;
      });
    } catch (error) {
      if ((error as { code?: string })?.code === "P2002") {
        throw new BadRequestException("Esse horário acabou de ser ocupado por outra matrícula. Escolha outro horário disponível.");
      }
      throw error;
    }

    if (!template) {
      return {
        submissionId: submission.id,
        status: "PREPARED",
        signingUrl: null,
        signed: false,
        generated: false,
        sent: false,
        message: "Dados recebidos. O contrato ainda será preparado quando o modelo estiver configurado pela escola.",
      };
    }

    const submitDefaults = this.companyDefaults(tenant.name, tenant.integrations);
    const values = enrollmentValues({
      tenantName: tenant.name,
      ownerName: link.ownerName,
      studentName,
      studentCpf,
      studentEmail,
      studentPhone: studentPhone ?? guardianPhone,
      guardianName,
      guardianPhone,
      guardianEmail,
      guardianCpf,
      addressLine,
      birthDate: birthDate?.toISOString().slice(0, 10) ?? null,
      ageGroup,
      cep: typeof body?.cep === "string" ? body.cep : null,
      city: typeof body?.city === "string" ? body.city : null,
      addressNumber: typeof body?.addressNumber === "string" ? body.addressNumber : null,
      attendanceLocation: typeof body?.attendanceLocation === "string" ? body.attendanceLocation : null,
      courseName: course?.name ?? null,
      courseLevel: level ?? course?.level ?? null,
      teacherName: submitDefaults.teacherName || link.ownerName,
      teacherCpf: submitDefaults.teacherCpf,
      teacherFormation: submitDefaults.teacherFormation,
      instrument,
      startDate: startDate?.toISOString().slice(0, 10) ?? null,
      weekdayLabel: weekday === null || weekday === undefined ? null : WEEKDAYS[weekday - 1] ?? null,
      startTime,
      periodLabel: period ? PERIOD_LABEL[period] ?? null : null,
      contractPeriodLabel: contractPeriod ? CONTRACT_LABEL[contractPeriod] ?? null : null,
      tuitionAmountCents: course?.tuitionAmountCents ?? null,
      paymentMethod,
      observations,
      signerName,
      signerCpf: minorStudent ? guardianCpf : studentCpf,
      companyCnpj: submitDefaults.companyCnpj,
      companyPhone: submitDefaults.companyPhone,
      companyAddress: submitDefaults.companyAddress,
    });
    try {
      const contractBody = stripHtml(renderVariables(template.bodyHtml, values));
      const created = await this.createSignatureRequest({
        submission,
        tenant,
        title: `Contrato de matrícula · ${course?.name || tenant.name}`,
        body: contractBody,
        fields: undefined,
        contractorName: signerName,
        contractorEmail: signerEmail,
        contractedName: link.ownerName || tenant.name,
        contractedEmail: link.ownerEmail,
        createdById: link.createdById,
      });
      return {
        submissionId: submission.id,
        status: "WAITING_SIGNATURE",
        signatureStatus: created.request.status,
        signingUrl: created.contractorUrl,
        signed: false,
        generated: false,
        sent: false,
        message: "Contrato preparado para assinatura na Véxora. A assinatura ainda não foi confirmada.",
      };
    } catch (error) {
      await this.prisma.schoolEnrollmentSubmission.update({
        where: { id: submission.id },
        data: { status: "FAILED" },
      });
      // Contrato não foi preparado: o horário volta para a grade em vez de
      // ficar bloqueado por uma matrícula que não existe.
      await this.releaseReservationsFor(submission.id);
      throw error;
    }
  }

  private signatureLink(token: string) {
    return `${this.publicBase()}/assinar/${token}`;
  }

  private async createSignatureRequest(input: {
    submission: any;
    tenant: { id: string; name: string };
    title: string;
    body: string;
    fields: unknown;
    contractorName: string;
    contractorEmail: string | null;
    contractedName: string;
    contractedEmail: string | null;
    createdById: string | null;
  }) {
    const fields = normalizeSignatureFields(input.fields);
    const contractor = newSignerToken();
    const contracted = newSignerToken();
    const request = await this.prisma.$transaction(async (tx: any) => {
      const created = await tx.schoolSignatureRequest.create({
        data: {
          tenantId: input.tenant.id,
          submissionId: input.submission.id,
          status: "WAITING_CONTRACTOR",
          title: input.title,
          body: input.body,
          documentHash: createHash("sha256").update(input.body).digest("hex"),
          fields,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          createdById: input.createdById,
          signers: {
            create: [
              { tenantId: input.tenant.id, role: "CONTRACTOR", name: input.contractorName, email: input.contractorEmail, tokenHash: contractor.tokenHash },
              { tenantId: input.tenant.id, role: "CONTRACTED", name: input.contractedName, email: input.contractedEmail, tokenHash: contracted.tokenHash },
            ],
          },
        },
        include: { signers: true },
      });
      await tx.schoolEnrollmentSubmission.update({
        where: { id: input.submission.id },
        data: { status: "WAITING_SIGNATURE", signingUrl: null },
      });
      return created;
    });
    return {
      request,
      contractorUrl: this.signatureLink(contractor.token),
      contractedUrl: this.signatureLink(contracted.token),
    };
  }

  /** Prepara/atualiza os campos de assinatura no canvas da escola. */
  async prepareSignature(submissionId: string, tenantId: string, role: string, userId: string, body: Record<string, unknown>) {
    this.assertManager(role);
    const submission = await this.prisma.schoolEnrollmentSubmission.findFirst({
      where: { id: this.uuid(submissionId, "Matrícula") ?? "", tenantId },
      include: { link: true },
    });
    if (!submission) throw new NotFoundException("Matrícula não encontrada nesta escola.");
    if (submission.signedAt) throw new BadRequestException("Este contrato já foi assinado.");
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId }, select: { id: true, name: true, integrations: true },
    });
    if (!tenant) throw new NotFoundException("Escola não encontrada.");
    const template = await this.prisma.schoolEnrollmentTemplate.findFirst({
      where: { tenantId, kind: "CONTRACT", configuredAt: { not: null } },
      orderBy: { updatedAt: "desc" },
    });
    if (!template) throw new BadRequestException("Configure o modelo de contrato antes de preparar a assinatura.");
    const course = submission.courseId
      ? await this.prisma.schoolCourse.findFirst({ where: { id: submission.courseId, tenantId } })
      : null;
    const values = this.submissionValues(submission, tenant, course);
    const contractBody = stripHtml(renderVariables(template.bodyHtml, values));
    const title = `Contrato de matrícula · ${course?.name || tenant.name}`;
    const fields = normalizeSignatureFields(body?.fields);
    const existing = await this.prisma.schoolSignatureRequest.findFirst({
      where: { tenantId, submissionId: submission.id, status: { in: ["WAITING_CONTRACTOR", "WAITING_CONTRACTED"] } },
      orderBy: { createdAt: "desc" },
      include: { signers: true },
    });
    if (existing) {
      if (existing.signers.some((signer: any) => signer.status === "SIGNED")) {
        throw new BadRequestException("Já há assinatura registrada; as posições não podem mais mudar.");
      }
      const updated = await this.prisma.schoolSignatureRequest.update({
        where: { id: existing.id },
        data: {
          title, body: contractBody, fields: JSON.parse(JSON.stringify(fields)),
          documentHash: createHash("sha256").update(contractBody).digest("hex"),
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
        include: { signers: true },
      });
      return {
        requestId: updated.id, status: updated.status, fields: normalizeSignatureFields(updated.fields),
        contractorUrl: null, contractedUrl: null,
        message: "Posições salvas. Gere um novo link de signatário se precisar reenviar.",
      };
    }
    const payload = submission.payload && typeof submission.payload === "object" && !Array.isArray(submission.payload)
      ? submission.payload as Record<string, unknown> : {};
    const contractorName = typeof payload.signerName === "string" && payload.signerName
      ? payload.signerName : submission.guardianName || submission.studentName;
    const created = await this.createSignatureRequest({
      submission, tenant, title, body: contractBody, fields,
      contractorName,
      contractorEmail: submission.guardianEmail || submission.studentEmail,
      contractedName: submission.link.ownerName || tenant.name,
      contractedEmail: submission.link.ownerEmail,
      createdById: userId,
    });
    return {
      requestId: created.request.id, status: created.request.status, fields: normalizeSignatureFields(created.request.fields),
      contractorUrl: created.contractorUrl, contractedUrl: created.contractedUrl,
      message: "Assinatura preparada na Véxora. Envie cada link somente ao respectivo signatário.",
    };
  }

  async rotateSignerLink(submissionId: string, signerRole: string, tenantId: string, role: string) {
    this.assertManager(role);
    if (!SIGNER_ROLES.includes(signerRole as SignerRole)) throw new BadRequestException("Signatário inválido.");
    const request = await this.prisma.schoolSignatureRequest.findFirst({
      where: { tenantId, submissionId: this.uuid(submissionId, "Matrícula") ?? "", status: { in: ["WAITING_CONTRACTOR", "WAITING_CONTRACTED"] } },
      orderBy: { createdAt: "desc" },
      include: { signers: true },
    });
    if (!request) throw new NotFoundException("Assinatura não encontrada nesta escola.");
    const signer = request.signers.find((item: any) => item.role === signerRole);
    if (!signer) throw new NotFoundException("Signatário não encontrado.");
    if (signer.status === "SIGNED") throw new BadRequestException("Este signatário já assinou.");
    const fresh = newSignerToken();
    await this.prisma.schoolSignatureSigner.update({
      where: { id: signer.id }, data: { tokenHash: fresh.tokenHash },
    });
    await this.prisma.schoolSignatureRequest.update({
      where: { id: request.id },
      data: { expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
    });
    return { role: signerRole, signingUrl: this.signatureLink(fresh.token), message: "Novo link gerado; o anterior deixou de funcionar." };
  }

  async cancelSignature(submissionId: string, tenantId: string, role: string) {
    this.assertManager(role);
    const request = await this.prisma.schoolSignatureRequest.findFirst({
      where: { tenantId, submissionId: this.uuid(submissionId, "Matrícula") ?? "", status: { in: ["WAITING_CONTRACTOR", "WAITING_CONTRACTED"] } },
      orderBy: { createdAt: "desc" },
    });
    if (!request) throw new NotFoundException("Assinatura ativa não encontrada nesta escola.");
    await this.prisma.$transaction(async (tx: any) => {
      await tx.schoolSignatureRequest.update({
        where: { id: request.id }, data: { status: "CANCELLED", cancelledAt: new Date() },
      });
      await tx.schoolEnrollmentSubmission.update({
        where: { id: submissionId }, data: { status: "PREPARED", signingUrl: null },
      });
    });
    return { status: "CANCELLED", message: "Assinatura cancelada. Os links deixaram de funcionar." };
  }

  private async signerByToken(token: string) {
    if (!SIGNER_TOKEN_RE.test(token || "")) throw new NotFoundException("Link de assinatura inválido.");
    const signer = await this.prisma.schoolSignatureSigner.findUnique({
      where: { tokenHash: hashSignerToken(token) },
      include: {
        request: {
          include: {
            signers: { select: { role: true, name: true, status: true, signedAt: true, method: true } },
            submission: { include: { link: true } },
          },
        },
      },
    });
    if (!signer) throw new NotFoundException("Link de assinatura inválido.");
    return signer;
  }

  async publicSignature(token: string) {
    const signer = await this.signerByToken(token);
    const request = signer.request;
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: request.tenantId }, select: { name: true },
    });
    const expired = Boolean(request.expiresAt && request.expiresAt < new Date() && request.status !== "COMPLETED");
    return {
      tenantName: tenant?.name || "",
      title: request.title,
      body: request.body,
      fields: normalizeSignatureFields(request.fields),
      documentHash: request.documentHash,
      status: expired ? "EXPIRED" : request.status,
      expiresAt: request.expiresAt,
      signer: { role: signer.role, name: signer.name, status: signer.status, signedAt: signer.signedAt },
      signers: request.signers,
    };
  }

  async signSignature(token: string, body: Record<string, unknown>, ip: string, userAgent: string) {
    const signer = await this.signerByToken(token);
    const request = signer.request;
    if (request.status === "CANCELLED") throw new BadRequestException("Esta assinatura foi cancelada.");
    if (request.status === "COMPLETED" || signer.status === "SIGNED") {
      return { status: request.status, signed: true, message: "Sua assinatura já estava registrada." };
    }
    if (request.expiresAt && request.expiresAt < new Date()) {
      await this.prisma.schoolSignatureRequest.update({ where: { id: request.id }, data: { status: "EXPIRED" } });
      throw new BadRequestException("Este link de assinatura expirou. Peça um novo link à escola.");
    }
    if (body?.consent !== true) throw new BadRequestException("Confirme o consentimento para assinar.");
    const method = body?.method === "TYPED" ? "TYPED" : body?.method === "DRAWN" ? "DRAWN" : null;
    if (!method) throw new BadRequestException("Escolha assinar com nome cursivo ou desenhando.");
    const typedName = typeof body?.typedName === "string" ? body.typedName.trim().slice(0, 160) : "";
    if (method === "TYPED" && typedName.split(/\s+/).filter(Boolean).length < 2) {
      throw new BadRequestException("Digite seu nome completo para assinar em fonte cursiva.");
    }
    const image = parseSignatureImage(body?.imageDataUrl);
    const now = new Date();
    await this.prisma.schoolSignatureSigner.update({
      where: { id: signer.id },
      data: {
        status: "SIGNED", method, typedName: typedName || signer.name,
        signatureImage: new Uint8Array(image), consentAt: now, signedAt: now,
        ip: ip.slice(0, 80), userAgent: userAgent.slice(0, 500),
        audit: JSON.parse(JSON.stringify({ consent: true, method, documentHash: request.documentHash })),
      },
    });
    const signers = await this.prisma.schoolSignatureSigner.findMany({
      where: { requestId: request.id, tenantId: request.tenantId },
    });
    const status = signatureStatus(signers);
    if (status !== "COMPLETED") {
      await this.prisma.schoolSignatureRequest.update({ where: { id: request.id }, data: { status } });
      return {
        status, signed: true,
        message: status === "WAITING_CONTRACTED"
          ? "Assinatura do contratante registrada. Falta a assinatura do contratado."
          : "Assinatura registrada. Falta a outra parte assinar.",
      };
    }
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: request.tenantId }, select: { id: true, name: true, integrations: true },
    });
    if (!tenant) throw new NotFoundException("Escola não encontrada.");
    const finalPdf = await buildSignedPdf({
      title: request.title,
      content: request.body,
      header: this.pdfHeader(tenant.name),
      fields: normalizeSignatureFields(request.fields),
      signatures: signers.map((item: any) => ({
        role: item.role, name: item.typedName || item.name, method: item.method || "DRAWN",
        signedAt: item.signedAt || now, image: Buffer.from(item.signatureImage),
        ip: item.ip, userAgent: item.userAgent,
      })),
      documentHash: request.documentHash,
    });
    await this.prisma.schoolSignatureRequest.update({
      where: { id: request.id },
      data: {
        status: "COMPLETED", completedAt: now, finalPdf: new Uint8Array(finalPdf),
        finalHash: createHash("sha256").update(finalPdf).digest("hex"),
      },
    });
    const finalized = await this.finalizeSignedSubmission(request.submissionId, finalPdf);
    return { ...finalized, status: "COMPLETED", signed: true };
  }

  /**
   * Gera contrato e ficha em PDF a partir dos modelos da escola. Idempotente por
   * (submissão, tipo): refazer atualiza o arquivo em vez de duplicar.
   */
  async generateDocuments(submissionId: string, tenantId: string, role: string) {
    this.assertManager(role);
    const submission = await this.prisma.schoolEnrollmentSubmission.findFirst({
      where: { id: this.uuid(submissionId, "Matrícula") ?? "", tenantId },
      include: { link: true },
    });
    if (!submission) throw new NotFoundException("Matrícula não encontrada nesta escola.");
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, name: true, integrations: true },
    });
    if (!tenant) throw new NotFoundException("Escola não encontrada.");
    const templates = await this.prisma.schoolEnrollmentTemplate.findMany({
      where: { tenantId, configuredAt: { not: null } },
    });
    const course = submission.courseId
      ? await this.prisma.schoolCourse.findFirst({ where: { id: submission.courseId, tenantId } })
      : null;
    const values = this.submissionValues(submission, tenant, course);
    const signed = Boolean(submission.signedAt);
    const documents: Array<{ id: string; kind: string; name: string; generatedAt: Date }> = [];
    const missingTemplates: string[] = [];
    for (const kind of TEMPLATE_KINDS) {
      const template = templates.find((item) => item.kind === kind);
      if (!template) {
        missingTemplates.push(kind);
        continue;
      }
      const name = kind === "CONTRACT"
        ? `${signed ? "Contrato" : "Contrato (minuta)"} · ${submission.studentName}`
        : `Ficha de matrícula · ${submission.studentName}`;
      const body = renderVariables(template.bodyHtml, values);
      const row = await this.prisma.schoolEnrollmentDocument.upsert({
        where: { tenantId_submissionId_kind: { tenantId, submissionId: submission.id, kind } },
        create: { tenantId, submissionId: submission.id, kind, name, body },
        update: { name, body, generatedAt: new Date() },
      });
      documents.push({ id: row.id, kind: row.kind, name: row.name, generatedAt: row.generatedAt });
    }
    return {
      submissionId: submission.id,
      signed,
      documents,
      missingTemplates,
      message: missingTemplates.length
        ? `Documentos gerados com os modelos disponíveis. Faltam modelos configurados para: ${missingTemplates.join(", ")}.`
        : signed
          ? "Contrato e ficha gerados a partir do contrato assinado."
          : "Contrato (minuta) e ficha gerados. O contrato ainda não está assinado; a assinatura no Asaas continua bloqueada até a confirmação.",
    };
  }

  /** Devolve o PDF do documento gerado, montado a partir do texto salvo. */
  async documentFile(documentId: string, tenantId: string, role: string) {
    this.assertManager(role);
    const document = await this.prisma.schoolEnrollmentDocument.findFirst({
      where: { id: this.uuid(documentId, "Documento") ?? "", tenantId },
      include: { submission: { select: { signedAt: true, signatureRequests: { where: { status: "COMPLETED" }, orderBy: { completedAt: "desc" }, take: 1, select: { finalPdf: true } } } } },
    });
    if (!document) throw new NotFoundException("Documento não encontrado nesta escola.");
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
    const finalPdf = document.kind === "CONTRACT"
      ? document.submission?.signatureRequests?.[0]?.finalPdf : null;
    const bytes: Buffer = finalPdf ? Buffer.from(finalPdf as Uint8Array<ArrayBuffer>) : await buildPdf(
      document.name,
      stripHtml(document.body),
      this.pdfHeader(tenant?.name || "", Boolean(document.submission?.signedAt)),
    );
    return {
      filename: `${document.kind.toLowerCase().replace("_", "-")}-matricula.pdf`,
      mimeType: "application/pdf",
      bytes,
    };
  }

  /** Envia os documentos já gerados ao cliente pelo WhatsApp, com um clique. */
  async sendDocumentsToClient(submissionId: string, tenantId: string, role: string) {
    this.assertManager(role);
    const submission = await this.prisma.schoolEnrollmentSubmission.findFirst({
      where: { id: this.uuid(submissionId, "Matrícula") ?? "", tenantId },
      include: { link: true },
    });
    if (!submission) throw new NotFoundException("Matrícula não encontrada nesta escola.");
    const documents = await this.prisma.schoolEnrollmentDocument.findMany({
      where: { tenantId, submissionId: submission.id },
      orderBy: { kind: "asc" },
    });
    if (documents.length === 0) throw new BadRequestException("Gere o contrato e a ficha antes de enviar ao cliente.");
    const phone = (submission.studentPhone || submission.guardianPhone || "").replace(/\D/g, "");
    if (!phone) throw new BadRequestException("A matrícula não tem telefone do cliente. Sem número, nenhum envio é feito.");
    this.waha.assertConfigured();
    const channel = await this.prisma.channelConnection.findFirst({
      where: { tenantId, isActive: true, status: "CONNECTED" },
      orderBy: { updatedAt: "desc" },
    });
    if (!channel) throw new ServiceUnavailableException("Nenhuma sessão de WhatsApp conectada nesta escola.");
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
    const signedRequest = await this.prisma.schoolSignatureRequest.findFirst({
      where: { tenantId, submissionId: submission.id, status: "COMPLETED" },
      orderBy: { completedAt: "desc" }, select: { finalPdf: true },
    });
    const chatId = `${phone}@c.us`;
    const welcome = `Olá! Seguem o contrato e a ficha de matrícula de ${submission.studentName}.`;
    const recipientEmail = submission.studentEmail || submission.guardianEmail || null;
    const results: Array<{ documentId: string; kind: string; status: string; error: string | null }> = [];
    let sent = 0;
    let failed = 0;
    for (const document of documents) {
      const delivery = await this.prisma.schoolEnrollmentDelivery.create({
        data: {
          tenantId,
          submissionId: submission.id,
          documentId: document.id,
          recipientRole: "CLIENT",
          recipientPhone: phone,
          recipientEmail,
          status: "PREPARED",
        },
      });
      let error: string | null = null;
      let messageId: string | null = null;
      try {
        const signedFinalPdf = signedRequest?.finalPdf;
        const pdf = document.kind === "CONTRACT" && signedFinalPdf
          ? Buffer.from(signedFinalPdf)
          : await buildPdf(
            document.name,
            stripHtml(document.body),
            this.pdfHeader(tenant?.name || "", Boolean(submission.signedAt)),
          );
        await this.waha.sendText(channel, chatId, welcome);
        messageId = await this.waha.sendMedia(channel, chatId, "file", {
          mimetype: "application/pdf",
          filename: `${document.kind.toLowerCase().replace("_", "-")}-matricula.pdf`,
          base64: pdf.toString("base64"),
          caption: document.name,
        });
        if (!messageId) error = "WHATSAPP_SEND_ID_MISSING";
      } catch (deliveryError) {
        error = deliveryError instanceof Error ? deliveryError.message.slice(0, 240) : "WHATSAPP_DELIVERY_FAILED";
      }
      await this.prisma.schoolEnrollmentDelivery.update({
        where: { id: delivery.id },
        data: { status: error ? "FAILED" : "SENT", error, messageId, sentAt: error ? null : new Date() },
      });
      if (error) failed += 1;
      else sent += 1;
      results.push({ documentId: document.id, kind: document.kind, status: error ? "FAILED" : "SENT", error });
    }
    return {
      submissionId: submission.id,
      documents: results.length,
      sent,
      failed,
      results,
      message: sent > 0
        ? `${sent} documento(s) enviados ao cliente pelo WhatsApp.${failed > 0 ? ` ${failed} falharam.` : ""}`
        : "Nenhum envio foi confirmado pelo WhatsApp.",
    };
  }

  /** Conclusão comum da assinatura própria e do webhook legado do Documenso. */
  private async finalizeSignedSubmission(submissionId: string, finalPdf: Buffer | null, legacyPayload?: Record<string, unknown>) {
    const submission = await this.prisma.schoolEnrollmentSubmission.findUnique({
      where: { id: submissionId },
      include: { link: true },
    });
    if (!submission) throw new NotFoundException("Matrícula não encontrada.");
    const tenantId = submission.tenantId;
    const [tenant, templates] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true, slug: true, integrations: true } }),
      this.prisma.schoolEnrollmentTemplate.findMany({ where: { tenantId }, orderBy: { updatedAt: "desc" } }),
    ]);
    if (!tenant) throw new NotFoundException("Escola não encontrada.");

    const course = submission.courseId ? await this.prisma.schoolCourse.findFirst({ where: { id: submission.courseId, tenantId } }) : null;
    const values = this.submissionValues(submission, tenant, course);

    let schoolRecords: Record<string, unknown> = {};
    await this.prisma.$transaction(async (tx: any) => {
      await tx.schoolEnrollmentSubmission.update({
        where: { id: submission.id },
        data: { status: "SIGNED_CONFIRMED", signedAt: new Date() },
      });
      if (submission.envelopeId) {
        await tx.schoolEnvelope.updateMany({
          where: { tenantId, envelopeId: submission.envelopeId },
          data: { status: "COMPLETED", completedAt: new Date(), raw: JSON.parse(JSON.stringify(legacyPayload ?? {})) },
        });
      }
      schoolRecords = await this.materializeSignedRecords(tx, submission, tenantId, submission.link.createdById);
    });

    const generated: string[] = [];
    const missingTemplates: string[] = [];
    const documents: Array<{ id: string; kind: string; name: string; buffer: Buffer }> = [];
    for (const kind of TEMPLATE_KINDS) {
      const template = templates.find((item) => item.kind === kind && item.configuredAt);
      if (!template) {
        missingTemplates.push(kind);
        continue;
      }
      const name = kind === "CONTRACT" ? `Contrato · ${submission.studentName}` : `Ficha de matrícula · ${submission.studentName}`;
      const buffer = kind === "CONTRACT" && finalPdf
        ? finalPdf
        : await buildPdf(name, stripHtml(renderVariables(template.bodyHtml, values)), this.pdfHeader(tenant.name));
      const row = await this.prisma.schoolEnrollmentDocument.upsert({
        where: { tenantId_submissionId_kind: { tenantId, submissionId: submission.id, kind } },
        create: {
          tenantId,
          submissionId: submission.id,
          kind,
          name,
          body: renderVariables(template.bodyHtml, values),
          pdfPath: null,
        },
        update: { name, body: renderVariables(template.bodyHtml, values), generatedAt: new Date() },
      });
      generated.push(row.id);
      documents.push({ id: row.id, kind, name, buffer });
    }

    const recipients = [
      {
        role: "CLIENT",
        phone: submission.studentPhone || submission.guardianPhone || "",
        email: submission.studentEmail || submission.guardianEmail || "",
      },
      {
        role: "OWNER",
        phone: submission.link.ownerPhone || "",
        email: submission.link.ownerEmail || "",
      },
    ];
    const welcome = `Olá! Seguem o contrato assinado e a ficha de matrícula de ${submission.studentName} da ${tenant.name}.`;
    let failures = 0;
    let sends = 0;

    for (const recipient of recipients) {
      for (const document of documents) {
        const delivery = await this.prisma.schoolEnrollmentDelivery.create({
          data: {
            tenantId,
            submissionId: submission.id,
            documentId: document.id,
            recipientRole: recipient.role,
            recipientPhone: recipient.phone || null,
            recipientEmail: recipient.email || null,
            status: "PREPARED",
          },
        });
        const digits = recipient.phone.replace(/\D/g, "");
        let error: string | null = null;
        let messageId: string | null = null;
        if (!digits) error = "PHONE_NOT_CONFIGURED";
        else {
          try {
            this.waha.assertConfigured();
            const channel = await this.prisma.channelConnection.findFirst({
              where: { tenantId, isActive: true, status: "CONNECTED" },
              orderBy: { updatedAt: "desc" },
            });
            if (!channel) error = "WHATSAPP_SESSION_NOT_CONNECTED";
            else {
              const chatId = `${digits}@c.us`;
              const welcomeId = await this.waha.sendText(channel, chatId, welcome);
              messageId = welcomeId;
              const mediaId = await this.waha.sendMedia(channel, chatId, "file", {
                mimetype: "application/pdf",
                filename: `${document.kind.toLowerCase().replace("_", "-")}-matricula.pdf`,
                base64: document.buffer.toString("base64"),
                caption: document.name,
              });
              if (mediaId) {
                messageId = mediaId;
                sends += 1;
              } else {
                error = "WHATSAPP_SEND_ID_MISSING";
              }
            }
          } catch (deliveryError) {
            error = deliveryError instanceof Error ? deliveryError.message.slice(0, 240) : "WHATSAPP_DELIVERY_FAILED";
          }
        }
        await this.prisma.schoolEnrollmentDelivery.update({
          where: { id: delivery.id },
          data: { status: error ? "FAILED" : "SENT", error, messageId, sentAt: error ? null : new Date() },
        });
        if (error) failures += 1;
      }
    }

    const status = failures > 0 ? "DELIVERY_FAILED" : sends > 0 ? "COMPLETED" : "GENERATED";
    await this.prisma.schoolEnrollmentSubmission.update({
      where: { id: submission.id },
      data: { status },
    });
    return {
      signed: true,
      submissionId: submission.id,
      status,
      generated,
      missingTemplates,
      confirmedSends: sends,
      failedDeliveries: failures,
      schoolRecords,
      message: sends > 0 ? "Assinatura confirmada e documentos enviados." : "Assinatura confirmada e documentos gerados. Nenhum envio foi confirmado.",
    };
  }

  private verifyWebhook(secretHeader: unknown) {
    const expected = process.env.DOCUMENSO_WEBHOOK_SECRET?.trim();
    if (!expected) throw new ServiceUnavailableException("Webhook do Documenso sem segredo configurado.");
    if (typeof secretHeader !== "string" || !secretHeader) throw new UnauthorizedException("Webhook não autorizado.");
    const a = createHmac("sha256", expected).update(expected).digest();
    const b = createHmac("sha256", expected).update(secretHeader).digest();
    if (!timingSafeEqual(a, b)) throw new UnauthorizedException("Webhook não autorizado.");
  }

  async handleWebhook(body: Record<string, unknown>, secretHeader: unknown) {
    this.verifyWebhook(secretHeader);
    const event = typeof body?.event === "string" ? body.event : "";
    if (event !== "DOCUMENT_COMPLETED") return { received: true, ignored: true, event };
    const payload = body?.payload && typeof body.payload === "object" && !Array.isArray(body.payload)
      ? body.payload as Record<string, any>
      : {};
    const externalId = typeof payload.externalId === "string" ? payload.externalId : "";
    const envelopeId = typeof payload.id === "string" ? payload.id : "";
    if (!UUID_RE.test(externalId)) return { received: true, ignored: true, reason: "external_id_missing" };
    const submission = await this.prisma.schoolEnrollmentSubmission.findUnique({
      where: { id: externalId },
      include: { link: true },
    });
    if (!submission) return { received: true, ignored: true, reason: "submission_not_found" };
    if (envelopeId && submission.envelopeId && submission.envelopeId !== envelopeId) {
      return { received: true, ignored: true, reason: "envelope_mismatch" };
    }
    if (["SIGNED_CONFIRMED", "GENERATED", "COMPLETED", "DELIVERY_FAILED"].includes(submission.status)) {
      return { received: true, duplicate: true, status: submission.status };
    }

    const finalized = await this.finalizeSignedSubmission(externalId, null, payload);
    return { received: true, ...finalized };
  }
}