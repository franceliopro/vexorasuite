import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Post, Query, Req, UseGuards } from "@nestjs/common";
import { createHash } from "node:crypto";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import {
  buildPdf,
  companyAutofill,
  companyHeader,
  parseDocumentHeader,
  renderTemplate,
} from "../../operations/document-helpers";
import { documentSeedsForSegment } from "../../operations/document-seeds";
import { looseCourseParticipations } from "../../operations/loose-course-leads";
import { WahaService } from "../../operations/waha.service";
import { PrismaService } from "../../prisma/prisma.service";
import {
  buildCertificatePdf,
  certificateKey,
  ejaApprovalKey,
  isCompletedEnrollment,
  normalizeCalibration,
  normalizeCompetence,
  normalizeEjaCourse,
} from "./faeter-ops";

const MANAGER_ROLES = ["OWNER", "ADMIN", "MANAGER"];
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

/**
 * Operação Faeter: aprovação EJA (PDF do modelo editável + WhatsApp
 * idempotente) e certificado em lote sobre papel pré-impresso calibrado.
 * Tudo tenant-scoped; falha de canal é registrada e devolvida como falha —
 * nenhum envio é fingido. A arte final do EJA/certificado é do modelo
 * editável em Documentos; aqui só entram as variáveis.
 */
