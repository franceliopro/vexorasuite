import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { PrismaService } from "../../prisma/prisma.service";
import {
  ATTENDANCE_PERSON_KINDS,
  ATTENDANCE_STATUSES,
  BILLING_MODES,
  CANCELLATION_DECISIONS,
  CLASS_PERIODS,
  CONTRACT_PERIODS,
  DEFAULT_BILLING_POLICY,
  MATERIAL_KINDS,
  NOTICE_CHANNELS,
  PAYMENT_RECEIPT_SOURCES,
  PERSON_KINDS,
  RECORD_KINDS,
  RELATIONSHIPS,
  SESSION_STATUSES,
  SUBJECT_PROGRESS_STATUSES,
  TUITION_CYCLES,
  balanceOf,
  billingPeriodKey,
  classTime,
  cleanRichText,
  courseImageUrl,
  httpsUrl,
  inList,
  integer,
  isManager,
  isUuid,
  isoDate,
  jsonList,
  optionalInteger,
  optionalText,
  penaltyForBreach,
  text,
  utcDate,
  weekday,
  youtubeEmbed,
} from "./school-rules";
import { COURSE_COVER_FOLDER, defaultCoverFileName, isPlaceholderCourseImage, musicSchoolDefaultCourses } from "./music-school-defaults";
import { segmentIdFromIntegrations } from "../../operations/business-templates";
import { lessonTitle, validateCollectiveAttendance } from "./faeter-cohorts";
import { syncMainEnrollmentContact } from "./faeter-contact-sync";

const YOUTUBE_IN_HTML = /https:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)[A-Za-z0-9_-]{6,20}/g;

/** Bytes das capas publicadas com o app. Carregados uma vez por processo. */
const courseCoverCache = new Map<string, { bytes: Buffer; width: number; height: number } | null>();
/** No build CommonJS `__dirname` aponta para dist; no Jest ESM ele não existe. */
const MODULE_DIR = typeof __dirname === "string" ? __dirname : join(process.cwd(), "src", "modules", "school");

async function readCourseCover(fileName: string) {
  if (courseCoverCache.has(fileName)) return courseCoverCache.get(fileName) ?? null;
  try {
    const bytes = await readFile(join(MODULE_DIR, "course-cover-assets", fileName));
    const metadata = await sharp(bytes).metadata();
    const value = { bytes, width: metadata.width || 0, height: metadata.height || 0 };
    courseCoverCache.set(fileName, value);
    return value;
  } catch {
    courseCoverCache.set(fileName, null);
    return null;
  }
}

/** Escrita da gestão escolar. Toda mutação é tenant-scoped e serializada por tenant. */
@Injectable()
export class SchoolService {
  constructor(private readonly prisma: PrismaService) {}

  private async lockTenant(tx: any, tenantId: string) {
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
  }

  private async find(tx: any, model: string, where: Record<string, unknown>, label: string): Promise<any> {
    const row = await tx[model].findFirst({ where });
    if (!row) throw new NotFoundException(`Registro não encontrado nesta empresa: ${label}.`);
    return row;
  }

  private optionalUuid(value: unknown, label: string): string | null {
    if (value === undefined || value === null || value === "") return null;
    if (!isUuid(value)) throw new Error(`${label} inválido.`);
    return value;
  }

  private titleFromUrl(url: string): string {
    try {
      return new URL(url).hostname.replace(/^www\./, "").slice(0, 80);
    } catch {
      return "Material";
    }
  }

  private youtubeUrlsFrom(html: string[], materials: string[]): string[] {
    const found = html.flatMap((value) => value.match(YOUTUBE_IN_HTML) ?? []);
    return [...new Set([...materials, ...found].filter((url) => Boolean(youtubeEmbed(url))))].slice(0, 50);
  }

  /** Plano individual do aluno: serviço interno, nunca exposto como "turma" na interface.
   * Reaproveita o modelo SchoolClass para manter matrícula, sessão e presença tenant-scoped.
   */
  private async individualClass(tx: any, tenantId: string, body: Record<string, unknown>, userId: string): Promise<any> {
    const explicit = this.optionalUuid(body?.classId, "Plano do aluno");
    if (explicit) return this.find(tx, "schoolClass", { id: explicit, tenantId }, "Plano do aluno");
    const studentId = this.optionalUuid(body?.studentId, "Aluno");
    const courseId = this.optionalUuid(body?.courseId, "Matéria/curso");
    const teacherId = this.optionalUuid(body?.teacherId, "Professor");
    if (!studentId || !courseId || !teacherId) throw new Error("Informe aluno, matéria/curso e professor da aula.");
    const student = await this.find(tx, "schoolPerson", { id: studentId, tenantId, kind: "STUDENT", active: true }, "Aluno");
    const course = await this.find(tx, "schoolCourse", { id: courseId, tenantId, kind: "COURSE", active: true }, "Matéria/curso");
    await this.find(tx, "schoolPerson", { id: teacherId, tenantId, kind: "TEACHER", active: true }, "Professor");
    const schedule: Record<string, unknown> = {};
    if (body?.weekday !== undefined && body.weekday !== "") schedule.weekday = weekday(body.weekday);
    if (typeof body?.startTime === "string" && body.startTime) schedule.startTime = classTime(body.startTime);
    if (body?.durationMinutes !== undefined && body.durationMinutes !== "") {
      schedule.durationMinutes = integer(body.durationMinutes, 30, 240, "Duração da aula");
    }
    if (body?.period !== undefined && body.period !== "") schedule.period = inList(body.period, CLASS_PERIODS, "Período do curso");
    const name = `${student.name} · ${course.name}`.slice(0, 120);
    const existing = await tx.schoolClass.findFirst({ where: { tenantId, courseId, teacherId, name } });
    if (existing) {
      return Object.keys(schedule).length
        ? tx.schoolClass.update({ where: { id: existing.id }, data: schedule })
        : existing;
    }
    return tx.schoolClass.create({
      data: {
        tenantId, courseId, teacherId, name,
        weekday: (schedule.weekday as number | undefined) ?? 1,
        startTime: (schedule.startTime as string | undefined) ?? "19:00",
        durationMinutes: (schedule.durationMinutes as number | undefined) ?? 50,
        period: (schedule.period as string | undefined) ?? null,
        active: true, createdById: userId,
      },
    });
  }

  private async resolveSession(tx: any, tenantId: string, body: Record<string, unknown>, userId: string): Promise<any> {
    if (body?.sessionId !== undefined && body.sessionId !== "") {
      const sessionId = this.optionalUuid(body.sessionId, "Aula");
      return this.find(tx, "schoolSession", { id: sessionId, tenantId }, "Aula");
    }
    const schoolClass = await this.individualClass(tx, tenantId, body, userId);
    const sessionDate = isoDate(body?.sessionDate);
    if (!sessionDate) throw new Error("Informe a data da aula no formato AAAA-MM-DD.");
    const existing = await tx.schoolSession.findFirst({ where: { tenantId, classId: schoolClass.id, sessionDate: utcDate(sessionDate) } });
    return existing ?? tx.schoolSession.create({
      data: { tenantId, classId: schoolClass.id, sessionDate: utcDate(sessionDate), status: "SCHEDULED", createdById: userId },
    });
  }

  private async policyFor(tx: any, tenantId: string, userId: string): Promise<any> {
    const existing = await tx.schoolBillingPolicy.findFirst({ where: { tenantId } });
    if (existing) return existing;
    return tx.schoolBillingPolicy.create({
      data: {
        tenantId,
        paymentReminderDaysBefore: DEFAULT_BILLING_POLICY.paymentReminderDaysBefore,
        remindOnDueDate: DEFAULT_BILLING_POLICY.remindOnDueDate,
        remindDailyWhenOverdue: DEFAULT_BILLING_POLICY.remindDailyWhenOverdue,
        channels: DEFAULT_BILLING_POLICY.channels,
        consentRequired: DEFAULT_BILLING_POLICY.consentRequired,
        teacherReminderMinutesBefore: DEFAULT_BILLING_POLICY.teacherReminderMinutesBefore,
        cancellationApprovalRequired: DEFAULT_BILLING_POLICY.cancellationApprovalRequired,
        overdueInstallmentsForCancellation: DEFAULT_BILLING_POLICY.overdueInstallmentsForCancellation,
        breachPenaltyPercent: DEFAULT_BILLING_POLICY.breachPenaltyPercent,
        paymentNoticeToManager: DEFAULT_BILLING_POLICY.paymentNoticeToManager,
        paymentNoticeToTeacher: DEFAULT_BILLING_POLICY.paymentNoticeToTeacher,
        paymentNoticeToAdmins: DEFAULT_BILLING_POLICY.paymentNoticeToAdmins,
        updatedById: userId,
      },
    });
  }

