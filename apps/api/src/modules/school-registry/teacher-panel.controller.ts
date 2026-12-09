import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { createHash, randomInt } from "node:crypto";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { WahaService } from "../../operations/waha.service";
import { PrismaService } from "../../prisma/prisma.service";
import PDFDocument from "pdfkit";

const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");
type Question = { id: string; prompt: string; options: string[]; correctIndex: number };
const MANAGER_ROLES = ["OWNER", "ADMIN", "MANAGER"];

/**
 * Painel do professor Faeter: apresentação sincronizada + prova da matéria.
 * Isolamento: toda leitura/escrita é escopada por tenantId da sessão; o aluno
 * é resolvido pelo e-mail do login vinculado ao cadastro escolar (nunca por
 * studentId livre do cliente, exceto responsável lançando em nome do aluno
 * da própria empresa/turma). Gabarito só aparece para responsável ou depois
 * que a prova é encerrada. Entrega do PDF por WhatsApp é idempotente por
 * conteúdo (respostas+nota+status) e falha fica registrada, nunca fingida.
 */
@Controller("school-teacher")
export class TeacherPanelController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly waha: WahaService,
  ) {}

  private assertManager(req: AuthenticatedRequest) {
    if (!MANAGER_ROLES.includes(req.user.role)) {
      throw new ForbiddenException("Somente responsáveis pela escola podem gerenciar apresentação e provas.");
    }
  }

  // ---------- Apresentação ----------

  @UseGuards(AuthGuard)
  @Post("presentation-sessions")
  async createSession(@Req() req: AuthenticatedRequest, @Body() body: any) {
    this.assertManager(req);
    const code = String(randomInt(100000, 1000000));
    const session = await this.prisma.schoolPresentationSession.create({
      data: {
        tenantId: req.user.tenantId,
        title: String(body?.title || "Apresentação").slice(0, 160),
        materialUrl: typeof body?.materialUrl === "string" ? body.materialUrl.slice(0, 500) : null,
        slideCount: Math.min(500, Math.max(1, Number(body?.slideCount) || 1)),
        notes: Array.isArray(body?.notes) ? body.notes.slice(0, 500).map((n: unknown) => String(n).slice(0, 1000)) : [],
        codeHash: hashCode(code),
        expiresAt: new Date(Date.now() + 6 * 60 * 60 * 1000),
        createdById: req.user.sub,
      },
    });
    await this.audit(req, "school_presentation.created", "school_presentation_session", session.id, { title: session.title });
    return { id: session.id, code, title: session.title, slideCount: session.slideCount, currentSlide: 1, expiresAt: session.expiresAt, controlPath: `/controle-apresentacao/${session.id}?code=${code}` };
  }

  @UseGuards(AuthGuard)
  @Get("presentation-sessions/:id")
  async sessionState(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    const s = await this.prisma.schoolPresentationSession.findFirst({ where: { id, tenantId: req.user.tenantId } });
    if (!s) throw new NotFoundException("Sessão não encontrada.");
    return this.state(s);
  }

  /** Controle mobile público: só com o código da sessão, dentro da validade. */
  @Get("presentation-public/:id/state")
  async publicState(@Param("id") id: string, @Query("code") code: string) {
    return this.state(await this.byCode(id, code));
  }

  @Post("presentation-public/:id/control")
  async publicControl(@Param("id") id: string, @Body() body: any) {
    const s = await this.byCode(id, String(body?.code || ""));
    const delta = body?.action === "next" ? 1 : body?.action === "prev" ? -1 : 0;
    const target = delta ? s.currentSlide + delta : Number(body?.slide) || s.currentSlide;
    const updated = await this.prisma.schoolPresentationSession.update({
      where: { id: s.id },
      data: { currentSlide: Math.min(s.slideCount, Math.max(1, target)) },
    });
    return this.state(updated);
  }

  private async byCode(id: string, code: string) {
    const s = await this.prisma.schoolPresentationSession.findUnique({ where: { id } });
    if (!s || s.codeHash !== hashCode(code || "")) throw new ForbiddenException("Código inválido.");
    if (s.expiresAt < new Date()) throw new ForbiddenException("Sessão expirada. Gere um novo código.");
    return s;
  }
  private state(s: any) {
    const notes = Array.isArray(s.notes) ? s.notes : [];
    return { id: s.id, title: s.title, materialUrl: s.materialUrl, slideCount: s.slideCount, currentSlide: s.currentSlide, nextSlide: Math.min(s.slideCount, s.currentSlide + 1), note: notes[s.currentSlide - 1] || "", expiresAt: s.expiresAt };
  }

  // ---------- Prova: professor ----------

  @UseGuards(AuthGuard)
  @Get("classes")
  async listClasses(@Req() req: AuthenticatedRequest) {
    this.assertManager(req);
    const classes = await this.prisma.schoolClass.findMany({
      where: { tenantId: req.user.tenantId, active: true },
      select: { id: true, name: true, courseId: true, modality: true, startDate: true },
      orderBy: { name: "asc" },
      take: 200,
    });
    const courses = classes.length
      ? await this.prisma.schoolCourse.findMany({ where: { tenantId: req.user.tenantId, id: { in: classes.map((c) => c.courseId) } }, select: { id: true, name: true } })
      : [];
    const courseName = new Map(courses.map((c) => [c.id, c.name]));
    return classes.map((c) => ({ ...c, courseName: courseName.get(c.courseId) || null }));
  }

  @UseGuards(AuthGuard)
  @Get("exams")
  async listExams(@Req() req: AuthenticatedRequest) {
    this.assertManager(req);
    const exams = await this.prisma.schoolExam.findMany({ where: { tenantId: req.user.tenantId }, orderBy: { createdAt: "desc" }, take: 100 });
    return Promise.all(exams.map(async (exam) => ({ ...exam, className: await this.className(req.user.tenantId, exam.classId) })));
  }

  @UseGuards(AuthGuard)
  @Post("exams")
  async createExam(@Req() req: AuthenticatedRequest, @Body() body: any) {
    this.assertManager(req);
    const questions = this.parseQuestions(body?.questions);
    const classId = await this.validClassId(req.user.tenantId, body?.classId);
    const exam = await this.prisma.schoolExam.create({
      data: { tenantId: req.user.tenantId, classId, subjectTitle: String(body?.subjectTitle || "Matéria").slice(0, 160), title: String(body?.title || "Prova").slice(0, 160), questions: questions as any, createdById: req.user.sub },
    });
    await this.audit(req, "school_exam.created", "school_exam", exam.id, { classId, subjectTitle: exam.subjectTitle, questions: questions.length });
    return exam;
  }

  @UseGuards(AuthGuard)
  @Patch("exams/:id")
  async updateExam(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: any) {
    this.assertManager(req);
    const exam = await this.ownExam(req, id);
    if (exam.status !== "DRAFT") throw new ForbiddenException("Só prova em rascunho pode ser editada. Encerre e crie outra para corrigir questões.");
    const data: any = {};
    if (body?.subjectTitle !== undefined) data.subjectTitle = String(body.subjectTitle).slice(0, 160);
    if (body?.title !== undefined) data.title = String(body.title).slice(0, 160);
    if (body?.classId !== undefined) data.classId = await this.validClassId(req.user.tenantId, body.classId);
    if (body?.questions !== undefined) data.questions = this.parseQuestions(body.questions);
    const updated = await this.prisma.schoolExam.update({ where: { id: exam.id }, data });
    await this.audit(req, "school_exam.updated", "school_exam", exam.id, { fields: Object.keys(data) });
    return updated;
  }

  @UseGuards(AuthGuard)
  @Post("exams/:id/release")
  async releaseExam(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    this.assertManager(req);
    const exam = await this.ownExam(req, id);
    if (!(exam.questions as unknown as Question[]).length) throw new BadRequestException("Prova sem questões não pode ser liberada.");
    const updated = await this.prisma.schoolExam.update({ where: { id: exam.id }, data: { status: "RELEASED", releasedAt: new Date(), closedAt: null } });
    await this.audit(req, "school_exam.released", "school_exam", exam.id, { classId: exam.classId });
    return updated;
  }

  @UseGuards(AuthGuard)
  @Post("exams/:id/close")
  async closeExam(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    this.assertManager(req);
    const exam = await this.ownExam(req, id);
    const updated = await this.prisma.schoolExam.update({ where: { id: exam.id }, data: { status: "CLOSED", closedAt: new Date() } });
    await this.audit(req, "school_exam.closed", "school_exam", exam.id, { classId: exam.classId });
    // PDF final (com revisão/gabarito) para quem entregou; idempotente por conteúdo.
    const attempts = await this.prisma.schoolExamAttempt.findMany({ where: { tenantId: req.user.tenantId, examId: exam.id, submittedAt: { not: null } } });
    const pdfDelivery = { sent: 0, failed: 0, skipped: 0 };
    for (const attempt of attempts) {
      const result = await this.deliverAttemptPdf(req.user.tenantId, updated, attempt, false);
      if (result.sent && !result.alreadySent) pdfDelivery.sent++;
      else if (result.sent) pdfDelivery.skipped++;
      else pdfDelivery.failed++;
    }
    return { ...updated, pdfDelivery };
  }

  // ---------- Prova: aluno ----------

  /** Provas liberadas/encerradas das turmas do aluno logado, sem gabarito antes do encerramento. */
  @UseGuards(AuthGuard)
  @Get("exams-available")
  async availableExams(@Req() req: AuthenticatedRequest) {
    const student = await this.linkedStudent(req);
    if (!student) throw new ForbiddenException("Seu login não está vinculado a um cadastro de aluno nesta empresa (mesmo e-mail). Fale com a secretaria.");
    const enrollments = await this.prisma.schoolEnrollment.findMany({ where: { tenantId: req.user.tenantId, studentId: student.id, status: "ACTIVE" }, select: { classId: true } });
    const classIds = enrollments.map((e) => e.classId);
    const exams = await this.prisma.schoolExam.findMany({
      where: { tenantId: req.user.tenantId, status: { in: ["RELEASED", "CLOSED"] }, OR: [{ classId: null }, { classId: { in: classIds } }] },
      orderBy: { releasedAt: "desc" },
      take: 50,
    });
    const attempts = exams.length
      ? await this.prisma.schoolExamAttempt.findMany({ where: { tenantId: req.user.tenantId, studentId: student.id, examId: { in: exams.map((e) => e.id) } } })
      : [];
    const attemptByExam = new Map(attempts.map((a) => [a.examId, a]));
    return {
      student: { id: student.id, name: student.name },
      exams: exams.map((exam) => {
        const attempt = attemptByExam.get(exam.id);
        return {
          id: exam.id, subjectTitle: exam.subjectTitle, title: exam.title, status: exam.status,
          classId: exam.classId, releasedAt: exam.releasedAt, closedAt: exam.closedAt,
          questionCount: (exam.questions as unknown as Question[]).length,
          submittedAt: attempt?.submittedAt || null,
          score: attempt?.submittedAt ? attempt.score : null,
          pdfDeliveryStatus: attempt?.pdfDeliveryStatus || null,
        };
      }),
    };
  }

  @UseGuards(AuthGuard)
  @Get("exams/:id")
  async getExam(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    const exam = await this.ownExam(req, id);
    const questions = exam.questions as unknown as Question[];
    if (MANAGER_ROLES.includes(req.user.role)) return { ...exam, className: await this.className(req.user.tenantId, exam.classId) };
    const student = await this.linkedStudent(req);
    if (!student) throw new ForbiddenException("Seu login não está vinculado a um cadastro de aluno nesta empresa.");
    if (exam.status === "DRAFT") throw new ForbiddenException("Prova ainda não liberada.");
    await this.assertStudentInExam(req.user.tenantId, exam, student.id);
    const attempt = await this.prisma.schoolExamAttempt.findFirst({ where: { tenantId: req.user.tenantId, examId: exam.id, studentId: student.id } });
    const closed = exam.status === "CLOSED";
    return {
      id: exam.id, subjectTitle: exam.subjectTitle, title: exam.title, status: exam.status, classId: exam.classId,
      releasedAt: exam.releasedAt, closedAt: exam.closedAt,
      questions: closed ? questions : questions.map(({ correctIndex: _correct, ...q }) => q),
      attempt: attempt ? { answers: attempt.answers, score: attempt.score, submittedAt: attempt.submittedAt, pdfDeliveryStatus: attempt.pdfDeliveryStatus } : null,
    };
  }

  @UseGuards(AuthGuard)
  @Post("exams/:id/submit")
  async submitExam(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: any) {
    const exam = await this.ownExam(req, id);
    if (exam.status !== "RELEASED") throw new ForbiddenException("Prova não está liberada.");
    const student = await this.resolveSubmitStudent(req, body?.studentId);
    await this.assertStudentInExam(req.user.tenantId, exam, student.id);
    const answers = body?.answers && typeof body.answers === "object" ? body.answers : {};
    const questions = exam.questions as unknown as Question[];
    const cleanAnswers: Record<string, number> = {};
    for (const q of questions) {
      const value = Number(answers[q.id]);
      if (Number.isInteger(value) && value >= 0 && value < q.options.length) cleanAnswers[q.id] = value;
    }
    const correct = questions.filter((q) => cleanAnswers[q.id] === q.correctIndex).length;
    const score = questions.length ? Math.round((correct / questions.length) * 1000) / 100 : 0;
    const attempt = await this.prisma.schoolExamAttempt.upsert({
      where: { examId_studentId: { examId: exam.id, studentId: student.id } },
      create: { tenantId: req.user.tenantId, examId: exam.id, studentId: student.id, answers: cleanAnswers, score, submittedAt: new Date() },
      update: { answers: cleanAnswers, score, submittedAt: new Date() },
    });
    await this.audit(req, "school_exam.submitted", "school_exam_attempt", attempt.id, { examId: exam.id, studentId: student.id, score });
    // PDF colorido automático por WhatsApp; falha registrada sem derrubar a entrega.
    const pdfDelivery = await this.deliverAttemptPdf(req.user.tenantId, exam, attempt, false);
    return { id: attempt.id, examId: exam.id, studentId: student.id, score, correct, total: questions.length, submittedAt: attempt.submittedAt, pdfDelivery };
  }

  // ---------- Resultados / PDF ----------

  @UseGuards(AuthGuard)
  @Get("exams/:id/results")
  async examResults(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    this.assertManager(req);
    const exam = await this.ownExam(req, id);
    const attempts = await this.prisma.schoolExamAttempt.findMany({ where: { tenantId: req.user.tenantId, examId: exam.id }, orderBy: { submittedAt: "asc" } });
    const students = attempts.length
      ? await this.prisma.schoolPerson.findMany({ where: { tenantId: req.user.tenantId, id: { in: attempts.map((a) => a.studentId) } }, select: { id: true, name: true, phone: true } })
      : [];
    const studentById = new Map(students.map((s) => [s.id, s]));
    const submitted = attempts.filter((a) => a.submittedAt);
    const average = submitted.length ? submitted.reduce((sum, a) => sum + (a.score || 0), 0) / submitted.length : 0;
    return {
      examId: exam.id, status: exam.status, classId: exam.classId, className: await this.className(req.user.tenantId, exam.classId),
      totalSubmitted: submitted.length, average: Math.round(average * 100) / 100,
      attempts: attempts.map((a) => ({ ...a, studentName: studentById.get(a.studentId)?.name || "Aluno", hasPhone: Boolean(studentById.get(a.studentId)?.phone) })),
    };
  }

  /** PDF colorido da turma (gráfico de notas) para baixar/anexar. */
  @UseGuards(AuthGuard)
  @Get("exams/:id/results-pdf")
  async examResultsPdf(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    this.assertManager(req);
    const { attempts, average } = await this.examResults(req, id);
    const exam = await this.ownExam(req, id);
    const pdf = await this.buildPdf(exam, null, attempts.filter((a) => a.submittedAt), average);
    return { filename: `prova-${exam.id}.pdf`, contentBase64: pdf.toString("base64") };
  }

  /** Reenvio manual do PDF do aluno; idempotente salvo force=true. */
  @UseGuards(AuthGuard)
  @Post("exams/:id/attempts/:attemptId/send-pdf")
  async sendAttemptPdf(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Param("attemptId") attemptId: string, @Body() body: any) {
    this.assertManager(req);
    const exam = await this.ownExam(req, id);
    const attempt = await this.prisma.schoolExamAttempt.findFirst({ where: { id: attemptId, tenantId: req.user.tenantId, examId: exam.id } });
    if (!attempt?.submittedAt) throw new NotFoundException("Entrega não encontrada.");
    return this.deliverAttemptPdf(req.user.tenantId, exam, attempt, body?.force === true);
  }

  @UseGuards(AuthGuard)
  @Get("students/:studentId/exam-history")
  async studentHistory(@Req() req: AuthenticatedRequest, @Param("studentId") studentId: string) {
    if (!MANAGER_ROLES.includes(req.user.role)) {
      const student = await this.linkedStudent(req);
      if (!student || student.id !== studentId) throw new ForbiddenException("Histórico de outro aluno não é acessível.");
    }
    return this.prisma.schoolExamAttempt.findMany({ where: { tenantId: req.user.tenantId, studentId }, orderBy: { submittedAt: "desc" }, include: { exam: { select: { title: true, subjectTitle: true, status: true, classId: true } } } });
  }

  // ---------- Internos ----------

  private async audit(req: AuthenticatedRequest, action: string, entityType: string, entityId: string, details: Record<string, unknown>) {
    await this.prisma.auditLog.create({ data: { tenantId: req.user.tenantId, userId: req.user.sub, action, entityType, entityId, details: details as any } });
  }

  private parseQuestions(input: unknown): Question[] {
    const raw = Array.isArray(input) ? input.slice(0, 100) : [];
    const questions: Question[] = raw.map((q: any, i: number) => ({
      id: String(q?.id || `q${i + 1}`).slice(0, 40),
      prompt: String(q?.prompt || "").trim().slice(0, 1000),
      options: (Array.isArray(q?.options) ? q.options : []).slice(0, 8).map((o: unknown) => String(o).trim().slice(0, 500)),
      correctIndex: Number(q?.correctIndex),
    }));
    if (!questions.length) throw new BadRequestException("Informe ao menos uma questão.");
    const ids = new Set<string>();
    for (const [index, q] of questions.entries()) {
      if (!q.prompt) throw new BadRequestException(`Questão ${index + 1} sem enunciado.`);
      if (q.options.length < 2 || q.options.some((o) => !o)) throw new BadRequestException(`Questão ${index + 1} precisa de ao menos duas alternativas preenchidas.`);
      if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= q.options.length) throw new BadRequestException(`Questão ${index + 1} sem alternativa correta válida.`);
      if (ids.has(q.id)) throw new BadRequestException("Questões com identificador repetido.");
      ids.add(q.id);
    }
    return questions;
  }

  private async validClassId(tenantId: string, classId: unknown): Promise<string | null> {
    if (!classId) return null;
    const found = await this.prisma.schoolClass.findFirst({ where: { id: String(classId), tenantId }, select: { id: true } });
    if (!found) throw new BadRequestException("Turma não encontrada nesta empresa.");
    return found.id;
  }

  private async className(tenantId: string, classId: string | null): Promise<string | null> {
    if (!classId) return null;
    const found = await this.prisma.schoolClass.findFirst({ where: { id: classId, tenantId }, select: { name: true } });
    return found?.name || null;
  }

  /** Aluno vinculado ao login pelo e-mail do cadastro escolar da mesma empresa. */
  private async linkedStudent(req: AuthenticatedRequest) {
    const user = await this.prisma.user.findUnique({ where: { id: req.user.sub }, select: { email: true } });
    if (!user?.email) return null;
    return this.prisma.schoolPerson.findFirst({
      where: { tenantId: req.user.tenantId, kind: "STUDENT", active: true, email: { equals: user.email, mode: "insensitive" } },
      select: { id: true, name: true, phone: true, email: true },
    });
  }

  private async resolveSubmitStudent(req: AuthenticatedRequest, requestedStudentId: unknown) {
    const linked = await this.linkedStudent(req);
    if (linked) return linked;
    if (!MANAGER_ROLES.includes(req.user.role)) {
      throw new ForbiddenException("Seu login não está vinculado a um cadastro de aluno nesta empresa (mesmo e-mail). Fale com a secretaria.");
    }
    const studentId = String(requestedStudentId || "");
    if (!studentId) throw new BadRequestException("Informe o aluno.");
    const student = await this.prisma.schoolPerson.findFirst({
      where: { id: studentId, tenantId: req.user.tenantId, kind: "STUDENT" },
      select: { id: true, name: true, phone: true, email: true },
    });
    if (!student) throw new NotFoundException("Aluno não encontrado nesta empresa.");
    return student;
  }

  private async assertStudentInExam(tenantId: string, exam: any, studentId: string) {
    if (!exam.classId) return;
    const enrollment = await this.prisma.schoolEnrollment.findFirst({
      where: { tenantId, classId: exam.classId, studentId, status: "ACTIVE" },
      select: { id: true },
    });
    if (!enrollment) throw new ForbiddenException("Aluno não está matriculado na turma desta prova.");
  }

  private deliveryKey(exam: any, attempt: any): string {
    return createHash("sha256")
      .update(JSON.stringify({ examId: exam.id, status: exam.status, answers: attempt.answers, score: attempt.score }))
      .digest("hex");
  }

  /**
   * Envia o PDF colorido do aluno pelo WhatsApp (WAHA) da própria empresa.
   * Idempotente: mesmo conteúdo já enviado não reenvia (salvo force).
   * Qualquer falha grava status/erro na entrega e na timeline (auditLog).
   */
  private async deliverAttemptPdf(tenantId: string, exam: any, attempt: any, force: boolean): Promise<{ sent: boolean; alreadySent?: boolean; error?: string; messageId?: string }> {
    const key = this.deliveryKey(exam, attempt);
    if (!force && attempt.pdfDeliveryStatus === "SENT" && attempt.pdfDeliveryKey === key) {
      return { sent: true, alreadySent: true, messageId: attempt.pdfMessageId || undefined };
    }
    const fail = async (error: string) => {
      await this.prisma.schoolExamAttempt.update({
        where: { id: attempt.id },
        data: { pdfDeliveryStatus: "FAILED", pdfDeliveryError: error.slice(0, 240), pdfDeliveryKey: key },
      });
      await this.prisma.auditLog.create({
        data: { tenantId, action: "school_exam.pdf_failed", entityType: "school_exam_attempt", entityId: attempt.id, details: { examId: exam.id, studentId: attempt.studentId, error: error.slice(0, 240) } },
      });
      return { sent: false, error };
    };
    const student = await this.prisma.schoolPerson.findFirst({
      where: { id: attempt.studentId, tenantId, kind: "STUDENT" },
      select: { name: true, phone: true },
    });
    if (!student) return fail("Aluno não encontrado nesta empresa.");
    const phone = (student.phone || "").replace(/\D/g, "");
    if (!phone) return fail("Aluno sem telefone de WhatsApp cadastrado.");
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
    try {
      const submitted = await this.prisma.schoolExamAttempt.findMany({ where: { tenantId, examId: exam.id, submittedAt: { not: null } } });
      const average = submitted.length ? submitted.reduce((sum, a) => sum + (a.score || 0), 0) / submitted.length : 0;
      const pdf = await this.buildPdf(exam, { name: student.name, attempt }, submitted, Math.round(average * 100) / 100);
      const caption = `Olá, ${student.name}! Sua nota em ${exam.subjectTitle} (${exam.title}): ${attempt.score ?? "—"}. Segue o PDF colorido com o gráfico.`;
      const messageId = await this.waha.sendMedia(channel as any, `${phone}@c.us`, "file", {
        mimetype: "application/pdf",
        filename: `prova-${exam.subjectTitle.replace(/[^\p{L}\p{N}]+/gu, "-")}.pdf`,
        base64: pdf.toString("base64"),
        caption,
      });
      if (!messageId) return fail("WhatsApp não confirmou o envio do PDF (sem id de mensagem).");
      await this.prisma.schoolExamAttempt.update({
        where: { id: attempt.id },
        data: { pdfDeliveryStatus: "SENT", pdfDeliveryError: null, pdfDeliveryKey: key, pdfMessageId: messageId, pdfSentAt: new Date() },
      });
      await this.prisma.auditLog.create({
        data: { tenantId, action: "school_exam.pdf_sent", entityType: "school_exam_attempt", entityId: attempt.id, details: { examId: exam.id, studentId: attempt.studentId, messageId } },
      });
      return { sent: true, messageId };
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Falha no envio do PDF pelo WhatsApp.");
    }
  }

  /** PDF colorido Faeter (azul/laranja/vermelho/amarelo/branco) com gráfico de notas. */
  private buildPdf(exam: any, single: { name: string; attempt: any } | null, submitted: any[], average: number): Promise<Buffer> {
    const questions = exam.questions as unknown as Question[];
    const chunks: Buffer[] = [];
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    doc.on("data", (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));
    doc.rect(0, 0, 595, 96).fill("#1d4ed8");
    doc.rect(0, 96, 595, 8).fill("#f97316");
    doc.fillColor("#ffffff").fontSize(20).text(exam.subjectTitle, 40, 26);
    doc.fontSize(12).text(`${exam.title} · média da turma ${average}`, 40, 56);
    let y = 128;
    const bar = (label: string, score: number) => {
      doc.fillColor("#111827").fontSize(11).text(`${label} — nota ${score}`, 40, y);
      doc.rect(40, y + 16, 400, 14).fill("#e5e7eb");
      doc.rect(40, y + 16, Math.min(400, Math.max(0, score * 40)), 14).fill(score >= 7 ? "#1d4ed8" : score >= 5 ? "#eab308" : "#dc2626");
      y += 46;
      if (y > 740) { doc.addPage(); y = 40; }
    };
    if (single) {
      const answers = (single.attempt.answers || {}) as Record<string, number>;
      const correct = questions.filter((q) => answers[q.id] === q.correctIndex).length;
      doc.fillColor("#111827").fontSize(14).text(single.name, 40, y); y += 24;
      doc.fontSize(11).text(`Acertos: ${correct} de ${questions.length}`, 40, y); y += 22;
      bar("Sua nota", single.attempt.score || 0);
      bar("Média da turma", average);
      if (exam.status === "CLOSED") {
        doc.fillColor("#111827").fontSize(13).text("Revisão (gabarito liberado no encerramento)", 40, y); y += 24;
        for (const [index, q] of questions.entries()) {
          const mine = answers[q.id];
          const ok = mine === q.correctIndex;
          doc.fillColor(ok ? "#1d4ed8" : "#dc2626").fontSize(10)
            .text(`${index + 1}. ${q.prompt} — sua resposta: ${mine !== undefined ? q.options[mine] : "em branco"} · correta: ${q.options[q.correctIndex]}`, 40, y, { width: 515 });
          y += 30;
          if (y > 740) { doc.addPage(); y = 40; }
        }
      }
    } else {
      for (const attempt of submitted) bar(`Aluno ${attempt.studentName || String(attempt.studentId).slice(0, 8)}`, attempt.score || 0);
      if (!submitted.length) doc.fillColor("#111827").fontSize(11).text("Nenhuma entrega ainda.", 40, y);
    }
    doc.end();
    return done;
  }

  private async ownExam(req: AuthenticatedRequest, id: string) {
    const exam = await this.prisma.schoolExam.findFirst({ where: { id, tenantId: req.user.tenantId } });
    if (!exam) throw new NotFoundException("Prova não encontrada.");
    return exam;
  }
}