@UseGuards(AuthGuard)
@Controller("school/faeter-ops")
export class FaeterOpsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly waha: WahaService,
  ) {}

  private assertManager(req: AuthenticatedRequest) {
    if (!MANAGER_ROLES.includes(req.user.role)) {
      throw new ForbiddenException("Somente responsáveis pela escola operam EJA e certificados.");
    }
  }

  /** Modelo editável do tenant; sem seed ainda, usa o texto padrão do perfil escola. */
  private async template(tenantId: string, kind: "EJA_APPROVAL" | "CERTIFICATE") {
    const row = await this.prisma.documentTemplate.findFirst({
      where: { tenantId, kind },
      orderBy: { updatedAt: "desc" },
    });
    if (row) return { body: row.body, header: row.header, source: "modelo-editavel" as const, id: row.id };
    const seed = documentSeedsForSegment("school").find((item) => item.kind === kind);
    if (!seed) throw new NotFoundException(`Modelo ${kind} não encontrado.`);
    return { body: seed.body, header: seed.header as unknown, source: "padrao-escola" as const, id: null };
  }

  private async companyValues(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true, integrations: true },
    });
    if (!tenant) throw new NotFoundException("Empresa não encontrada.");
    return {
      tenant,
      values: {
        ...companyAutofill(tenant.integrations, tenant.name),
        data: new Date().toLocaleDateString("pt-BR"),
      },
    };
  }

  private async audit(tenantId: string, userId: string, action: string, entityId: string, details: Record<string, unknown>) {
    await this.prisma.auditLog.create({
      data: { tenantId, userId, action, entityType: "school_document_issuance", entityId, details: details as any },
    });
  }

  /** Participantes concluídos por curso/turma (matrículas) e curso solto (contatos). */
  @Get("certificate-candidates")
  async certificateCandidates(
    @Req() req: AuthenticatedRequest,
    @Query("courseId") courseId?: string,
    @Query("classId") classId?: string,
    @Query("courseName") courseName?: string,
    @Query("edition") edition?: string,
  ) {
    this.assertManager(req);
    const tenantId = req.user.tenantId;
    const classes = await this.prisma.schoolClass.findMany({
      where: { tenantId, ...(courseId ? { courseId } : {}), ...(classId ? { id: classId } : {}) },
      select: { id: true, name: true, courseId: true, modality: true },
      take: 200,
    });
    const courses = await this.prisma.schoolCourse.findMany({
      where: { tenantId, id: { in: [...new Set(classes.map((item) => item.courseId))] } },
      select: { id: true, name: true },
    });
    const courseNameOf = new Map(courses.map((course) => [course.id, course.name]));
    const enrollments = classes.length
      ? await this.prisma.schoolEnrollment.findMany({
        where: { tenantId, classId: { in: classes.map((item) => item.id) } },
        select: { id: true, classId: true, studentId: true, status: true },
        take: 1000,
      })
      : [];
    const [people, progress]: [Array<{ id: string; name: string }>, Array<{ enrollmentId: string; status: string }>] = await Promise.all([
      enrollments.length
        ? this.prisma.schoolPerson.findMany({
          where: { tenantId, id: { in: [...new Set(enrollments.map((item) => item.studentId))] } },
          select: { id: true, name: true },
        })
        : [],
      enrollments.length
        ? this.prisma.schoolSubjectProgress.findMany({
          where: { tenantId, enrollmentId: { in: enrollments.map((item) => item.id) } },
          select: { enrollmentId: true, status: true },
          take: 5000,
        })
        : [],
    ]);
    const nameOf = new Map(people.map((person) => [person.id, person.name]));
    const progressOf = new Map<string, string[]>();
    for (const row of progress) progressOf.set(row.enrollmentId, [...(progressOf.get(row.enrollmentId) ?? []), row.status]);
    const classOf = new Map(classes.map((item) => [item.id, item]));
    const enrollmentCandidates = enrollments.flatMap((enrollment) => {
      const completed = isCompletedEnrollment(enrollment.status, progressOf.get(enrollment.id) ?? []);
      if (!completed) return [];
      const schoolClass = classOf.get(enrollment.classId);
      return [{
        kind: "enrollment" as const,
        id: enrollment.id,
        name: nameOf.get(enrollment.studentId) ?? "Aluno",
        courseName: courseNameOf.get(schoolClass?.courseId ?? "") ?? courseName ?? "",
        cohort: schoolClass?.name ?? "",
        completed: true,
      }];
    });

    let contactCandidates: Array<Record<string, unknown>> = [];
    if (courseName?.trim()) {
      const contacts = await this.prisma.contact.findMany({
        where: { tenantId },
        select: { id: true, name: true, metadata: true },
        take: 1000,
      });
      contactCandidates = contacts.flatMap((contact) => {
        const participation = looseCourseParticipations(contact.metadata).find((item) =>
          item.courseName.toLocaleLowerCase("pt-BR") === courseName.trim().toLocaleLowerCase("pt-BR")
          && (!edition || item.edition === edition)
          && item.completedAt);
        if (!participation) return [];
        return [{
          kind: "contact" as const, id: contact.id, name: contact.name,
          courseName: participation.courseName, cohort: participation.edition ?? "", completed: true,
        }];
      });
    }
    return {
      candidates: [...enrollmentCandidates, ...contactCandidates],
      note: "Concluído = todas as matérias COMPLETED (matrícula) ou participação de curso solto marcada como concluída.",
    };
  }

  /** Histórico de emissões (EJA e certificados), mais recentes primeiro. */
  @Get("issuances")
  async issuances(@Req() req: AuthenticatedRequest, @Query("kind") kind?: string) {
    this.assertManager(req);
    return this.prisma.schoolDocumentIssuance.findMany({
      where: { tenantId: req.user.tenantId, ...(kind ? { kind } : {}) },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  }

  /**
   * Aprovação EJA: PDF nome + curso (Ensino Médio/Completo) do modelo
   * editável, enviado por WhatsApp uma vez por aluno/curso/competência.
   * Repetição devolve alreadySent; falha devolve sent=false com o erro e
   * o PDF gerado, sem registrar envio que não aconteceu.
   */
  @Post("eja-approval")
  async ejaApproval(@Req() req: AuthenticatedRequest, @Body() body: any) {
    this.assertManager(req);
    const tenantId = req.user.tenantId;
    let course;
    let competence: string;
    try {
      course = normalizeEjaCourse(body?.course);
      competence = normalizeCompetence(body?.competence);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Dados EJA inválidos.");
    }
    const subject = await this.resolveSubject(tenantId, body);
    const phone = (subject.phone || "").replace(/\D/g, "");
    const baseKey = ejaApprovalKey(subject.id, course, competence);
    const existing = await this.prisma.schoolDocumentIssuance.findFirst({
      where: { tenantId, idempotencyKey: baseKey },
    });
    if (existing?.status === "SENT" && body?.force !== true) {
      return { sent: true, alreadySent: true, issuanceId: existing.id, messageId: existing.messageId, course, competence };
    }
    const key = body?.force === true && existing?.status === "SENT"
      ? `${baseKey}:reissue:${Date.now()}` : baseKey;

    const [template, company] = await Promise.all([
      this.template(tenantId, "EJA_APPROVAL"),
      this.companyValues(tenantId),
    ]);
    const content = renderTemplate(template.body, {
      ...company.values,
      nome_cliente: subject.name,
      curso_eja: course,
      curso: course,
    });
    const pdf = await buildPdf("Aprovação de documentos — EJA", content,
      companyHeader(company.tenant.integrations, company.tenant.name),
      { headerConfig: parseDocumentHeader(template.header), values: company.values });
    const filename = `aprovacao-eja-${subject.name.replace(/[^\p{L}\p{N}]+/gu, "-")}.pdf`;
    const issuance = await this.prisma.schoolDocumentIssuance.upsert({
      where: { tenantId_idempotencyKey: { tenantId, idempotencyKey: key } },
      create: {
        tenantId, kind: "EJA_APPROVAL", idempotencyKey: key, subjectId: subject.id,
        subjectName: subject.name, courseName: course, competence, status: "GENERATED",
        contentHash: hash(content), createdById: req.user.sub,
        details: { templateSource: template.source, templateId: template.id },
      },
      update: { status: "GENERATED", error: null, contentHash: hash(content) },
    });

    const fail = async (error: string) => {
      await this.prisma.schoolDocumentIssuance.update({
        where: { id: issuance.id },
        data: { status: "FAILED", error: error.slice(0, 500) },
      });
      await this.audit(tenantId, req.user.sub, "school_eja_approval.failed", issuance.id,
        { subjectId: subject.id, course, competence, error: error.slice(0, 240) });
      return {
        sent: false, alreadySent: false, issuanceId: issuance.id, course, competence,
        error, filename, contentBase64: pdf.toString("base64"),
      };
    };
    if (!phone) return fail("Aluno sem telefone de WhatsApp cadastrado; PDF gerado, nada foi enviado.");
    try {
      this.waha.assertConfigured();
    } catch (error) {
      return fail(error instanceof Error ? error.message : "WhatsApp não configurado; PDF gerado, nada foi enviado.");
    }
    const channel = await this.prisma.channelConnection.findFirst({
      where: { tenantId, isActive: true, status: "CONNECTED" },
      orderBy: { updatedAt: "desc" },
    });
    if (!channel) return fail("Nenhuma sessão de WhatsApp conectada nesta empresa; PDF gerado, nada foi enviado.");
    try {
      const messageId = await this.waha.sendMedia(channel as any, `${phone}@c.us`, "file", {
        mimetype: "application/pdf",
        filename,
        base64: pdf.toString("base64"),
        caption: `Olá, ${subject.name}! Seus documentos foram aprovados para o curso ${course} (EJA). Segue o PDF.`,
      });
      if (!messageId) return fail("WhatsApp não confirmou o envio (sem id de mensagem).");
      await this.prisma.schoolDocumentIssuance.update({
        where: { id: issuance.id },
        data: { status: "SENT", messageId, error: null, sentAt: new Date() },
      });
      await this.audit(tenantId, req.user.sub, "school_eja_approval.sent", issuance.id,
        { subjectId: subject.id, course, competence, messageId });
      return { sent: true, alreadySent: false, issuanceId: issuance.id, messageId, course, competence, filename };
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Falha no envio do PDF pelo WhatsApp.");
    }
  }

  private async resolveSubject(tenantId: string, body: any) {
    if (typeof body?.studentId === "string" && body.studentId) {
      const student = await this.prisma.schoolPerson.findFirst({
        where: { id: body.studentId, tenantId, kind: "STUDENT" },
        select: { id: true, name: true, phone: true },
      });
      if (!student) throw new NotFoundException("Aluno não encontrado nesta empresa.");
      return student;
    }
    if (typeof body?.contactId === "string" && body.contactId) {
      const contact = await this.prisma.contact.findFirst({
        where: { id: body.contactId, tenantId },
        select: { id: true, name: true, phone: true },
      });
      if (!contact) throw new NotFoundException("Contato não encontrado nesta empresa.");
      return contact;
    }
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
    if (!name) throw new BadRequestException("Informe o aluno (studentId, contactId ou nome + telefone).");
    return { id: `manual:${hash(`${name}:${phone.replace(/\D/g, "")}`).slice(0, 24)}`, name, phone };
  }

  /**
   * Certificado em lote: PDF multipágina (1 aluno/página) só com o texto
   * variável do modelo, na calibragem em mm informada. testPage gera uma
   * página de calibragem sem gravar histórico. Quem já tem certificado
   * emitido para o curso/turma é excluído e listado em duplicates
   * (force=true reemite e grava nova linha de histórico).
   */
  @Post("certificates/batch")
  async certificateBatch(@Req() req: AuthenticatedRequest, @Body() body: any) {
    this.assertManager(req);
    const tenantId = req.user.tenantId;
    let calibration;
    try {
      calibration = normalizeCalibration(body?.calibration);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Calibragem inválida.");
    }
    const courseName = typeof body?.courseName === "string" ? body.courseName.trim() : "";
    if (!courseName) throw new BadRequestException("Informe o curso do certificado.");
    const cohort = typeof body?.cohort === "string" ? body.cohort.trim() : "";
    const [template, company] = await Promise.all([
      this.template(tenantId, "CERTIFICATE"),
      this.companyValues(tenantId),
    ]);
    const renderFor = (name: string) => renderTemplate(template.body, {
      ...company.values,
      nome_cliente: name,
      curso: courseName,
      periodo: typeof body?.period === "string" ? body.period : "",
      carga_horaria: typeof body?.workload === "string" ? body.workload : "",
    });

    if (body?.testPage === true) {
      const pdf = await buildCertificatePdf([renderFor("Nome do Aluno (página teste)")], calibration);
      return {
        testPage: true, generated: 1, duplicates: [], calibration,
        filename: "certificado-pagina-teste.pdf", contentBase64: pdf.toString("base64"),
      };
    }

    const requested: Array<{ kind: string; id: string }> = Array.isArray(body?.participants)
      ? body.participants.slice(0, 200).flatMap((item: any) =>
        item && typeof item.id === "string" && ["enrollment", "contact"].includes(item.kind)
          ? [{ kind: item.kind, id: item.id }] : [])
      : [];
    if (!requested.length) throw new BadRequestException("Selecione ao menos um participante concluído.");

    const participants = await this.resolveParticipants(tenantId, requested, courseName);
    const duplicates: Array<{ id: string; name: string; issuanceId: string }> = [];
    const included: typeof participants = [];
    for (const participant of participants) {
      const key = certificateKey(participant.kind, participant.id, courseName, cohort || participant.cohort);
      const existing = await this.prisma.schoolDocumentIssuance.findFirst({
        where: { tenantId, idempotencyKey: key, status: { in: ["GENERATED", "SENT"] } },
      });
      if (existing && body?.force !== true) {
        duplicates.push({ id: participant.id, name: participant.name, issuanceId: existing.id });
      } else {
        included.push({ ...participant, key: existing ? `${key}:reissue:${Date.now()}` : key });
      }
    }
    if (!included.length) {
      return { testPage: false, generated: 0, duplicates, calibration, filename: null, contentBase64: null };
    }
    const pages = included.map((participant) => renderFor(participant.name));
    const pdf = await buildCertificatePdf(pages, calibration);
    const issuanceIds: string[] = [];
    for (const [index, participant] of included.entries()) {
      const row = await this.prisma.schoolDocumentIssuance.create({
        data: {
          tenantId, kind: "CERTIFICATE", idempotencyKey: participant.key,
          subjectId: participant.id, subjectName: participant.name, courseName,
          competence: cohort || participant.cohort || null, status: "GENERATED",
          contentHash: hash(pages[index]!), createdById: req.user.sub,
          details: { calibration, templateSource: template.source, templateId: template.id, participantKind: participant.kind },
        },
      });
      issuanceIds.push(row.id);
    }
    await this.audit(tenantId, req.user.sub, "school_certificate.batch_generated", issuanceIds[0]!,
      { courseName, cohort, generated: included.length, duplicates: duplicates.length });
    return {
      testPage: false, generated: included.length, duplicates, calibration, issuanceIds,
      filename: `certificados-${courseName.replace(/[^\p{L}\p{N}]+/gu, "-")}.pdf`,
      contentBase64: pdf.toString("base64"),
    };
  }

  /** Revalida conclusão no servidor: seleção da UI nunca é confiável sozinha. */
  private async resolveParticipants(
    tenantId: string,
    requested: Array<{ kind: string; id: string }>,
    courseName: string,
  ) {
    const out: Array<{ kind: string; id: string; name: string; cohort: string; key: string }> = [];
    for (const item of requested) {
      if (item.kind === "enrollment") {
        const enrollment = await this.prisma.schoolEnrollment.findFirst({
          where: { id: item.id, tenantId },
          select: { id: true, classId: true, studentId: true, status: true },
        });
        if (!enrollment) throw new NotFoundException("Matrícula não encontrada nesta empresa.");
        const progress = await this.prisma.schoolSubjectProgress.findMany({
          where: { tenantId, enrollmentId: enrollment.id },
          select: { status: true },
        });
        if (!isCompletedEnrollment(enrollment.status, progress.map((row) => row.status))) {
          throw new BadRequestException("Participante selecionado ainda não concluiu o curso.");
        }
        const [student, schoolClass] = await Promise.all([
          this.prisma.schoolPerson.findFirst({ where: { id: enrollment.studentId, tenantId }, select: { name: true } }),
          this.prisma.schoolClass.findFirst({ where: { id: enrollment.classId, tenantId }, select: { name: true } }),
        ]);
        out.push({ kind: item.kind, id: item.id, name: student?.name ?? "Aluno", cohort: schoolClass?.name ?? "", key: "" });
      } else {
        const contact = await this.prisma.contact.findFirst({
          where: { id: item.id, tenantId },
          select: { id: true, name: true, metadata: true },
        });
        if (!contact) throw new NotFoundException("Contato não encontrado nesta empresa.");
        const participation = looseCourseParticipations(contact.metadata).find((entry) =>
          entry.courseName.toLocaleLowerCase("pt-BR") === courseName.toLocaleLowerCase("pt-BR") && entry.completedAt);
        if (!participation) {
          throw new BadRequestException(`Participante ainda não concluiu ${courseName}.`);
        }
        out.push({ kind: item.kind, id: item.id, name: contact.name, cohort: participation.edition ?? "", key: "" });
      }
    }
    return out;
  }
}
