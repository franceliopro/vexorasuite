import { BadRequestException, Body, Controller, ForbiddenException, Get, Patch, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { PrismaService } from "../../prisma/prisma.service";

const FONTS = new Set(["Inter", "Roboto", "Montserrat", "Poppins", "Open Sans", "Lato", "Nunito Sans", "Source Sans 3", "Merriweather", "Playfair Display", "system-ui"]);
const HEX = /^#[0-9A-Fa-f]{6}$/;
const defaults = { logoUrl: null, primaryColor: "#2563EB", secondaryColor: "#0F172A", accentColor: "#F59E0B", headingFontFamily: "Inter", bodyFontFamily: "Inter" };

@UseGuards(AuthGuard)
@Controller("studio")
export class VexoraStudioController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("brand-profile")
  async getBrand(@Req() req: AuthenticatedRequest) {
    const profile = await this.prisma.studioBrandProfile.findUnique({ where: { tenantId: req.user.tenantId } });
    return { ...defaults, ...(profile ?? {}) };
  }

  @Patch("brand-profile")
  async saveBrand(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    if (!["OWNER", "ADMIN", "MANAGER"].includes(req.user.role)) throw new ForbiddenException("Somente responsáveis podem editar a marca.");
    const logoUrl = body.logoUrl === null || body.logoUrl === "" ? null : typeof body.logoUrl === "string" ? body.logoUrl.trim() : undefined;
    if (logoUrl === undefined) throw new BadRequestException("Informe uma URL de logotipo válida.");
    if (logoUrl && (logoUrl.length > 2048 || !(logoUrl.startsWith("/") && !logoUrl.startsWith("//") || /^https:\/\//i.test(logoUrl)))) {
      throw new BadRequestException("O logotipo deve usar uma URL HTTPS ou um caminho interno da Véxora.");
    }
    const color = (key: "primaryColor" | "secondaryColor" | "accentColor", fallback: string) => {
      const value = body[key] === undefined ? fallback : body[key];
      if (typeof value !== "string" || !HEX.test(value)) throw new BadRequestException(`${key} deve ser uma cor hexadecimal (#RRGGBB).`);
      return value.toUpperCase();
    };
    const font = (key: "headingFontFamily" | "bodyFontFamily", fallback: string) => {
      const value = body[key] === undefined ? fallback : body[key];
      if (typeof value !== "string" || !FONTS.has(value)) throw new BadRequestException(`${key} não está na lista de fontes permitidas.`);
      return value;
    };
    const data = {
      logoUrl,
      primaryColor: color("primaryColor", defaults.primaryColor),
      secondaryColor: color("secondaryColor", defaults.secondaryColor),
      accentColor: color("accentColor", defaults.accentColor),
      headingFontFamily: font("headingFontFamily", defaults.headingFontFamily),
      bodyFontFamily: font("bodyFontFamily", defaults.bodyFontFamily),
      updatedById: req.user.sub,
    };
    return this.prisma.studioBrandProfile.upsert({
      where: { tenantId: req.user.tenantId },
      create: { tenantId: req.user.tenantId, ...data },
      update: data,
    });
  }
}
