import { contactMetadata, lockedContact, mutateContactMetadata } from "../prisma/contact-metadata";
import { mutateTenantSetting } from "../prisma/tenant-settings";
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { Prisma } from "../generated/prisma/client";
import { randomUUID } from "node:crypto";
import { AuthGuard } from "../auth/auth.guard";
import { administrative } from "../auth/module-policy";
import { AuthenticatedRequest } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { EventsService } from "./events.service";
import { CreateContactDto } from "./dto/create-contact.dto";
import { AsaasService } from "./asaas.service";
import { assignedConversationScope } from "./conversation-visibility";
import { accessiblePipeline, contactPipelineAccess } from "./crm-pipelines.controller";
import { bindContactIdentity } from "./contact-identity";
import { nextCardPosition, parseCardPosition, placeCrmCard } from "./crm-card-position";
import { applyLeadAttribution, buildLeadTimeline, leadIdentityKeys, nextLeadAction, normalizeEmail, normalizePhoneDigits } from "./lead-foundation";
import { campaignEligible, dropoutMainCourse, enrollMainCourse, leadAudience, looseCourseParticipations, mainEnrollment, prospectSegment, registerLooseCourseParticipation, setCampaignOptOut } from "./loose-course-leads";

const CRM_STAGES = ["new", "qualification", "proposal"] as const;
type CrmStage = (typeof CRM_STAGES)[number];
function readCrmStage(metadata: Prisma.JsonValue): CrmStage | null {
  if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
    if ("crmFinalization" in metadata && metadata.crmFinalization) return null;
    if (metadata.contactType === "CUSTOMER") return null;
    if ("asaas" in metadata && metadata.asaas && typeof metadata.asaas === "object" && !Array.isArray(metadata.asaas) && "customerId" in metadata.asaas) return null;
    if ("crmStage" in metadata) { const stage = metadata.crmStage; if (typeof stage === "string" && CRM_STAGES.includes(stage as CrmStage)) return stage as CrmStage; }
  }
  return "new";
}

export function canManageProfileCatalog(role: string): boolean {
  return administrative(role);
}

export function normalizeProfileTags(input: unknown, catalog: unknown, existing: Prisma.JsonValue): Prisma.InputJsonValue {
  if (!Array.isArray(input)) throw new BadRequestException("Tags inválidas.");
  const configured = Array.isArray(catalog)
    ? catalog.flatMap((tag) => {
      if (!tag || typeof tag !== "object" || Array.isArray(tag)) return [];
      const value = tag as Record<string, unknown>;
      return typeof value.name === "string" && typeof value.color === "string" ? [{ name: value.name, color: value.color }] : [];
    })
    : [];
  const currentNames = new Set((Array.isArray(existing) ? existing : []).map((tag) => typeof tag === "string"
    ? tag.trim().toLocaleLowerCase("pt-BR")
    : tag && typeof tag === "object" && !Array.isArray(tag) && typeof (tag as Record<string, unknown>).name === "string"
      ? ((tag as Record<string, unknown>).name as string).trim().toLocaleLowerCase("pt-BR")
      : ""));
  return input.map((tag) => {
    const value = typeof tag === "string" ? { name: tag, color: "#eeecff" } : tag as Record<string, unknown>;
    const name = String(value.name || "").trim();
    const definition = configured.find((candidate) => candidate.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"));
    if (!definition && !currentNames.has(name.toLocaleLowerCase("pt-BR"))) throw new BadRequestException("A tag precisa estar cadastrada no catálogo do CRM.");
    return definition ? { ...value, name: definition.name, color: definition.color } : value;
  }) as Prisma.InputJsonValue;
}

export function mergeProfileFields(legacy: unknown, catalog: unknown): Array<Record<string, unknown>> {
  const fields = Array.isArray(legacy) ? legacy.filter((value): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value)) : [];
  const keys = new Set(fields.map((field) => typeof field.key === "string" ? field.key : "").filter(Boolean));
  const catalogFields = Array.isArray(catalog) ? catalog : [];
  for (const value of catalogFields) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const field = value as Record<string, unknown>;
    const key = typeof field.id === "string" ? field.id.trim() : "";
    const name = typeof field.label === "string" ? field.label.trim() : "";
    if (!key || !name || field.enabled === false || keys.has(key)) continue;
    const type = field.type === "BOOLEAN" ? "CHECKBOX" : field.type;
    if (!["TEXT", "NUMBER", "DATE", "SELECT", "CHECKBOX"].includes(String(type))) continue;
    const options = Array.isArray(field.options) ? field.options.filter((option): option is string => typeof option === "string") : [];
    fields.push({ id: "catalog-" + key, name, key, type, options, source: "custom-fields" });
    keys.add(key);
  }
  return fields;
}

