import { Controller, Get, Param, ParseUUIDPipe, Res } from "@nestjs/common";
import type { Response } from "express";
import { SitesService } from "./sites.service";

/** Images selected from the File Manager are intentionally public so published pages can load them. */
@Controller("public/site-assets")
export class PublicSiteAssetsController {
  constructor(private readonly service: SitesService) {}

  @Get(":id")
  serve(@Param("id", ParseUUIDPipe) id: string, @Res() res: Response) {
    return this.service.servePublicImage(id, res);
  }
}
