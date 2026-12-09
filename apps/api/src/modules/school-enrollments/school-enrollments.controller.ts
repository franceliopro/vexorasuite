import { Body, Controller, Get, Headers, Param, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { AuthGuard, Public } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { SchoolEnrollmentsService } from "./school-enrollments.service";

/** Matrícula da escola: rotas autenticadas exigem SCHOOL; o visitante usa só o token. */
@UseGuards(AuthGuard)
@Controller("school-enrollments")
export class SchoolEnrollmentsController {
  constructor(private readonly service: SchoolEnrollmentsService) {}

  @Get("overview")
  overview(@Req() req: AuthenticatedRequest) {
    return this.service.overview(req.user.tenantId, req.user.sub);
  }

  @Post("templates")
  saveTemplate(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.saveTemplate(body, req.user.tenantId, req.user.role, req.user.sub);
  }

  @Post("templates/fermata")
  loadMusicSchoolTemplates(@Req() req: AuthenticatedRequest) {
    return this.service.loadMusicSchoolTemplates(req.user.tenantId, req.user.role, req.user.sub);
  }

  @Post("links")
  createLink(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.createLink(body, req.user.tenantId, req.user.role, req.user.sub);
  }

  @Post("links/:id/rotate")
  rotateLink(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.rotateLink(id, req.user.tenantId, req.user.role);
  }

  @Post("links/:id/status")
  setLinkStatus(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    return this.service.setLinkStatus(id, req.user.tenantId, req.user.role, body);
  }

  @Post("links/:id/delete")
  deleteLink(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.deleteLink(id, req.user.tenantId, req.user.role);
  }

  @Post("schedule/slots")
  saveScheduleSlot(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.saveScheduleSlot(body, req.user.tenantId, req.user.role, req.user.sub);
  }

  @Post("schedule/slots/:id/status")
  setScheduleSlotStatus(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    return this.service.setScheduleSlotStatus(id, req.user.tenantId, req.user.role, body);
  }

  @Post("schedule/slots/:id/delete")
  deleteScheduleSlot(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.deleteScheduleSlot(id, req.user.tenantId, req.user.role);
  }

  @Post("schedule/reservations/:id/release")
  releaseScheduleReservation(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.releaseScheduleReservation(id, req.user.tenantId, req.user.role);
  }

  @Post("submissions/:id/signature/prepare")
  prepareSignature(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    return this.service.prepareSignature(id, req.user.tenantId, req.user.role, req.user.sub, body);
  }

  @Post("submissions/:id/signature/signers/:role/link")
  rotateSignerLink(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Param("role") role: string) {
    return this.service.rotateSignerLink(id, role, req.user.tenantId, req.user.role);
  }

  @Post("submissions/:id/signature/cancel")
  cancelSignature(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.cancelSignature(id, req.user.tenantId, req.user.role);
  }

  @Post("submissions/:id/documents")
  generateDocuments(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.generateDocuments(id, req.user.tenantId, req.user.role);
  }

  @Get("documents/:id/file")
  async documentFile(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Res() res: Response) {
    const file = await this.service.documentFile(id, req.user.tenantId, req.user.role);
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Length", String(file.bytes.length));
    res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(file.bytes);
  }

  @Post("submissions/:id/documents/send")
  sendDocuments(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.sendDocumentsToClient(id, req.user.tenantId, req.user.role);
  }

  @Public()
  @Get("public/:token")
  publicForm(@Param("token") token: string) {
    return this.service.publicForm(token);
  }

  @Public()
  @Get("public/:token/cover")
  async publicCover(@Param("token") token: string, @Res() res: Response) {
    const cover = await this.service.publicCourseCover(token);
    res.setHeader("Content-Type", cover.mimeType);
    res.setHeader("Content-Length", String(cover.bytes.length));
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(cover.bytes);
  }

  @Public()
  @Post("public/:token/submit")
  submit(@Param("token") token: string, @Body() body: Record<string, unknown>, @Req() req: AuthenticatedRequest) {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    return this.service.submit(token, body, ip);
  }

  @Public()
  @Get("public/signature/:token")
  publicSignature(@Param("token") token: string) {
    return this.service.publicSignature(token);
  }

  @Public()
  @Post("public/signature/:token/sign")
  signSignature(@Param("token") token: string, @Body() body: Record<string, unknown>, @Req() req: AuthenticatedRequest, @Headers("user-agent") userAgent: string | undefined) {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    return this.service.signSignature(token, body, ip, userAgent || "");
  }

  // Legado: envelopes Documenso antigos ainda podem concluir por webhook.
  @Public()
  @Post("webhook/documenso")
  webhook(
    @Body() body: Record<string, unknown>,
    @Headers("x-documenso-secret") secret: string | undefined,
  ) {
    return this.service.handleWebhook(body, secret);
  }
}
