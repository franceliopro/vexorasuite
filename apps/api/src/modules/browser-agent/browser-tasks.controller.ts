import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../../auth/auth.guard";
import type { AuthenticatedRequest } from "../../auth/auth.types";
import { BrowserTasksService } from "./browser-tasks.service";

/**
 * Sob `studio/` de propósito: herda o módulo MARKETING do AuthGuard
 * (routeModules), igual ao restante do Studio. Tenant vem sempre da sessão.
 */
@UseGuards(AuthGuard)
@Controller("studio/browser-tasks")
export class BrowserTasksController {
  constructor(private readonly tasks: BrowserTasksService) {}

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.tasks.create(req.user, body ?? {});
  }

  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return this.tasks.list(req.user);
  }

  @Post(":id/cancel")
  cancel(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.tasks.cancel(req.user, id);
  }

  @Post(":id/approve")
  approve(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.tasks.approve(req.user, id, body ?? {});
  }
}
