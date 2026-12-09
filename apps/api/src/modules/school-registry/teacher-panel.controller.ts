import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { createHash, randomInt } from "node:crypto";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { PrismaService } from "../../prisma/prisma.service";
import PDFDocument from "pdfkit";

const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");
type Question = { id: string; prompt: string; options: string[]; correctIndex: number };

/** Painel do professor Faeter: apresentação sincronizada + prova da matéria. */
@Controller("school-teacher")
export class TeacherPanelController {
  constructor(private readonly prisma: PrismaService) {}

  @UseGuards(AuthGuard)
  @Post("presentation-sessions")
  async createSession(@Req() req: AuthenticatedRequest, @Body() body: any) {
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
    return { id: session.id, code, title: session.title, slideCount: session.slideCount, currentSlide: 1, expiresAt: session.expiresAt, controlPath: `/controle-apresentacao/${session.id}` };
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

  @UseGuards(AuthGuard)
  @Post("exams")
  async createExam(@Req() req: AuthenticatedRequest, @Body() body: any) {
    const questions: Question[] = (Array.isArray(body?.questions) ? body.questions : []).slice(0, 100).map((q: any, i: number) => ({
      id: String(q?.id || `q${i + 1}`), prompt: String(q?.prompt || "").slice(0, 1000),
      options: (Array.isArray(q?.options) ? q.options : []).slice(0, 8).map((o: unknown) => String(o).slice(0, 500)),
      correctIndex: Number(q?.correctIndex) || 0,
    })).filter((q: Question) => q.prompt && q.options.length >= 2);
    if (!questions.length) throw new BadRequestException("Informe ao menos uma questão com alternativas.");
    return this.prisma.schoolExam.create({
      data: { tenantId: req.user.tenantId, classId: body?.classId || null, subjectTitle: String(body?.subjectTitle || "Matéria").slice(0, 160), title: String(body?.title || "Prova").slice(0, 160), questions: questions as any, createdById: req.user.sub },
    });
  }

  @UseGuards(AuthGuard)
  @Post("exams/:id/release")
  async releaseExam(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    const exam = await this.ownExam(req, id);
    return this.prisma.schoolExam.update({ where: { id: exam.id }, data: { status: "RELEASED", releasedAt: new Date(), closedAt: null } });
  }

  @UseGuards(AuthGuard)
  @Post("exams/:id/close")
  async closeExam(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    const exam = await this.ownExam(req, id);
    return this.prisma.schoolExam.update({ where: { id: exam.id }, data: { status: "CLOSED", closedAt: new Date() } });
  }

  /** Alunos autorizados veem a prova só quando liberada; sem gabarito. */
  @UseGuards(AuthGuard)
  @Get("exams/:id")
  async getExam(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    const exam = await this.ownExam(req, id);
    const questions = (exam.questions as unknown as Question[]).map(({ correctIndex, ...q }) => q);
    return { ...exam, questions };
  }

  @UseGuards(AuthGuard)
  @Post("exams/:id/submit")
  async submitExam(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: any) {
    const exam = await this.ownExam(req, id);
    if (exam.status !== "RELEASED") throw new ForbiddenException("Prova não está liberada.");
    const studentId = String(body?.studentId || "");
    if (!studentId) throw new BadRequestException("Informe o aluno.");
    const answers = body?.answers && typeof body.answers === "object" ? body.answers : {};
    const questions = exam.questions as unknown as Question[];
    const correct = questions.filter((q) => Number(answers[q.id]) === q.correctIndex).length;
    const score = questions.length ? Math.round((correct / questions.length) * 1000) / 100 : 0;
    return this.prisma.schoolExamAttempt.upsert({
      where: { examId_studentId: { examId: exam.id, studentId } },
      create: { tenantId: req.user.tenantId, examId: exam.id, studentId, answers, score, submittedAt: new Date() },
      update: { answers, score, submittedAt: new Date() },
    });
  }

  /** Respostas/notas em tempo real para o professor + histórico do aluno. */
  @UseGuards(AuthGuard)
  @Get("exams/:id/results")
  async examResults(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    const exam = await this.ownExam(req, id);
    const attempts = await this.prisma.schoolExamAttempt.findMany({ where: { tenantId: req.user.tenantId, examId: exam.id }, orderBy: { submittedAt: "asc" } });
    const submitted = attempts.filter((a) => a.submittedAt);
    const average = submitted.length ? submitted.reduce((sum, a) => sum + (a.score || 0), 0) / submitted.length : 0;
    return { examId: exam.id, status: exam.status, totalSubmitted: submitted.length, average: Math.round(average * 100) / 100, attempts };
  }

  /** PDF colorido com gráfico de notas para enviar ao aluno (WhatsApp/anexo). */
  @UseGuards(AuthGuard)
  @Get("exams/:id/results-pdf")
  async examResultsPdf(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    const { attempts, average } = await this.examResults(req, id);
    const exam = await this.ownExam(req, id);
    const chunks: Buffer[] = [];
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    doc.on("data", (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));
    doc.rect(0, 0, 595, 90).fill("#162a45");
    doc.fillColor("#ffffff").fontSize(20).text(exam.subjectTitle, 40, 28);
    doc.fontSize(12).text(`${exam.title} · média da turma ${average}`, 40, 56);
    let y = 120;
    for (const a of attempts.filter((x) => x.submittedAt)) {
      const score = a.score || 0;
      doc.fillColor("#111827").fontSize(10).text(`Aluno ${a.studentId.slice(0, 8)} — nota ${score}`, 40, y);
      doc.rect(40, y + 14, 400, 12).fill("#e5e7eb");
      doc.rect(40, y + 14, Math.min(400, score * 40), 12).fill(score >= 7 ? "#16a34a" : score >= 5 ? "#f59e0b" : "#dc2626");
      y += 42; if (y > 760) { doc.addPage(); y = 40; }
    }
    doc.end();
    const pdf = await done;
    return { filename: `prova-${exam.id}.pdf`, contentBase64: pdf.toString("base64") };
  }

  @UseGuards(AuthGuard)
  @Get("students/:studentId/exam-history")
  async studentHistory(@Req() req: AuthenticatedRequest, @Param("studentId") studentId: string) {
    return this.prisma.schoolExamAttempt.findMany({ where: { tenantId: req.user.tenantId, studentId }, orderBy: { submittedAt: "desc" }, include: { exam: { select: { title: true, subjectTitle: true, status: true } } } });
  }

  private async ownExam(req: AuthenticatedRequest, id: string) {
    const exam = await this.prisma.schoolExam.findFirst({ where: { id, tenantId: req.user.tenantId } });
    if (!exam) throw new NotFoundException("Prova não encontrada.");
    return exam;
  }
}
