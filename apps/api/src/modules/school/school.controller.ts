import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { AsaasService } from "../../operations/asaas.service";
import { SchoolReadService } from "./school-read.service";
import { SchoolService } from "./school.service";

/**
 * Gestão escolar no banco principal. Leituras e escritas usam somente o tenant
 * da sessão. Avisos e mensalidades ficam SCHEDULED: nenhum envio ou cobrança
 * real é executado por estas rotas.
 */
@UseGuards(AuthGuard)
@Controller("school")
export class SchoolController {
  constructor(
    private readonly service: SchoolService,
    private readonly read: SchoolReadService,
    private readonly asaas: AsaasService,
  ) {}

  @Get("snapshot")
  snapshot(@Req() req: AuthenticatedRequest) {
    return this.read.snapshot(req.user.tenantId);
  }

  @Get("default-courses")
  defaultCourses(@Req() req: AuthenticatedRequest) {
    return this.read.defaultCourses();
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

  @Post("attendances")
  recordAttendance(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.recordAttendance(body, req.user.tenantId, req.user.role, req.user.sub);
  }

  @Post("enrollments/:id/subscription")
  createEnrollmentSubscription(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.asaas.createEnrollmentSubscription(req.user.tenantId, id, body, req.user.sub);
  }
}