  private rethrow(error: unknown): never {
    if (error instanceof BadRequestException || error instanceof ForbiddenException || error instanceof NotFoundException) throw error;
    throw new BadRequestException(error instanceof Error ? error.message : "Dados inválidos.");
  }

  /** Cria qualquer entidade escolar do tenant. Nunca aceita estado de cobrança/enviado do cliente. */
  async createRecord(body: Record<string, unknown>, tenantId: string, role: string, userId: string) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem gerenciar a escola.");
    try {
      const kind = inList(body?.kind, RECORD_KINDS, "Tipo de registro");
      return await this.prisma.$transaction(async (tx: any) => {
        await this.lockTenant(tx, tenantId);

        if (kind === "COURSE" || kind === "SUBJECT") {
          const name = text(body?.name, 80, "Nome");
          if (name.length < 2) throw new Error("Informe um nome com pelo menos 2 caracteres.");
          let parent: any = null;
          let parentId: string | null = null;
          if (kind === "SUBJECT") {
            const parentIdValue = this.optionalUuid(body?.parentId, "Curso");
            if (!parentIdValue) throw new Error("Informe o curso da matéria.");
            parent = await this.find(tx, "schoolCourse", { id: parentIdValue, tenantId, kind: "COURSE" }, "Curso");
            parentId = parent.id;
          }
          const imageUrlRaw = optionalText(body?.imageUrl, 3_000_000, "Foto do curso");
          const imageUrl = imageUrlRaw ? courseImageUrl(imageUrlRaw, "Foto do curso") : null;
          const summary = optionalText(body?.summary, 2000, "Descrição do curso");
          const whatWillBeTaught = optionalText(body?.whatWillBeTaught, 5000, "O que será ensinado");
          // Cadastro enxuto: nome, foto, descrição e conteúdo programático. Valores padrão entram só no seed.
          const row = await tx.schoolCourse.create({
            data: {
              tenantId, kind, name, parentId,
              active: body?.active !== false,
              imageUrl, summary, whatWillBeTaught, level: null, durationLabel: null, tuitionAmountCents: null,
              createdById: userId,
            },
          });
          return { ...row, parentName: parent?.name ?? null };
        }

        if (kind === "STUDENT" || kind === "TEACHER" || kind === "RESPONSIBLE") {
          const name = text(body?.name, 120, "Nome");
          const email = optionalText(body?.email, 160, "E-mail");
          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("E-mail inválido.");
          const phone = optionalText(body?.phone, 40, "Telefone");
          const cpf = optionalText(body?.cpf, 20, "CPF");
          const addressLine = optionalText(body?.addressLine, 300, "Endereço");
          const formation = kind === "TEACHER" ? optionalText(body?.formation, 240, "Formação") : null;
          const metadata = {
            source: typeof body?.source === "string" && body.source.trim() ? body.source.trim().slice(0, 40) : "MANUAL",
            submissionId: this.optionalUuid(body?.submissionId, "Matrícula"),
            instrument: optionalText(body?.instrument, 80, "Instrumento"),
            level: optionalText(body?.level, 80, "Nível"),
            startDate: isoDate(body?.startDate),
            weekday: optionalInteger(body?.weekday, 1, 7, "Dia da semana"),
            startTime: typeof body?.startTime === "string" && body.startTime ? classTime(body.startTime) : null,
            paymentMethod: optionalText(body?.paymentMethod, 40, "Forma de pagamento"),
          };
          return tx.schoolPerson.create({
            data: {
              tenantId, kind, name, email, phone, cpf, addressLine, formation, metadata,
              active: body?.active !== false, createdById: userId,
            },
          });
        }

        if (kind === "ROOM") {
          const name = text(body?.name, 80, "Nome da sala");
          const capacity = integer(body?.capacity, 1, 500, "Capacidade");
          return tx.schoolRoom.create({
            data: { tenantId, name, capacity, active: body?.active !== false, createdById: userId },
          });
        }

        if (kind === "CLASS") {
          const courseId = this.optionalUuid(body?.courseId, "Matéria/curso");
          if (!courseId) throw new Error("Informe o curso do plano individual.");
          const course = await this.find(tx, "schoolCourse", { id: courseId, tenantId }, "Matéria/curso");
          const teacherId = this.optionalUuid(body?.teacherId, "Professor");
          if (!teacherId) throw new Error("Informe o professor do plano individual.");
          const teacher = await this.find(tx, "schoolPerson", { id: teacherId, tenantId, kind: "TEACHER", active: true }, "Professor");
          const roomId = this.optionalUuid(body?.roomId, "Sala");
          const room = roomId ? await this.find(tx, "schoolRoom", { id: roomId, tenantId, active: true }, "Sala") : null;
          const name = text(body?.name, 120, "Nome do plano individual");
          const weekdayValue = weekday(body?.weekday);
          const startTime = classTime(body?.startTime);
          const durationMinutes = integer(body?.durationMinutes ?? 60, 30, 240, "Duração");
          const period = body?.period === undefined || body.period === ""
            ? null
            : inList(body.period, CLASS_PERIODS, "Período do curso");
          let courseName = course.name;
          if (course.kind === "SUBJECT" && course.parentId) {
            const parent = await tx.schoolCourse.findFirst({ where: { id: course.parentId, tenantId }, select: { name: true } });
            if (parent) courseName = `${parent.name} · ${course.name}`;
          }
          const row = await tx.schoolClass.create({
            data: {
              tenantId, courseId, teacherId, roomId: room?.id ?? null, name,
              weekday: weekdayValue, startTime, durationMinutes, period,
              active: body?.active !== false, createdById: userId,
            },
          });
          return { ...row, courseName, teacherName: teacher.name, roomName: room?.name ?? null };
        }

        if (kind === "ENROLLMENT") {
          const schoolClass = await this.individualClass(tx, tenantId, body, userId);
          const classId = schoolClass.id;
          const studentId = this.optionalUuid(body?.studentId, "Aluno");
          if (!studentId) throw new Error("Informe o aluno da matrícula.");
          const student = await this.find(tx, "schoolPerson", { id: studentId, tenantId, kind: "STUDENT", active: true }, "Aluno");
          const contractedSessions = integer(body?.contractedSessions, 1, 1000, "Aulas contratadas");
          const purchasedSessions = integer(body?.purchasedSessions ?? 0, 0, 1000, "Aulas adicionais");
          const tuitionAmountCents = optionalInteger(body?.tuitionAmountCents, 0, 100_000_000, "Valor mensal");
          const due = isoDate(body?.tuitionNextDueDate);
          if (tuitionAmountCents !== null && !due) throw new Error("Informe o vencimento quando houver valor mensal.");
          if (due && tuitionAmountCents === null) throw new Error("Informe o valor mensal quando houver vencimento.");
          const contractTotalCents = integer(body?.contractTotalCents, 0, 100_000_000, "Valor total do contrato");
          const tuitionCycle = body?.tuitionCycle === undefined || body.tuitionCycle === ""
            ? "MONTHLY"
            : inList(body.tuitionCycle, TUITION_CYCLES, "Ciclo de mensalidade");
          const contractPeriod = body?.contractPeriod === undefined || body.contractPeriod === ""
            ? null
            : inList(body.contractPeriod, CONTRACT_PERIODS, "Período contratual");
          const billingMode = body?.billingMode === undefined || body.billingMode === ""
            ? "STUDENT"
            : inList(body.billingMode, BILLING_MODES, "Cliente da mensalidade");
          let billingPersonId = studentId;
          if (billingMode === "GUARDIAN") {
            const requested = this.optionalUuid(body?.guardianPersonId, "Responsável pelo aluno");
            if (!requested) throw new Error("Selecione o responsável que será cliente no Asaas.");
            const guardian = await this.find(tx, "schoolPerson", { id: requested, tenantId, active: true }, "Responsável pelo aluno");
            billingPersonId = guardian.id;
          }
          const duplicate = await tx.schoolEnrollment.findFirst({ where: { tenantId, classId, studentId } });
          if (duplicate) throw new Error("Este aluno já está matriculado neste curso.");
          const row = await tx.schoolEnrollment.create({
            data: {
              tenantId, classId, studentId, contractedSessions, purchasedSessions,
              status: "ACTIVE", tuitionAmountCents, tuitionCycle,
              tuitionStatus: "SCHEDULED", tuitionNextDueDate: due ? utcDate(due) : null,
              contractTotalCents, contractPeriod, billingMode, billingPersonId,
              asaasCustomerId: null, asaasSyncStatus: "PENDING", createdById: userId,
            },
          });
          const enrollmentCourse = await tx.schoolCourse.findFirst({ where: { id: schoolClass.courseId, tenantId }, select: { name: true } });
          await syncMainEnrollmentContact(tx, tenantId, student, enrollmentCourse?.name ?? "", "ACTIVE");
          await tx.schoolGuardian.updateMany({
            where: { tenantId, studentId },
            data: { isBillingClient: billingMode === "GUARDIAN" },
          });
          if (billingMode === "GUARDIAN") {
            await tx.schoolGuardian.updateMany({
              where: { tenantId, studentId, personId: billingPersonId },
              data: { isBillingClient: true },
            });
          }
          return {
            ...row,
            className: schoolClass.name,
            studentName: student.name,
            billing: {
              mode: row.billingMode,
              personId: row.billingPersonId,
              asaasSyncStatus: row.asaasSyncStatus,
              asaasCustomerId: null,
              executed: false,
              confirmed: false,
            },
            tuition: {
              status: row.tuitionStatus,
              amountCents: row.tuitionAmountCents,
              nextDueDate: row.tuitionNextDueDate,
              executed: false,
              confirmed: false,
            },
          };
        }

        if (kind === "SESSION") {
          const schoolClass = await this.individualClass(tx, tenantId, body, userId);
          const classId = schoolClass.id;
          const sessionDate = isoDate(body?.sessionDate);
          if (!sessionDate) throw new Error("Informe a data da aula no formato AAAA-MM-DD.");
          const status = body?.status === undefined ? "SCHEDULED" : inList(body.status, SESSION_STATUSES, "Status da aula");
          const duplicate = await tx.schoolSession.findFirst({ where: { tenantId, classId, sessionDate: utcDate(sessionDate) } });
          if (duplicate) throw new Error("Já existe aula nesta data para este aluno.");
          const row = await tx.schoolSession.create({
            data: { tenantId, classId, sessionDate: utcDate(sessionDate), status, createdById: userId },
          });
          return { ...row, className: schoolClass.name };
        }

        if (kind === "LESSON_PLAN") {
          const schoolClass = await this.individualClass(tx, tenantId, body, userId);
          const classId = schoolClass.id;
          const title = text(body?.title, 120, "Título do plano");
          const objectiveHtml = cleanRichText(body?.objectiveHtml, "Objetivo");
          const contentHtml = cleanRichText(body?.contentHtml, "Conteúdo");
          const activitiesHtml = cleanRichText(body?.activitiesHtml, "Atividades");
          const observationsHtml = cleanRichText(body?.observationsHtml, "Observações");
          const materials = jsonList(body?.materials ?? [], "Materiais");
          const youtubeUrls = this.youtubeUrlsFrom([objectiveHtml, contentHtml, activitiesHtml, observationsHtml], materials);
          const latest = await tx.schoolLessonPlan.findFirst({
            where: { tenantId, classId }, orderBy: { version: "desc" }, select: { version: true },
          });
          const version = (latest?.version ?? 0) + 1;
          const row = await tx.schoolLessonPlan.create({
            data: {
              tenantId, classId, version, title,
              objectiveHtml, contentHtml, activitiesHtml, observationsHtml,
              materials, youtubeUrls, createdById: userId,
            },
          });
          for (const url of materials) {
            const embed = youtubeEmbed(url);
            await tx.schoolMaterial.create({
              data: {
                tenantId, lessonPlanId: row.id, courseId: schoolClass.courseId,
                title: this.titleFromUrl(url), url: embed ?? url,
                kind: embed ? "YOUTUBE" : "LINK", createdById: userId,
              },
            });
          }
          return { ...row, className: schoolClass.name, embeddedVideos: youtubeUrls.length };
        }

        if (kind === "GRADE") {
          const schoolClass = await this.individualClass(tx, tenantId, body, userId);
          const classId = schoolClass.id;
          const studentId = this.optionalUuid(body?.studentId, "Aluno");
          if (!studentId) throw new Error("Informe o aluno avaliado.");
          const student = await this.find(tx, "schoolPerson", { id: studentId, tenantId, kind: "STUDENT" }, "Aluno");
          const enrollment = await tx.schoolEnrollment.findFirst({ where: { tenantId, classId, studentId } });
          if (!enrollment) throw new Error("Este aluno ainda não possui matrícula neste curso.");
          const title = text(body?.title, 120, "Título da avaliação");
          const evaluationDate = isoDate(body?.evaluationDate);
          if (!evaluationDate) throw new Error("Informe a data da avaliação no formato AAAA-MM-DD.");
          const maxScore = integer(body?.maxScore, 1, 1000, "Nota máxima");
          const score = integer(body?.score, 0, maxScore, "Nota");
          const note = optionalText(body?.note, 240, "Observação");
          const duplicate = await tx.schoolGrade.findFirst({ where: { tenantId, classId, studentId, title } });
          if (duplicate) throw new Error("Já existe avaliação com este título para o aluno neste plano.");
          const row = await tx.schoolGrade.create({
            data: {
              tenantId, classId, studentId, title, evaluationDate: utcDate(evaluationDate),
              maxScore, score, note, recordedById: userId,
            },
          });
          return { ...row, className: schoolClass.name, studentName: student.name };
        }

        if (kind === "GUARDIAN") {
          const studentId = this.optionalUuid(body?.studentId, "Aluno");
          if (!studentId) throw new Error("Informe o aluno responsabilizado.");
          const student = await this.find(tx, "schoolPerson", { id: studentId, tenantId, kind: "STUDENT" }, "Aluno");
          const personId = this.optionalUuid(body?.personId, "Responsável cadastrado");
          let guardianPerson: any = null;
          if (personId) guardianPerson = await this.find(tx, "schoolPerson", { id: personId, tenantId, active: true }, "Responsável cadastrado");
          const name = guardianPerson?.name ?? text(body?.name, 120, "Nome do responsável");
          const relationship = body?.relationship === undefined || body.relationship === ""
            ? null
            : inList(body.relationship, RELATIONSHIPS, "Parentesco");
          const phone = guardianPerson?.phone ?? optionalText(body?.phone, 40, "Telefone");
          const email = guardianPerson?.email ?? optionalText(body?.email, 160, "E-mail");
          const isBillingClient = body?.isBillingClient === true;
          if (isBillingClient) {
            await tx.schoolGuardian.updateMany({ where: { tenantId, studentId }, data: { isBillingClient: false } });
          }
          const row = await tx.schoolGuardian.create({
            data: {
              tenantId, studentId, personId: guardianPerson?.id ?? null, name, relationship,
              phone, email, isBillingClient, createdById: userId,
            },
          });
          return { ...row, studentName: student.name, personName: guardianPerson?.name ?? null };
        }

        if (kind === "NOTICE") {
          const title = text(body?.title, 120, "Título do aviso");
          const bodyHtml = cleanRichText(body?.bodyHtml, "Texto do aviso");
          const channel = body?.channel === undefined ? "WHATSAPP" : inList(body.channel, NOTICE_CHANNELS, "Canal");
          const studentId = this.optionalUuid(body?.studentId, "Aluno");
          const classId = this.optionalUuid(body?.classId, "Plano do aluno");
          if (studentId) await this.find(tx, "schoolPerson", { id: studentId, tenantId, kind: "STUDENT" }, "Aluno");
          if (classId) await this.find(tx, "schoolClass", { id: classId, tenantId }, "Plano do aluno");
          const scheduledAt = isoDate(body?.scheduledAt);
          const row = await tx.schoolNotice.create({
            data: {
              tenantId, studentId, classId, title, bodyHtml, channel,
              status: "SCHEDULED", scheduledAt: scheduledAt ? utcDate(scheduledAt) : null,
              createdById: userId,
            },
          });
          return { ...row, sent: false, executed: false, confirmed: false };
        }

        if (kind === "MATERIAL") {
          const title = text(body?.title, 120, "Título do material");
          let url = httpsUrl(body?.url, "URL do material");
          const requestedKind = inList(body?.materialKind ?? body?.type ?? "LINK", MATERIAL_KINDS, "Tipo de material");
          const embed = youtubeEmbed(url);
          if (requestedKind === "YOUTUBE") {
            if (!embed) throw new Error("Informe uma URL válida do YouTube.");
            url = embed;
          }
          const lessonPlanId = this.optionalUuid(body?.lessonPlanId, "Plano de aula");
          const courseId = this.optionalUuid(body?.courseId, "Curso");
          if (lessonPlanId) await this.find(tx, "schoolLessonPlan", { id: lessonPlanId, tenantId }, "Plano de aula");
          if (courseId) await this.find(tx, "schoolCourse", { id: courseId, tenantId }, "Curso");
          return tx.schoolMaterial.create({
            data: {
              tenantId, lessonPlanId, courseId, title, url,
              kind: embed && requestedKind !== "FILE" ? "YOUTUBE" : requestedKind,
              createdById: userId,
            },
          });
        }

        if (kind === "LESSON_SUMMARY") {
          const session = await this.resolveSession(tx, tenantId, body, userId);
          const summaryHtml = cleanRichText(body?.summaryHtml ?? body?.bodyHtml, "Resumo da aula");
          if (!summaryHtml.trim()) throw new Error("Informe o resumo do que foi estudado na aula.");
          await tx.schoolSession.update({
            where: { id: session.id },
            data: { summaryHtml, summaryRecordedAt: new Date() },
          });
          const classRow = await this.find(tx, "schoolClass", { id: session.classId, tenantId }, "Plano do aluno");
          return {
            sessionId: session.id,
            classId: session.classId,
            className: classRow.name,
            sessionDate: session.sessionDate,
            summaryHtml,
            delivered: false,
            executed: false,
            confirmed: false,
          };
        }

        if (kind === "BILLING_POLICY") {
          const policy = await this.policyFor(tx, tenantId, userId);
          const channels = Array.isArray(body?.channels)
            ? body.channels.map((channel: unknown) => inList(channel, NOTICE_CHANNELS, "Canal"))
            : policy.channels;
          const uniqueChannels = [...new Set(channels as string[])];
          if (uniqueChannels.length === 0) throw new Error("Selecione ao menos um canal consentido.");
          const row = await tx.schoolBillingPolicy.update({
            where: { id: policy.id },
            data: {
              paymentReminderDaysBefore: body?.paymentReminderDaysBefore === undefined
                ? policy.paymentReminderDaysBefore
                : integer(body.paymentReminderDaysBefore, 0, 30, "Dias antes do vencimento"),
              remindOnDueDate: body?.remindOnDueDate === undefined ? policy.remindOnDueDate : body.remindOnDueDate === true,
              remindDailyWhenOverdue: body?.remindDailyWhenOverdue === undefined
                ? policy.remindDailyWhenOverdue
                : body.remindDailyWhenOverdue === true,
              channels: uniqueChannels,
              consentRequired: body?.consentRequired === undefined ? policy.consentRequired : body.consentRequired !== false,
              teacherReminderMinutesBefore: body?.teacherReminderMinutesBefore === undefined
                ? policy.teacherReminderMinutesBefore
                : integer(body.teacherReminderMinutesBefore, 5, 120, "Minutos antes da aula"),
              cancellationApprovalRequired: body?.cancellationApprovalRequired === undefined
                ? policy.cancellationApprovalRequired
                : body.cancellationApprovalRequired !== false,
              overdueInstallmentsForCancellation: body?.overdueInstallmentsForCancellation === undefined
                ? policy.overdueInstallmentsForCancellation
                : integer(body.overdueInstallmentsForCancellation, 1, 12, "Mensalidades em atraso"),
              breachPenaltyPercent: body?.breachPenaltyPercent === undefined
                ? policy.breachPenaltyPercent
                : integer(body.breachPenaltyPercent, 0, 100, "Percentual da multa"),
              paymentNoticeToManager: body?.paymentNoticeToManager === undefined
                ? policy.paymentNoticeToManager
                : body.paymentNoticeToManager !== false,
              paymentNoticeToTeacher: body?.paymentNoticeToTeacher === undefined
                ? policy.paymentNoticeToTeacher
                : body.paymentNoticeToTeacher !== false,
              paymentNoticeToAdmins: body?.paymentNoticeToAdmins === undefined
                ? policy.paymentNoticeToAdmins
                : body.paymentNoticeToAdmins !== false,
              updatedById: userId,
            },
          });
          return { ...row, executed: false, confirmed: false, dispatched: false };
        }

        if (kind === "PAYMENT_RECEIPT") {
          const enrollmentId = this.optionalUuid(body?.enrollmentId, "Matrícula");
          if (!enrollmentId) throw new Error("Informe a matrícula.");
          const enrollment = await this.find(tx, "schoolEnrollment", { id: enrollmentId, tenantId }, "Matrícula");
          const amountCents = integer(body?.amountCents, 1, 100_000_000, "Valor recebido");
          const paidAt = isoDate(body?.paidAt);
          if (!paidAt) throw new Error("Informe a data do recebimento no formato AAAA-MM-DD.");
          const source = body?.source === undefined ? "CASH" : inList(body.source, PAYMENT_RECEIPT_SOURCES, "Origem");
          const externalReference = optionalText(body?.externalReference, 160, "Referência externa");
          if (source === "PROVIDER_CONFIRMED" && !externalReference) {
            throw new Error("Confirmacao de provedor exige referencia externa.");
          }
          const periodKey = billingPeriodKey(paidAt, enrollment.tuitionCycle ?? "MONTHLY");
          if (!periodKey) throw new Error("Ciclo de mensalidade inválido.");
          const duplicate = await tx.schoolPaymentReceipt.findFirst({
            where: { tenantId, enrollmentId, periodKey, source, amountCents },
          });
          if (duplicate) throw new Error("Este recebimento já foi registrado para o período.");
          const row = await tx.schoolPaymentReceipt.create({
            data: {
              tenantId, enrollmentId, amountCents, paidAt: utcDate(paidAt), periodKey, source,
              externalReference, notes: optionalText(body?.notes, 240, "Observação"), recordedById: userId,
            },
          });
          const receipts = await tx.schoolPaymentReceipt.findMany({
            where: { tenantId, enrollmentId, voidedAt: null }, select: { amountCents: true }, take: 1000,
          });
          const paidCents = receipts.reduce((sum: number, item: any) => sum + Number(item.amountCents), 0);
          const policy = await this.policyFor(tx, tenantId, userId);
          const penaltyCents = penaltyForBreach(enrollment.contractTotalCents, paidCents, policy.breachPenaltyPercent);
          const suppressedOverdue = Math.max(0, Number(enrollment.overdueInstallments) - 1);
          await tx.schoolEnrollment.update({
            where: { id: enrollment.id },
            data: { overdueInstallments: suppressedOverdue, penaltyCents: penaltyCents ?? 0 },
          });
          return {
            ...row,
            paidCents,
            penaltyCents,
            suppressesChargeForPeriod: true,
            providerConfirmed: source === "PROVIDER_CONFIRMED",
            notified: false,
            executed: false,
            confirmed: source === "PROVIDER_CONFIRMED",
          };
        }

        if (kind === "MARK_OVERDUE") {
          const enrollmentId = this.optionalUuid(body?.enrollmentId, "Matrícula");
          if (!enrollmentId) throw new Error("Informe a matrícula.");
          const enrollment = await this.find(tx, "schoolEnrollment", { id: enrollmentId, tenantId }, "Matrícula");
          const policy = await this.policyFor(tx, tenantId, userId);
          const overdueInstallments = Math.min(100, Number(enrollment.overdueInstallments) + 1);
          const reachedLimit = overdueInstallments >= policy.overdueInstallmentsForCancellation;
          const alreadyApproved = enrollment.cancellationStatus === "APPROVED";
          const autoCancel = reachedLimit && !policy.cancellationApprovalRequired;
          let status = enrollment.cancellationStatus;
          let enrollmentStatus = enrollment.status;
          let penaltyCents = Number(enrollment.penaltyCents);
          if (alreadyApproved) {
            status = "APPROVED";
            enrollmentStatus = "SUSPENDED";
          } else if (autoCancel) {
            status = "APPROVED";
            enrollmentStatus = "SUSPENDED";
            const receipts = await tx.schoolPaymentReceipt.findMany({
              where: { tenantId, enrollmentId, voidedAt: null }, select: { amountCents: true }, take: 1000,
            });
            const paidCents = receipts.reduce((sum: number, item: any) => sum + Number(item.amountCents), 0);
            const penalty = penaltyForBreach(enrollment.contractTotalCents, paidCents, policy.breachPenaltyPercent);
            penaltyCents = penalty ?? 0;
          } else if (reachedLimit && policy.cancellationApprovalRequired) {
            status = "SUGGESTED";
          }
          await tx.schoolEnrollment.update({
            where: { id: enrollment.id },
            data: { overdueInstallments, cancellationStatus: status, status: enrollmentStatus, penaltyCents },
          });
          return {
            enrollmentId: enrollment.id,
            overdueInstallments,
            cancellationStatus: status,
            status: enrollmentStatus,
            automaticCancel: autoCancel,
            approvedByManagerRequired: policy.cancellationApprovalRequired,
            cancelled: autoCancel || alreadyApproved,
            executed: false,
            penaltyCents,
          };
        }

        if (kind === "CANCELLATION_DECISION") {
          const enrollmentId = this.optionalUuid(body?.enrollmentId, "Matrícula");
          if (!enrollmentId) throw new Error("Informe a matrícula.");
          const enrollment = await this.find(tx, "schoolEnrollment", { id: enrollmentId, tenantId }, "Matrícula");
          const decision = inList(body?.decision, CANCELLATION_DECISIONS, "Decisão");
          if (enrollment.cancellationStatus !== "SUGGESTED") {
            throw new Error("Só é possível decidir sobre um cancelamento sugerido.");
          }
          const policy = await this.policyFor(tx, tenantId, userId);
          if (policy.cancellationApprovalRequired && decision === "APPROVE" && !isManager(role)) {
            throw new ForbiddenException("Somente responsáveis pela empresa podem aprovar o cancelamento.");
          }
          const receipts = await tx.schoolPaymentReceipt.findMany({
            where: { tenantId, enrollmentId, voidedAt: null }, select: { amountCents: true }, take: 1000,
          });
          const paidCents = receipts.reduce((sum: number, item: any) => sum + Number(item.amountCents), 0);
          const penaltyCents = penaltyForBreach(enrollment.contractTotalCents, paidCents, policy.breachPenaltyPercent);
          const nextStatus = decision === "APPROVE" ? "APPROVED" : "REJECTED";
          await tx.schoolEnrollment.update({
            where: { id: enrollment.id },
            data: {
              status: decision === "APPROVE" ? "SUSPENDED" : "ACTIVE",
              cancellationStatus: nextStatus,
              penaltyCents: penaltyCents ?? enrollment.penaltyCents,
            },
          });
          return {
            enrollmentId: enrollment.id,
            decision,
            cancellationStatus: nextStatus,
            penaltyCents,
            inadimplente: decision === "APPROVE",
            confirmedByManager: isManager(role),
            executed: false,
          };
        }

        throw new Error("Tipo de registro não suportado.");
      });
    } catch (error) {
      this.rethrow(error);
    }
  }

  /** Edita cadastro escolar do tenant. Nunca aceita tenantId, kind ou autoria. */
  async updateRecord(body: Record<string, unknown>, tenantId: string, role: string, userId: string) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem gerenciar a escola.");
    try {
      const kind = inList(body?.kind, RECORD_KINDS, "Tipo de registro");
      const id = this.optionalUuid(body?.id, "Registro");
      if (!id) throw new Error("Informe o registro a editar.");
      if (body?.tenantId !== undefined || body?.tenant_id !== undefined || body?.createdById !== undefined) {
        throw new Error("A identidade e a empresa do registro não podem ser alteradas.");
      }
      return await this.prisma.$transaction(async (tx: any) => {
        await this.lockTenant(tx, tenantId);

        if (kind === "COURSE" || kind === "SUBJECT") {
          const existing = await this.find(tx, "schoolCourse", { id, tenantId, kind }, "Curso");
          const data: Record<string, unknown> = {};
          if (body.name !== undefined) {
            const name = text(body.name, 80, "Nome");
            if (name.length < 2) throw new Error("Informe um nome com pelo menos 2 caracteres.");
            data.name = name;
          }
          if (body.active !== undefined) data.active = body.active !== false;
          if (body.imageUrl !== undefined) {
            const imageUrlRaw = optionalText(body.imageUrl, 3_000_000, "Foto do curso");
            data.imageUrl = imageUrlRaw ? courseImageUrl(imageUrlRaw, "Foto do curso") : null;
          }
          if (body.summary !== undefined) data.summary = optionalText(body.summary, 2000, "Descrição do curso");
          if (body.whatWillBeTaught !== undefined) data.whatWillBeTaught = optionalText(body.whatWillBeTaught, 5000, "O que será ensinado");
          if (kind === "SUBJECT" && body.parentId !== undefined) {
            const parentId = this.optionalUuid(body.parentId, "Curso");
            if (!parentId) throw new Error("Informe o curso da matéria.");
            await this.find(tx, "schoolCourse", { id: parentId, tenantId, kind: "COURSE" }, "Curso");
            data.parentId = parentId;
          }
          if (!Object.keys(data).length) throw new Error("Informe ao menos um campo para atualizar.");
          return tx.schoolCourse.update({ where: { id: existing.id }, data });
        }

        if (kind === "STUDENT" || kind === "TEACHER" || kind === "RESPONSIBLE") {
          const existing = await this.find(tx, "schoolPerson", { id, tenantId, kind }, "Pessoa");
          const data: Record<string, unknown> = {};
          if (body.name !== undefined) data.name = text(body.name, 120, "Nome");
          if (body.email !== undefined) {
            const email = optionalText(body.email, 160, "E-mail");
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("E-mail inválido.");
            data.email = email;
          }
          if (body.phone !== undefined) data.phone = optionalText(body.phone, 40, "Telefone");
          if (body.cpf !== undefined) data.cpf = optionalText(body.cpf, 20, "CPF");
          if (body.addressLine !== undefined) data.addressLine = optionalText(body.addressLine, 300, "Endereço");
          if (kind === "TEACHER" && body.formation !== undefined) data.formation = optionalText(body.formation, 240, "Formação");
          if (body.active !== undefined) data.active = body.active !== false;
          const metadata: Record<string, unknown> = { ...(existing.metadata || {}) };
          if (body.instrument !== undefined) metadata.instrument = optionalText(body.instrument, 80, "Instrumento");
          if (body.level !== undefined) metadata.level = optionalText(body.level, 80, "Nível");
          if (body.startDate !== undefined) metadata.startDate = isoDate(body.startDate);
          if (body.weekday !== undefined) metadata.weekday = optionalInteger(body.weekday, 1, 7, "Dia da semana");
          if (body.startTime !== undefined && body.startTime !== "") metadata.startTime = classTime(body.startTime);
          if (body.paymentMethod !== undefined) metadata.paymentMethod = optionalText(body.paymentMethod, 40, "Forma de pagamento");
          if (Object.keys(metadata).length !== Object.keys(existing.metadata || {}).length) data.metadata = metadata;
          if (!Object.keys(data).length) throw new Error("Informe ao menos um campo para atualizar.");
          return tx.schoolPerson.update({ where: { id: existing.id }, data });
        }

        if (kind === "ROOM") {
          const existing = await this.find(tx, "schoolRoom", { id, tenantId }, "Sala");
          const data: Record<string, unknown> = {};
          if (body.name !== undefined) data.name = text(body.name, 80, "Nome da sala");
          if (body.capacity !== undefined) data.capacity = integer(body.capacity, 1, 500, "Capacidade");
          if (body.active !== undefined) data.active = body.active !== false;
          if (!Object.keys(data).length) throw new Error("Informe ao menos um campo para atualizar.");
          return tx.schoolRoom.update({ where: { id: existing.id }, data });
        }

        if (kind === "CLASS") {
          const existing = await this.find(tx, "schoolClass", { id, tenantId }, "Plano individual");
          const data: Record<string, unknown> = {};
          if (body.courseId !== undefined) {
            const courseId = this.optionalUuid(body.courseId, "Matéria/curso");
            if (!courseId) throw new Error("Informe o curso do plano individual.");
            await this.find(tx, "schoolCourse", { id: courseId, tenantId }, "Matéria/curso");
            data.courseId = courseId;
          }
          if (body.teacherId !== undefined) {
            const teacherId = this.optionalUuid(body.teacherId, "Professor");
            if (!teacherId) throw new Error("Informe o professor do plano individual.");
            await this.find(tx, "schoolPerson", { id: teacherId, tenantId, kind: "TEACHER", active: true }, "Professor");
            data.teacherId = teacherId;
          }
          if (body.roomId !== undefined) {
            const roomId = this.optionalUuid(body.roomId, "Sala");
            if (roomId) await this.find(tx, "schoolRoom", { id: roomId, tenantId, active: true }, "Sala");
            data.roomId = roomId;
          }
          if (body.name !== undefined) data.name = text(body.name, 120, "Nome do plano individual");
          if (body.weekday !== undefined) data.weekday = weekday(body.weekday);
          if (body.startTime !== undefined) data.startTime = classTime(body.startTime);
          if (body.durationMinutes !== undefined) data.durationMinutes = integer(body.durationMinutes, 30, 240, "Duração");
          if (body.period !== undefined) data.period = body.period === "" || body.period === null ? null : inList(body.period, CLASS_PERIODS, "Período do curso");
          if (body.active !== undefined) data.active = body.active !== false;
          if (!Object.keys(data).length) throw new Error("Informe ao menos um campo para atualizar.");
          return tx.schoolClass.update({ where: { id: existing.id }, data });
        }

        throw new Error("Edição não suportada para este tipo de registro.");
      });
    } catch (error) {
      this.rethrow(error);
    }
  }


  /**
   * Marca matéria pendente/cumprida de uma matrícula. Serve para aluno que
   * entra depois do início: o que falta cumprir fica PENDING até a reposição.
   * A matéria precisa pertencer ao curso da matrícula (ou ser a própria
   * matéria do plano), sempre no mesmo tenant.
   */
  async setSubjectProgress(
    enrollmentId: string,
    body: Record<string, unknown>,
    tenantId: string,
    role: string,
    userId: string,
  ) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem gerenciar o prontuário.");
    try {
      const enrollmentKey = this.optionalUuid(enrollmentId, "Matrícula");
      const subjectId = this.optionalUuid(body?.subjectId, "Matéria");
      if (!enrollmentKey || !subjectId) throw new Error("Informe matrícula e matéria.");
      const status = inList(body?.status, SUBJECT_PROGRESS_STATUSES, "Situação da matéria");
      const note = optionalText(body?.note, 500, "Observação");
      return await this.prisma.$transaction(async (tx: any) => {
        await this.lockTenant(tx, tenantId);
        const enrollment = await this.find(tx, "schoolEnrollment", { id: enrollmentKey, tenantId }, "Matrícula");
        const schoolClass = await this.find(tx, "schoolClass", { id: enrollment.classId, tenantId }, "Plano do aluno");
        const subject = await this.find(tx, "schoolCourse", { id: subjectId, tenantId, kind: "SUBJECT" }, "Matéria");
        const belongs = subject.id === schoolClass.courseId || subject.parentId === schoolClass.courseId;
        if (!belongs) throw new Error("Esta matéria não pertence ao curso desta matrícula.");
        const existing = await tx.schoolSubjectProgress.findFirst({
          where: { tenantId, enrollmentId: enrollment.id, subjectId: subject.id },
        });
        const data = {
          status,
          note,
          completedAt: status === "COMPLETED" ? (existing?.completedAt ?? new Date()) : null,
          recordedById: userId,
        };
        const row = existing
          ? await tx.schoolSubjectProgress.update({ where: { id: existing.id }, data })
          : await tx.schoolSubjectProgress.create({
              data: { tenantId, enrollmentId: enrollment.id, subjectId: subject.id, ...data },
            });
        return { ...row, subjectName: subject.name, studentId: enrollment.studentId };
      });
    } catch (error) {
      this.rethrow(error);
    }
  }

  /**
   * Evasão/desistência: muda só o status da matrícula para DROPPED_OUT e
   * registra data, motivo e autor. Histórico, presença, matérias e financeiro
   * permanecem; cobrança mensal só roda para matrícula ACTIVE.
   */
  async recordDropout(
    enrollmentId: string,
    body: Record<string, unknown>,
    tenantId: string,
    role: string,
    userId: string,
  ) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem registrar evasão.");
    try {
      const enrollmentKey = this.optionalUuid(enrollmentId, "Matrícula");
      if (!enrollmentKey) throw new Error("Informe a matrícula.");
      const reason = optionalText(body?.reason, 500, "Motivo da evasão");
      const dropoutDate = isoDate(body?.dropoutAt);
      if (body?.dropoutAt !== undefined && body.dropoutAt !== "" && !dropoutDate) {
        throw new Error("Informe a data da evasão no formato AAAA-MM-DD.");
      }
      return await this.prisma.$transaction(async (tx: any) => {
        await this.lockTenant(tx, tenantId);
        const enrollment = await this.find(tx, "schoolEnrollment", { id: enrollmentKey, tenantId }, "Matrícula");
        if (enrollment.status === "DROPPED_OUT") return enrollment;
        const updated = await tx.schoolEnrollment.update({
          where: { id: enrollment.id },
          data: {
            status: "DROPPED_OUT",
            dropoutAt: dropoutDate ? utcDate(dropoutDate) : new Date(),
            dropoutReason: reason,
            dropoutRecordedById: userId,
          },
        });
        await this.syncAudience(tx, tenantId, enrollment, "DROPOUT");
        return updated;
      });
    } catch (error) {
      this.rethrow(error);
    }
  }

  /** Reativa matrícula evadida sem apagar o registro da evasão anterior. */
  async reactivateEnrollment(enrollmentId: string, tenantId: string, role: string) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem reativar matrícula.");
    try {
      const enrollmentKey = this.optionalUuid(enrollmentId, "Matrícula");
      if (!enrollmentKey) throw new Error("Informe a matrícula.");
      return await this.prisma.$transaction(async (tx: any) => {
        await this.lockTenant(tx, tenantId);
        const enrollment = await this.find(tx, "schoolEnrollment", { id: enrollmentKey, tenantId }, "Matrícula");
        if (enrollment.status !== "DROPPED_OUT") throw new Error("Só matrícula evadida pode ser reativada por esta ação.");
        const updated = await tx.schoolEnrollment.update({
          where: { id: enrollment.id },
          data: { status: "ACTIVE" },
        });
        await this.syncAudience(tx, tenantId, enrollment, "ACTIVE");
        return updated;
      });
    } catch (error) {
      this.rethrow(error);
    }
  }

  /** Desistência/reativação do Bacharel move o contato entre winback e aluno. */
  private async syncAudience(tx: any, tenantId: string, enrollment: any, status: "ACTIVE" | "DROPOUT") {
    const [student, schoolClass] = await Promise.all([
      tx.schoolPerson.findFirst({ where: { id: enrollment.studentId, tenantId }, select: { name: true, email: true, phone: true } }),
      tx.schoolClass.findFirst({ where: { id: enrollment.classId, tenantId }, select: { courseId: true } }),
    ]);
    if (!student || !schoolClass) return;
    const course = await tx.schoolCourse.findFirst({ where: { id: schoolClass.courseId, tenantId }, select: { name: true } });
    await syncMainEnrollmentContact(tx, tenantId, student, course?.name ?? "", status);
  }

  private async balanceFor(tx: any, tenantId: string, enrollmentId: string) {
    const enrollment = await tx.schoolEnrollment.findFirst({ where: { id: enrollmentId, tenantId } });
    if (!enrollment) return null;
    const sessions = await tx.schoolSession.findMany({
      where: { tenantId, classId: enrollment.classId }, select: { id: true }, take: 1000,
    });
    const sessionIds = sessions.map((session: any) => session.id as string);
    const studentRecords = await tx.schoolAttendance.findMany({
      where: { tenantId, personKind: "STUDENT", personId: enrollment.studentId, sessionId: { in: sessionIds } },
      select: { status: true }, take: 1000,
    });
    const teacherRecords = await tx.schoolAttendance.findMany({
      where: {
        tenantId, personKind: "TEACHER", status: { in: ["ABSENT", "CANCELLED"] },
        sessionId: { in: sessionIds },
      },
      select: { status: true }, take: 1000,
    });
    const balance = balanceOf(enrollment.contractedSessions, enrollment.purchasedSessions, [
      ...studentRecords.map((record: any) => String(record.status)),
      ...teacherRecords.map(() => "CANCELLED"),
    ]);
    return { enrollmentId: enrollment.id, ...balance };
  }


  /** Turma presencial (Faeter): vários alunos, início editável, professor titular. */
  async createCohort(body: Record<string, unknown>, tenantId: string, role: string, userId: string) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem criar turmas.");
    try {
      const courseId = this.optionalUuid(body?.courseId, "Curso");
      const teacherId = this.optionalUuid(body?.teacherId, "Professor");
      if (!courseId || !teacherId) throw new Error("Informe curso e professor titular da turma.");
      const name = text(body?.name, 120, "Nome da turma");
      const modality = body?.modality === undefined || body.modality === ""
        ? "PRESENCIAL"
        : inList(body.modality, ["PRESENCIAL", "ONLINE", "EJA", "CURSO_SOLTO"], "Modalidade da turma");
      const startDate = isoDate(body?.startDate);
      if (!startDate) throw new Error("Informe a data de início da turma no formato AAAA-MM-DD.");
      return await this.prisma.$transaction(async (tx: any) => {
        await this.lockTenant(tx, tenantId);
        const course = await this.find(tx, "schoolCourse", { id: courseId, tenantId, kind: "COURSE", active: true }, "Curso");
        const teacher = await this.find(tx, "schoolPerson", { id: teacherId, tenantId, kind: "TEACHER", active: true }, "Professor");
        const duplicate = await tx.schoolClass.findFirst({ where: { tenantId, courseId, name, modality } });
        if (duplicate) throw new Error("Já existe uma turma com este nome neste curso.");
        const row = await tx.schoolClass.create({
          data: {
            tenantId, courseId, teacherId, name, modality, startDate: utcDate(startDate),
            weekday: weekday(body?.weekday), startTime: classTime(body?.startTime ?? "19:00"),
            durationMinutes: integer(body?.durationMinutes ?? 120, 30, 480, "Duração"),
            active: true, createdById: userId,
          },
        });
        return { ...row, courseName: course.name, teacherName: teacher.name };
      });
    } catch (error) {
      this.rethrow(error);
    }
  }

  /** Matricula aluno numa turma existente, sem plano individual. */
  async enrollCohortStudent(classId: string, body: Record<string, unknown>, tenantId: string, role: string, userId: string) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem matricular alunos.");
    try {
      const cohortId = this.optionalUuid(classId, "Turma");
      const studentId = this.optionalUuid(body?.studentId, "Aluno");
      if (!cohortId || !studentId) throw new Error("Informe turma e aluno.");
      const tuitionAmountCents = optionalInteger(body?.tuitionAmountCents, 0, 100_000_000, "Valor mensal");
      const due = isoDate(body?.tuitionNextDueDate);
      if (tuitionAmountCents !== null && !due) throw new Error("Informe o vencimento quando houver valor mensal.");
      if (due && tuitionAmountCents === null) throw new Error("Informe o valor mensal quando houver vencimento.");
      return await this.prisma.$transaction(async (tx: any) => {
        await this.lockTenant(tx, tenantId);
        const cohort = await this.find(tx, "schoolClass", { id: cohortId, tenantId, active: true }, "Turma");
        if (cohort.modality === "INDIVIDUAL") throw new Error("Este registro é um plano individual, não uma turma.");
        const student = await this.find(tx, "schoolPerson", { id: studentId, tenantId, kind: "STUDENT", active: true }, "Aluno");
        const duplicate = await tx.schoolEnrollment.findFirst({ where: { tenantId, classId: cohortId, studentId } });
        if (duplicate) throw new Error("Este aluno já está matriculado nesta turma.");
        const row = await tx.schoolEnrollment.create({
          data: {
            tenantId, classId: cohortId, studentId, contractedSessions: 0, purchasedSessions: 0,
            status: "ACTIVE", tuitionAmountCents, tuitionCycle: "MONTHLY",
            tuitionStatus: "SCHEDULED", tuitionNextDueDate: due ? utcDate(due) : null,
            contractTotalCents: 0, billingMode: "STUDENT", billingPersonId: studentId,
            asaasSyncStatus: "PENDING", createdById: userId,
          },
        });
        const course = await tx.schoolCourse.findFirst({ where: { id: cohort.courseId, tenantId }, select: { name: true } });
        const linkedContactId = await syncMainEnrollmentContact(tx, tenantId, student, course?.name ?? "", "ACTIVE");
        return { ...row, className: cohort.name, studentName: student.name, linkedContactId };
      });
    } catch (error) {
      this.rethrow(error);
    }
  }

  /**
   * Aula de turma presencial: data, matéria numerada ("Escatologia - Aula 2"),
   * professor titular, substituto só desta aula e chamada coletiva completa
   * marcada no início (START) ou no fim (END). Sem presença de professor.
   */
  async recordCohortLesson(body: Record<string, unknown>, tenantId: string, role: string, userId: string) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem registrar aulas da turma.");
    try {
      const classId = this.optionalUuid(body?.classId, "Turma");
      const subjectId = this.optionalUuid(body?.subjectId, "Matéria");
      if (!classId || !subjectId) throw new Error("Informe turma e matéria da aula.");
      const sessionDate = isoDate(body?.sessionDate);
      if (!sessionDate) throw new Error("Informe a data da aula no formato AAAA-MM-DD.");
      const lessonNumber = integer(body?.lessonNumber, 1, 500, "Número da aula");
      const phase = body?.attendancePhase === undefined || body.attendancePhase === ""
        ? "START"
        : inList(body.attendancePhase, ["START", "END"], "Momento da chamada");
      const rawAttendance = Array.isArray(body?.attendance) ? body.attendance : [];
      const entries = rawAttendance.map((entry: any) => ({
        studentId: this.optionalUuid(entry?.studentId, "Aluno") ?? "",
        status: String(entry?.status ?? ""),
      }));
      return await this.prisma.$transaction(async (tx: any) => {
        await this.lockTenant(tx, tenantId);
        const cohort = await this.find(tx, "schoolClass", { id: classId, tenantId, active: true }, "Turma");
        if (cohort.modality === "INDIVIDUAL") throw new Error("Aula de turma exige uma turma presencial, não um plano individual.");
        const subject = await this.find(tx, "schoolCourse", { id: subjectId, tenantId, kind: "SUBJECT", active: true }, "Matéria");
        if (subject.parentId !== cohort.courseId && subject.id !== cohort.courseId) {
          throw new Error("Esta matéria não pertence ao curso da turma.");
        }
        const teacherId = this.optionalUuid(body?.teacherId, "Professor") ?? cohort.teacherId;
        const teacher = await this.find(tx, "schoolPerson", { id: teacherId, tenantId, kind: "TEACHER", active: true }, "Professor");
        const substituteTeacherId = this.optionalUuid(body?.substituteTeacherId, "Professor substituto");
        let substitute: any = null;
        if (substituteTeacherId) {
          if (substituteTeacherId === teacherId) throw new Error("O substituto precisa ser diferente do professor titular.");
          substitute = await this.find(tx, "schoolPerson", { id: substituteTeacherId, tenantId, kind: "TEACHER", active: true }, "Professor substituto");
        }
        const enrollments = await tx.schoolEnrollment.findMany({
          where: { tenantId, classId, status: "ACTIVE" }, select: { studentId: true }, take: 1000,
        });
        validateCollectiveAttendance(enrollments.map((item: any) => item.studentId), entries);
        const title = lessonTitle(subject.name, lessonNumber);
        const data = {
          status: "HELD", subjectId, lessonNumber, title, teacherId,
          substituteTeacherId: substituteTeacherId ?? null,
          attendancePhase: phase, attendanceRecordedAt: new Date(), attendanceRecordedById: userId,
        };
        const existing = await tx.schoolSession.findFirst({
          where: { tenantId, classId, sessionDate: utcDate(sessionDate) },
        });
        const session = existing
          ? await tx.schoolSession.update({ where: { id: existing.id }, data })
          : await tx.schoolSession.create({
              data: { tenantId, classId, sessionDate: utcDate(sessionDate), createdById: userId, ...data },
            });
        for (const entry of entries) {
          const prior = await tx.schoolAttendance.findFirst({
            where: { tenantId, sessionId: session.id, personKind: "STUDENT", personId: entry.studentId },
          });
          if (prior) {
            await tx.schoolAttendance.update({
              where: { id: prior.id },
              data: { status: entry.status, recordedById: userId, recordedAt: new Date() },
            });
          } else {
            await tx.schoolAttendance.create({
              data: {
                tenantId, sessionId: session.id, personId: entry.studentId,
                personKind: "STUDENT", status: entry.status, recordedById: userId,
              },
            });
          }
        }
        return {
          session, className: cohort.name, subjectName: subject.name, title,
          teacherName: teacher.name, substituteTeacherName: substitute?.name ?? null,
          present: entries.filter((entry) => entry.status === "PRESENT").length,
          absent: entries.filter((entry) => entry.status !== "PRESENT").length,
        };
      });
    } catch (error) {
      this.rethrow(error);
    }
  }

  /** Presença de aluno ou professor em uma aula do tenant, com trava por tenant. */
  async recordAttendance(body: Record<string, unknown>, tenantId: string, role: string, userId: string) {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem registrar presença.");
    if (body?.paired === true) return this.recordPairedAttendance(body, tenantId, userId);
    try {
      const personKind = inList(body?.personKind, ATTENDANCE_PERSON_KINDS, "Tipo de pessoa");
      const personId = this.optionalUuid(body?.personId, "Pessoa");
      if (!personId) throw new Error("Informe a pessoa da presença.");
      const status = inList(body?.status, ATTENDANCE_STATUSES, "Status de presença");
      const note = optionalText(body?.note, 240, "Observação");
      return await this.prisma.$transaction(async (tx: any) => {
        await this.lockTenant(tx, tenantId);
        const session = await this.resolveSession(tx, tenantId, body, userId);
        const person = await this.find(tx, "schoolPerson", { id: personId, tenantId, kind: personKind, active: true }, "Pessoa");
        let enrollmentId: string | null = null;
        if (personKind === "STUDENT") {
          const enrollment = await tx.schoolEnrollment.findFirst({ where: { tenantId, classId: session.classId, studentId: personId } });
          if (!enrollment) throw new Error("Este aluno ainda não possui matrícula neste curso.");
          enrollmentId = enrollment.id;
        } else {
          const schoolClass = await this.find(tx, "schoolClass", { id: session.classId, tenantId }, "Plano do aluno");
          if (schoolClass.teacherId !== personId) throw new Error("Este professor não leciona neste plano.");
        }
        const duplicate = await tx.schoolAttendance.findFirst({
          where: { tenantId, sessionId: session.id, personKind, personId },
        });
        if (duplicate) throw new Error("Já existe presença registrada para esta pessoa nesta aula.");
        const record = await tx.schoolAttendance.create({
          data: {
            tenantId, sessionId: session.id, personId, personKind, status, note,
            recordedById: userId,
          },
        });
        if (session.status === "SCHEDULED" && status !== "CANCELLED") {
          await tx.schoolSession.update({ where: { id: session.id }, data: { status: "HELD" } });
        }
        return {
          record,
          sessionId: session.id,
          classId: session.classId,
          personName: person.name,
          balance: enrollmentId ? await this.balanceFor(tx, tenantId, enrollmentId) : null,
        };
      });
    } catch (error) {
      this.rethrow(error);
    }
  }

  /** Registra aluno e professor da mesma aula em uma única transação tenant-scoped. */
  async recordPairedAttendance(body: Record<string, unknown>, tenantId: string, userId: string) {
    try {
      const studentId = this.optionalUuid(body?.studentId, "Aluno");
      const teacherId = this.optionalUuid(body?.teacherId, "Professor");
      if (!studentId || !teacherId) throw new Error("Informe aluno e professor da aula.");
      const studentStatus = inList(body?.studentStatus ?? body?.status, ATTENDANCE_STATUSES, "Status do aluno");
      const teacherStatus = inList(body?.teacherStatus ?? body?.status, ATTENDANCE_STATUSES, "Status do professor");
      return await this.prisma.$transaction(async (tx: any) => {
        await this.lockTenant(tx, tenantId);
        const session = await this.resolveSession(tx, tenantId, body, userId);
        const student = await this.find(tx, "schoolPerson", { id: studentId, tenantId, kind: "STUDENT", active: true }, "Aluno");
        const teacher = await this.find(tx, "schoolPerson", { id: teacherId, tenantId, kind: "TEACHER", active: true }, "Professor");
        const schoolClass = await this.find(tx, "schoolClass", { id: session.classId, tenantId }, "Plano do aluno");
        if (schoolClass.teacherId !== teacherId) throw new Error("Este professor não leciona neste plano.");
        const enrollment = await this.find(tx, "schoolEnrollment", { tenantId, classId: session.classId, studentId }, "Matrícula");
        const records: any[] = [];
        for (const entry of [
          { personKind: "STUDENT", personId: studentId, status: studentStatus },
          { personKind: "TEACHER", personId: teacherId, status: teacherStatus },
        ]) {
          const duplicate = await tx.schoolAttendance.findFirst({
            where: { tenantId, sessionId: session.id, personKind: entry.personKind, personId: entry.personId },
          });
          if (duplicate) throw new Error("Já existe presença registrada para esta pessoa nesta aula.");
          records.push(await tx.schoolAttendance.create({
            data: {
              tenantId, sessionId: session.id, personId: entry.personId,
              personKind: entry.personKind, status: entry.status,
              note: optionalText(body?.note, 240, "Observação"), recordedById: userId,
            },
          }));
        }
        if (session.status === "SCHEDULED" && studentStatus !== "CANCELLED" && teacherStatus !== "CANCELLED") {
          await tx.schoolSession.update({ where: { id: session.id }, data: { status: "HELD" } });
        }
        return {
          records,
          sessionId: session.id,
          classId: session.classId,
          studentName: student.name,
          teacherName: teacher.name,
          balance: await this.balanceFor(tx, tenantId, enrollment.id),
        };
      });
    } catch (error) {
      this.rethrow(error);
    }
  }

  /** Pasta do drive da empresa com as capas padrão importadas. */
  private async ensureCourseCoverFolder(tx: any, tenantId: string) {
    let current = "";
    for (const part of COURSE_COVER_FOLDER.split("/").filter(Boolean)) {
      current += "/" + part;
      const existing = await tx.siteFolder.findFirst({ where: { tenantId, path: current }, select: { id: true } });
      if (!existing) await tx.siteFolder.create({ data: { tenantId, path: current } });
    }
  }

  /** Copia as capas publicadas com o app para o drive do tenant atual.
   * Idempotente e estritamente tenant-scoped: nunca lê nem copia arquivo de outra empresa.
   * Devolve `arquivo.jpg -> /api/backend/sites/assets/<id>/content`.
   */
  private async ensureCourseCoverAssets(
    tx: any,
    tenantId: string,
    items: ReadonlyArray<{ imageUrl: string }>,
  ): Promise<Map<string, string>> {
    const files = [...new Set(items.map((item) => defaultCoverFileName(item.imageUrl)).filter((file): file is string => Boolean(file)))];
    const urls = new Map<string, string>();
    let folderReady = false;
    for (const file of files) {
      const existing = await tx.siteAsset.findFirst({
        where: { tenantId, folder: COURSE_COVER_FOLDER, name: file, mimeType: "image/jpeg" },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      let id = existing?.id as string | undefined;
      if (!id) {
        const cover = await readCourseCover(file);
        if (!cover) continue;
        if (!folderReady) {
          await this.ensureCourseCoverFolder(tx, tenantId);
          folderReady = true;
        }
        const asset = await tx.siteAsset.create({
          data: {
            tenantId,
            name: file,
            kind: "image",
            folder: COURSE_COVER_FOLDER,
            mimeType: "image/jpeg",
            width: cover.width,
            height: cover.height,
            bytes: Uint8Array.from(cover.bytes),
          },
          select: { id: true },
        });
        id = asset.id;
      }
      urls.set(file, `/api/backend/sites/assets/${id}/content`);
    }
    return urls;
  }

  /** Cadastra no tenant os cursos iniciais do segmento, sem sobrescrever o catálogo existente.
   * Idempotente: cursos com o mesmo nome permanecem como estão, exceto a capa padrão
   * antiga (SVG embutido, arte do placehold.co ou vazia), que passa a apontar para a arte publicada
   * já importada no drive da empresa (visível no gerenciador de arquivos).
   * `forceCovers` só é usado por uma ação explícita da pessoa e troca as capas dos
   * cursos padrão mesmo quando o valor gravado é outro.
   * Nenhuma ação externa é executada.
   */
  async seedDefaultCourses(tenantId: string, role: string, userId: string, options: { forceCovers?: boolean } = {}): Promise<{ created: number; updated: number; total: number; courses: any[] }> {
    if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem gerenciar a escola.");
    // Catálogo padrão é exclusivo da escola de música (Fermata). Escola
    // acadêmica (Faeter) ou segmento desconhecido: nada é criado nem
    // alterado — os cursos são cadastrados pela própria escola.
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { integrations: true },
    });
    if (segmentIdFromIntegrations(tenant?.integrations) !== "music-school") {
      const courses = await this.prisma.schoolCourse.findMany({
        where: { tenantId, kind: "COURSE" },
        orderBy: { name: "asc" },
        take: 100,
      });
      return { created: 0, updated: 0, total: 0, courses };
    }
    const defaults = musicSchoolDefaultCourses();
    return this.prisma.$transaction(async (tx: any) => {
      await this.lockTenant(tx, tenantId);
      const coverAssets = await this.ensureCourseCoverAssets(tx, tenantId, defaults);
      const coverFor = (item: (typeof defaults)[number]) => {
        const file = defaultCoverFileName(item.imageUrl);
        return (file ? coverAssets.get(file) : null) ?? item.imageUrl;
      };
      const importedCovers = new Set(coverAssets.values());
      let created = 0;
      let updated = 0;
      for (const item of defaults) {
        const existing = await tx.schoolCourse.findFirst({
          where: { tenantId, kind: item.kind, name: item.name },
        });
        if (!existing) {
          await tx.schoolCourse.create({
            data: {
              tenantId,
              kind: item.kind,
              name: item.name,
              active: true,
              level: item.level,
              durationLabel: item.durationLabel,
              tuitionAmountCents: item.tuitionAmountCents,
              imageUrl: coverFor(item),
              summary: item.summary,
              whatWillBeTaught: (item as { whatWillBeTaught?: string | null }).whatWillBeTaught ?? null,
              createdById: userId,
            },
          });
          created += 1;
          continue;
        }
        // Só troca a arte padrão; foto enviada pelo dono fica intacta,
        // salvo quando a própria pessoa pede a restauração explícita das capas.
        const current = (existing.imageUrl ?? "").trim();
        const replaceCover = options.forceCovers === true
          || isPlaceholderCourseImage(current)
          || defaultCoverFileName(current) !== null
          || importedCovers.has(current);
        if (replaceCover && existing.imageUrl !== coverFor(item)) {
          await tx.schoolCourse.update({ where: { id: existing.id }, data: { imageUrl: coverFor(item) } });
          updated += 1;
        }
      }
      const stored = await tx.schoolCourse.findMany({
        where: { tenantId, kind: "COURSE" },
        orderBy: { name: "asc" },
        take: 100,
      });
      const ordered = defaults
        .map((item) => stored.find((course) => course.name === item.name))
        .filter((course): course is (typeof stored)[number] => Boolean(course));
      return { created, updated, total: defaults.length, courses: ordered.length ? ordered : stored };
    });
  }
}
