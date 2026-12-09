import { assertConversationClaim, lockConversationClaim } from "./conversation-claim";
import { AuditCovered } from "../common/audit/audit.decorator";
import {attendantName} from "./attendant-name";
import {assignedConversationScope} from "./conversation-visibility";
import {allowsNotification} from "./notification-preferences";
import { whatsappPhone } from './whatsapp-bridge';
import { resolveContactIdentity } from './contact-identity';
import { mutateTenantSetting } from "../prisma/tenant-settings";
import { BadGatewayException, BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, ServiceUnavailableException, StreamableFile, UseGuards } from "@nestjs/common";
import { isAllowedMediaUrl } from "./inbound-media";
import { randomUUID } from "node:crypto";
import { AuthGuard } from "../auth/auth.guard";
import { isUUID } from "class-validator";
import { AuthenticatedRequest } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { EventsService } from "./events.service";
import { CreateConversationDto } from "./dto/create-conversation.dto";
import { SendMessageDto } from "./dto/send-message.dto";
import { WahaService } from "./waha.service";
import { ReviewsService } from "./reviews.service";
import { ZernioService } from "./zernio.service";
import { accessiblePipeline } from "./crm-pipelines.controller";
import { EmailMailboxService } from "../mail/email-mailbox.service";
import { MetaService } from "./meta.service";
import { transferScopeOf } from "./transfer-policy";
import { readSupportSettings, supportRecord, supportText, validateSupportSettings } from "./support-settings";
import { parseCardPosition, placeCrmCard } from "./crm-card-position";


function isFinalizedConversation(metadata: unknown, conversationId: string): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false;
  const finalization = (metadata as Record<string, unknown>).crmFinalization;
  if (!finalization || typeof finalization !== "object" || Array.isArray(finalization)) return false;
  const ids = (finalization as Record<string, unknown>).finalizedConversationIds;
  return Array.isArray(ids) && ids.includes(conversationId);
}

@AuditCovered()
@Controller("conversations")
@UseGuards(AuthGuard)
export class ConversationsController {
  constructor(private readonly prisma: PrismaService, private readonly events: EventsService, private readonly waha: WahaService, private readonly zernio: ZernioService, private readonly email: EmailMailboxService = null as unknown as EmailMailboxService, private readonly meta?: MetaService, private readonly reviews?: ReviewsService) {}

