import { BadRequestException, Body, Controller, ForbiddenException, Get, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { PrismaService } from "../../prisma/prisma.service";
import { AiService } from "../../ai/ai.service";
import { economicalProviders } from "../../ai/economical-providers";
import { dailyAiLimit, reserveAiExecution } from "../../ai/ai-budget";

const FONTS = new Set(["Inter", "Roboto", "Montserrat", "Poppins", "Open Sans", "Lato", "Nunito Sans", "Source Sans 3", "Merriweather", "Playfair Display", "system-ui"]);
const HEX = /^#[0-9A-Fa-f]{6}$/;
const defaults = { logoUrl: null, primaryColor: "#2563EB", secondaryColor: "#0F172A", accentColor: "#F59E0B", headingFontFamily: "Inter", bodyFontFamily: "Inter" };
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
function cleanText(value: unknown, key: string, max: number): string {
  if (typeof value !== "string" || !value.trim()) throw new BadRequestException(`${key} é obrigatório.`);
  const result = value.trim();
  if (result.length > max) throw new BadRequestException(`${key} excede ${max} caracteres.`);
  return result;
}
function cleanConversation(value: unknown) {
  if (!Array.isArray(value)) return [] as { role: string; text: string }[];
  return value.slice(-30).flatMap((entry) => {
    const row = object(entry);
    if ((row.role !== "user" && row.role !== "assistant") || typeof row.text !== "string") return [];
    return [{ role: row.role, text: row.text.trim().slice(0, 2000) }];
  });
}

@UseGuards(AuthGuard)
@Controller("studio")
export class VexoraStudioController {
  constructor(private readonly prisma: PrismaService, private readonly ai: AiService) {}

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

  @Post("conversation")
  async converse(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    if (!["OWNER", "ADMIN", "MANAGER"].includes(req.user.role)) throw new ForbiddenException("Somente responsáveis podem usar o assistente do Studio.");
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: req.user.tenantId }, select: { integrations: true } });
    const integrations = object(tenant.integrations);
    const assistant = object(integrations.assistant);
    if (assistant.enabled !== true) throw new ForbiddenException("Ative o assistente de IA desta empresa para conversar no Studio.");
    const history = cleanConversation(body.messages);
    if (!history.length) throw new BadRequestException("Escreva uma mensagem para iniciar a conversa.");
    const providers = economicalProviders(assistant, undefined, integrations, req.user.tenantId);
    if (!providers.length) throw new BadRequestException("Configure um modelo de IA nas conexões do assistente.");
    const limit = dailyAiLimit(assistant.dailyAiLimit);
    await this.prisma.$transaction((tx) => reserveAiExecution(tx, req.user.tenantId, limit, "studio_conversation", req.user.sub));
    const profile = await this.prisma.studioBrandProfile.findUnique({ where: { tenantId: req.user.tenantId } });
    const brand = profile ? `Marca: logo ${profile.logoUrl || "não informado"}; cores ${profile.primaryColor}, ${profile.secondaryColor}, ${profile.accentColor}; títulos em ${profile.headingFontFamily}, textos em ${profile.bodyFontFamily}.` : "A empresa ainda não cadastrou sua identidade de marca.";
    const generated = await this.ai.generate([
      { role: "system", content: `Você é o assistente de planejamento do Véxora Studio para a empresa ${req.user.tenantId}. Fale em português, com linguagem simples e amigável. Faça uma pergunta por vez para entender objetivo, tipo de entrega, público, conteúdo aprovado, identidade da empresa e destino (Conversas da Véxora, site/formulário público, redes sociais ou outro). Ajude a montar um plano claro e use a identidade da empresa abaixo como referência. Não execute nem afirme ter executado publicação, envio, criação de chatbot/site ou conexão externa. Ao concluir, resuma as escolhas para a pessoa preencher ou revisar no projeto. ${brand}` },
      ...history.map((item) => ({ role: item.role as "user" | "assistant", content: item.text })),
    ], providers);
    return { answer: generated.text, provider: generated.provider, model: generated.model, usedAi: true, customerMessageSent: false };
  }

  @Get("projects")
  listProjects(@Req() req: AuthenticatedRequest) {
    return this.prisma.studioProject.findMany({
      where: { tenantId: req.user.tenantId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
  }

  @Post("projects")
  async createProject(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    if (!["OWNER", "ADMIN", "MANAGER"].includes(req.user.role)) throw new ForbiddenException("Somente responsáveis podem criar projetos.");
    const destination = cleanText(body.destination, "Destino", 60);
    if (!["CONVERSATION", "PUBLIC_SITE", "SOCIAL", "OTHER"].includes(destination)) throw new BadRequestException("Escolha um destino disponível.");
    const deadlineText = cleanText(body.deadline, "Prazo", 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deadlineText)) throw new BadRequestException("Informe uma data válida para o prazo.");
    const deadline = new Date(`${deadlineText}T00:00:00.000Z`);
    if (Number.isNaN(deadline.getTime()) || deadline.toISOString().slice(0, 10) !== deadlineText) throw new BadRequestException("Informe uma data válida para o prazo.");
    const profile = await this.prisma.studioBrandProfile.findUnique({ where: { tenantId: req.user.tenantId } });
    const brandSnapshot = profile ? { logoUrl: profile.logoUrl, primaryColor: profile.primaryColor, secondaryColor: profile.secondaryColor, accentColor: profile.accentColor, headingFontFamily: profile.headingFontFamily, bodyFontFamily: profile.bodyFontFamily } : defaults;
    return this.prisma.studioProject.create({
      data: {
        tenantId: req.user.tenantId,
        title: cleanText(body.title, "Nome do projeto", 120),
        objective: cleanText(body.objective, "Objetivo", 2000),
        deliverable: cleanText(body.deliverable, "Tipo de entrega", 80),
        channelFormat: cleanText(body.channelFormat, "Formato", 500),
        destination,
        destinationDetails: typeof body.destinationDetails === "string" ? body.destinationDetails.trim().slice(0, 1000) || null : null,
        approvedSource: cleanText(body.approvedSource, "Referência", 4000),
        approver: cleanText(body.approver, "Aprovador", 160),
        deadline,
        brandSnapshot: brandSnapshot as any,
        workflow: { skillIds: ["studio.copywriter", "creative.design.director", "studio.quality.reviewer"], customSkills: [], steps: { briefing: { status: "complete" } }, outputs: {} } as any,
        conversation: cleanConversation(body.conversation) as any,
        status: "DRAFT",
        createdById: req.user.sub,
      },
    });
  }
}
