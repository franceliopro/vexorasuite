import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { AsaasService } from "../../operations/asaas.service";
import { FinanceProvidersService } from "../../operations/finance-providers.service";
import { SchoolReadService } from "./school-read.service";
import { SchoolService } from "./school.service";
import { SchoolTuitionBillingService } from "./school-tuition-billing.service";
import { MusicSchoolRemindersService } from "./music-school-reminders.service";

/**
 * Gestão escolar no banco principal. Leituras e escritas usam somente o tenant
 * da sessão. Mensalidade InfinitePay gera link real e envia pelo WhatsApp;
 * falha de canal é registrada, nunca fingida como envio.
 */
@UseGuards(AuthGuard)
@Controller("school")
export class SchoolController {
  constructor(
    private readonly service: SchoolService,
    private readonly read: SchoolReadService,
    private readonly asaas: AsaasService,
    private readonly tuitionBilling: SchoolTuitionBillingService,
    private readonly financeProviders: FinanceProvidersService,
    private readonly reminders: MusicSchoolRemindersService,
  ) {}

  private assertManager(req: AuthenticatedRequest) {
    if (!["OWNER", "ADMIN", "MANAGER"].includes(req.user.role)) throw new ForbiddenException("Somente a equipe gestora acessa o panorama escolar completo.");
  }

  @Get("snapshot")
  snapshot(@Req() req: AuthenticatedRequest) {
    this.assertManager(req);
    return this.read.snapshot(req.user.tenantId);
  }

  @Get("student/record")
  studentSelfRecord(@Req() req: AuthenticatedRequest) {
    return this.read.studentSelfRecord(req.user.tenantId, req.user.sub);
  }

  @Get("student/materials")
  studentSelfMaterials(@Req() req: AuthenticatedRequest) {
    return this.read.studentSelfMaterials(req.user.tenantId, req.user.sub);
  }

  @Get("default-courses")
  defaultCourses(@Req() req: AuthenticatedRequest) {
    return this.read.defaultCourses(req.user.tenantId);
  }

  @Post("seed-default-courses")
  seedDefaultCourses(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.seedDefaultCourses(req.user.tenantId, req.user.role, req.user.sub, {
      forceCovers: body?.forceCovers === true,
    });
  }

  @Post("records")
  createRecord(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.createRecord(body, req.user.tenantId, req.user.role, req.user.sub);
  }

  @Patch("records")
  updateRecord(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.updateRecord(body, req.user.tenantId, req.user.role, req.user.sub);
  }

  /** Turma presencial (Faeter): vários alunos, início e professor titular. */
  @Post("cohorts")
  createCohort(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.createCohort(body ?? {}, req.user.tenantId, req.user.role, req.user.sub);
  }

  @Post("cohorts/:id/enrollments")
  enrollCohortStudent(
    @Req() req: AuthenticatedRequest, @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.enrollCohortStudent(id, body ?? {}, req.user.tenantId, req.user.role, req.user.sub);
  }

  /** Aula da turma: matéria numerada, substituto da aula e chamada coletiva. */
  @Post("cohort-lessons")
  recordCohortLesson(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.recordCohortLesson(body ?? {}, req.user.tenantId, req.user.role, req.user.sub);
  }

  @Post("attendances")
  recordAttendance(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.recordAttendance(body, req.user.tenantId, req.user.role, req.user.sub);
  }

  /** Prontuário do aluno: presença/faltas, matérias e matrículas. */
  @Get("students/:id/record")
  studentRecord(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    this.assertManager(req);
    return this.read.studentRecord(req.user.tenantId, id);
  }

  /** Matéria pendente/cumprida da matrícula (reposição de quem entrou depois). */
  @Post("enrollments/:id/subject-progress")
  setSubjectProgress(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.setSubjectProgress(id, body ?? {}, req.user.tenantId, req.user.role, req.user.sub);
  }

  /** Evasão/desistência sem apagar histórico nem financeiro. */
  @Post("enrollments/:id/dropout")
  recordDropout(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.recordDropout(id, body ?? {}, req.user.tenantId, req.user.role, req.user.sub);
  }

  @Post("enrollments/:id/reactivate")
  reactivateEnrollment(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.reactivateEnrollment(id, req.user.tenantId, req.user.role);
  }

  /** Mensalidade InfinitePay: gera a cobrança do vencimento e envia o link. */
  @Post("enrollments/:id/tuition-charge")
  generateTuitionCharge(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.tuitionBilling.generateAndSend(req.user.tenantId, req.user.role, id);
  }

  /** Lembrete manual da cobrança InfinitePay já gerada. */
  @Post("tuition-charges/:id/remind")
  remindTuitionCharge(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.tuitionBilling.remindCharge(req.user.tenantId, req.user.role, id);
  }

  /** "Recebi em espécie": baixa manual que marca a mensalidade como paga. */
  @Patch("tuition-charges/:id/amount")
  adjustTuitionAmount(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    return this.tuitionBilling.adjustChargeAmount(req.user.tenantId, req.user.role, req.user.sub, id, body ?? {});
  }

  @Post("tuition-charges/cash-payment")
  recordCashPayment(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.tuitionBilling.recordCashPayment(req.user.tenantId, req.user.role, req.user.sub, body ?? {});
  }

  @Post("tuition-charges/:id/reverse-cash-payment")
  reverseCashPayment(
    @Req() req: AuthenticatedRequest, @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.tuitionBilling.reverseCashPayment(
      req.user.tenantId, req.user.role, req.user.sub, id, body?.reason,
    );
  }

  /** Opt-out dos lembretes de mensalidade/aula (empresa music-school). */
  @Post("reminders/opt-out")
  remindersOptOut(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.reminders.setTenantOptOut(req.user.tenantId, req.user.role, body?.enabled);
  }

  @Post("reminders/person-opt-out")
  remindersPersonOptOut(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.reminders.setPersonOptOut(req.user.tenantId, req.user.role, body?.personId, body?.optOut);
  }

  @Post("enrollments/:id/subscription")
  async createEnrollmentSubscription(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    await this.financeProviders.assertContracted(req.user.tenantId, "ASAAS");
    return this.asaas.createEnrollmentSubscription(req.user.tenantId, id, body, req.user.sub);
  }
}
