import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { SitesService } from "./sites.service";

type UploadedAssetFile = { buffer: Buffer; size: number; mimetype: string; originalname: string };

@UseGuards(AuthGuard)
@Controller("sites")
export class SitesController {
  constructor(private readonly service: SitesService) {}

  @Get("assets")
  listAssets(@Req() req: AuthenticatedRequest, @Query("folder") folder?: string) {
    return this.service.listAssets(req.user.tenantId, folder || "/");
  }

  @Get("assets/all-folders")
  allAssetFolders(@Req() req: AuthenticatedRequest) {
    return this.service.listAllAssetFolders(req.user.tenantId);
  }

  @Get("assets/:id/content")
  async assetContent(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Res() res: Response) {
    return this.service.serveAsset(req.user.tenantId, id, res);
  }

  @Post("assets")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  uploadAsset(@Req() req: AuthenticatedRequest, @UploadedFile() file: UploadedAssetFile, @Body() body: Record<string, unknown>) {
    if (!file || !file.buffer || !file.buffer.length) throw new BadRequestException("Arquivo ausente.");
    return this.service.uploadAsset(req.user.tenantId, req.user.role, file, typeof body?.folder === "string" ? body.folder : "/");
  }

  @Post("assets/folders")
  createAssetFolder(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.createAssetFolder(req.user.tenantId, req.user.role, typeof body?.path === "string" ? body.path : "");
  }

  @Patch("assets/folders/rename")
  renameAssetFolder(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.renameAssetFolder(
      req.user.tenantId,
      req.user.role,
      typeof body?.path === "string" ? body.path : "",
      typeof body?.newPath === "string" ? body.newPath : "",
    );
  }

  @Delete("assets/folders")
  deleteAssetFolder(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.deleteAssetFolder(req.user.tenantId, req.user.role, typeof body?.path === "string" ? body.path : "");
  }

  @Patch("assets/:id")
  renameAsset(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.renameAsset(req.user.tenantId, req.user.role, id, typeof body?.name === "string" ? body.name : "");
  }

  @Post("assets/:id/move")
  moveAsset(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.moveAsset(req.user.tenantId, req.user.role, id, typeof body?.folder === "string" ? body.folder : "/");
  }

  @Delete("assets/:id")
  removeAsset(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.service.removeAsset(req.user.tenantId, req.user.role, id);
  }

  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return this.service.list(req.user.tenantId);
  }

  @Get(":id")
  get(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.service.get(id, req.user.tenantId);
  }

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.create(req.user.tenantId, req.user.role, body, req.user.sub);
  }

  @Patch(":id")
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.update(id, req.user.tenantId, req.user.role, body);
  }

  @Delete(":id")
  remove(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.service.remove(id, req.user.tenantId, req.user.role);
  }
}
