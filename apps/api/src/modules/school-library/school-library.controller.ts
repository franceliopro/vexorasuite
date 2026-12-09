import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { SchoolLibraryService } from "./school-library.service";
import { StudentDriveService } from "./student-drive.service";

/**
 * Biblioteca HTML segura + Drive por aluno. Rotas exigem módulo SCHOOL
 * (module-policy) e sessão; permissão fina (responsável/professor/aluno com
 * matrícula ativa e matéria liberada no online) é do service.
 */
@Controller("school-library")
@UseGuards(AuthGuard)
export class SchoolLibraryController {
  constructor(
    private readonly library: SchoolLibraryService,
    private readonly drive: StudentDriveService,
  ) {}

  @Get("materials")
  list(@Req() req: AuthenticatedRequest, @Query() query: { courseId?: string; subjectId?: string; kind?: string }) {
    return this.library.list(req, query ?? {});
  }

  @Post("materials")
  create(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.library.create(req, body ?? {});
  }

  @Patch("materials/:id")
  update(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    return this.library.update(req, id, body ?? {});
  }

  @Post("materials/:id/versions")
  addVersion(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    return this.library.addVersion(req, id, body ?? {});
  }

  @Get("materials/:id/versions")
  versions(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.library.versions(req, id);
  }

  @Get("materials/:id")
  content(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Query("version") version?: string) {
    return this.library.content(req, id, version ? Number(version) : undefined);
  }

  /**
   * HTML como documento isolado: CSP sandbox + default-src 'none' impede JS,
   * formulário e acesso à origem mesmo fora do iframe da UI.
   */
  @Get("materials/:id/content.html")
  async contentHtml(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Query("version") version: string | undefined,
    @Res() res: Response,
  ) {
    const content = await this.library.content(req, id, version ? Number(version) : undefined);
    if (!content.html) {
      res.status(404).json({ message: "Material é link externo; não há HTML para servir." });
      return;
    }
    res
      .status(200)
      .set({
        "content-type": "text/html; charset=utf-8",
        "content-security-policy":
          "sandbox; default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https: data:; base-uri 'none'; form-action 'none'",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
        "cache-control": "private, no-store",
      })
      .send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>${content.html}</body></html>`);
  }

  // ---------- Google Drive por aluno ----------

  @Get("drive/config")
  driveConfig(@Req() req: AuthenticatedRequest) {
    return this.drive.config(req);
  }

  @Put("drive/config")
  configureDrive(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.drive.configure(req, body ?? {});
  }

  @Get("drive/students/:studentId")
  studentDrive(@Req() req: AuthenticatedRequest, @Param("studentId") studentId: string) {
    return this.drive.studentStatus(req, studentId);
  }

  @Post("drive/students/:studentId/sync")
  syncStudentDrive(
    @Req() req: AuthenticatedRequest,
    @Param("studentId") studentId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.drive.syncStudent(req, studentId, body ?? {});
  }
}