  // Quick replies are stored per tenant so all agents in the same company share
  // the same catalog without browser-local storage or cross-tenant leakage.
  @Get("quick-replies")
  async listQuickReplies(@Req() request: AuthenticatedRequest) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: request.user.tenantId },
      select: { integrations: true },
    });
    const integrations = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
      ? tenant.integrations as Record<string, unknown>
      : {};
    const raw = integrations.quickReplies;
    return Array.isArray(raw) ? raw.filter((item) => item && typeof item === "object" && !Array.isArray(item)) : [];
  }

  @Post("quick-replies")
  async saveQuickReplies(@Req() request: AuthenticatedRequest, @Body() input: { items?: unknown }) {
    if (!Array.isArray(input.items) || input.items.length > 200) {
      throw new BadRequestException("Envie uma lista válida de até 200 respostas rápidas.");
    }
    const items = input.items.map((raw) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new BadRequestException("Cada resposta rápida deve ser um objeto válido.");
      }
      const item = raw as Record<string, unknown>;
      const id = typeof item.id === "string" ? item.id.trim().slice(0, 80) : "";
      const title = typeof item.title === "string" ? item.title.trim().slice(0, 120) : "";
      const content = typeof item.content === "string" ? item.content.trim().slice(0, 4000) : "";
      const category = typeof item.category === "string" ? item.category.trim().slice(0, 80) : "";
      const shortcut = typeof item.shortcut === "string" ? item.shortcut.trim().replace(/^\/+/, "").slice(0, 40) : "";
      if (!id || !title || !content) throw new BadRequestException("Título e conteúdo são obrigatórios em cada resposta rápida.");
      return { id, title, content, category, shortcut };
    });
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: request.user.tenantId },
      select: { integrations: true },
    });
    if (!tenant) throw new NotFoundException("Empresa não encontrada.");
    const integrations = tenant.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
      ? tenant.integrations as Record<string, unknown>
      : {};
    await mutateTenantSetting(this.prisma, request.user.tenantId, "quickReplies", () => items);
    return items;
  }

  // Greeting and sign-off templates are tenant-scoped and shared by that company's agents.
  @Get("quick-reply-settings")
  async getQuickReplySettings(@Req() request: AuthenticatedRequest) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: request.user.tenantId },
      select: { integrations: true },
    });
    const integrations = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
      ? tenant.integrations as Record<string, unknown>
      : {};
    const settings = integrations.quickReplySettings;
    return settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
  }

  @Post("quick-reply-settings")
  async saveQuickReplySettings(@Req() request: AuthenticatedRequest, @Body() input: { settings?: unknown }) {
    if (!input.settings || typeof input.settings !== "object" || Array.isArray(input.settings)) {
      throw new BadRequestException("Envie configurações válidas para as respostas rápidas.");
    }
    const raw = input.settings as Record<string, unknown>;
    const cleanText = (value: unknown, fallback: string) => typeof value === "string" ? value.trim().slice(0, 240) : fallback;
    const defaults = {
      companyName: "",
      greetings: { dawn: "Olá, boa madrugada!", morning: "Bom dia!", afternoon: "Boa tarde!", evening: "Boa noite!" },
      farewells: { dawn: "Tenha uma ótima madrugada!", morning: "Tenha um ótimo dia!", afternoon: "Tenha uma ótima tarde!", evening: "Tenha uma ótima noite!" },
    };
    const readPeriod = (key: "dawn" | "morning" | "afternoon" | "evening", group: "greetings" | "farewells") => {
      const source = raw[group];
      const values = source && typeof source === "object" && !Array.isArray(source) ? source as Record<string, unknown> : {};
      return cleanText(values[key], defaults[group][key]);
    };
    const settings = {
      companyName: cleanText(raw.companyName, ""),
      greetings: { dawn: readPeriod("dawn", "greetings"), morning: readPeriod("morning", "greetings"), afternoon: readPeriod("afternoon", "greetings"), evening: readPeriod("evening", "greetings") },
      farewells: { dawn: readPeriod("dawn", "farewells"), morning: readPeriod("morning", "farewells"), afternoon: readPeriod("afternoon", "farewells"), evening: readPeriod("evening", "farewells") },
    };
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: request.user.tenantId },
      select: { integrations: true },
    });
    if (!tenant) throw new NotFoundException("Empresa não encontrada.");
    const integrations = tenant.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
      ? tenant.integrations as Record<string, unknown>
      : {};
    await mutateTenantSetting(this.prisma, request.user.tenantId, "quickReplySettings", () => settings);
    return settings;
  }

  @Get("mentions")
  async mentions(@Req() request:AuthenticatedRequest){
    const tenantId=request.user.tenantId;
    const receipts=await this.prisma.internalMention.findMany({where:{tenantId,userId:request.user.sub},orderBy:{createdAt:"desc"},take:100});
    const visible=await this.prisma.conversation.findMany({where:{tenantId,id:{in:receipts.map(r=>r.conversationId)},handlingMode:"HUMAN",deletedAt:null,archivedAt:null,...await this.accessWhere(request)},select:{id:true}});
    const allowed=new Set(visible.map(c=>c.id));
    const notes=await this.prisma.message.findMany({where:{tenantId,id:{in:receipts.filter(r=>allowed.has(r.conversationId)).map(r=>r.messageId)},direction:"INTERNAL"},select:{id:true,senderName:true,metadata:true}});
    return receipts.filter(r=>allowed.has(r.conversationId)&&notes.some(n=>n.id===r.messageId)).map(r=>{const note=notes.find(n=>n.id===r.messageId)!;const metadata=note.metadata as Record<string,unknown>;return {...r,authorName:note.senderName||"Equipe",departmentName:typeof metadata?.departmentName==="string"?metadata.departmentName:""};});
  }
  @Post("mentions/:mentionId/read")
  async readMention(@Req() request:AuthenticatedRequest,@Param("mentionId",ParseUUIDPipe) mentionId:string){
    await this.prisma.internalMention.updateMany({where:{id:mentionId,tenantId:request.user.tenantId,userId:request.user.sub,readAt:null},data:{readAt:new Date()}});
    return {read:true};
  }

  @Get("counts")
  async counts(@Req() request: AuthenticatedRequest) {
    const tenantId=request.user.tenantId;
    const teamIds=await this.memberDepartmentIds(tenantId,request.user.sub);
    const entries=await Promise.all(["new","mine","team"].map(async view=>{
      const access=await this.accessWhere(request,view);
      const where={tenantId,...access,status:{in:["OPEN","PENDING"]},archivedAt:null,deletedAt:null,...(view==="new"?{assigneeId:null,departmentId:null}:view==="mine"?{assigneeId:request.user.sub}:{departmentId:{in:teamIds}})};
      return [view,await this.prisma.conversation.count({where:where as any})] as const;
    }));
    return Object.fromEntries(entries);
  }

  @Get("distribution-settings")
  async distributionSettings(@Req() request: AuthenticatedRequest) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: request.user.tenantId }, select: { integrations: true } });
    const integrations = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
      ? tenant.integrations as Record<string, unknown>
      : {};
    const raw = integrations.distributionSettings;
    const settings = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    // Sem configuração salva, a distribuição é ligada por padrão (rodízio do setor).
    const enabled = settings.enabled !== false;
    const configuredStrategy = typeof settings.strategy === "string" ? settings.strategy.toUpperCase() : "";
    const strategy = ["QUEUE", "ROUND_ROBIN", "LOAD", "PRIORITY"].includes(configuredStrategy) ? configuredStrategy : "ROUND_ROBIN";
    return {
      enabled,
      strategy,
      maxActivePerAgent: typeof settings.maxActivePerAgent === "number" ? settings.maxActivePerAgent : 0,
      priorityOrder: Array.isArray(settings.priorityOrder) ? settings.priorityOrder : ["URGENT", "HIGH", "NORMAL", "LOW"],
    };
  }

  @Post("distribution-settings")
  async saveDistributionSettings(@Req() request: AuthenticatedRequest, @Body() input: {
    enabled?: unknown;
    strategy?: unknown;
    maxActivePerAgent?: unknown;
    priorityOrder?: unknown;
  }) {
    const strategies = ["QUEUE", "ROUND_ROBIN", "LOAD", "PRIORITY"] as const;
    const strategy = typeof input.strategy === "string" ? input.strategy.trim().toUpperCase() : "QUEUE";
    if (!strategies.includes(strategy as typeof strategies[number])) {
      throw new BadRequestException("Estratégia de distribuição inválida.");
    }
    const maxActivePerAgent = input.maxActivePerAgent === undefined || input.maxActivePerAgent === null || input.maxActivePerAgent === ""
      ? 0
      : Number(input.maxActivePerAgent);
    if (!Number.isInteger(maxActivePerAgent) || maxActivePerAgent < 0 || maxActivePerAgent > 100) {
      throw new BadRequestException("O limite por atendente deve ser um número entre 0 e 100.");
    }
    const priorities = Array.isArray(input.priorityOrder)
      ? input.priorityOrder.filter((value): value is string => typeof value === "string" && ["URGENT", "HIGH", "NORMAL", "LOW"].includes(value)).slice(0, 4)
      : ["URGENT", "HIGH", "NORMAL", "LOW"];
    const settings = {
      enabled: input.enabled === true,
      strategy,
      maxActivePerAgent,
      priorityOrder: priorities.length ? priorities : ["URGENT", "HIGH", "NORMAL", "LOW"],
    };
    await mutateTenantSetting(this.prisma, request.user.tenantId, "distributionSettings", () => settings);
    return settings;
  }

  @Post(":id/crm")
  async updateConversationCrm(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: { pipelineId?: string; stageId?: string; position?: unknown }) {
    await this.assertCanAccess(request, id, "all-open");
    const pipeline = await accessiblePipeline(this.prisma, request, input.pipelineId || "");
    const stages = Array.isArray(pipeline.stages) ? pipeline.stages as Array<Record<string, unknown>> : [];
    const stageId = typeof input.stageId === "string" && input.stageId.trim() ? input.stageId.trim() : String(stages[0]?.id || "new");
    if (!stages.some((stage) => stage.id === stageId)) throw new BadRequestException("Etapa não pertence ao pipeline.");
    const conversation = await this.prisma.conversation.findFirst({ where: { id, tenantId: request.user.tenantId }, select: { id: true, contactId: true } });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    const contact = await this.prisma.contact.findFirst({ where: { id: conversation.contactId, tenantId: request.user.tenantId }, select: { metadata: true, pipelineId: true } });
    if (!contact) throw new NotFoundException("Contato não encontrado nesta empresa.");
    const position = parseCardPosition(input.position);
    const result = await this.prisma.$transaction(async tx => {
      const placement = await placeCrmCard(tx, {
        tenantId: request.user.tenantId,
        contactId: conversation.contactId,
        pipelineId: pipeline.id,
        stage: stageId,
        position,
      });
      const next = await tx.contact.update({ where: { id: conversation.contactId }, data: { pipelineId: pipeline.id, metadata: { ...placement.metadata, crmStage: stageId, crmFinalization: null } }, include: { pipeline: { select: { id: true, name: true, stages: true } } } });
      await tx.auditLog.create({ data: { tenantId: request.user.tenantId, userId: request.user.sub, action: "conversation.crm_updated", entityType: "conversation", entityId: id, details: { contactId: conversation.contactId, fromPipelineId: contact.pipelineId, toPipelineId: pipeline.id, fromStage: placement.previousStage, toStage: stageId, position: placement.position } } });
      return { next, placement };
    });
    const updated = result.next;
    this.events.publish(request.user.tenantId, "contact.updated", { id: updated.id, pipelineId: pipeline.id, crmStage: stageId, position: result.placement.position });
    this.events.publish(request.user.tenantId, "conversation.updated", { id, crmPipelineId: pipeline.id, crmStage: stageId, position: result.placement.position });
    return { conversationId: id, contactId: updated.id, pipeline: updated.pipeline, stageId, position: result.placement.position };
  }

  @Get("supervision")
  async supervision(@Req() request: AuthenticatedRequest, @Query("departmentId") departmentId?: string) {
    if (!["OWNER", "ADMIN", "MANAGER"].includes(request.user.role)) {
      throw new ForbiddenException("A supervisão está disponível somente para administradores e gestores.");
    }
    const tenant = await this.prisma.tenant.findUnique({ where: { id: request.user.tenantId }, select: { integrations: true } });
    const integrations = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
      ? tenant.integrations as Record<string, unknown>
      : {};
    const rawSla = integrations.slaSettings;
    const sla = rawSla && typeof rawSla === "object" && !Array.isArray(rawSla) ? rawSla as Record<string, unknown> : {};
    const firstResponseMinutes = typeof sla.firstResponseMinutes === "number" && sla.firstResponseMinutes > 0 ? sla.firstResponseMinutes : 60;
    const idleMinutes = typeof sla.idleMinutes === "number" && sla.idleMinutes > 0 ? sla.idleMinutes : 1440;
    const rows = await this.prisma.conversation.findMany({
      where: {
        tenantId: request.user.tenantId,
        status: { in: ["OPEN", "PENDING"] },
        archivedAt: null,
        deletedAt: null,
        ...(departmentId ? { departmentId } : {}),
      },
      select: {
        id: true,
        status: true,
        handlingMode: true,
        assigneeId: true,
        departmentId: true,
        createdAt: true,
        lastMessageAt: true,
        department: { select: { id: true, name: true } },
        messages: { orderBy: { occurredAt: "desc" }, take: 10, select: { direction: true, occurredAt: true } },
      },
      orderBy: { lastMessageAt: "asc" },
      take: 500,
    });
    const now = Date.now();
    const summary = rows.map((row) => {
      const lastInbound = row.messages.find((message) => message.direction === "INBOUND");
      const lastOutbound = row.messages.find((message) => message.direction === "OUTBOUND");
      const waitingForResponse = Boolean(lastInbound && (!lastOutbound || lastInbound.occurredAt > lastOutbound.occurredAt));
      const referenceAt = (waitingForResponse ? lastInbound?.occurredAt : row.lastMessageAt) || row.createdAt;
      const ageMinutes = Math.max(0, Math.floor((now - referenceAt.getTime()) / 60000));
      return {
        id: row.id,
        status: row.status,
        handlingMode: row.handlingMode,
        assigneeId: row.assigneeId,
        department: row.department,
        waitingForResponse,
        ageMinutes,
        firstResponseSlaBreached: waitingForResponse && !lastOutbound && ageMinutes >= firstResponseMinutes,
        idleSlaBreached: ageMinutes >= idleMinutes,
      };
    });
    const byDepartment = new Map<string, { id: string | null; name: string; total: number; waiting: number; breached: number }>();
    for (const item of summary) {
      const key = item.department?.id || "unassigned";
      const current = byDepartment.get(key) || { id: item.department?.id || null, name: item.department?.name || "Sem departamento", total: 0, waiting: 0, breached: 0 };
      current.total += 1;
      if (item.waitingForResponse) current.waiting += 1;
      if (item.firstResponseSlaBreached || item.idleSlaBreached) current.breached += 1;
      byDepartment.set(key, current);
    }
    return {
      thresholds: { firstResponseMinutes, idleMinutes },
      totals: {
        active: summary.length,
        waiting: summary.filter((item) => item.waitingForResponse).length,
        unassigned: summary.filter((item) => !item.assigneeId).length,
        slaBreached: summary.filter((item) => item.firstResponseSlaBreached || item.idleSlaBreached).length,
      },
      byDepartment: [...byDepartment.values()].sort((a, b) => b.breached - a.breached || b.waiting - a.waiting),
      conversations: summary.sort((a, b) => b.ageMinutes - a.ageMinutes).slice(0, 100),
    };
  }

  @Get("search")
  async search(@Req() request: AuthenticatedRequest, @Query("q") rawQuery?: string, @Query("limit") rawLimit?: string) {
    const query = typeof rawQuery === "string" ? rawQuery.trim() : "";
    if (query.length < 2) throw new BadRequestException("Informe pelo menos 2 caracteres para buscar.");
    if (query.length > 120) throw new BadRequestException("A busca deve ter no máximo 120 caracteres.");
    const limit = Math.max(1, Math.min(50, Number.parseInt(rawLimit || "20", 10) || 20));
    const tenantId = request.user.tenantId;
    const rows = await this.prisma.conversation.findMany({
      where: { tenantId, deletedAt: null, ...(await this.accessWhere(request, "all-open")), messages: { some: { content: { contains: query, mode: "insensitive" } } } },
      select: { id: true, status: true, priority: true, channel: true, subject: true, updatedAt: true, contact: { select: { id: true, name: true, phone: true, email: true } }, department: { select: { id: true, name: true } }, messages: { where: { content: { contains: query, mode: "insensitive" } }, orderBy: { occurredAt: "desc" }, take: 5, select: { id: true, content: true, contentType: true, metadata: true, direction: true, occurredAt: true, senderName: true } } },
      orderBy: { updatedAt: "desc" }, take: limit,
    });
    return { query, results: rows.map((row) => ({ ...row, messages: row.messages.map((message) => ({ ...message, media: message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata) ? (message.metadata as Record<string, unknown>).media ?? null : null })) })), limit };
  }

  @Get()
  async list(@Req() request: AuthenticatedRequest, @Query("view") view = "new", @Query("status") status?: string, @Query("focus") focus?: string) {
    const tenantId = request.user.tenantId;
    const normalizedView = ["new", "mine", "team", "others", "all-open", "completed", "archived", "trash"].includes(view) ? view : "new";
    const accessWhere = await this.accessWhere(request, normalizedView);
    const where: Record<string, any> = { tenantId, ...accessWhere };
    if(focus){if(!isUUID(focus))throw new BadRequestException("Conversa inválida");where.id=focus;}
    if (normalizedView === "new") Object.assign(where, { status: { in: ["OPEN", "PENDING"] }, assigneeId: null, departmentId: null, archivedAt: null, deletedAt: null });
    else if (normalizedView === "mine") Object.assign(where, { assigneeId: request.user.sub, archivedAt: null, deletedAt: null, status: { in: ["OPEN", "PENDING"] } });
    else if (normalizedView === "team") Object.assign(where, { departmentId: { in: await this.memberDepartmentIds(tenantId, request.user.sub) }, archivedAt: null, deletedAt: null, status: { in: ["OPEN", "PENDING"] } });
    else if (normalizedView === "others") Object.assign(where, { participants: { some: { tenantId, userId: request.user.sub } }, archivedAt: null, deletedAt: null });
    else if (normalizedView === "all-open") Object.assign(where, { status: { in: ["OPEN", "PENDING"] }, archivedAt: null, deletedAt: null });
    else if (normalizedView === "completed") Object.assign(where, { status: { in: ["RESOLVED", "CLOSED"] }, archivedAt: null, deletedAt: null });
    else if (normalizedView === "archived") Object.assign(where, { archivedAt: { not: null }, deletedAt: null });
    else if (normalizedView === "trash") Object.assign(where, { deletedAt: { not: null } });
    if (status && ["OPEN", "PENDING", "RESOLVED", "CLOSED"].includes(status.toUpperCase()) && !["new", "mine", "team", "others", "all-open", "completed", "archived", "trash"].includes(view)) where.status = status.toUpperCase();
    const rows = await this.prisma.conversation.findMany({
      where: where as any,
      include: { contact: { select: { id: true, name: true, phone: true, email: true, externalId: true, metadata: true } }, assignee: { select: { id: true, name: true } }, department: { select: { id: true, key: true, name: true } }, messages: { orderBy: { occurredAt: "desc" }, take: 1 } },
      orderBy: [{ lastMessageAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 100,
    });
    const aliases=await this.prisma.membership.findMany({where:{tenantId,userId:{in:rows.flatMap(row=>row.assigneeId?[row.assigneeId]:[])}},select:{userId:true,knownBy:true}});
    return rows.filter((conversation) => !isFinalizedConversation(conversation.contact.metadata, conversation.id)).map(row=>({...row,assignee:row.assignee?{...row.assignee,name:attendantName({name:row.assignee.name,knownBy:aliases.find(a=>a.userId===row.assigneeId)?.knownBy})}:null}));
  }

  @Post()
  async create(@Req() request: AuthenticatedRequest, @Body() input: CreateConversationDto) {
    const tenantId = request.user.tenantId;
    const departmentIds=await this.memberDepartmentIds(tenantId,request.user.sub);
    const contact = await this.prisma.contact.findFirst({ where: { id: input.contactId, tenantId,...(!["OWNER","ADMIN"].includes(request.user.role)?{OR:[{conversations:{some:{tenantId,...assignedConversationScope(tenantId,request.user.sub,departmentIds)}}},{pipeline:{tenantId,departmentId:{in:departmentIds}}}]}:{}) }, select: { id: true,pipeline:{select:{departmentId:true,tenantId:true}} } });
    if (!contact) throw new NotFoundException("Contato não encontrado nesta empresa.");
    let channelConnectionId: string | undefined;
    if (input.channelConnectionId) {
      const channel = await this.prisma.channelConnection.findFirst({ where: { id: input.channelConnectionId, tenantId, isActive: true }, select: { id: true } });
      if (!channel) throw new NotFoundException("Canal não encontrado nesta empresa.");
      channelConnectionId = channel.id;
    } else if ((input.channel || "WHATSAPP").toUpperCase() === "WHATSAPP") {
      const channel = await this.prisma.channelConnection.findFirst({ where: { tenantId, provider: "WAHA", isActive: true }, orderBy: { createdAt: "desc" }, select: { id: true } });
      channelConnectionId = channel?.id;
    }
    const conversation = await this.prisma.conversation.create({
      data: { tenantId, contactId: contact.id,handlingMode:"HUMAN",assigneeId:request.user.sub,departmentId:contact.pipeline?.tenantId===tenantId?contact.pipeline.departmentId:null, channel: input.channel?.trim().toUpperCase() || "WHATSAPP", ...(channelConnectionId ? { channelConnectionId } : {}) },
      include: { contact: { select: { id: true, name: true, phone: true } } },
    });
    this.events.publish(tenantId, "conversation.created", { id: conversation.id, contactId: conversation.contactId, status: conversation.status });
    this.events.publish(tenantId,"conversation.assigned",{id:conversation.id});
    return conversation;
  }

  @Post(':id/whatsapp')
  async continueOnWhatsapp(@Req() request:AuthenticatedRequest,@Param('id',ParseUUIDPipe) id:string,@Body() input:{phone?:string;channelId?:string},@Query('view') view='new'){
    await this.assertCanAccess(request,id,view);
    const source=await this.prisma.conversation.findFirstOrThrow({where:{id,tenantId:request.user.tenantId},include:{contact:true}});
    const phone=whatsappPhone(input.phone);
    if(input.channelId&&!isUUID(input.channelId))throw new BadRequestException('Canal inválido.');
    const channel=await this.prisma.channelConnection.findFirst({where:{tenantId:request.user.tenantId,provider:'WAHA',status:'CONNECTED',isActive:true,...(input.channelId?{id:input.channelId}:{})},orderBy:{createdAt:'asc'}});
    if(!channel)throw new BadRequestException('Conecte um WhatsApp para continuar.');
    const conversation=await this.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${request.user.tenantId}::uuid FOR UPDATE`;
      // Social identities remain separate; linking never turns a typed phone into verified identity.
      const target=await resolveContactIdentity(tx,{tenantId:request.user.tenantId,provider:'WAHA',externalId:phone+'@c.us',phone,displayName:source.contact.name,createContact:{name:source.contact.name,source:'WHATSAPP'}});
      if(!target)throw new BadRequestException('Não foi possível localizar o contato do novo WhatsApp.');
      let next=await tx.conversation.findFirst({where:{tenantId:request.user.tenantId,contactId:target.id,channelConnectionId:channel.id,channel:'WHATSAPP',deletedAt:null,archivedAt:null,status:{in:['OPEN','PENDING']}},orderBy:{createdAt:'desc'}});
      if(!next)next=await tx.conversation.create({data:{tenantId:request.user.tenantId,contactId:target.id,channelConnectionId:channel.id,channel:'WHATSAPP',handlingMode:'HUMAN',assigneeId:request.user.sub}});
      if(source.id!==next.id){
        const previous=await tx.auditLog.findFirst({where:{tenantId:request.user.tenantId,entityId:source.id,action:'conversation.whatsapp.linked',details:{path:['conversationId'],equals:next.id}}});
        if(!previous){await tx.message.createMany({data:[{tenantId:request.user.tenantId,conversationId:source.id,direction:'INTERNAL',status:'SENT',content:'Atendimento continuado no WhatsApp.',metadata:{linkedConversationId:next.id}},{tenantId:request.user.tenantId,conversationId:next.id,direction:'INTERNAL',status:'SENT',content:'Atendimento iniciado em outro canal. O histórico de origem está preservado.',metadata:{linkedConversationId:source.id}}]});}
      }
      await tx.auditLog.create({data:{tenantId:request.user.tenantId,userId:request.user.sub,action:'conversation.whatsapp.linked',entityType:'conversation',entityId:source.id,details:{conversationId:next.id,contactId:target.id}}});
      return next;
    });
    this.events.publish(request.user.tenantId,'conversation.created',{id:conversation.id,contactId:conversation.contactId,status:conversation.status});
    return {conversationId:conversation.id,channel:'WHATSAPP',sent:false};
  }

  @Get("assignees")
  async assignees(@Req() request: AuthenticatedRequest) {
    const memberships = await this.prisma.membership.findMany({
      where: { tenantId: request.user.tenantId, user: { isActive: true } },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    });
    return memberships.map(({ user,knownBy }) => ({...user,name:attendantName({name:user.name,knownBy})})).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }

  @Post(":id/assume")
  async assume(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Query("view") view = "new") {
    await this.assertCanAccess(request, id, view);
    const tenantId = request.user.tenantId;
    const conversation = await this.prisma.conversation.findFirst({ where: { id, tenantId }, select: { id: true, assigneeId: true, claimedById: true, handlingMode: true, status: true, archivedAt: true, deletedAt: true } });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    if (conversation.archivedAt || conversation.deletedAt || !["OPEN", "PENDING"].includes(conversation.status)) throw new BadRequestException("Reabra ou restaure a conversa antes de assumi-la.");
    const membership = await this.prisma.membership.findFirst({ where: { tenantId, userId: request.user.sub }, select: { id: true } });
    if (!membership) throw new BadRequestException("Você não faz parte desta empresa.");
    // Conditional update prevents two agents from simultaneously taking the same conversation.
    // Attendants may take unassigned conversations, their own, conversations in their own
    // department (take over from a teammate), conversations they participate in, and admins any HUMAN one.
    const isAdmin = ["OWNER", "ADMIN"].includes(request.user.role);
    const myDepts = isAdmin ? [] : await this.memberDepartmentIds(tenantId, request.user.sub);
    const claimed = await this.prisma.$transaction(async tx => {
      const result = await tx.conversation.updateMany({
        where: {
          id,
          tenantId,
          status: { in: ["OPEN", "PENDING"] },
          archivedAt: null,
          deletedAt: null,
          assigneeId: conversation.assigneeId,
          claimedById: conversation.claimedById,
          handlingMode: conversation.handlingMode,
          OR: [
            { assigneeId: null },
            { assigneeId: request.user.sub },
            ...(isAdmin ? [{ handlingMode: "HUMAN" as const }] : []),
            ...(myDepts.length ? [{ departmentId: { in: myDepts }, handlingMode: "HUMAN" as const }] : []),
            { participants: { some: { tenantId, userId: request.user.sub } } },
          ],
        },
        data: { assigneeId: request.user.sub, claimedById: request.user.sub, handlingMode:"HUMAN" },
      });
      if (result.count) await tx.auditLog.create({ data: { tenantId, userId: request.user.sub, action: "conversation.assumed", entityType: "conversation", entityId: id, details: { previousAssigneeId: conversation.assigneeId, assigneeId: request.user.sub } } });
      return result;
    });
    if (!claimed.count) throw new BadRequestException("Esta conversa já foi atribuída a outro atendente ou não está mais disponível.");
    const updated = await this.prisma.conversation.findFirst({ where: { id, tenantId }, include: { assignee: { select: { id: true, name: true } } } });
    if (!updated) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    this.events.publish(tenantId, "conversation.updated", { id, status: updated.status, assigneeId: updated.assigneeId });
    if(updated.assigneeId)this.events.publish(tenantId,"conversation.assigned",{id});
    return updated;
  }

  @Post(":id/assign")
  async assign(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body("userId") userId: string | null | undefined, @Query("view") view = "new") {
    await this.assertCanAccess(request, id, view);
    const tenantId = request.user.tenantId;
    const conversation = await this.prisma.conversation.findFirst({ where: { id, tenantId }, select: { id: true, status: true, assigneeId: true, departmentId:true } });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    if (conversation.status === "CLOSED" || conversation.status === "RESOLVED") throw new BadRequestException("Reabra a conversa antes de alterar o responsável.");
    if (userId !== null && userId !== undefined) {
      if (!isUUID(userId)) throw new BadRequestException("Atendente inválido.");
      const membership = await this.prisma.membership.findFirst({ where: { tenantId, userId, user: { isActive: true } }, select: { id: true } });
      if (!membership) throw new BadRequestException("O atendente selecionado não pertence a esta empresa.");
      if(conversation.departmentId&&!await this.prisma.departmentMember.findFirst({where:{tenantId,departmentId:conversation.departmentId,userId},select:{id:true}}))throw new BadRequestException("O atendente não pertence ao departamento desta conversa. Use a transferência para mudar de departamento.");
    }
    const updated = await this.prisma.$transaction(async tx => {
      const next = await tx.conversation.update({ where: { id }, data: { assigneeId: userId ?? null, claimedById: null,...(userId?{handlingMode:"HUMAN" as const}:{}) }, include: { assignee: { select: { id: true, name: true } } } });
      await tx.auditLog.create({ data: { tenantId, userId: request.user.sub, action: "conversation.assigned", entityType: "conversation", entityId: id, details: { fromAssigneeId: conversation.assigneeId, toAssigneeId: userId ?? null, departmentId: conversation.departmentId } } });
      return next;
    });
    this.events.publish(tenantId, "conversation.updated", { id, status: updated.status, assigneeId: updated.assigneeId });
    if(updated.assigneeId)this.events.publish(tenantId,"conversation.assigned",{id});
    return updated;
  }

  @Post(":id/status")
  async updateStatus(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body("status") status: string, @Query("view") view = "new") {
    await this.assertCanAccess(request, id, view);
    const allowed = ["OPEN", "PENDING", "RESOLVED"] as const;
    if (!allowed.includes(status as typeof allowed[number])) throw new BadRequestException("Status de conversa inválido.");
    const tenantId = request.user.tenantId;
    const conversation = await this.prisma.conversation.findFirst({ where: { id, tenantId }, select: { id: true, status: true, contactId: true } });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    if (conversation.status === "CLOSED") throw new BadRequestException("Esta conversa está encerrada permanentemente.");
    if (status !== "RESOLVED") {
      const contact = await this.prisma.contact.findFirst({ where: { id: conversation.contactId, tenantId }, select: { metadata: true } });
      if (contact && isFinalizedConversation(contact.metadata, conversation.id)) throw new BadRequestException("Este atendimento foi finalizado comercialmente e permanece fora da fila. Consulte Contatos.");
    }
    const updated = await this.prisma.$transaction(async tx => {
      const next = await tx.conversation.update({ where: { id }, data: { status: status as typeof allowed[number] } });
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: request.user.sub,
          action: "conversation.status_changed",
          entityType: "conversation",
          entityId: id,
          details: { from: conversation.status, to: next.status, contactId: conversation.contactId },
        },
      });
      return next;
    });
    this.events.publish(tenantId, "conversation.updated", { id, status: updated.status });
    if (status === "RESOLVED" && this.reviews) {
      void this.reviews.triggerAfterConversation(tenantId, id).catch(() => undefined);
    }
    return updated;
  }

  @Post(":id/handoff")
  async handoff(
    @Req() request: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: { departmentId?: unknown; assigneeId?: unknown; note?: unknown },
    @Query("view") view = "new",
  ) {
    await this.assertCanAccess(request, id, view);
    const tenantId = request.user.tenantId;
    const conversation = await this.prisma.conversation.findFirst({ where: { id, tenantId }, select: { id: true, status: true, handlingMode: true, departmentId: true } });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    if (conversation.status === "CLOSED" || conversation.status === "RESOLVED") {
      throw new BadRequestException("Reabra a conversa antes de transferi-la para um atendente.");
    }
    const departmentId = typeof input.departmentId === "string" && input.departmentId ? input.departmentId : null;
    const assigneeId = typeof input.assigneeId === "string" && input.assigneeId ? input.assigneeId : null;
    const scope = await transferScopeOf(this.prisma, tenantId, request.user.sub);
    const myDepts = await this.memberDepartmentIds(tenantId, request.user.sub);
    if (departmentId) {
      if (!isUUID(departmentId) || !await this.prisma.department.findFirst({ where: { id: departmentId, tenantId, isActive: true }, select: { id: true } })) {
        throw new BadRequestException("Departamento inválido para esta empresa.");
      }
      const isOwn = myDepts.includes(departmentId);
      if (isOwn ? !scope.ownDepartment : !scope.anyDepartment) {
        throw new ForbiddenException(
          isOwn
            ? "Você não está liberado para transferir para o seu setor. Peça ao administrador (Setores e permissões) para liberar."
            : "Você não está liberado para transferir para outros setores. Peça ao administrador (Setores e permissões) para liberar.",
        );
      }
    }
    if (assigneeId) {
      if (!isUUID(assigneeId) || !await this.prisma.membership.findFirst({ where: { tenantId, userId: assigneeId, user: { isActive: true } }, select: { id: true } })) {
        throw new BadRequestException("Atendente inválido para esta empresa.");
      }
      if (!scope.directAgent) {
        const destinationDepartmentIdForAgent = departmentId || conversation.departmentId;
        if (destinationDepartmentIdForAgent && !await this.prisma.departmentMember.findFirst({ where: { tenantId, departmentId: destinationDepartmentIdForAgent, userId: assigneeId }, select: { id: true } })) {
          throw new ForbiddenException("O atendente não pertence ao departamento escolhido. Peça ao administrador para liberar 'Transferir para atendente direto' nas permissões.");
        }
      }
    }
    const note = this.internalNoteText(input.note, true);
    const access = await this.accessWhere(request, view);
    const author = await this.prisma.user.findUnique({where:{id:request.user.sub},select:{name:true}});
    const authorMembership=await this.prisma.membership.findFirst({where:{tenantId,userId:request.user.sub},select:{knownBy:true}});
    const authorName=attendantName({name:author?.name,knownBy:authorMembership?.knownBy});
    const updated = await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM conversations WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
      const current = await tx.conversation.findFirst({where:{id,tenantId,...access} as any});
      if(!current)throw new NotFoundException("Conversa não encontrada ou você não tem acesso a ela.");
      if(current.deletedAt||current.archivedAt||!["OPEN","PENDING"].includes(current.status))throw new BadRequestException("Reabra ou restaure a conversa antes de transferir.");
      const next = await tx.conversation.update({
        where:{id},data:{handlingMode:"HUMAN",departmentId,assigneeId,claimedById:null,status:"OPEN"},
        include:{assignee:{select:{id:true,name:true}},department:{select:{id:true,key:true,name:true}}}
      });
      const targetIdentity=assigneeId?await tx.membership.findFirst({where:{tenantId,userId:assigneeId},select:{knownBy:true}}):null;
      if(next.assignee)next.assignee.name=attendantName({name:next.assignee.name,knownBy:targetIdentity?.knownBy});
      const sourceDepartment=current.departmentId?await tx.department.findFirst({where:{id:current.departmentId,tenantId},select:{name:true}}):null;
      const destination=[next.department?.name,next.assignee?.name].filter(Boolean).join(" · ")||"Fila geral";
      await tx.message.create({data:{tenantId,conversationId:id,direction:"INTERNAL",status:"SENT",content:"Transferência para "+destination+(note?"\n\n"+note:""),contentType:"text",senderName:authorName,metadata:{departmentName:sourceDepartment?.name||"",kind:"handoff_context",authorId:request.user.sub,departmentId,assigneeId}}});
      await tx.auditLog.create({data:{tenantId,userId:request.user.sub,action:"conversation.handoff",entityType:"conversation",entityId:id,details:{departmentId,assigneeId,hasNote:!!note}}});
      return next;
    });
    this.events.publish(tenantId, "conversation.updated", { id, handlingMode: "HUMAN", departmentId, assigneeId, status: updated.status });
    if(departmentId||assigneeId)this.events.publish(tenantId,"conversation.assigned",{id});
    return updated;
  }

  @Post(":id/return-to-bot")
  async returnToBot(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Query("view") view = "new") {
    await this.assertCanAccess(request, id, view);
    const tenantId = request.user.tenantId;
    const conversation = await this.prisma.conversation.findFirst({ where: { id, tenantId }, select: { id: true, status: true, handlingMode: true } });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    if (conversation.status === "CLOSED" || conversation.status === "RESOLVED") {
      throw new BadRequestException("Reabra a conversa antes de devolvê-la ao bot.");
    }
    const updated = await this.prisma.$transaction(async tx => {
      const next = await tx.conversation.update({
        where: { id },
        data: { handlingMode: "BOT", departmentId: null, assigneeId: null },
        select: { id: true, handlingMode: true, departmentId: true, assigneeId: true, status: true },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: request.user.sub,
          action: "conversation.returned_to_bot",
          entityType: "conversation",
          entityId: id,
          details: { from: conversation.handlingMode ?? "HUMAN", to: "BOT" },
        },
      });
      return next;
    });
    this.events.publish(tenantId, "conversation.updated", { id, handlingMode: "BOT", departmentId: null, assigneeId: null, status: updated.status });
    return updated;
  }

  /** Liga/desliga chatbot/IA só nesta conversa, com efeito imediato e auditoria. */
  @Patch(":id/automation")
  async updateAutomation(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: { enabled?: unknown }, @Query("view") view = "new") {
    if (typeof body?.enabled !== "boolean") throw new BadRequestException("enabled deve ser booleano.");
    const enabled = body.enabled;
    await this.assertCanAccess(request, id, view);
    const tenantId = request.user.tenantId;
    const conversation = await this.prisma.conversation.findFirst({ where: { id, tenantId }, select: { id: true, status: true, handlingMode: true } });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    if (enabled && (conversation.status === "CLOSED" || conversation.status === "RESOLVED")) throw new BadRequestException("Reabra a conversa antes de ligar o chatbot.");
    const updated = await this.prisma.$transaction(async tx => {
      const next = await tx.conversation.update({
        where: { id },
        data: enabled ? { handlingMode: "BOT", departmentId: null, assigneeId: null } : { handlingMode: "HUMAN", assigneeId: null, status: "OPEN" },
        select: { id: true, handlingMode: true, departmentId: true, assigneeId: true, status: true },
      });
      await tx.auditLog.create({ data: { tenantId, userId: request.user.sub, action: "conversation.automation.updated", entityType: "conversation", entityId: id, details: { enabled, from: conversation.handlingMode ?? "HUMAN", to: next.handlingMode } } });
      return next;
    });
    this.events.publish(tenantId, "conversation.updated", { id, handlingMode: updated.handlingMode, departmentId: updated.departmentId, assigneeId: null, status: updated.status });
    return updated;
  }

  /** Marca o chat como visto no WhatsApp (dois ticks azuis no aparelho do cliente).
   * Aberto pelo painel quando o atendente abre a conversa; fire-and-forget para o cliente. */
  @Post(":id/seen")
  async seen(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Query("view") view = "new") {
    await this.assertCanAccess(request, id, view);
    const conversation = await this.prisma.conversation.findFirst({
      where: { id, tenantId: request.user.tenantId },
      select: { id: true, channelConnectionId: true, channelConnection: { select: { id: true, provider: true, sessionName: true, isActive: true, tenantId: true } }, contact: { select: { externalId: true } } },
    });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    const channel = conversation.channelConnection;
    if (!channel || channel.provider !== "WAHA" || !channel.isActive) return { ok: true, seen: false, reason: "not_waha" };
    const chatId = typeof conversation.contact?.externalId === "string" && /^[0-9]{8,18}@(c\.us|lid)$/.test(conversation.contact.externalId) ? conversation.contact.externalId : null;
    if (!chatId) return { ok: true, seen: false, reason: "chat_not_resolvable" };
    const seen = await this.waha.markSeen(channel, chatId);
    return { ok: true, seen };
  }

  @Get(":id/messages")
  async messages(
    @Req() request: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Query("view") view = "new",
    @Query("limit") rawLimit?: string,
    @Query("before") before?: string,
  ) {
    const conversation = await this.prisma.conversation.findFirst({ where: { id, tenantId: request.user.tenantId, ...(await this.accessWhere(request, view)) } as any, select: { id: true } });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");

    // Keep the response as an array for existing clients, but load only a bounded
    // window. The optional message id cursor lets the UI prepend older pages.
    const parsedLimit = Number.parseInt(rawLimit || "100", 10);
    const limit = Number.isInteger(parsedLimit) ? Math.max(1, Math.min(100, parsedLimit)) : 100;
    let cursor: { occurredAt: Date; id: string } | null = null;
    if (before) {
      cursor = await this.prisma.message.findFirst({
        where: { id: before, conversationId: conversation.id, tenantId: request.user.tenantId },
        select: { occurredAt: true, id: true },
      });
      if (!cursor) throw new BadRequestException("Cursor de mensagens inválido.");
    }
    const rows = await this.prisma.message.findMany({
      where: {
        conversationId: conversation.id,
        tenantId: request.user.tenantId,
        ...(cursor ? {
          OR: [
            { occurredAt: { lt: cursor.occurredAt } },
            { occurredAt: cursor.occurredAt, id: { lt: cursor.id } },
          ],
        } : {}),
      },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      take: limit,
    });
    return rows.reverse().flatMap((message) => {
      const metadata = message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
        ? message.metadata as Record<string, unknown>
        : {};
      const hiddenFor = Array.isArray(metadata.deletedForUserIds) && metadata.deletedForUserIds.includes(request.user.sub);
      if (hiddenFor) return [];
      if (metadata.deletedForAll === true) {
        return [{ ...message, content: "Mensagem apagada", metadata: { ...metadata, deleted: true } }];
      }
      return [message];
    });
  }

  @Get(":id/messages/:messageId/media")
  async messageMedia(
    @Req() request: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("messageId", ParseUUIDPipe) messageId: string,
    @Query("view") view = "new",
  ): Promise<StreamableFile> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id, tenantId: request.user.tenantId, ...(await this.accessWhere(request, view)) } as any,
      select: { id: true, channelConnection: true },
    });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    const channel = conversation.channelConnection;
    const provider = channel?.provider ?? "";
    if (!channel || !["WAHA", "META", "ZERNIO"].includes(provider)) {
      throw new BadRequestException("Esta mídia não pertence a um canal suportado.");
    }
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, conversationId: conversation.id, tenantId: request.user.tenantId },
      select: { metadata: true, providerMessageId: true },
    });
    if (!message) throw new NotFoundException("Mídia não encontrada nesta conversa.");
    const metadata = message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
      ? message.metadata as Record<string, unknown>
      : {};
    if (metadata.mediaDelivery === "UNAVAILABLE") {
      // Nunca devolver um link quebrado: o cliente mostra um marcador com nome/tipo.
      throw new BadRequestException({
        message: "Anexo sem download seguro.",
        placeholder: { filename: metadata.filename ?? null, mimetype: metadata.mimetype ?? null, contentType: metadata.contentType ?? null },
      });
    }
    const rawMediaUrl = typeof metadata.mediaUrl === "string" ? metadata.mediaUrl : "";
    const chatId = typeof metadata.chatId === "string" ? metadata.chatId : "";
    const mediaRef = typeof metadata.mediaRef === "string" ? metadata.mediaRef : "";
    let media: { buffer: Buffer; mimetype: string };
    if (provider === "WAHA") {
      if (rawMediaUrl) {
        try {
          media = await this.waha.downloadMedia(channel, rawMediaUrl);
        } catch (error) {
          // WAHA file URLs may expire. Recover through the authenticated message lookup before
          // reporting a broken attachment; the lookup remains scoped to this channel and message.
          if (!chatId || !message.providerMessageId) throw error;
          media = await this.waha.recoverMessageMedia(channel, chatId, message.providerMessageId);
        }
      } else {
        media = await this.waha.recoverMessageMedia(channel, chatId, message.providerMessageId || "");
      }
    } else if (provider === "META") {
      if (!this.meta || !mediaRef) throw new BadGatewayException("O WhatsApp Oficial não disponibilizou esta mídia.");
      const settings = channel.settings && typeof channel.settings === "object" && !Array.isArray(channel.settings)
        ? channel.settings as Record<string, unknown> : {};
      media = await this.meta.downloadMedia(request.user.tenantId, mediaRef, String(settings.phoneNumberId || ""));
    } else {
      // ZERNIO: URL do webhook somente se passou na allowlist na normalização.
      if (!isAllowedMediaUrl(rawMediaUrl)) throw new BadGatewayException("A rede social não disponibilizou uma URL de mídia segura.");
      media = await this.zernio.downloadMedia(request.user.tenantId, rawMediaUrl);
    }
    return new StreamableFile(media.buffer, { type: media.mimetype });
  }

  @Post(":id/messages/:messageId/delete")
  async deleteMessage(
    @Req() request: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("messageId", ParseUUIDPipe) messageId: string,
    @Body() input: { scope?: unknown },
    @Query("view") view = "new",
  ) {
    await this.assertCanAccess(request, id, view);
    const scope = String(input?.scope || "ME").toUpperCase();
    if (!["ME", "ALL"].includes(scope)) throw new BadRequestException("Tipo de exclusão inválido.");
    const message = await this.prisma.message.findFirst({ where: { id: messageId, conversationId: id, tenantId: request.user.tenantId } });
    if (!message) throw new NotFoundException("Mensagem não encontrada nesta conversa.");
    if (scope === "ALL" && message.direction !== "OUTBOUND") throw new BadRequestException("Só mensagens enviadas podem ser apagadas para todos.");
    const existing = message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
      ? message.metadata as Record<string, unknown>
      : {};
    const hiddenUsers = Array.isArray(existing.deletedForUserIds)
      ? existing.deletedForUserIds.filter((value): value is string => typeof value === "string")
      : [];
    const next = {
      ...existing,
      ...(scope === "ALL"
        ? { deletedForAll: true }
        : { deletedForUserIds: [...new Set([...hiddenUsers, request.user.sub])] }),
    };
    const updated = await this.prisma.message.update({ where: { id: message.id }, data: { metadata: next } });
    await this.prisma.auditLog.create({
      data: {
        tenantId: request.user.tenantId,
        userId: request.user.sub,
        action: scope === "ALL" ? "conversation.message_deleted_for_all" : "conversation.message_deleted_for_me",
        entityType: "message",
        entityId: message.id,
        details: { conversationId: id, scope },
      },
    });
    this.events.publish(request.user.tenantId, "message.deleted", { conversationId: id, messageId: message.id, scope });
    return { id: updated.id, scope, deleted: true };
  }

  private internalNoteText(value: unknown, optional = false): string {
    if(optional && value === undefined)return "";
    if(typeof value!=="string"||value.trim().length>4000||(!optional&&!value.trim()))throw new BadRequestException("Escreva uma nota interna de até 4.000 caracteres.");
    return value.trim();
  }

  @Get(":id/internal-notes")
  async internalNotes(@Req() request:AuthenticatedRequest,@Param("id",ParseUUIDPipe) id:string,@Query("view") view="new"){
    await this.assertCanAccess(request,id,view);
    const rows=await this.prisma.message.findMany({where:{tenantId:request.user.tenantId,conversationId:id,direction:"INTERNAL"},orderBy:[{occurredAt:"desc"},{id:"desc"}],take:100});
    return rows.reverse();
  }

  @Post(":id/internal-notes")
  async addInternalNote(@Req() request:AuthenticatedRequest,@Param("id",ParseUUIDPipe) id:string,@Body() input:{content?:unknown;mentionedUserIds?:unknown},@Query("view") view="new"){
    const content=this.internalNoteText(input.content);
    const rawMentions=input.mentionedUserIds??[];
    if(!Array.isArray(rawMentions)||rawMentions.length>10||rawMentions.some(value=>typeof value!=="string"||!isUUID(value)))throw new BadRequestException("Selecione até dez atendentes nas sugestões de @.");
    const mentionedUserIds=[...new Set(rawMentions as string[])];
    const tenantId=request.user.tenantId;
    const access=await this.accessWhere(request,view);
    const author=await this.prisma.user.findUnique({where:{id:request.user.sub},select:{name:true}});
    const authorMembership=await this.prisma.membership.findFirst({where:{tenantId,userId:request.user.sub},select:{knownBy:true}});
    const authorName=attendantName({name:author?.name,knownBy:authorMembership?.knownBy});
    const note=await this.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM conversations WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
      const conversation=await tx.conversation.findFirst({where:{id,tenantId,...access} as any});
      if(!conversation)throw new NotFoundException("Conversa não encontrada ou você não tem acesso a ela.");
      if(conversation.deletedAt||conversation.archivedAt)throw new BadRequestException("Restaure a conversa para escrever no chat interno.");
      if(mentionedUserIds.length&&conversation.handlingMode!=="HUMAN")throw new BadRequestException("Assuma ou transfira para atendimento humano antes de mencionar alguém.");
      for(const userId of mentionedUserIds){
        const member=await tx.membership.findFirst({where:{tenantId,userId,user:{isActive:true}},select:{id:true}});
        if(!member)throw new BadRequestException("O atendente mencionado não está ativo nesta empresa.");
      }
      for(const userId of mentionedUserIds)await tx.conversationParticipant.upsert({where:{conversationId_userId:{conversationId:id,userId}},create:{tenantId,conversationId:id,userId,kind:"INVITED"},update:{kind:"INVITED"}});
      const department=conversation.departmentId?await tx.department.findFirst({where:{id:conversation.departmentId,tenantId},select:{name:true}}):null;
      const message=await tx.message.create({data:{tenantId,conversationId:id,direction:"INTERNAL",status:"SENT",content,contentType:"text",senderName:authorName,metadata:{departmentName:department?.name||"",kind:"private_note",authorId:request.user.sub,mentionedUserIds}}});
      if(mentionedUserIds.length){
       const preferences=await tx.userNotificationPreference.findMany({where:{tenantId,userId:{in:mentionedUserIds}},select:{userId:true,events:true}});
       const byUser=new Map(preferences.map(p=>[p.userId,p.events]));
       const notifiedUserIds=mentionedUserIds.filter(userId=>allowsNotification(byUser.get(userId),'MENTION'));
       if(notifiedUserIds.length)await tx.internalMention.createMany({data:notifiedUserIds.map(userId=>({tenantId,conversationId:id,messageId:message.id,userId})),skipDuplicates:true});
      }
      await tx.auditLog.create({data:{tenantId,userId:request.user.sub,action:"conversation.internal_note",entityType:"conversation",entityId:id,details:{messageId:message.id,mentionedUserIds}}});
      return message;
    });
    // No customer-channel adapter or external delivery queue is used for private notes.
    this.events.publish(tenantId,"conversation.updated",{id,internalNote:true});
    return note;
  }

  @Post(":id/messages")
  async sendMessage(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: SendMessageDto, @Query("view") view = "new") {
    const tenantId = request.user.tenantId;
    const conversation = await this.prisma.conversation.findFirst({ where: { id, tenantId, ...(await this.accessWhere(request, view)) } as any, include: { contact: true, channelConnection: true,department:{select:{name:true}} } });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    if (isFinalizedConversation(conversation.contact.metadata, conversation.id)) throw new BadRequestException("Este atendimento foi finalizado. Consulte o histórico em Contatos.");
    if (conversation.deletedAt || conversation.archivedAt) throw new BadRequestException("Restaure a conversa antes de enviar novas mensagens.");
    if (conversation.status === "CLOSED") throw new BadRequestException("Esta conversa já foi encerrada.");
    assertConversationClaim(conversation, request.user.sub);
    const kind = input.kind || "text";
    const isLocation = kind === "location";
    const isContact = kind === "contact";
    const latitude = Number(input.latitude);
    const longitude = Number(input.longitude);
    if (isLocation && (!Number.isFinite(input.latitude) || !Number.isFinite(input.longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180)) {
      throw new BadRequestException("Informe uma localização válida.");
    }
    if (isContact && !input.vcard?.trim()) throw new BadRequestException("Informe o contato a enviar.");
    const sharedName = input.contactName?.trim() || conversation.contact.name;
    const sharedPhone = conversation.contact.phone?.replace(/[^\d+]/g, "") || "";
    const locationTitle = input.title?.trim() || "Localização";
    const mapUrl = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(latitude + "," + longitude);
    const content = isLocation ? locationTitle + "\n" + mapUrl :
      isContact ? [sharedName, sharedPhone, conversation.contact.email].filter(Boolean).join("\n") :
      kind === "audio" ? "Mensagem de voz" : (input.content || input.caption || "").trim();

    if (conversation.channelConnection?.provider === "EMAIL") {
      const attachment = input.data && input.filename && input.mimetype && input.kind !== "text" ? { filename: input.filename, contentType: input.mimetype, data: input.data } : undefined;
      if (kind !== "text" && !isLocation && !isContact && !attachment) throw new BadRequestException("Anexo de e-mail incompleto.");
      return this.email.send(tenantId, conversation.id, content, request.user.sub, attachment);
    }
    if (!conversation.channelConnection || !["WAHA", "ZERNIO", "META"].includes(conversation.channelConnection.provider) || !conversation.channelConnection.isActive) {
      throw new BadRequestException("Esta conversa não possui um canal de mensagens conectado.");
    }
    const isZernio = conversation.channelConnection.provider === "ZERNIO";
    const isMeta = conversation.channelConnection.provider === "META";
    const contactMetadata = conversation.contact.metadata && typeof conversation.contact.metadata === "object" && !Array.isArray(conversation.contact.metadata)
      ? conversation.contact.metadata as Record<string, unknown> : {};
    const linkedAccountId = isZernio ? String((conversation.channelConnection.settings as Record<string, unknown> | null)?.accountId || "") : "";
    let externalConversationId = "";
    if (isZernio) {
      if (!linkedAccountId) throw new BadRequestException("O canal Zernio não possui uma conta vinculada.");
      const inbound = await this.prisma.message.findFirst({
        where: {
          tenantId,
          conversationId: conversation.id,
          direction: "INBOUND",
          metadata: { path: ["provider"], equals: "ZERNIO" },
        },
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        select: { metadata: true },
      });
      const inboundMetadata = inbound?.metadata as Record<string, unknown> | null | undefined;
      if (inboundMetadata?.accountId && inboundMetadata.accountId !== linkedAccountId) {
        throw new BadRequestException("A conversa não corresponde à conta Zernio vinculada a este canal.");
      }
      if (typeof inboundMetadata?.externalConversationId === "string") {
        externalConversationId = inboundMetadata.externalConversationId;
      } else if (contactMetadata.accountId === linkedAccountId && contactMetadata.provider === "ZERNIO" && typeof contactMetadata.externalConversationId === "string") {
        externalConversationId = contactMetadata.externalConversationId;
      }
    }
    const metaPhoneNumberId = isMeta ? String((conversation.channelConnection.settings as Record<string, unknown> | null)?.phoneNumberId ?? "").trim() : "";
    const chatId = isZernio ? externalConversationId : isMeta ? (conversation.contact.phone ? conversation.contact.phone.replace(/\D/g, "") : String(conversation.contact.externalId ?? "").replace(/\D/g, "")) : (conversation.contact.externalId?.includes("@") ? conversation.contact.externalId
      : conversation.contact.phone ? `${conversation.contact.phone.replace(/\D/g, "")}@c.us` : conversation.contact.externalId);
    if (!chatId) throw new BadRequestException(isZernio ? "A conversa não possui um identificador externo para resposta." : isMeta ? "Configure o WhatsApp Oficial para responder neste canal." : "O contato não possui um identificador WhatsApp válido.");
    const user = await this.prisma.user.findUnique({ where: { id: request.user.sub }, select: { name: true } });
    const senderMembership=await this.prisma.membership.findFirst({where:{tenantId,userId:request.user.sub},select:{knownBy:true}});
    const senderName=attendantName({name:user?.name,knownBy:senderMembership?.knownBy});
    const departmentName=conversation.department?.name||"";
    // Etiqueta pública do atendente (WhatsApp não tem fonte menor — só negrito): o cliente vê quem respondeu.
    const agentLabel=`*${senderName}${departmentName?" · "+departmentName:""}*`;
    if (kind === "text" && !content) throw new BadRequestException("Digite uma mensagem antes de enviar.");
    if (kind !== "text" && !isZernio && !isMeta && !isLocation && !isContact && (!input.data || !input.mimetype)) throw new BadRequestException("O anexo está incompleto.");
    if (isMeta && kind !== "text" && !isLocation && !isContact) throw new BadRequestException("O WhatsApp Oficial (Meta Cloud API) aceita apenas mensagens de texto por enquanto.");
    const isOfficialWhatsApp = isZernio && String((conversation.channelConnection.settings as Record<string, unknown> | null)?.platform || "").toLowerCase() === "whatsapp";
    if (isZernio && kind !== "text" && !isLocation && !isContact && !(isOfficialWhatsApp && kind === "audio")) throw new BadRequestException("Este canal ainda não aceita esse tipo de anexo.");
    let zernioVoice: FormData | undefined;
    if (isOfficialWhatsApp && kind === "audio") {
      const mimeType = input.mimetype?.split(";")[0]?.trim().toLowerCase();
      const extension = mimeType && ({ "audio/ogg": "ogg", "audio/webm": "webm", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/aac": "aac", "audio/wav": "wav" } as Record<string, string>)[mimeType];
      if (!input.data || !extension || !mimeType) throw new BadRequestException("O formato do áudio não é compatível com este canal.");
      const bytes = Buffer.from(input.data, "base64");
      if (!bytes.length || bytes.length > 16 * 1024 * 1024) throw new BadRequestException("O áudio precisa ter até 16 MB.");
      zernioVoice = new FormData();
      zernioVoice.set("accountId", linkedAccountId);
      zernioVoice.set("voiceNote", "true");
      zernioVoice.set("attachment", new Blob([new Uint8Array(bytes)], { type: mimeType }), "audio-vexora." + extension);
    }
    if (isOfficialWhatsApp && isContact && !sharedPhone) throw new BadRequestException("O contato ainda não possui telefone para compartilhar.");

    const queued = await this.prisma.$transaction(async tx => {
      await lockConversationClaim(tx, tenantId, id, request.user.sub);
      return tx.message.create({ data: { tenantId, conversationId: conversation.id, direction: "OUTBOUND", status: "QUEUED", content, contentType: kind, senderName, metadata: {departmentName, provider: isMeta ? "META" : isZernio ? "ZERNIO" : "WAHA", agentSignature: senderName + (departmentName ? " · " + departmentName : ""), filename: input.filename || null, mimetype: input.mimetype || null } } });
    });
    this.events.publish(tenantId, "message.queued", { conversationId: conversation.id, message: { id: queued.id, direction: queued.direction, status: queued.status, content: queued.content } });
    let providerMessageId: string | null;
    try {
      if (isZernio) {
        const result = await this.zernio.request<any>("/inbox/conversations/" + encodeURIComponent(chatId) + "/messages", { method: "POST", body: zernioVoice ?? {
          accountId: linkedAccountId,
          ...(isOfficialWhatsApp && isLocation
            ? { location: { latitude, longitude, name: locationTitle, ...(input.address ? { address: input.address } : {}) } }
            : isOfficialWhatsApp && isContact
              ? { contacts: [{
                  name: { formatted_name: sharedName },
                  phones: [{ phone: sharedPhone, type: "CELL" }],
                  ...(conversation.contact.email ? { emails: [{ email: conversation.contact.email }] } : {}),
                }] }
              : { message: agentLabel + "\n" + content }),
        }, idempotencyKey: randomUUID() }, request.user.tenantId);
        providerMessageId = result?.data?.messageId || result?.id || null;
      } else if (isMeta) {
        if (kind !== "text") throw new BadRequestException("O WhatsApp Oficial (Meta Cloud API) pelo Véxora aceita apenas mensagens de texto por enquanto.");
        if (!this.meta) throw new ServiceUnavailableException("WhatsApp Oficial indisponível nesta instalação.");
        if (!metaPhoneNumberId) throw new BadRequestException("O canal oficial não possui o Phone Number ID configurado.");
        providerMessageId = await this.meta.sendText(tenantId, metaPhoneNumberId, chatId, agentLabel + "\n" + content);
      } else if (kind === "text") {
        providerMessageId = await this.waha.sendText(conversation.channelConnection, chatId, agentLabel + "\n" + content);
      } else if (kind === "location") {
        providerMessageId = await this.waha.sendLocation(conversation.channelConnection, chatId, { latitude: Number(input.latitude), longitude: Number(input.longitude), title: input.title, address: input.address });
      } else if (kind === "contact") {
        providerMessageId = await this.waha.sendContact(conversation.channelConnection, chatId, { vcard: input.vcard!, name: input.contactName });
      } else if (kind === "audio" && !isZernio) {
        // Nota de voz no WhatsApp não aceita legenda — a etiqueta do atendente vai numa mensagem curta de texto antes do áudio.
        try { await this.waha.sendText(conversation.channelConnection, chatId, agentLabel); } catch { /* best-effort: nunca bloqueia o áudio */ }
        providerMessageId = await this.waha.sendMedia(conversation.channelConnection, chatId, kind, { mimetype: input.mimetype!, filename: input.filename, base64: input.data! });
      } else if (kind === "image" || kind === "video" || kind === "file") {
        providerMessageId = await this.waha.sendMedia(conversation.channelConnection, chatId, kind, { mimetype: input.mimetype!, filename: input.filename, base64: input.data!, caption: agentLabel + (input.caption ? "\n" + input.caption : "") });
      } else {
        providerMessageId = await this.waha.sendMedia(conversation.channelConnection, chatId, kind, { mimetype: input.mimetype!, filename: input.filename, base64: input.data!, caption: input.caption });
      }
    }
    catch (error) {
      const underlying = error && typeof error === "object" && "message" in error && typeof (error as any).message === "string" ? String((error as any).message) : "";
      const detail = underlying ? " (" + underlying.slice(0, 300) + ")" : "";
      const failed = await this.prisma.message.update({ where: { id: queued.id }, data: { status: "FAILED", metadata: { provider: isMeta ? "META" : isZernio ? "ZERNIO" : "WAHA", errorCode: "SEND_FAILED", providerDetail: underlying.slice(0, 500) || null } } });
      this.events.publish(tenantId, "message.failed", { conversationId: conversation.id, message: { id: failed.id, status: failed.status, content: failed.content } });
      throw new BadGatewayException("A mensagem não foi enviada." + detail + " A falha ficou registrada no histórico.");
    }
    const sent = await this.prisma.message.update({ where: { id: queued.id }, data: { status: "SENT", providerMessageId } });
    await this.prisma.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: sent.occurredAt } });
    this.events.publish(tenantId, "message.sent", { conversationId: conversation.id, message: { id: sent.id, direction: sent.direction, status: sent.status, content: sent.content, occurredAt: sent.occurredAt.toISOString() } });
    return sent;
  }
  private async memberDepartmentIds(tenantId: string, userId: string): Promise<string[]> {
    const rows = await this.prisma.departmentMember.findMany({ where: { tenantId, userId,department:{isActive:true,modules:{has:"INBOX"}} }, select: { departmentId: true } });
    return rows.map((row) => row.departmentId);
  }

  private async attachmentScope(tenantId: string) {
    // Conexões instância não viram automaticamente atendimento: só aparecem na fila quando o INBOX está anexo.
    // Conversas sem canal (web chat público) continuam visíveis.
    const attached = await this.prisma.channelConnection.findMany({ where: { tenantId, attachments: { some: { service: "INBOX", attached: true } } }, select: { id: true } });
    return { OR: [{ channelConnectionId: null }, { channelConnectionId: { in: attached.map(r => r.id) } }] };
  }

  private async accessWhere(request: AuthenticatedRequest, view = "new"): Promise<Record<string, any>> {
    const attachmentScope = await this.attachmentScope(request.user.tenantId);
    if (["OWNER", "ADMIN"].includes(request.user.role)) return attachmentScope;
    const departmentIds = await this.memberDepartmentIds(request.user.tenantId, request.user.sub);
    const scope = assignedConversationScope(request.user.tenantId,request.user.sub,departmentIds);
    return { ...scope, AND: [ ...((scope as any).AND || []), attachmentScope ] };
  }


  private async supportSettings(tenantId: string) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { integrations: true } });
    return readSupportSettings(tenant.integrations);
  }

  @Get("support-settings")
  getSupportSettings(@Req() request: AuthenticatedRequest) {
    return this.supportSettings(request.user.tenantId);
  }

  @Post("support-settings")
  setSupportSettings(@Req() request: AuthenticatedRequest, @Body() input: unknown) {
    if (!["OWNER", "ADMIN"].includes(request.user.role)) throw new ForbiddenException("Somente administradores configuram o suporte.");
    const settings = validateSupportSettings(input);
    return mutateTenantSetting(this.prisma, request.user.tenantId, "supportSettings", () => settings);
  }

  @Get("support-queue")
  async supportQueue(@Req() request: AuthenticatedRequest) {
    const {tenantId, sub, role} = request.user;
    const manager = ["OWNER", "ADMIN"].includes(role);
    const teams = await this.memberDepartmentIds(tenantId, sub);
    const attachment = await this.attachmentScope(tenantId);
    const visible = await this.accessWhere(request);
    const [items, settings] = await Promise.all([
      this.prisma.supportRequest.findMany({
        where: {
          tenantId, state: "OPEN",
          conversation: { tenantId, ...attachment, handlingMode: "HUMAN", archivedAt: null, deletedAt: null, status: { in: ["OPEN", "PENDING"] } },
          ...(manager ? {} : { OR: [{ requestedBy: sub }, { destinationId: { in: teams } }, { conversation: visible }] }),
        },
        select: {
          id: true, conversationId: true, kind: true, note: true, dueAt: true, requestedBy: true,
          destinationId: true, destination: { select: { name: true, isActive: true } },
          originAssigneeId: true, originDepartmentId: true,
          conversation: { select: { assigneeId: true, departmentId: true } },
        },
        orderBy: [{ dueAt: "asc" }, { id: "asc" }],
        take: 100,
      }),
      this.supportSettings(tenantId),
    ]);
    const waiting = manager ? await this.prisma.$queryRaw<{
      id: string; name: string; team: string | null; assignee: string | null; since: Date;
    }[]>`
      SELECT c.id, p.name, d.name AS team, u.name AS assignee, waiting.occurred_at AS since
      FROM conversations c
      JOIN contacts p ON p.id = c.contact_id AND p.tenant_id = c.tenant_id
      LEFT JOIN departments d ON d.id = c.department_id AND d.tenant_id = c.tenant_id
      LEFT JOIN users u ON u.id = c.assignee_id
      LEFT JOIN LATERAL (
        SELECT m.occurred_at, m.created_at, m.id
        FROM messages m
        WHERE m.conversation_id = c.id AND m.tenant_id = c.tenant_id
          AND m.direction = 'OUTBOUND' AND m.status IN ('SENT', 'DELIVERED', 'READ')
        ORDER BY m.occurred_at DESC, m.created_at DESC, m.id DESC LIMIT 1
      ) last_reply ON TRUE
      CROSS JOIN LATERAL (
        SELECT m.occurred_at
        FROM messages m
        WHERE m.conversation_id = c.id AND m.tenant_id = c.tenant_id AND m.direction = 'INBOUND'
          AND (last_reply.id IS NULL OR (m.occurred_at, m.created_at, m.id) > (last_reply.occurred_at, last_reply.created_at, last_reply.id))
        ORDER BY m.occurred_at, m.created_at, m.id LIMIT 1
      ) waiting
      WHERE c.tenant_id = ${tenantId}::uuid AND c.handling_mode = 'HUMAN'
        AND c.status IN ('OPEN', 'PENDING') AND c.archived_at IS NULL AND c.deleted_at IS NULL
        AND (c.channel_connection_id IS NULL OR EXISTS (
          SELECT 1 FROM channel_attachments attach WHERE attach.channel_connection_id = c.channel_connection_id
          AND attach.service = 'INBOX' AND attach.attached = TRUE
        ))
        AND waiting.occurred_at <= ${new Date(Date.now() - settings.replyMinutes * 60000)}
      ORDER BY waiting.occurred_at, c.id LIMIT 100
    ` : [];
    return {
      manager,
      requests: items.map(item => {
        const stale = item.kind === "ESCALATION" &&
          (item.originAssigneeId !== item.conversation.assigneeId || item.originDepartmentId !== item.conversation.departmentId);
        return {
          id: item.id, conversationId: item.conversationId, kind: item.kind, note: item.note, dueAt: item.dueAt,
          destination: item.destination.name, stale,
          canAct: item.destination.isActive && teams.includes(item.destinationId) && !stale && (item.kind !== "ESCALATION" || item.originAssigneeId !== sub),
          canCancel: manager || item.requestedBy === sub || item.conversation.assigneeId === sub,
        };
      }),
      waiting,
    };
  }

  @Get(":id/support-context")
  async getSupportContext(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string) {
    const { tenantId, sub, role } = request.user;
    const access = await this.accessWhere(request);
    const conversation = await this.prisma.conversation.findFirst({
      where: { id, tenantId, AND: [access] },
      select: {
        supportContext: true, assigneeId: true, handlingMode: true, status: true, archivedAt: true, deletedAt: true,
        department: { select: { routingPlatform: true } },
        supportRequests: {
          where: { tenantId }, orderBy: { createdAt: "desc" }, take: 50,
          select: { id: true, kind: true, state: true, note: true, answer: true, dueAt: true, destination: { select: { name: true } } },
        },
      },
    });
    if (!conversation) throw new NotFoundException("Conversa indisponível.");
    const canEdit = conversation.handlingMode === "HUMAN" && ["OPEN", "PENDING"].includes(conversation.status)
      && !conversation.deletedAt && !conversation.archivedAt && (conversation.assigneeId === sub || ["OWNER", "ADMIN"].includes(role));
    const canRequest = canEdit && Boolean(conversation.assigneeId);
    const [settings, teams, scope, departments] = await Promise.all([
      this.supportSettings(tenantId), this.memberDepartmentIds(tenantId, sub), transferScopeOf(this.prisma, tenantId, sub),
      canRequest ? this.prisma.department.findMany({
        where: { tenantId, isActive: true, modules: { has: "INBOX" }, members: { some: { user: { isActive: true } } } },
        orderBy: { name: "asc" }, select: { id: true, name: true },
      }) : [],
    ]);
    const values = supportRecord(conversation.supportContext);
    return {
      settings, canEdit, canRequest, platform: conversation.department?.routingPlatform ?? null,
      values: Object.fromEntries(settings.fields.map(field => [field.key, typeof values[field.key] === "string" ? values[field.key] : ""])),
      departments: departments.filter(team => teams.includes(team.id) ? scope.ownDepartment : scope.anyDepartment),
      history: conversation.supportRequests,
    };
  }

  @Post(":id/support-context")
  async saveSupportContext(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: unknown) {
    const { tenantId, sub, role } = request.user;
    const access = await this.accessWhere(request);
    const settings = await this.supportSettings(tenantId);
    const values = supportRecord(supportRecord(input).values);
    const patch = Object.fromEntries(settings.fields.filter(field => Object.prototype.hasOwnProperty.call(values, field.key))
      .map(field => [field.key, supportText(values[field.key], field.label, 800, true)]));
    await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM conversations WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
      const current = await tx.conversation.findFirst({
        where: { id, tenantId, AND: [access], handlingMode: "HUMAN", archivedAt: null, deletedAt: null, status: { in: ["OPEN","PENDING"] } },
        select: { supportContext: true, assigneeId: true },
      });
      if (!current || (current.assigneeId !== sub && !["OWNER","ADMIN"].includes(role))) throw new ForbiddenException("Assuma a conversa para editar o contexto.");
      const previous = supportRecord(current.supportContext) as Record<string,string>;
      await tx.conversation.update({ where: { id }, data: { supportContext: { ...previous, ...patch } } });
    });
    return { ok: true };
  }

  @Post(":id/support-requests")
  async requestSupport(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() value: unknown) {
    const { tenantId, sub, role } = request.user;
    const input = supportRecord(value);
    const { kind, destinationId } = input;
    if ((kind !== "HELP" && kind !== "ESCALATION") || typeof destinationId !== "string" || !isUUID(destinationId)) {
      throw new BadRequestException("Escolha a ação e a equipe de destino.");
    }
    const note = supportText(input.note, "Contexto do pedido", 1800);
    const [settings, scope, teams, access] = await Promise.all([
      this.supportSettings(tenantId), transferScopeOf(this.prisma, tenantId, sub),
      this.memberDepartmentIds(tenantId, sub), this.accessWhere(request),
    ]);
    if (!(teams.includes(destinationId) ? scope.ownDepartment : scope.anyDepartment)) {
      throw new ForbiddenException("Sua permissão de transferência não permite selecionar esta equipe.");
    }
    const minutes = input.minutes ?? (kind === "HELP" ? settings.helpMinutes : settings.escalationMinutes);
    if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 1 || minutes > 10080) {
      throw new BadRequestException("Informe um prazo entre 1 e 10080 minutos.");
    }
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM conversations WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
      const current = await tx.conversation.findFirst({
        where: { id, tenantId, AND: [access], handlingMode: "HUMAN", archivedAt: null, deletedAt: null, status: { in: ["OPEN","PENDING"] } },
        select: { assigneeId: true, departmentId: true },
      });
      if (!current?.assigneeId || (current.assigneeId !== sub && !["OWNER","ADMIN"].includes(role))) {
        throw new ForbiddenException("A conversa precisa de um responsável antes de solicitar apoio.");
      }
      const target = await tx.department.findFirst({
        where: { id: destinationId, tenantId, isActive: true, modules: { has: "INBOX" }, members: { some: { user: { isActive: true } } } },
        select: { id: true },
      });
      if (!target) throw new BadRequestException("A equipe selecionada está indisponível.");
      const existing = await tx.supportRequest.findFirst({
        where: { tenantId, conversationId: id, kind, state: "OPEN", ...(kind === "HELP" ? { destinationId } : {}) }, select: { id: true },
      });
      if (existing) throw new BadRequestException("Já existe uma solicitação aberta para este caso.");
      const item = await tx.supportRequest.create({
        data: {
          tenantId, conversationId: id, kind, destinationId, note, requestedBy: sub,
          originAssigneeId: current.assigneeId, originDepartmentId: current.departmentId,
          dueAt: new Date(Date.now() + minutes * 60_000),
        }, select: { id: true },
      });
      await tx.auditLog.create({ data: { tenantId, userId: sub, action: "support.requested", entityType: "conversation", entityId: id, details: { requestId: item.id, kind, destinationId } } });
      return item;
    });
  }

  @Post("support-requests/:requestId/respond")
  async respondToSupport(@Req() request: AuthenticatedRequest, @Param("requestId", ParseUUIDPipe) requestId: string, @Body() value: unknown) {
    const { tenantId, sub, role } = request.user;
    const input = supportRecord(value);
    const decision = input.decision;
    if (decision !== "cancel" && decision !== "answer" && decision !== "accept") throw new BadRequestException("Ação inválida.");
    const [teams, attachment] = await Promise.all([this.memberDepartmentIds(tenantId, sub), this.attachmentScope(tenantId)]);
    const result = await this.prisma.$transaction(async tx => {
      const row = await tx.supportRequest.findFirst({ where: { id: requestId, tenantId, conversation: { tenantId, ...attachment } } });
      if (!row) throw new NotFoundException("Solicitação indisponível.");
      const id = row.conversationId;
      await tx.$queryRaw`SELECT id FROM conversations WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
      const current = await tx.conversation.findFirst({
        where: { id, tenantId, ...attachment },
        select: { assigneeId: true, departmentId: true, handlingMode: true, status: true, archivedAt: true, deletedAt: true },
      });
      if (!current) throw new NotFoundException("Conversa indisponível.");
      const cancel = decision === "cancel";
      if (cancel ? !["OWNER","ADMIN"].includes(role) && row.requestedBy !== sub && current.assigneeId !== sub : !teams.includes(row.destinationId)) {
        throw new ForbiddenException("Você não pode responder a esta solicitação.");
      }
      if (!cancel && (current.handlingMode !== "HUMAN" || !["OPEN","PENDING"].includes(current.status) || current.archivedAt || current.deletedAt)) {
        throw new BadRequestException("A conversa precisa estar ativa e em atendimento humano.");
      }
      if (!cancel && ((row.kind === "HELP") !== (decision === "answer"))) throw new BadRequestException("Ação incompatível com a solicitação.");
      if (decision === "accept" && sub === row.originAssigneeId) throw new BadRequestException("Outra pessoa da equipe precisa aceitar o escalonamento.");
      if (decision === "accept" && (current.assigneeId !== row.originAssigneeId || current.departmentId !== row.originDepartmentId)) {
        throw new BadRequestException("A responsabilidade mudou. Cancele este escalonamento e abra outro, se necessário.");
      }
      const answer = decision === "answer" ? supportText(input.answer, "Resposta", 1800) : null;
      const state = cancel ? "CANCELLED" : "DONE";
      const updated = await tx.supportRequest.updateMany({
        where: { id: requestId, tenantId, state: "OPEN" },
        data: { state, answer, completedBy: sub, completedAt: new Date() },
      });
      if (!updated.count) throw new BadRequestException("Esta solicitação já foi concluída.");
      if (decision === "accept") {
        await tx.conversation.update({ where: { id }, data: { assigneeId: sub, claimedById: null, departmentId: row.destinationId, status: "OPEN" } });
      }
      if (!cancel) {
        await tx.message.create({
          data: {
            tenantId, conversationId: id, direction: "INTERNAL", status: "SENT", contentType: "text",
            content: decision === "accept" ? "Escalonamento aceito.\n\n" + row.note : "Resposta ao pedido de ajuda.\n\n" + answer,
            metadata: { kind: "support_response", requestId, authorId: sub },
          },
        });
      }
      await tx.auditLog.create({ data: {
        tenantId, userId: sub, action: "support." + decision, entityType: "conversation", entityId: id, details: { requestId },
      } });
      return { id, accepted: decision === "accept" };
    });
    this.events.publish(tenantId, "conversation.updated", { id: result.id });
    if (result.accepted) this.events.publish(tenantId, "conversation.assigned", { id: result.id });
    return { ok: true, conversationId: result.id };
  }

  private async assertCanAccess(request: AuthenticatedRequest, conversationId: string, view = "new"): Promise<void> {
    const conversation = await this.prisma.conversation.findFirst({ where: { id: conversationId, tenantId: request.user.tenantId, ...(await this.accessWhere(request, view)) } as any, select: { id: true } });
    if (!conversation) throw new NotFoundException("Conversa não encontrada ou você não tem acesso a ela.");
  }

  @Post(":id/invite")
  async invite(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body("userId") userId: string, @Query("view") view = "new") {
    await this.assertCanAccess(request, id, view);
    if (!isUUID(userId)) throw new BadRequestException("Atendente inválido.");
    const member = await this.prisma.membership.findFirst({ where: { tenantId: request.user.tenantId, userId, user: { isActive: true } }, select: { id: true } });
    if (!member) throw new BadRequestException("O atendente selecionado não pertence a esta empresa.");
    const participant = await this.prisma.$transaction(async tx => {
      const next = await tx.conversationParticipant.upsert({
        where: { conversationId_userId: { conversationId: id, userId } },
        create: { tenantId: request.user.tenantId, conversationId: id, userId, kind: "INVITED" },
        update: { kind: "INVITED" },
        include: { user: { select: { id: true, name: true } } },
      });
      await tx.auditLog.create({ data: { tenantId: request.user.tenantId, userId: request.user.sub, action: "conversation.participant_invited", entityType: "conversation", entityId: id, details: { invitedUserId: userId } } });
      return next;
    });
    this.events.publish(request.user.tenantId, "conversation.updated", { id, invitedUserId: userId });
    return participant;
  }

  @Post(":id/archive")
  async archive(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Query("view") view = "new") {
    await this.assertCanAccess(request, id, view);
    const updated = await this.prisma.$transaction(async tx => {
      const next = await tx.conversation.update({ where: { id }, data: { archivedAt: new Date() } });
      await tx.auditLog.create({ data: { tenantId: request.user.tenantId, userId: request.user.sub, action: "conversation.archived", entityType: "conversation", entityId: id, details: {} } });
      return next;
    });
    this.events.publish(request.user.tenantId, "conversation.updated", { id, archivedAt: updated.archivedAt });
    return updated;
  }

  @Post(":id/restore")
  async restore(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Query("view") view = "new") {
    if (!["OWNER", "ADMIN"].includes(request.user.role)) await this.assertCanAccess(request, id, view);
    const existing = await this.prisma.conversation.findFirst({ where: { id, tenantId: request.user.tenantId }, include: { contact: { select: { metadata: true } } } });
    if (!existing) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    if (isFinalizedConversation(existing.contact.metadata, existing.id)) throw new BadRequestException("Este atendimento foi finalizado comercialmente e não pode voltar à fila.");
    const updated = await this.prisma.$transaction(async tx => {
      const next = await tx.conversation.update({ where: { id, tenantId: request.user.tenantId }, data: { archivedAt: null, deletedAt: null, status: "OPEN" } });
      await tx.auditLog.create({ data: { tenantId: request.user.tenantId, userId: request.user.sub, action: "conversation.restored", entityType: "conversation", entityId: id, details: { fromStatus: existing.status, toStatus: "OPEN" } } });
      return next;
    });
    this.events.publish(request.user.tenantId, "conversation.updated", { id, archivedAt: null, deletedAt: null, status: updated.status });
    return updated;
  }

  @Post(":id/trash")
  async trash(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Query("view") view = "new") {
    await this.assertCanAccess(request, id, view);
    const updated = await this.prisma.$transaction(async tx => {
      const next = await tx.conversation.update({ where: { id, tenantId: request.user.tenantId }, data: { deletedAt: new Date() } });
      await tx.auditLog.create({ data: { tenantId: request.user.tenantId, userId: request.user.sub, action: "conversation.trashed", entityType: "conversation", entityId: id, details: {} } });
      return next;
    });
    this.events.publish(request.user.tenantId, "conversation.updated", { id, deletedAt: updated.deletedAt });
    return updated;
  }

}