@Controller("contacts")
@UseGuards(AuthGuard)
export class ContactsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly asaas: AsaasService,
  ) {}
  private async auditProfileCatalog(request: AuthenticatedRequest, action: string, details: Prisma.InputJsonObject) {
    await this.prisma.auditLog.create({ data: { tenantId: request.user.tenantId, userId: request.user.sub, action, entityType: "crm_profile_config", entityId: request.user.tenantId, details } });
  }

  @Get()
  async list(@Req() request: AuthenticatedRequest, @Query("q") query?: string, @Query("pipelineId") pipelineId?: string) {
    const q = query?.trim();
    const admin = administrative(request.user.role);
    const departmentIds = admin ? [] : (await this.prisma.departmentMember.findMany({
      where: { tenantId: request.user.tenantId, userId: request.user.sub, department: { isActive: true } },
      select: { departmentId: true },
    })).map((row) => row.departmentId);
    if (pipelineId) await accessiblePipeline(this.prisma, request, pipelineId);
    const contacts = await this.prisma.contact.findMany({
      where: {
        tenantId: request.user.tenantId,
        ...(pipelineId ? { pipelineId } : {}),
        ...(!admin ? {
          OR: [
            { pipeline: { enabled: true, departmentId: { in: departmentIds }, department: { isActive: true, modules: { has: "CRM" } } } },
            { conversations: { some: { tenantId: request.user.tenantId, ...assignedConversationScope(request.user.tenantId, request.user.sub, departmentIds) } } },
          ],
        } : {}),
        ...(q ? {
          AND: [{
            OR: [
              { name: { contains: q, mode: "insensitive" as const } },
              { phone: { contains: q } },
              { email: { contains: q, mode: "insensitive" as const } },
            ],
          }],
        } : {}),
      },
      orderBy: [
        { crmPosition: { sort: "asc", nulls: "last" } },
        { updatedAt: "desc" },
        { id: "asc" },
      ],
      take: 100,
    });
    return contacts.map((contact) => { const metadata = contact.metadata && typeof contact.metadata === "object" && !Array.isArray(contact.metadata) ? contact.metadata as Prisma.JsonObject : {}; return { ...contact, crmStage: readCrmStage(contact.metadata), crmFinalization: metadata.crmFinalization ?? null }; });
  }

  /** Importação de CSV fornecido pelo usuário (sem extração de Maps), com dedupe. */
  @Post("import-csv")
  async importCsv(@Req() request: AuthenticatedRequest, @Body() input: any) {
    if (!["OWNER", "ADMIN", "MANAGER"].includes(request.user.role)) throw new ForbiddenException("Somente gestores importam contatos.");
    const csv = typeof input?.csv === "string" ? input.csv : "";
    if (!csv.trim() || csv.length > 2_000_000) throw new BadRequestException("Envie um CSV válido de até 2 MB.");
    const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2 || lines.length > 5001) throw new BadRequestException("CSV deve ter cabeçalho e até 5.000 linhas.");
    const delimiter = lines[0]!.includes(";") ? ";" : ",";
    const split = (line: string) => {
      const out: string[] = []; let cur = ""; let quoted = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i]!;
        if (ch === '"') { if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted; }
        else if (ch === delimiter && !quoted) { out.push(cur.trim()); cur = ""; }
        else cur += ch;
      }
      out.push(cur.trim()); return out;
    };
    const headers = split(lines[0]!).map((h) => h.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
    const idx = (...names: string[]) => headers.findIndex((h) => names.includes(h));
    const nameI = idx("nome", "name", "empresa", "razao social");
    const emailI = idx("email", "e-mail");
    const phoneI = idx("telefone", "celular", "whatsapp", "phone", "fone");
    if (nameI < 0 || (emailI < 0 && phoneI < 0)) throw new BadRequestException("CSV precisa de nome e e-mail ou telefone.");
    let created = 0, updated = 0, skipped = 0;
    for (const line of lines.slice(1)) {
      const cols = split(line);
      const name = (cols[nameI] || "").slice(0, 160);
      const email = emailI >= 0 ? normalizeEmail(cols[emailI]) : null;
      const phone = phoneI >= 0 ? normalizePhoneDigits(cols[phoneI]) : null;
      if (!name || (!email && !phone)) { skipped++; continue; }
      const existing = await this.prisma.contact.findFirst({
        where: { tenantId: request.user.tenantId, OR: [...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : []), ...(phone ? [{ phone: { contains: phone.slice(-9) } }] : [])] },
        orderBy: { createdAt: "asc" },
      });
      const metadata = applyLeadAttribution(
        { ...(existing?.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata) ? existing.metadata as object : {}), importSource: "user-csv" },
        { consent: input?.consent === true, source: "user-csv" },
      );
      if (existing) {
        await this.prisma.contact.update({ where: { id: existing.id }, data: { name: existing.name || name, email: existing.email ?? email, phone: existing.phone ?? phone, metadata: metadata as Prisma.InputJsonValue } });
        updated++;
      } else {
        await this.prisma.contact.create({ data: { tenantId: request.user.tenantId, name, email, phone, source: "CSV do usuário", externalId: `user-csv:${email ?? phone}`, metadata: metadata as Prisma.InputJsonValue } });
        created++;
      }
    }
    await this.prisma.auditLog.create({ data: { tenantId: request.user.tenantId, userId: request.user.sub, action: "contacts.csv_imported", entityType: "contact", details: { created, updated, skipped } } });
    return { created, updated, skipped, note: "Nenhuma mensagem foi enviada aos contatos importados." };
  }

  @Post(":id/campaign-opt-out")
  async campaignOptOut(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: any) {
    const contact = await mutateContactMetadata(this.prisma, request.user.tenantId, id, (current) =>
      setCampaignOptOut(current, input?.optOut !== false) as Prisma.InputJsonObject);
    return { contact, audience: leadAudience(contact.metadata) };
  }

  /** Curso solto: participante vira lead sem login (nome/e-mail/WhatsApp no contato). */
  @Post(":id/loose-course-participation")
  async looseCourseParticipation(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: any) {
    const courseName = typeof input?.courseName === "string" ? input.courseName.trim() : "";
    if (!courseName) throw new BadRequestException("Informe o nome do curso solto.");
    const contact = await mutateContactMetadata(this.prisma, request.user.tenantId, id, (current) =>
      registerLooseCourseParticipation(current, {
        courseName,
        edition: typeof input?.edition === "string" ? input.edition : undefined,
        origin: typeof input?.origin === "string" ? input.origin : undefined,
        consent: typeof input?.consent === "boolean" ? input.consent : undefined,
        completedAt: input?.completed === true ? new Date().toISOString() : undefined,
      }) as Prisma.InputJsonObject);
    return { contact, audience: leadAudience(contact.metadata) };
  }

  /** Transições do produto principal: matrícula suprime prospecto; desistência vai ao winback. */
  @Post(":id/main-enrollment")
  async mainEnrollment(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: any) {
    const courseName = typeof input?.courseName === "string" ? input.courseName.trim() : "";
    if (!courseName) throw new BadRequestException("Informe o curso principal.");
    const dropout = input?.status === "DROPOUT";
    const contact = await mutateContactMetadata(this.prisma, request.user.tenantId, id, (current) =>
      (dropout ? dropoutMainCourse(current, courseName) : enrollMainCourse(current, courseName)) as Prisma.InputJsonObject);
    return { contact, audience: leadAudience(contact.metadata) };
  }

  /** Audiência calculada: prospectos por curso/turma ou fila de winback. */
  @Get("audiences/loose-courses")
  async looseCourseAudience(@Req() request: AuthenticatedRequest, @Query("course") course?: string, @Query("edition") edition?: string, @Query("audience") audience?: string) {
    const contacts = await this.prisma.contact.findMany({
      where: { tenantId: request.user.tenantId },
      select: { id: true, name: true, email: true, phone: true, metadata: true },
      take: 1000,
    });
    const selected = audience === "winback"
      ? contacts.filter((contact) => campaignEligible(contact.metadata, "winback"))
      : course ? prospectSegment(contacts, course, edition) : contacts.filter((contact) => campaignEligible(contact.metadata, "prospect"));
    return { audience: audience === "winback" ? "winback" : "prospect", course: course ?? null, total: selected.length, contacts: selected.map(({ metadata, ...contact }) => ({ ...contact, participations: looseCourseParticipations(metadata), mainEnrollment: mainEnrollment(metadata) })) };
  }

  @Get("brand-settings")
  async brandSettings(@Req() request: AuthenticatedRequest) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: request.user.tenantId }, select: { integrations: true } });
    const integrations = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations) ? tenant.integrations as Record<string, unknown> : {};
    const brand = integrations.brandSettings && typeof integrations.brandSettings === "object" && !Array.isArray(integrations.brandSettings) ? integrations.brandSettings as Record<string, unknown> : {};
    const image = (key: string) => typeof brand[key] === "string" && /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(brand[key] as string) ? brand[key] as string : "";
    const fontScales = [100, 110, 120, 130, 140, 150] as const;
    const rawFontScale = Number(brand.fontScalePercent);
    const logoSize = (value: unknown, min: number, max: number, fallback: number) => { const size = Number(value); return Number.isInteger(size) && size >= min && size <= max ? size : fallback; };
    return {
      primaryColor: typeof brand.primaryColor === "string" && /^#[0-9a-fA-F]{6}$/.test(brand.primaryColor) ? brand.primaryColor : "#6258df",
      logoLight: image("logoLight"),
      logoDark: image("logoDark"),
      favicon: image("favicon"),
      logoShape: brand.logoShape === "square" || brand.logoShape === "round" ? brand.logoShape : "rectangular",
      logoMaxWidth: logoSize(brand.logoMaxWidth, 24, 480, 160),
      logoMaxHeight: logoSize(brand.logoMaxHeight, 16, 160, 40),
      showCompanyName: typeof brand.showCompanyName === "boolean" ? brand.showCompanyName : true,
      fontScalePercent: (fontScales as readonly number[]).includes(rawFontScale) ? rawFontScale : 100,
      sidebarBackground: typeof brand.sidebarBackground === "string" && /^#[0-9a-fA-F]{6}$/.test(brand.sidebarBackground) ? brand.sidebarBackground : "",
      sidebarForeground: typeof brand.sidebarForeground === "string" && /^#[0-9a-fA-F]{6}$/.test(brand.sidebarForeground) ? brand.sidebarForeground : "",
      sidebarHover: typeof brand.sidebarHover === "string" && /^#[0-9a-fA-F]{6}$/.test(brand.sidebarHover) ? brand.sidebarHover : "",
      // Aparência da empresa: claro por padrão; escuro só quando a empresa ativa.
      themeMode: brand.themeMode === "dark" ? "dark" : "light",
      sidebarBackgroundInDark: brand.sidebarBackgroundInDark === true,
    };
  }

  @Patch("brand-settings")
  async updateBrandSettings(@Req() request: AuthenticatedRequest, @Body() input: { primaryColor?: unknown; logoLight?: unknown; logoDark?: unknown; favicon?: unknown; logoShape?: unknown; logoMaxWidth?: unknown; logoMaxHeight?: unknown; showCompanyName?: unknown; fontScalePercent?: unknown; sidebarBackground?: unknown; sidebarForeground?: unknown; sidebarHover?: unknown; themeMode?: unknown; sidebarBackgroundInDark?: unknown }) {
    if (!["OWNER", "ADMIN", "MANAGER"].includes((request.user.role || "").toUpperCase())) throw new ForbiddenException("Somente administradores podem alterar a identidade visual.");
    const primaryColor = typeof input.primaryColor === "string" ? input.primaryColor.toUpperCase() : "";
    if (!/^#[0-9A-F]{6}$/.test(primaryColor)) throw new BadRequestException("Escolha uma cor hexadecimal válida.");
    const validImage = (value: unknown) => value === "" || (typeof value === "string" && value.length <= 26000 && /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(value));
    for (const key of ["logoLight", "logoDark", "favicon"] as const) {
      if (input[key] !== undefined && !validImage(input[key])) throw new BadRequestException(`A imagem ${key} é inválida ou muito grande. Use PNG, JPEG, WebP ou SVG de até 19 KB após otimização.`);
    }
    if (input.logoShape !== undefined && !["square", "round", "rectangular"].includes(String(input.logoShape))) throw new BadRequestException("Formato do logo inválido.");
    const logoSizeInput = (value: unknown, min: number, max: number, label: string) => {
      if (value === undefined) return undefined;
      const size = Number(value);
      if (!Number.isInteger(size) || size < min || size > max) throw new BadRequestException(`A ${label} do logo deve ser um número inteiro entre ${min} e ${max} px.`);
      return size;
    };
    const logoMaxWidth = logoSizeInput(input.logoMaxWidth, 24, 480, "largura máxima");
    const logoMaxHeight = logoSizeInput(input.logoMaxHeight, 16, 160, "altura máxima");
    if (input.showCompanyName !== undefined && typeof input.showCompanyName !== "boolean") throw new BadRequestException("A opção de nome da empresa é inválida.");
    if (input.fontScalePercent !== undefined && ![100, 110, 120, 130, 140, 150].includes(Number(input.fontScalePercent))) throw new BadRequestException("O tamanho do texto deve ser 100%, 110%, 120%, 130%, 140% ou 150%.");
    const sidebarHex = (value: unknown, label: string) => {
      if (value === undefined || value === "") return "";
      const clean = typeof value === "string" ? value.toUpperCase() : "";
      if (!/^#[0-9A-F]{6}$/.test(clean)) throw new BadRequestException(`A ${label} deve ser uma cor hexadecimal válida (ex.: #060F26) ou vazia.`);
      return clean;
    };
    const sidebarBackground = sidebarHex(input.sidebarBackground, "cor de fundo da sidebar");
    const sidebarForeground = sidebarHex(input.sidebarForeground, "cor do texto/ícones da sidebar");
    const sidebarHover = sidebarHex(input.sidebarHover, "cor de hover da sidebar");
    if (input.themeMode !== undefined && input.themeMode !== "light" && input.themeMode !== "dark") throw new BadRequestException("O tema da empresa deve ser claro ou escuro.");
    if (input.sidebarBackgroundInDark !== undefined && typeof input.sidebarBackgroundInDark !== "boolean") throw new BadRequestException("A opção de aplicar a cor da sidebar no modo escuro é inválida.");
    const tenant = await this.prisma.tenant.findUnique({ where: { id: request.user.tenantId }, select: { integrations: true } });
    const integrations = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations) ? tenant.integrations as Record<string, unknown> : {};
    const existing = integrations.brandSettings && typeof integrations.brandSettings === "object" && !Array.isArray(integrations.brandSettings) ? integrations.brandSettings as Record<string, unknown> : {};
    const brandSettings: Record<string, unknown> = { ...existing, primaryColor };
    for (const key of ["logoLight", "logoDark", "favicon", "logoShape", "showCompanyName"] as const) if (input[key] !== undefined) (brandSettings as Record<string, unknown>)[key] = input[key];
    if (logoMaxWidth !== undefined) brandSettings.logoMaxWidth = logoMaxWidth;
    if (logoMaxHeight !== undefined) brandSettings.logoMaxHeight = logoMaxHeight;
    if (input.fontScalePercent !== undefined) brandSettings.fontScalePercent = Number(input.fontScalePercent);
    if (input.sidebarBackground !== undefined) brandSettings.sidebarBackground = sidebarBackground;
    if (input.sidebarForeground !== undefined) brandSettings.sidebarForeground = sidebarForeground;
    if (input.sidebarHover !== undefined) brandSettings.sidebarHover = sidebarHover;
    if (input.themeMode !== undefined) brandSettings.themeMode = input.themeMode;
    if (input.sidebarBackgroundInDark !== undefined) brandSettings.sidebarBackgroundInDark = input.sidebarBackgroundInDark;
    await mutateTenantSetting(this.prisma, request.user.tenantId, "brandSettings", current => ({ ...(current && typeof current === "object" && !Array.isArray(current) ? current : {}), ...brandSettings }) as any);
    return { primaryColor, logoLight: brandSettings.logoLight || "", logoDark: brandSettings.logoDark || "", favicon: brandSettings.favicon || "", logoShape: brandSettings.logoShape || "rectangular", logoMaxWidth: Number(brandSettings.logoMaxWidth) || 160, logoMaxHeight: Number(brandSettings.logoMaxHeight) || 40, showCompanyName: brandSettings.showCompanyName !== false, fontScalePercent: Number(brandSettings.fontScalePercent) || 100, sidebarBackground: typeof brandSettings.sidebarBackground === "string" ? brandSettings.sidebarBackground : "", sidebarForeground: typeof brandSettings.sidebarForeground === "string" ? brandSettings.sidebarForeground : "", sidebarHover: typeof brandSettings.sidebarHover === "string" ? brandSettings.sidebarHover : "", themeMode: brandSettings.themeMode === "dark" ? "dark" : "light", sidebarBackgroundInDark: brandSettings.sidebarBackgroundInDark === true };
  }

  @Get("profile-config")
  async profileConfig(@Req() request: AuthenticatedRequest) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: request.user.tenantId }, select: { integrations: true } });
    const integrations = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations) ? tenant.integrations as Record<string, unknown> : {};
    const config = integrations.crmProfileConfig && typeof integrations.crmProfileConfig === "object" && !Array.isArray(integrations.crmProfileConfig) ? integrations.crmProfileConfig as Record<string, unknown> : {};
    const catalog = Array.isArray(integrations.customFields) ? integrations.customFields : [];
    return { tags: Array.isArray(config.tags) ? config.tags : [], fields: mergeProfileFields(config.fields, catalog) };
  }

  @Post("profile-config/tags")
  async createProfileTag(@Req() request: AuthenticatedRequest, @Body() input: { name?: unknown; color?: unknown }) {
    if (!canManageProfileCatalog(request.user.role)) throw new ForbiddenException("Somente administradores podem configurar tags e campos.");
    const name = typeof input.name === "string" ? input.name.trim() : "";
    const color = typeof input.color === "string" ? input.color : "";
    if (!name || name.length > 40 || !/^#[0-9a-fA-F]{6}$/.test(color)) throw new BadRequestException("Informe nome e cor válida para a tag.");
    const tenant = await this.prisma.tenant.findUnique({ where: { id: request.user.tenantId }, select: { integrations: true } });
    const integrations = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations) ? tenant.integrations as Record<string, unknown> : {};
    const config = integrations.crmProfileConfig && typeof integrations.crmProfileConfig === "object" && !Array.isArray(integrations.crmProfileConfig) ? integrations.crmProfileConfig as Record<string, unknown> : {};
    const tags = Array.isArray(config.tags) ? config.tags as Array<Record<string, unknown>> : [];
    const existing = tags.find(tag => typeof tag.name === "string" && tag.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"));
    if (existing) return existing;
    if (tags.length >= 100) throw new BadRequestException("O limite de tags desta empresa foi atingido.");
    const tag = { id: randomUUID(), name, color, createdBy: request.user.sub, createdAt: new Date().toISOString() };
    const updated=await mutateTenantSetting(this.prisma,request.user.tenantId,"crmProfileConfig",current=>{
      const value=current&&typeof current==="object"&&!Array.isArray(current)?current as Record<string,any>:{};
      const latest=Array.isArray(value.tags)?value.tags:[];
      if(latest.some((t:any)=>typeof t.name==="string"&&t.name.toLocaleLowerCase("pt-BR")===name.toLocaleLowerCase("pt-BR")))return value;
      if(latest.length>=100)throw new BadRequestException("O limite de tags desta empresa foi atingido.");
      return {...value,tags:[...latest,tag]};
    });
    await this.auditProfileCatalog(request, "crm.profile_tag_created", { tagId: tag.id, name: tag.name, color: tag.color });
    return (updated as any).tags.find((t:any)=>t.name.toLocaleLowerCase("pt-BR")===name.toLocaleLowerCase("pt-BR"))||tag;
  }

  @Patch("profile-config/tags/:tagId")
  async updateProfileTag(@Req() request: AuthenticatedRequest, @Param("tagId", ParseUUIDPipe) tagId: string, @Body() input: { name?: unknown; color?: unknown }) {
    if (!canManageProfileCatalog(request.user.role)) throw new ForbiddenException("Somente administradores podem configurar tags e campos.");
    const name = typeof input.name === "string" ? input.name.trim() : "";
    const color = typeof input.color === "string" ? input.color : "";
    if (!name || name.length > 40 || !/^#[0-9a-fA-F]{6}$/.test(color)) throw new BadRequestException("Informe nome e cor válida para a tag.");
    const updated = await mutateTenantSetting(this.prisma, request.user.tenantId, "crmProfileConfig", current => {
      const value = current && typeof current === "object" && !Array.isArray(current) ? current as Record<string, any> : {};
      const latest = Array.isArray(value.tags) ? value.tags as Array<Record<string, unknown>> : [];
      const index = latest.findIndex(tag => tag.id === tagId);
      if (index < 0) throw new BadRequestException("Tag não encontrada.");
      if (latest.some((tag, tagIndex) => tagIndex !== index && typeof tag.name === "string" && tag.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"))) throw new BadRequestException("Já existe uma tag com esse nome.");
      const tags = latest.map((tag, tagIndex) => tagIndex === index ? { ...tag, name, color } : tag);
      return { ...value, tags } as any;
    });
    await this.auditProfileCatalog(request, "crm.profile_tag_updated", { tagId, name, color });
    return (updated as any).tags.find((tag: any) => tag.id === tagId);
  }

  @Delete("profile-config/tags/:tagId")
  async deleteProfileTag(@Req() request: AuthenticatedRequest, @Param("tagId", ParseUUIDPipe) tagId: string) {
    if (!canManageProfileCatalog(request.user.role)) throw new ForbiddenException("Somente administradores podem configurar tags e campos.");
    const updated = await mutateTenantSetting(this.prisma, request.user.tenantId, "crmProfileConfig", current => {
      const value = current && typeof current === "object" && !Array.isArray(current) ? current as Record<string, any> : {};
      const latest = Array.isArray(value.tags) ? value.tags as Array<Record<string, unknown>> : [];
      if (!latest.some(tag => tag.id === tagId)) throw new BadRequestException("Tag não encontrada.");
      return { ...value, tags: latest.filter(tag => tag.id !== tagId) } as any;
    });
    await this.auditProfileCatalog(request, "crm.profile_tag_deleted", { tagId });
    return { deleted: true, tagId, valuesPreserved: true, tags: (updated as any).tags };
  }

  @Post("profile-config/fields")
  async createProfileField(@Req() request: AuthenticatedRequest, @Body() input: { name?: unknown; type?: unknown; options?: unknown }) {
    if (!canManageProfileCatalog(request.user.role)) throw new ForbiddenException("Somente administradores podem configurar tags e campos.");
    const name = typeof input.name === "string" ? input.name.trim() : "";
    const type = typeof input.type === "string" ? input.type.toUpperCase() : "TEXT";
    const allowed = ["TEXT", "NUMBER", "DATE", "SELECT", "CHECKBOX"];
    const options = Array.isArray(input.options) ? input.options.filter((value): value is string => typeof value === "string").map(value => value.trim()).filter(Boolean).slice(0, 30) : [];
    if (!name || name.length > 80 || !allowed.includes(type) || (type === "SELECT" && options.length < 1)) throw new BadRequestException("Informe nome, tipo e opções válidas para o campo.");
    const key = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);
    if (!key) throw new BadRequestException("O nome do campo precisa conter letras ou números.");
    const tenant = await this.prisma.tenant.findUnique({ where: { id: request.user.tenantId }, select: { integrations: true } });
    const integrations = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations) ? tenant.integrations as Record<string, unknown> : {};
    const config = integrations.crmProfileConfig && typeof integrations.crmProfileConfig === "object" && !Array.isArray(integrations.crmProfileConfig) ? integrations.crmProfileConfig as Record<string, unknown> : {};
    const fields = Array.isArray(config.fields) ? config.fields as Array<Record<string, unknown>> : [];
    if (fields.some(field => field.key === key)) throw new BadRequestException("Já existe um campo com esse nome. Escolha outro nome.");
    if (fields.length >= 100) throw new BadRequestException("O limite de campos personalizados desta empresa foi atingido.");
    const field = { id: randomUUID(), name, key, type, options: type === "SELECT" ? options : [], createdBy: request.user.sub, createdAt: new Date().toISOString() };
    await mutateTenantSetting(this.prisma,request.user.tenantId,"crmProfileConfig",current=>{
      const value=current&&typeof current==="object"&&!Array.isArray(current)?current as Record<string,any>:{};
      const latest=Array.isArray(value.fields)?value.fields:[];
      if(latest.some((f:any)=>f.key===key))throw new BadRequestException("Já existe um campo com esse nome.");
      if(latest.length>=100)throw new BadRequestException("O limite de campos personalizados desta empresa foi atingido.");
      return {...value,fields:[...latest,field]};
    });
    await this.auditProfileCatalog(request, "crm.profile_field_created", { fieldId: field.id, key: field.key, type: field.type });
    return field;
  }

  @Get(":id/history")
  async history(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string) {
    await contactPipelineAccess(this.prisma, request, id);
    const contact = await this.prisma.contact.findFirst({ where: { id, tenantId: request.user.tenantId }, select: { id: true } });
    if (!contact) throw new BadRequestException("Contato não encontrado nesta empresa.");
    const conversations = await this.prisma.conversation.findMany({
      where: { contactId: contact.id, tenantId: request.user.tenantId },
      select: {
        id: true, status: true, channel: true, createdAt: true, updatedAt: true,
        assignee: { select: { name: true } },
        department: { select: { name: true } },
        channelConnection: { select: { name: true, provider: true } },
        _count: { select: { messages: true } },
        messages: { select: { occurredAt: true }, orderBy: { occurredAt: "asc" }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return conversations.map((conversation) => ({
      id: conversation.id,
      status: conversation.status,
      channel: conversation.channel,
      provider: conversation.channelConnection?.provider || conversation.channel,
      channelName: conversation.channelConnection?.name || null,
      assignee: conversation.assignee?.name || null,
      department: conversation.department?.name || null,
      messageCount: conversation._count.messages,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      firstMessageAt: conversation.messages[0]?.occurredAt || conversation.createdAt,
    }));
  }

  @Get(":id/timeline")
  async timeline(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string) {
    await contactPipelineAccess(this.prisma, request, id);
    const contact = await this.prisma.contact.findFirst({
      where: { id, tenantId: request.user.tenantId },
      select: { id: true, source: true, metadata: true },
    });
    if (!contact) throw new BadRequestException("Contato não encontrado nesta empresa.");
    const [audit, conversations, tasks, payments] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { tenantId: request.user.tenantId, entityId: id, entityType: { in: ["contact", "Contact"] } },
        select: { id: true, action: true, createdAt: true, details: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      this.prisma.conversation.findMany({
        where: { tenantId: request.user.tenantId, contactId: id },
        select: { id: true, status: true, channel: true, createdAt: true, assignee: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      this.prisma.workTask.findMany({
        where: { tenantId: request.user.tenantId, contactId: id },
        select: { id: true, title: true, status: true, dueAt: true, createdAt: true, assigneeId: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      this.prisma.payment.findMany({
        where: { tenantId: request.user.tenantId, contactId: id },
        select: { id: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);
    const metadata = contact.metadata && typeof contact.metadata === "object" && !Array.isArray(contact.metadata)
      ? contact.metadata as Prisma.JsonObject
      : {};
    const owner = conversations.find((conversation) => conversation.assignee?.name)?.assignee?.name || null;
    return {
      contactId: contact.id,
      source: contact.source,
      leadOrigin: metadata.leadOrigin ?? null,
      attribution: metadata.attribution ?? null,
      consent: metadata.consent ?? null,
      owner,
      nextAction: nextLeadAction(tasks),
      events: buildLeadTimeline({
        audit,
        conversations: conversations.map((conversation) => ({ ...conversation, assigneeName: conversation.assignee?.name || null })),
        tasks,
        payments,
      }),
    };
  }

  @Post(":id/identities/rebind")
  async rebindIdentity(
    @Req() request: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: { provider?: unknown; externalId?: unknown; phone?: unknown; displayName?: unknown },
  ) {
    if (!administrative(request.user.role)) throw new ForbiddenException("Somente administradores podem vincular um novo número ao contato.");
    const provider = typeof input.provider === "string" ? input.provider.trim().toUpperCase() : "";
    const externalId = typeof input.externalId === "string" ? input.externalId.trim() : "";
    const phone = typeof input.phone === "string" ? input.phone.replace(/\D/g, "") : null;
    if (!provider || provider.length > 40 || !externalId || externalId.length > 240) throw new BadRequestException("Informe o provedor e o identificador do novo canal.");
    if (phone !== null && (phone.length < 8 || phone.length > 15)) throw new BadRequestException("Informe um número de telefone válido.");
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const identity = await bindContactIdentity(tx, { tenantId: request.user.tenantId, contactId: id, provider, externalId, phone, displayName: typeof input.displayName === "string" ? input.displayName.trim().slice(0, 160) : null });
        if (!identity) throw new BadRequestException("Contato não encontrado nesta empresa.");
        await tx.auditLog.create({ data: { tenantId: request.user.tenantId, userId: request.user.sub, action: "CONTACT_IDENTITY_REBOUND", entityType: "Contact", entityId: id, details: { provider, externalId, phone, contactId: id } } });
        return identity;
      });
      this.events.publish(request.user.tenantId, "contact.identity_rebound", { contactId: id, provider, externalId });
      return { contactId: result.contact.id, provider, externalId, phone: result.phone, historyPreserved: true };
    } catch (error) {
      if (error instanceof Error && error.message === "IDENTITY_ALREADY_BOUND") throw new BadRequestException("Esse identificador já está vinculado a outro contato. A mesclagem precisa ser confirmada separadamente.");
      throw error;
    }
  }

  @Get(":id/identities")
  async identities(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string) {
    await contactPipelineAccess(this.prisma, request, id);
    const contact = await this.prisma.contact.findFirst({ where: { id, tenantId: request.user.tenantId }, select: { id: true } });
    if (!contact) throw new BadRequestException("Contato não encontrado nesta empresa.");
    return this.prisma.contactIdentity.findMany({
      where: { tenantId: request.user.tenantId, contactId: id },
      select: { id: true, provider: true, externalId: true, phone: true, displayName: true, firstSeenAt: true, lastSeenAt: true, revokedAt: true },
      orderBy: { lastSeenAt: "desc" },
    });
  }

  @Patch(":id/profile")
  async updateProfile(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: { tags?: unknown; notes?: unknown; customFields?: unknown; leadOrigin?: unknown }) {
    await contactPipelineAccess(this.prisma, request, id);
    if (input.tags !== undefined && (!Array.isArray(input.tags) || input.tags.length > 50 || input.tags.some((tag) => typeof tag === "string" ? tag.length > 40 : !tag || typeof tag !== "object" || Array.isArray(tag) || typeof (tag as Record<string, unknown>).name !== "string" || ((tag as Record<string, unknown>).name as string).trim().length < 1 || ((tag as Record<string, unknown>).name as string).length > 40 || typeof (tag as Record<string, unknown>).color !== "string" || !/^#[0-9a-fA-F]{6}$/.test((tag as Record<string, unknown>).color as string)))) throw new BadRequestException("Tags inválidas.");
    const configuredTags = input.tags !== undefined
      ? await this.prisma.tenant.findUnique({ where: { id: request.user.tenantId }, select: { integrations: true } }).then((tenant) => {
        const integrations = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations) ? tenant.integrations as Record<string, unknown> : {};
        const config = integrations.crmProfileConfig && typeof integrations.crmProfileConfig === "object" && !Array.isArray(integrations.crmProfileConfig) ? integrations.crmProfileConfig as Record<string, unknown> : {};
        return Array.isArray(config.tags)
          ? config.tags.flatMap((tag) => {
            if (!tag || typeof tag !== "object" || Array.isArray(tag)) return [];
            const value = tag as Record<string, unknown>;
            return typeof value.name === "string" && typeof value.color === "string" ? [{ name: value.name, color: value.color }] : [];
          })
          : [];
      })
      : [];
    if (input.notes !== undefined && (typeof input.notes !== "string" || input.notes.length > 10000)) throw new BadRequestException("Anotações inválidas.");
    if (input.customFields !== undefined && (!input.customFields || typeof input.customFields !== "object" || Array.isArray(input.customFields))) throw new BadRequestException("Campos personalizados inválidos.");
    const leadOriginRecord = typeof input.leadOrigin === "string"
      ? { source: input.leadOrigin }
      : input.leadOrigin && typeof input.leadOrigin === "object" && !Array.isArray(input.leadOrigin)
        ? input.leadOrigin as Record<string, unknown>
        : null;
    if (input.leadOrigin !== undefined && (!leadOriginRecord
      || typeof leadOriginRecord.source !== "string"
      || leadOriginRecord.source.length > 120
      || (leadOriginRecord.identifier !== undefined && (typeof leadOriginRecord.identifier !== "string" || leadOriginRecord.identifier.length > 120)))) {
      throw new BadRequestException("Origem do lead inválida.");
    }
    const updated = await mutateContactMetadata(this.prisma, request.user.tenantId, id, existing => {
      let tags: Prisma.InputJsonValue | undefined;
      if (input.tags !== undefined) tags = normalizeProfileTags(input.tags, configuredTags, existing.tags ?? null);
      return {
        ...existing,
        ...(tags !== undefined ? { tags } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.customFields !== undefined ? { customFields: input.customFields as Prisma.InputJsonValue } : {}),
        ...(leadOriginRecord ? {
          leadOrigin: {
            source: (leadOriginRecord.source as string).trim(),
            ...(typeof leadOriginRecord.identifier === "string" && leadOriginRecord.identifier.trim()
              ? { identifier: leadOriginRecord.identifier.trim() }
              : {}),
          },
        } : {}),
      };
    });
    const changedFields = [
      input.tags !== undefined ? "tags" : null,
      input.notes !== undefined ? "notes" : null,
      input.customFields !== undefined ? "customFields" : null,
      input.leadOrigin !== undefined ? "leadOrigin" : null,
    ].filter((field): field is string => Boolean(field));
    await this.prisma.auditLog.create({
      data: {
        tenantId: request.user.tenantId,
        userId: request.user.sub,
        action: "contact.profile_updated",
        entityType: "contact",
        entityId: updated.id,
        details: { changedFields },
      },
    });
    this.events.publish(request.user.tenantId, "contact.updated", { id: updated.id });
    return { id: updated.id, metadata: updated.metadata };
  }

  @Patch(":id/stage")
  async updateStage(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: { stage?: string; position?: unknown }) {
    await contactPipelineAccess(this.prisma, request, id);
    if (!input.stage || !CRM_STAGES.includes(input.stage as CrmStage)) throw new BadRequestException("Etapa de CRM inválida. Para finalizar, registre o resultado comercial.");
    const position = parseCardPosition(input.position);
    const result = await this.prisma.$transaction(async tx => {
      const placement = await placeCrmCard(tx, {
        tenantId: request.user.tenantId,
        contactId: id,
        stage: input.stage!,
        position,
      });
      if (contactMetadata(placement.metadata).crmFinalization) throw new BadRequestException("Este contato já foi finalizado. Consulte-o em Contatos.");
      const updated = await tx.contact.update({
        where: { id: placement.contact.id },
        data: { metadata: { ...placement.metadata, crmStage: input.stage! } },
      });
      await tx.auditLog.create({
        data: {
          tenantId: request.user.tenantId,
          userId: request.user.sub,
          action: "contact.stage_changed",
          entityType: "contact",
          entityId: updated.id,
          details: {
            from: placement.previousStage,
            to: input.stage,
            pipelineId: placement.pipelineId,
            position: placement.position,
            previousPosition: placement.previousPosition,
          },
        },
      });
      return { updated, placement };
    });
    this.events.publish(request.user.tenantId, "contact.stage_changed", { id: result.updated.id, stage: input.stage, position: result.placement.position });
    return { ...result.updated, crmStage: input.stage, crmPosition: result.placement.position };
  }

  @Post(":id/remove-pipeline")
  async removeFromPipeline(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() input: { pipelineId?: string },
  ) {
    await contactPipelineAccess(this.prisma, request, id);
    const pipelineId = typeof input.pipelineId === "string" ? input.pipelineId.trim() : "";
    if (!pipelineId) throw new BadRequestException("Pipeline inválido.");
    const result = await this.prisma.$transaction(async (tx) => {
      const contact = await tx.contact.findFirst({ where: { id, tenantId: request.user.tenantId } });
      if (!contact) throw new BadRequestException("Contato não encontrado nesta empresa.");
      if (contact.pipelineId !== pipelineId) throw new BadRequestException("O contato mudou de pipeline. Atualize a tela e tente novamente.");
      const metadata = contactMetadata(contact.metadata);
      const previousStage = typeof metadata.crmStage === "string" ? metadata.crmStage : null;
      const nextMetadata: Prisma.InputJsonObject = {
        ...metadata,
        crmRemoved: {
          pipelineId,
          removedBy: request.user.sub,
          removedAt: new Date().toISOString(),
        },
      };
      const updated = await tx.contact.update({
        where: { id: contact.id },
        data: { pipelineId: null, metadata: nextMetadata },
      });
      await tx.auditLog.create({
        data: {
          tenantId: request.user.tenantId,
          userId: request.user.sub,
          action: "contact.removed_from_pipeline",
          entityType: "contact",
          entityId: contact.id,
          details: { pipelineId, previousStage },
        },
      });
      return updated;
    });
    this.events.publish(request.user.tenantId, "contact.removed_from_pipeline", { id: result.id, pipelineId });
    return result;
  }


  @Post(":id/finalize")
  async finalize(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: { outcome?: string; reason?: string }) {
    await contactPipelineAccess(this.prisma, request, id);
    const tenantId = request.user.tenantId;
    const outcome = typeof input.outcome === "string" ? input.outcome.toUpperCase() : "";
    if (outcome !== "WON" && outcome !== "LOST") throw new BadRequestException("Escolha se o resultado foi ganho ou perda.");
    const allowedReasons = ["Preço/Condição", "Sem interesse", "Sem retorno", "Concorrência", "Inatividade"];
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (outcome === "LOST" && !allowedReasons.includes(reason)) throw new BadRequestException("Selecione um motivo válido para a perda.");
    const result = await this.prisma.$transaction(async (tx) => {
      // Match the runtime's conversation -> contact lock order.
      await tx.$queryRaw`SELECT id FROM conversations WHERE contact_id = ${id}::uuid AND tenant_id = ${tenantId}::uuid ORDER BY id FOR UPDATE`;
      const contact = await lockedContact(tx, tenantId, id);
      const existing = contactMetadata(contact.metadata);
    const previousFinalization = existing.crmFinalization && typeof existing.crmFinalization === "object" && !Array.isArray(existing.crmFinalization) ? existing.crmFinalization as Prisma.JsonObject : {};
    const priorFinalizedIds = Array.isArray(previousFinalization.finalizedConversationIds) ? previousFinalization.finalizedConversationIds.filter((value): value is string => typeof value === "string") : [];
    const priorTags = Array.isArray(existing.tags) ? existing.tags.filter((tag) => typeof tag === "string" || (tag && typeof tag === "object" && !Array.isArray(tag) && typeof (tag as Record<string, unknown>).name === "string")) as Prisma.InputJsonValue[] : [];
    const tags = outcome === "WON" ? priorTags.filter((tag) => (typeof tag === "string" ? tag : String((tag as Record<string, unknown>).name || "")).trim().toLocaleLowerCase("pt-BR") !== "novo lead") : priorTags;
    const rest = Object.fromEntries(Object.entries(existing).filter(([key]) => key !== "crmStage" && key !== "crmFinalization")) as Prisma.JsonObject;
    const finalizedAt = new Date().toISOString();
      const existingConversations = await tx.conversation.findMany({ where: { tenantId, contactId: contact.id }, select: { id: true } });
      const active = await tx.conversation.findMany({ where: { tenantId, contactId: contact.id, status: { in: ["OPEN", "PENDING"] }, archivedAt: null, deletedAt: null }, select: { id: true, status: true } });
      const finalizedConversationIds = [...new Set([...priorFinalizedIds, ...existingConversations.map((item) => item.id)])];
      const metadata: Prisma.InputJsonObject = {
        ...rest,
        tags,
        contactType: outcome === "WON" ? "CUSTOMER" : (typeof existing.contactType === "string" ? existing.contactType : "LEAD"),
        crmFinalization: {
          outcome,
          ...(outcome === "LOST" ? { reason } : {}),
          finalizedAt,
          finalizedBy: request.user.sub,
          finalizedConversationIds,
        },
      };
      const updatedContact = await tx.contact.update({ where: { id: contact.id }, data: { metadata } });
      if (active.length) {
        await tx.conversation.updateMany({ where: { tenantId, contactId: contact.id, id: { in: active.map((item) => item.id) }, status: { in: ["OPEN", "PENDING"] } }, data: { status: "RESOLVED" } });
        await tx.auditLog.createMany({
          data: active.map((conversation) => ({
            tenantId,
            userId: request.user.sub,
            action: "conversation.status_changed",
            entityType: "conversation",
            entityId: conversation.id,
            details: { from: conversation.status, to: "RESOLVED", reason: "contact.crm_finalized", contactId: contact.id, outcome },
          })),
        });
      }
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: request.user.sub,
          action: "contact.crm_finalized",
          entityType: "contact",
          entityId: contact.id,
          details: { outcome, ...(outcome === "LOST" ? { reason } : {}), finalizedConversationIds },
        },
      });
      return { contact: updatedContact, conversations: active.map((item) => item.id) };
    });
    const asaasSync = outcome === "WON" ? await this.asaas.syncCustomerByContact(tenantId, result.contact.id) : null;
    this.events.publish(tenantId, "contact.finalized", { id: result.contact.id, outcome, ...(outcome === "LOST" ? { reason } : {}), ...(asaasSync ? { asaasSyncStatus: asaasSync.status } : {}) });
    if (asaasSync) this.events.publish(tenantId, "contact.updated", { id: result.contact.id, asaasSyncStatus: asaasSync.status });
    for (const conversationId of result.conversations) this.events.publish(tenantId, "conversation.updated", { id: conversationId, status: "RESOLVED", finalizationOutcome: outcome });
    return { contact: { ...result.contact, crmStage: null, crmFinalization: (result.contact.metadata as Prisma.JsonObject).crmFinalization }, finalizedConversations: result.conversations.length, ...(asaasSync ? { asaasSync } : {}) };
  }

  @Post()
  async create(@Req() request: AuthenticatedRequest, @Query("pipelineId") pipelineId: string | undefined, @Body() input: CreateContactDto) {
    if (pipelineId) await accessiblePipeline(this.prisma, request, pipelineId);
    const phone = normalizePhoneDigits(input.phone);
    const email = normalizeEmail(input.email);
    const externalId = input.externalId?.trim() || null;
    const source = input.source?.trim() || null;
    const identityKeys = leadIdentityKeys({ phone, email, externalId });
    const result = await this.prisma.$transaction(async tx => {
      // Serializa criações concorrentes da mesma pessoa nesta empresa.
      for (const key of identityKeys) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${request.user.tenantId + ":lead:" + key}, 0))`;
      }
      const or: Prisma.ContactWhereInput[] = [
        ...(externalId ? [{ externalId }] : []),
        ...(phone ? [{ phone: { in: [phone, "+" + phone] } }] : []),
        ...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : []),
      ];
      const candidates = or.length
        ? await tx.contact.findMany({ where: { tenantId: request.user.tenantId, OR: or }, take: 10 })
        : [];
      const identityContactIds = phone || externalId
        ? (await tx.contactIdentity.findMany({
            where: {
              tenantId: request.user.tenantId,
              revokedAt: null,
              OR: [
                ...(externalId ? [{ externalId }] : []),
                ...(phone ? [{ phone: { in: [phone, "+" + phone] } }] : []),
              ],
            },
            select: { contactId: true },
            take: 10,
          })).map((row) => row.contactId)
        : [];
      const knownIds = new Set(candidates.map((candidate) => candidate.id));
      const extraIds = [...new Set(identityContactIds)].filter((contactId) => !knownIds.has(contactId));
      if (extraIds.length) {
        candidates.push(...await tx.contact.findMany({
          where: { tenantId: request.user.tenantId, id: { in: extraIds } },
          take: 10,
        }));
      }
      if (candidates.length > 1) {
        throw new BadRequestException("Telefone, e-mail ou identificador apontam para contatos diferentes nesta empresa. A mesclagem precisa ser confirmada separadamente.");
      }
      const existing = candidates[0];
      if (existing) {
        const metadata = applyLeadAttribution(existing.metadata, {
          attribution: input.attribution ?? null,
          consent: input.consent ?? null,
          source,
        });
        const updated = await tx.contact.update({
          where: { id: existing.id },
          data: {
            ...(existing.phone || !phone ? {} : { phone }),
            ...(existing.email || !email ? {} : { email }),
            ...(existing.source || !source ? {} : { source }),
            ...(existing.externalId || !externalId ? {} : { externalId }),
            metadata: metadata as Prisma.InputJsonObject,
          },
        });
        await tx.auditLog.create({
          data: {
            tenantId: request.user.tenantId,
            userId: request.user.sub,
            action: "contact.deduplicated",
            entityType: "contact",
            entityId: updated.id,
            details: { matchedKeys: identityKeys },
          },
        });
        return { contact: updated, deduplicated: true };
      }
      const crmPosition = await nextCardPosition(tx, {
        tenantId: request.user.tenantId,
        pipelineId: pipelineId ?? null,
        stage: "new",
      });
      const created = await tx.contact.create({
        data: {
          tenantId: request.user.tenantId,
          ...(pipelineId ? { pipelineId } : {}),
          crmPosition,
          name: input.name.trim(),
          phone,
          email,
          source,
          externalId,
          metadata: applyLeadAttribution({}, {
            attribution: input.attribution ?? null,
            consent: input.consent ?? null,
            source,
          }) as Prisma.InputJsonObject,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: request.user.tenantId,
          userId: request.user.sub,
          action: "contact.created",
          entityType: "contact",
          entityId: created.id,
          details: { pipelineId: pipelineId || null, source: created.source || null, hasPhone: Boolean(phone), hasEmail: Boolean(created.email) },
        },
      });
      return { contact: created, deduplicated: false };
    });
    this.events.publish(request.user.tenantId, result.deduplicated ? "contact.updated" : "contact.created", {
      id: result.contact.id,
      name: result.contact.name,
      phone: result.contact.phone,
    });
    return { ...result.contact, deduplicated: result.deduplicated };
  }
}
