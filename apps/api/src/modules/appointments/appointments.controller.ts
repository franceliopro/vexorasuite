import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { AppointmentsService, normalizeStatus, type AppointmentInput } from "./appointments.service";

/**
 * Agenda local da empresa. Exige autenticação e módulo CALENDAR (module-policy);
 * o service valida tenant em toda leitura/escrita e nos vínculos informados.
 */
@UseGuards(AuthGuard)
@Controller("appointments")
export class AppointmentsController {
  constructor(private readonly service: AppointmentsService) {}

  private actor(req: AuthenticatedRequest) {
    return { tenantId: req.user.tenantId, userId: req.user.sub };
  }

  @Get()
  list(
    @Req() req: AuthenticatedRequest,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("status") status?: string,
    @Query("contactId") contactId?: string,
    @Query("assigneeId") assigneeId?: string,
    @Query("limit") limit?: string,
  ) {
    return this.service.list(this.actor(req), { from, to, status, contactId, assigneeId, limit });
  }

  @Get(":id")
  get(@Req() req: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.service.get(this.actor(req), id);
  }

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() body: AppointmentInput) {
    return this.service.create(this.actor(req), body ?? {});
  }

  @Patch(":id")
  update(@Req() req: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: AppointmentInput) {
    return this.service.update(this.actor(req), id, body ?? {});
  }

  /** Confirmar, concluir, cancelar ou registrar falta (com lembrete/follow-up ligados). */
  @Post(":id/status")
  status(@Req() req: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: { status?: unknown }) {
    const status = normalizeStatus(body?.status);
    if (!status) throw new BadRequestException("Informe um status válido: SCHEDULED, CONFIRMED, COMPLETED, CANCELLED ou NO_SHOW.");
    return this.service.transition(this.actor(req), id, status);
  }

  @Delete(":id")
  remove(@Req() req: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.service.remove(this.actor(req), id);
  }
}
