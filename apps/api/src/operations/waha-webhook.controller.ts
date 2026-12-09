import {inboundKind} from './inbound-kind';
import {normalizeInboundMedia} from './inbound-media';
import {AudioTriageService} from './audio-triage.service';
import { ConversationDistributionService } from './conversation-distribution.service';
import {documentDigits} from '../common/documents';
import { formatDateBR } from '../common/date-format';
import { IntelligenceRuntimeService } from "./intelligence-runtime.service";
import { Body, Controller, ForbiddenException, Logger, NotFoundException, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { MessageStatus, Prisma, type ChannelConnection } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { EventsService } from "./events.service";
import { WahaService } from "./waha.service";
import { AsaasService } from "./asaas.service";
import { resolveContactIdentity } from "./contact-identity";
import { genericMenuAllowed, resolveAutomationControls } from "./automation-controls";

function inboundLinkPreview(payload: any): { url: string; title?: string; description?: string; imageUrl?: string } | null {
  const candidates = [payload?.linkPreview, payload?._data?.linkPreview, payload?._data?.links?.[0]];
  const raw = candidates.find(value => value && typeof value === "object") as Record<string, unknown> | undefined;
  const url = [raw?.url, raw?.canonicalUrl, payload?.linkPreviewUrl].find(value => typeof value === "string" && /^https:\/\//i.test(value)) as string | undefined;
  if (!url) return null;
  const text = (value: unknown, max: number) => typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;
  const imageUrl = [raw?.image, raw?.imageUrl, raw?.thumbnail, raw?.thumbnailUrl].find(value => typeof value === "string" && /^https:\/\//i.test(value)) as string | undefined;
  return { url, ...(text(raw?.title, 180) ? { title: text(raw?.title, 180) } : {}), ...(text(raw?.description, 320) ? { description: text(raw?.description, 320) } : {}), ...(imageUrl ? { imageUrl } : {}) };
}

@Controller("webhooks/waha")
export class WahaWebhookController {
  private readonly logger = new Logger(WahaWebhookController.name);

  constructor(private readonly prisma: PrismaService, private readonly waha: WahaService, private readonly events: EventsService, private readonly asaas: AsaasService, private readonly engine: IntelligenceRuntimeService, private readonly distribution: ConversationDistributionService, private readonly audio?:AudioTriageService) {}

  @Post(":channelId/:token")
  async receive(@Param("channelId", ParseUUIDPipe) channelId: string, @Param("token") token: string, @Body() body: unknown) {
    if (!this.waha.verifyWebhookToken(channelId, token)) {
      this.logger.warn(`Webhook rejeitado: token inválido para canal ${channelId}`);
      throw new ForbiddenException("Assinatura do webhook inválida.");
    }
    const channel = await this.prisma.channelConnection.findFirst({ where: { id: channelId, provider: "WAHA", isActive: true } });
    if (!channel) throw new NotFoundException("Canal não encontrado.");

    const envelope = body && typeof body === "object" ? body as Record<string, any> : {};
    this.logger.log(`Webhook recebido: canal=${channelId} evento=${String(envelope.event || "desconhecido")} sessão=${String(envelope.session || "ausente")}`);
    if (envelope.session && envelope.session !== channel.sessionName) return { ok: true, ignored: true };
    const payload = envelope.payload && typeof envelope.payload === "object" ? envelope.payload as Record<string, any> : {};

    if (envelope.event === "session.status") {
      const status=({WORKING:'CONNECTED',SCAN_QR_CODE:'QR',STARTING:'CONNECTING',STOPPED:'DISCONNECTED',FAILED:'ERROR'} as Record<string,string>)[String(payload.status)]||'UNKNOWN';
      await this.prisma.$transaction(async tx=>{
        await tx.$queryRaw`SELECT id FROM channel_connections WHERE id=${channel.id}::uuid FOR UPDATE`;
        const current=await tx.channelConnection.findUnique({where:{id:channel.id}});if(!current?.isActive)return;
        const settings=current.settings&&typeof current.settings==='object'&&!Array.isArray(current.settings)?current.settings:{};
        await tx.channelConnection.update({where:{id:channel.id},data:{status,lastError:status==='CONNECTED'?null:'WhatsApp requer atenção: '+String(payload.status),settings:{...settings,healthCheckedAt:new Date().toISOString(),healthProviderStatus:String(payload.status)}}});
      });
      this.events.publish(channel.tenantId,'channel.status',{id:channel.id,status});return {ok:true};
    }
    if (envelope.event === "message.ack") {
      // GOWS/NOWEB nem sempre incluem fromMe no payload; o prefixo do id decide.
      const serializedId = typeof payload.id === "string" ? payload.id : payload.id && typeof payload.id === "object" ? String((payload.id as Record<string, unknown>)._serialized ?? "") : "";
      const fromMe = payload.fromMe === true || (payload.fromMe == null && (serializedId ? serializedId.startsWith("true_") : true));
      if (!fromMe) return { ok: true, ignored: true };
      const providerMessageId = this.providerMessageId(payload.id);
      const ack = Number(payload.ack);
      const status = ack >= 3 ? "READ" : ack === 2 ? "DELIVERED" : ack === 1 ? "SENT" : null;
      if (!providerMessageId || !status) return { ok: true, ignored: true };
      const message = await this.prisma.message.findFirst({ where: { tenantId: channel.tenantId, providerMessageId }, include: { conversation: { select: { id: true, channelConnectionId: true } } } });
      if (!message || message.conversation.channelConnectionId !== channel.id) return { ok: true, ignored: true };
      const previousStatuses: MessageStatus[] = status === "SENT"
        ? [MessageStatus.QUEUED]
        : status === "DELIVERED"
          ? [MessageStatus.QUEUED, MessageStatus.SENT]
          : [MessageStatus.QUEUED, MessageStatus.SENT, MessageStatus.DELIVERED];
      const nextStatus = status as MessageStatus;
      const updated = await this.prisma.message.updateMany({ where: { id: message.id, status: { in: previousStatuses } }, data: { status: nextStatus } });
      if (!updated.count) return { ok: true, ignored: true, reason: "ACK_REGRESSION" };
      this.events.publish(channel.tenantId, "message.status", { conversationId: message.conversationId, messageId: message.id, status: nextStatus });
      return { ok: true };
    }

    if (envelope.event !== "message" || payload.fromMe === true) return { ok: true, ignored: true };
    const rawFrom = typeof payload.from === "string" ? payload.from.trim() : "";
    if (!rawFrom || rawFrom === "status@broadcast") return { ok: true, ignored: true };
    const isGroup = rawFrom.endsWith("@g.us");
    if (isGroup) {
      const settings = channel.settings && typeof channel.settings === "object" && !Array.isArray(channel.settings)
        ? channel.settings as Record<string, unknown> : {};
      const allowedGroupIds = Array.isArray(settings.allowedGroupIds)
        ? settings.allowedGroupIds.filter((value): value is string => typeof value === "string") : [];
      // Group traffic is opt-in and allowlist-only. Enabling groups without selecting IDs still receives none.
      if (settings.groupsEnabled !== true || !allowedGroupIds.includes(rawFrom)) {
        return { ok: true, ignored: true, reason: "GROUP_NOT_ALLOWED" };
      }
    }
    const chatId = rawFrom.includes("@") ? rawFrom : `${rawFrom}@c.us`;
    const providerMessageId = this.providerMessageId(payload.id);
    if (!providerMessageId) return { ok: true, ignored: true };

    let phone = !isGroup && chatId.endsWith("@c.us") ? chatId.slice(0, -5).replace(/\D/g, "") || null : null;
    // O WhatsApp pode entregar @lid em vez do número. Resolva somente aquele contato,
    // preservando privacidade e evitando qualquer sincronização completa.
    if (!phone && !isGroup) phone = await this.waha.resolveContactPhone(channel, chatId);
    const rawNotifyName = String((isGroup ? payload._data?.chat?.name || payload._data?.groupMetadata?.subject : null) || payload._data?.notifyName || payload._data?.pushName || payload.pushName || payload.notifyName || payload.contact?.name || payload.contact?.pushname || "").trim().slice(0, 160);
    // O GOWS/NOWEB frequentemente entrega o webhook sem o nome; consulta pontual no WAHA antes de gravar o contato como número.
    const notifyName = rawNotifyName || (!isGroup ? (await this.waha.contactName(channel, chatId)) ?? "" : "");
    const content = typeof payload.body === "string" ? payload.body.slice(0, 20000) : "";
    const linkPreview = content.includes("http") ? inboundLinkPreview(payload) : null;
    const mimeType = String(payload.media?.mimetype || "");
    const contentType = inboundKind(payload);
    const media = normalizeInboundMedia({ provider: "WAHA", type: contentType === "text" ? "text" : contentType, hasMedia: Boolean(payload.hasMedia), mimetype: mimeType, filename: payload.media?.filename, mediaUrl: payload.media?.url });
    const timestamp = Number(payload.timestamp);
    const occurredAt = Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp < 1000000000000 ? timestamp * 1000 : timestamp) : new Date();

    // Avoid extra gateway requests when the webhook already includes a usable photo.
    // This is best-effort: a missing photo must never block incoming messages.
    const webhookAvatar = payload._data?.chat?.contact?.profilePicUrl || payload._data?.contact?.profilePicUrl || payload.contact?.profilePicUrl || payload.profilePicUrl || payload.profilePictureUrl || payload.avatarUrl;
    const recoveredAvatar = !isGroup && !(typeof webhookAvatar === "string" && /^https:\/\//i.test(webhookAvatar))
      ? await this.waha.contactPicture(channel, chatId) : null;
    const tenantForRuntime = await this.prisma.tenant.findUnique({ where: { id: channel.tenantId }, select: { integrations: true } });
    const runtimeIntegrations = tenantForRuntime?.integrations && typeof tenantForRuntime.integrations === "object" && !Array.isArray(tenantForRuntime.integrations)
      ? tenantForRuntime.integrations as Record<string, unknown> : {};
    const runtimePublications = runtimeIntegrations.intelligencePublications && typeof runtimeIntegrations.intelligencePublications === "object" && !Array.isArray(runtimeIntegrations.intelligencePublications)
      ? runtimeIntegrations.intelligencePublications as Record<string, any> : {};
    const companyPublication = runtimeIntegrations.intelligencePublished && typeof runtimeIntegrations.intelligencePublished === "object"
      ? runtimeIntegrations.intelligencePublished as Record<string, any> : {};
    const intelligenceEnabled = companyPublication.active === true || Object.values(runtimePublications).some((publication) => publication?.active === true);

    let saved: { contactId: string; conversationId: string; isNewConversation: boolean; handlingMode: "BOT" | "HUMAN"; message: { id: string; content: string; contentType: string; status: string; direction: string; occurredAt: Date } } | null;
    try {
      saved = await this.prisma.$transaction(async (tx) => {
        const lockKey = `${channel.tenantId}:inbound:${chatId}`;
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
        const duplicate = await tx.message.findFirst({ where: { tenantId: channel.tenantId, providerMessageId }, select: { id: true } });
        if (duplicate) return null;

        const rawAvatar = payload._data?.chat?.contact?.profilePicUrl || payload._data?.contact?.profilePicUrl || payload.contact?.profilePicUrl || payload.profilePicUrl || payload.profilePictureUrl || payload.avatarUrl || recoveredAvatar;
        const avatarUrl = typeof rawAvatar === "string" && /^https:\/\//i.test(rawAvatar) ? rawAvatar : null;
        let contact = await resolveContactIdentity(tx, {
          tenantId: channel.tenantId,
          provider: "WAHA",
          externalId: chatId,
          phone,
          displayName: notifyName || null,
          metadata: { provider: "WAHA", channelConnectionId: channel.id, isGroup, ...(avatarUrl ? { avatarUrl } : {}) },
          createContact: { name: notifyName || (isGroup ? `Grupo ${chatId}` : phone || chatId), source: "WhatsApp" },
        });
        if (!contact) throw new Error("Não foi possível resolver a identidade do contato.");
        {
          const update: { name?: string; phone?: string; externalId?: string; metadata?: Prisma.InputJsonValue } = {};
          if (avatarUrl) {
            const existingMetadata = contact.metadata && typeof contact.metadata === "object" && !Array.isArray(contact.metadata) ? contact.metadata as Record<string, unknown> : {};
            if (existingMetadata.avatarUrl !== avatarUrl) update.metadata = { ...existingMetadata, avatarUrl } as Prisma.InputJsonObject;
          }
          if (notifyName && (!contact.name || contact.name === contact.phone || contact.name === contact.externalId)) update.name = notifyName;
          if (phone && !contact.phone) update.phone = phone;
          if (!contact.externalId || contact.externalId !== chatId) update.externalId = chatId;
          if (Object.keys(update).length) contact = await tx.contact.update({ where: { id: contact.id }, data: update });
        }

        let isNewConversation = false;
        let conversation = await tx.conversation.findFirst({
          // A contact can have a historical conversation in the trash or archive. Never
          // append a new inbound message to one of those records: the inbox correctly
          // hides them, which would make a real new WhatsApp message disappear.
          where: { tenantId: channel.tenantId, contactId: contact.id, channelConnectionId: channel.id, status: { in: ["OPEN", "PENDING"] }, archivedAt: null, deletedAt: null },
          orderBy: { updatedAt: "desc" },
        });
        if (!conversation) {
          conversation = await tx.conversation.create({ data: { tenantId: channel.tenantId, contactId: contact.id, channelConnectionId: channel.id, channel: "WHATSAPP", status: "OPEN" } });
          isNewConversation = true;
        }

        const voiceEntry=conversation.handlingMode==='BOT'&&!isGroup&&(contentType==='audio'||(conversation.botState as any)?.flow==='VOICE_TRIAGE');
        if(voiceEntry&&(conversation.botState as any)?.flow!=='VOICE_TRIAGE'){await tx.conversation.update({where:{id:conversation.id},data:{botState:{flow:'VOICE_TRIAGE',previousState:conversation.botState||{}}}});}
        const metadata = { ...(voiceEntry?{voiceTriageStatus:'PENDING'}:{}), ...(intelligenceEnabled && conversation.handlingMode === 'BOT' && !voiceEntry ? { engineStatus: 'PENDING', engineAttempts: 0 } : {}), ...(linkPreview ? { linkPreview } : {}), provider: "WAHA", session: channel.sessionName, chatId, isGroup, ...media, mimeType: media.mimetype, mediaError: typeof payload.media?.error === "string" ? payload.media.error.slice(0, 320) : null };
        const message = await tx.message.create({
          data: { tenantId: channel.tenantId, conversationId: conversation.id, providerMessageId, direction: "INBOUND", status: "RECEIVED", content, contentType, senderName: notifyName || null, metadata, occurredAt: Number.isNaN(occurredAt.getTime()) ? new Date() : occurredAt },
        });
        await tx.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: message.occurredAt } });
        return { contactId: contact.id, conversationId: conversation.id, isNewConversation, handlingMode: conversation.handlingMode, message: { id: message.id, content: message.content, contentType: message.contentType, status: message.status, direction: message.direction, occurredAt: message.occurredAt } };
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2002") return { ok: true, duplicate: true };
      throw error;
    }

    if (!saved) {
      return { ok: true, duplicate: true };
    }
    this.logger.log(`Mensagem recebida e gravada: canal=${channelId} conversa=${saved.conversationId} tipo=${contentType}`);
    this.events.publish(channel.tenantId, "message.received", { conversationId: saved.conversationId, contactId: saved.contactId, message: saved.message });
    this.events.publish(channel.tenantId, "conversation.updated", { id: saved.conversationId, lastMessageAt: saved.message.occurredAt.toISOString() });
    if (!isGroup && saved.handlingMode === "BOT") void this.waha.markSeen(channel, chatId, [providerMessageId]);
    if (saved.handlingMode === "BOT") {
      if(this.audio&&await this.audio.owns(saved.message.id,channel.tenantId))return {ok:true,processing:'audio-triage'};
      if (intelligenceEnabled) return { ok: true, processing: 'queued' };
      if (!await this.engine.receive(channel, saved.conversationId, saved.message.id)) {
        await this.runMenuBot(channel, chatId, saved.conversationId, saved.isNewConversation, content);
      }
    }
    return { ok: true };
  }


  /** Guided triage: explicit choices precede automatic routing. */
  private async runGuidedTriage(channel: ChannelConnection, chatId: string, conversationId: string, isNewConversation: boolean, inboundText: string): Promise<boolean> {
    if (chatId.endsWith("@g.us")) return false;
    const conversation = await this.prisma.conversation.findFirst({ where: { id: conversationId, tenantId: channel.tenantId }, select: { botState: true } });
    const raw = conversation?.botState && typeof conversation.botState === "object" && !Array.isArray(conversation.botState) ? conversation.botState as Record<string, unknown> : {};
    const active = raw.flow === "TRIAGE";
    const normalized = inboundText.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
    const starts = /^(menu|inicio|iniciar|ajuda|atendente|opcoes|opcao)$/i.test(normalized);
    if (!active && !isNewConversation && !starts) return false;
    // A palavra-chave menu reinicia a triagem, mesmo quando já existe uma etapa em andamento.
    if (active && starts) {
      await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: { flow: "TRIAGE", step: "SECTOR" } } });
      await this.sendBotReply(channel, chatId, conversationId, "Vamos recomeçar. 😊\n\nEscolha o setor:\n1. Suporte\n2. Financeiro\n3. Comercial\n4. Administrativo");
      return true;
    }
    const send = async (step: string, values: Record<string, unknown>, content: string) => {
      await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: { flow: "TRIAGE", step, ...values } } });
      await this.sendBotReply(channel, chatId, conversationId, content);
    };
    if (!active) { await send("SECTOR", {}, "Olá! Sou o assistente virtual. 😊\n\nEscolha o setor:\n1. Suporte\n2. Financeiro\n3. Comercial\n4. Administrativo\n\nDigite *menu* para recomeçar."); return true; }
    const choice = /^\d+$/.test(normalized) ? Number(normalized) : 0;
    const step = String(raw.step || "");
    if (step === "SECTOR") {
      const sectors: Record<number, string> = { 1: "SUPPORT", 2: "FINANCE", 3: "SALES", 4: "ADMINISTRATION" };
      const sector = sectors[choice];
      if (!sector) { await this.sendBotReply(channel, chatId, conversationId, "Escolha 1 Suporte, 2 Financeiro, 3 Comercial ou 4 Administrativo."); return true; }
      if (sector === "SALES") { await send("COMMERCIAL_TYPE", { sector }, "O atendimento Comercial é para:\n1. Pessoa Física\n2. Pessoa Jurídica"); return true; }
      if (sector === "ADMINISTRATION") { await this.handoffGuided(channel, conversationId, chatId, "ADMINISTRATION", null, "Administrativo"); return true; }
      const label = sector === "FINANCE" ? "Financeiro" : "Suporte";
      if (sector === "FINANCE") { await send("FINANCE_ACTION", { sector, platform: null }, "Como deseja continuar?\n1. Falar com atendente financeira\n2. Pagar"); return true; }
      await this.handoffGuided(channel, conversationId, chatId, "SUPPORT", null, label); return true;
    }
    if (step === "PLATFORM") {
      const sector = String(raw.sector || "");
      if (sector === "FINANCE") { await send("FINANCE_ACTION", { sector, platform: null }, "Como deseja continuar?\n1. Falar com atendente financeira\n2. Pagar"); return true; }
      await this.handoffGuided(channel, conversationId, chatId, "SUPPORT", null, "Suporte"); return true;
    }
    if (step === "FINANCE_ACTION") {
      const platform = String(raw.platform || "");
      const suffix = platform ? " · " + platform.replaceAll("_", " ") : "";
      if (choice !== 1 && choice !== 2) { await this.sendBotReply(channel, chatId, conversationId, "Responda 1 para atendente financeira ou 2 para pagar."); return true; }
      if (choice === 2) {
        const settings = await this.asaas.publicSettings(channel.tenantId);
        if (!settings.enabled || !settings.configured) {
          await this.sendBotReply(channel, chatId, conversationId, "A consulta financeira está temporariamente indisponível. Vou encaminhar você ao Financeiro.");
          await this.handoffGuided(channel, conversationId, chatId, "FINANCE", platform || null, "Financeiro · pagamento" + suffix);
          return true;
        }
        await this.prisma.department.upsert({
          where: { tenantId_key: { tenantId: channel.tenantId, key: "FINANCE" } },
          create: { tenantId: channel.tenantId, key: "FINANCE", name: "Financeiro", keywords: ["boleto", "pagamento", "fatura", "cobrança", "cobranca"] },
          update: {},
        });
        await this.prisma.conversation.update({
          where: { id: conversationId },
          data: { handlingMode: "BOT", botState: { flow: "ASAAS", step: "DOCUMENT", platform, sector: "FINANCE" } },
        });
        await this.sendBotReply(channel, chatId, conversationId, "Para consultar suas cobranças, envie o CPF ou CNPJ do titular. Pode enviar com pontos, traços ou espaços.\n\nDigite *cancelar* para sair.");
        return true;
      }
      await this.handoffGuided(channel, conversationId, chatId, "FINANCE", platform || null, "Financeiro" + suffix);
      return true;
    }
    if (step === "COMMERCIAL_TYPE") {
      if (choice !== 1 && choice !== 2) { await this.sendBotReply(channel, chatId, conversationId, "Responda 1 para Pessoa Física ou 2 para Pessoa Jurídica."); return true; }
      const key = choice === 1 ? "SALES_PF" : "SALES_PJ";
      await this.handoffGuided(channel, conversationId, chatId, key, null, choice === 1 ? "Comercial · Pessoa Física" : "Comercial · Pessoa Jurídica"); return true;
    }
    await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: {} } }); return false;
  }

  private async handoffGuided(channel: ChannelConnection, conversationId: string, chatId: string, key: string, platform: string | null, label: string): Promise<void> {
    const defaults = [
      { key: "FINANCE", name: "Financeiro", keywords: ["boleto", "pagamento", "fatura", "cobrança", "cobranca"] },
      { key: "SALES", name: "Comercial", keywords: ["preço", "preco", "vendas", "comercial"] },
      { key: "SUPPORT", name: "Suporte", keywords: ["problema", "erro", "ajuda", "suporte"] },
      { key: "ADMINISTRATION", name: "Administrativo", keywords: ["documento", "contrato", "cadastro"] },
    ];
    for (const department of defaults) {
      await this.prisma.department.upsert({
        where: { tenantId_key: { tenantId: channel.tenantId, key: department.key } },
        create: { tenantId: channel.tenantId, ...department },
        update: {},
      });
    }
    const specific = platform ? [platform + "_" + key, key + "_" + platform] : [];
    const fallback = key.startsWith("COMERCIAL_") ? ["SALES"] : [];
    const departments = await this.prisma.department.findMany({ where: { tenantId: channel.tenantId, isActive: true } });
    const destination = [...specific, key, ...fallback].map(candidate => departments.find(d => d.key.toUpperCase() === candidate)).find(Boolean) || null;
    await this.prisma.$transaction(async tx => {
      const current = await tx.conversation.findFirst({ where: { id: conversationId, tenantId: channel.tenantId }, select: { handlingMode: true, status: true } });
      await tx.conversation.update({ where: { id: conversationId }, data: { handlingMode: "HUMAN", departmentId: destination?.id ?? null, assigneeId: null, status: "OPEN", botState: { triageComplete: true, sector: key, platform, destinationKey: destination?.key ?? null } } });
      await tx.auditLog.create({ data: { tenantId: channel.tenantId, action: "conversation.guided_handoff", entityType: "conversation", entityId: conversationId, details: { fromHandlingMode: current?.handlingMode || "BOT", fromStatus: current?.status || null, toHandlingMode: "HUMAN", toStatus: "OPEN", sector: key, platform, destination: destination?.name || "Fila geral" } } });
    });
    await this.recordGuidedHandoffContext(channel.tenantId, conversationId, key, platform, label, destination?.name || "Fila geral");
    if (destination?.id) await this.distribution.assign(channel.tenantId, conversationId, destination.id);
    this.events.publish(channel.tenantId, "conversation.updated", { id: conversationId, handlingMode: "HUMAN", departmentId: destination?.id ?? null, status: "OPEN" });
    const missing = !destination ? " Não encontrei uma fila ativa configurada; a conversa ficou na fila geral." : "";
    await this.sendBotReply(channel, chatId, conversationId, "Certo! Encaminhei sua conversa: " + label + "." + missing + " Um atendente continuará por aqui. 🙌");
  }

  private async recordGuidedHandoffContext(tenantId: string, conversationId: string, sector: string, platform: string | null, label: string, destination: string): Promise<void> {
    await this.prisma.$transaction(async tx => {
      const conversation = await tx.conversation.findFirst({
        where: { id: conversationId, tenantId },
        include: { contact: { select: { name: true, phone: true } } },
      });
      if (!conversation) return;
      const latestInternal = await tx.message.findFirst({ where: { tenantId, conversationId, direction: "INTERNAL" }, orderBy: { occurredAt: "desc" }, select: { metadata: true } });
      const metadata = latestInternal?.metadata && typeof latestInternal.metadata === "object" && !Array.isArray(latestInternal.metadata) ? latestInternal.metadata as Record<string, unknown> : {};
      if (metadata.kind === "guided_handoff_context") return;
      const inbound = await tx.message.findFirst({ where: { tenantId, conversationId, direction: "INBOUND" }, orderBy: { occurredAt: "desc" }, select: { content: true } });
      const content = [
        "Contexto do transbordo",
        "Origem: chatbot guiado",
        "Motivo: " + label,
        "Setor: " + sector,
        platform ? "Plataforma: " + platform : "",
        "Destino: " + destination,
        conversation.contact?.name ? "Contato: " + conversation.contact.name : "",
        conversation.contact?.phone ? "Telefone: " + conversation.contact.phone : "",
        inbound?.content ? "Última mensagem do cliente: " + inbound.content.slice(0, 1000) : "",
      ].filter(Boolean).join("\n");
      await tx.message.create({ data: { tenantId, conversationId, direction: "INTERNAL", status: "SENT", content, contentType: "text", senderName: "Contexto do atendimento", metadata: { kind: "guided_handoff_context", sector, platform, destination } } });
      await tx.auditLog.create({ data: { tenantId, action: "conversation.guided_handoff_context", entityType: "conversation", entityId: conversationId, details: { sector, platform, destination } } });
    });
  }

  private async runMenuBot(channel: ChannelConnection, chatId: string, conversationId: string, isNewConversation: boolean, inboundText: string): Promise<void> {
    const current = await this.prisma.conversation.findFirst({ where: { id: conversationId, tenantId: channel.tenantId }, select: { botState: true, handlingMode: true } });
    if (!current || current.handlingMode !== "BOT" || chatId.endsWith("@g.us")) return;
    // Menu genérico nunca é fallback: só com opt-in explícito do canal + anexo CHATBOT + interruptores da empresa.
    const [tenant, attachmentRows] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: channel.tenantId }, select: { integrations: true } }),
      this.prisma.channelAttachment.findMany({ where: { channelConnectionId: channel.id, channelConnection: { tenantId: channel.tenantId, isActive: true } }, select: { service: true, attached: true } }),
    ]);
    const attached = new Set(attachmentRows.filter(a => a.attached).map(a => a.service));
    if (!genericMenuAllowed({ controls: resolveAutomationControls(tenant?.integrations), attached, channelSettings: channel.settings })) {
      await this.prisma.$transaction(async tx => {
        await tx.conversation.update({ where: { id: conversationId }, data: { handlingMode: "HUMAN", status: "OPEN", assigneeId: null } });
        await tx.auditLog.create({ data: { tenantId: channel.tenantId, action: "conversation.automation_disabled", entityType: "conversation", entityId: conversationId, details: { reason: "generic_menu_not_opted_in", decision: "human" } } });
      });
      this.events.publish(channel.tenantId, "conversation.updated", { id: conversationId, handlingMode: "HUMAN", assigneeId: null, status: "OPEN" });
      return;
    }
    if ((current.botState as Record<string, unknown> | null)?.flow === "ASAAS") { await this.runAsaasFlow(channel, chatId, conversationId, inboundText); return; }
    if (await this.runGuidedTriage(channel, chatId, conversationId, isNewConversation, inboundText)) return;
    if (await this.runAsaasFlow(channel, chatId, conversationId, inboundText)) return;
    const defaults = [
      { key: "FINANCE", name: "Financeiro", keywords: ["boleto", "pagamento", "fatura", "nota fiscal", "reembolso", "cobrança", "cobranca", "financeiro"] },
      { key: "SALES", name: "Comercial", keywords: ["preço", "preco", "orçamento", "orcamento", "comprar", "venda", "vendas", "plano", "comercial"] },
      { key: "SUPPORT", name: "Suporte", keywords: ["problema", "erro", "ajuda", "suporte", "não funciona", "nao funciona", "suporte técnico", "suporte tecnico"] },
      { key: "ADMINISTRATION", name: "Administrativo", keywords: ["documento", "contrato", "cadastro", "administrativo"] },
    ];
    try {
      for (const department of defaults) {
        await this.prisma.department.upsert({
          where: { tenantId_key: { tenantId: channel.tenantId, key: department.key } },
          create: { tenantId: channel.tenantId, ...department },
          update: {},
        });
      }
      const departments = await this.prisma.department.findMany({ where: { tenantId: channel.tenantId, isActive: true } });
      const normalized = inboundText.trim().toLocaleLowerCase("pt-BR");
      if (!departments.length) {
        await this.prisma.$transaction(async tx => {
          await tx.conversation.update({ where: { id: conversationId }, data: { handlingMode: "HUMAN", departmentId: null, assigneeId: null, status: "OPEN" } });
          await tx.auditLog.create({ data: { tenantId: channel.tenantId, action: "conversation.guided_handoff", entityType: "conversation", entityId: conversationId, details: { fromHandlingMode: "BOT", toHandlingMode: "HUMAN", toStatus: "OPEN", destination: "Fila geral", reason: "no_active_department" } } });
        });
        this.events.publish(channel.tenantId, "conversation.updated", { id: conversationId, handlingMode: "HUMAN", departmentId: null, assigneeId: null, status: "OPEN" });
        await this.sendBotReply(channel, chatId, conversationId, "Obrigado pela mensagem! Vou encaminhar você para a fila geral de atendimento. Um atendente continuará por aqui. 🙌");
        return;
      }
      departments.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      const options = departments.map((department, index) => `${index + 1}️⃣ ${department.name}`).join("\n");
      const numericChoice = /^\d+$/.test(normalized) ? Number(normalized) : 0;
      const chosen = (numericChoice > 0 ? departments[numericChoice - 1] : undefined)
        || departments.find((department) => normalized.length >= 3 && (
          normalized.includes(department.name.toLocaleLowerCase("pt-BR"))
          || department.key.toLocaleLowerCase("pt-BR") === normalized
          || department.keywords.some((keyword) => normalized.includes(keyword.toLocaleLowerCase("pt-BR")))
        ));
      const menu = `Olá! Sou o assistente virtual. 😊\n\nPara encaminhar você à equipe certa, escolha uma opção:\n${options}\n\nVocê também pode escrever brevemente o que precisa, e eu tentarei identificar a área.`;
      if (chosen) {
        await this.prisma.$transaction(async tx => {
          await tx.conversation.update({ where: { id: conversationId }, data: { handlingMode: "HUMAN", departmentId: chosen.id, status: "OPEN" } });
          await tx.auditLog.create({ data: { tenantId: channel.tenantId, action: "conversation.guided_handoff", entityType: "conversation", entityId: conversationId, details: { fromHandlingMode: "BOT", toHandlingMode: "HUMAN", toStatus: "OPEN", destination: chosen.name, departmentId: chosen.id, reason: "guided_triage" } } });
        });
        await this.distribution.assign(channel.tenantId, conversationId, chosen.id);
        this.events.publish(channel.tenantId, "conversation.updated", { id: conversationId, handlingMode: "HUMAN", departmentId: chosen.id, status: "OPEN" });
        await this.sendBotReply(channel, chatId, conversationId, `Certo! Estou encaminhando sua conversa para **${chosen.name}**. Um atendente continuará o atendimento por aqui. 🙌`);
      } else if (isNewConversation || /\b(menu|ajuda|atendente|humano|opções|opcoes)\b/.test(normalized)) {
        await this.sendBotReply(channel, chatId, conversationId, menu);
      } else {
        await this.sendBotReply(channel, chatId, conversationId, `Ainda não consegui identificar a área. Escolha uma opção:\n${options}`);
      }
    } catch (error) {
      this.logger.warn(`Bot inicial não conseguiu processar a conversa ${conversationId}: ${error instanceof Error ? error.message : "falha desconhecida"}`);
    }
  }

  private async runAsaasFlow(channel: ChannelConnection, chatId: string, conversationId: string, inboundText: string): Promise<boolean> {
    // Never expose billing information in a WhatsApp group, even if group traffic was explicitly enabled.
    if (chatId.endsWith("@g.us")) return false;
    const conversation = await this.prisma.conversation.findFirst({ where: { id: conversationId, tenantId: channel.tenantId }, select: { botState: true } });
    const rawState = conversation?.botState && typeof conversation.botState === "object" && !Array.isArray(conversation.botState)
      ? conversation.botState as Record<string, unknown> : {};
    const state = rawState.flow === "ASAAS" ? rawState : null;
    const text = inboundText.trim();
    const normalized = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
    const cancel = /^(cancelar|sair|menu)$/i.test(normalized);
    if (!state) {
      const departments = await this.prisma.department.findMany({ where: { tenantId: channel.tenantId, isActive: true } });
      departments.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      const numericChoice = /^\d+$/.test(normalized) ? Number(normalized) : 0;
      const chosenDepartment = numericChoice > 0 ? departments[numericChoice - 1] : undefined;
      const financeChoice = Boolean(chosenDepartment && (chosenDepartment.key.toLocaleLowerCase("pt-BR") === "financeiro" || chosenDepartment.name.toLocaleLowerCase("pt-BR").includes("finance")));
      if (!financeChoice && !/(financeiro|boleto|pix|pagar|pagamento|quitar|fatura|debito|débito|cobranca|cobrança|segunda via)/i.test(normalized)) return false;
      const settings = await this.asaas.publicSettings(channel.tenantId);
      if (!settings.enabled || !settings.configured) return false;
      await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: { flow: "ASAAS", step: "DOCUMENT" } } });
      await this.sendBotReply(channel, chatId, conversationId, "Claro! Posso consultar cobranças no Asaas e enviar boleto, linha digitável, Pix copia e cola ou a fatura disponível.\n\nPara proteger seus dados, envie o CPF ou CNPJ do titular (com ou sem pontuação). Digite *cancelar* para sair.");
      return true;
    }
    if (cancel) {
      await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: {} } });
      await this.sendBotReply(channel, chatId, conversationId, "Consulta financeira cancelada. Se precisar, escreva *financeiro* para começar novamente.");
      return true;
    }
    const step = String(state.step || "");
    if (step === "DOCUMENT") {
      let result: Awaited<ReturnType<AsaasService["openDebts"]>>;
      try { result = await this.asaas.openDebts(channel.tenantId, documentDigits(text), chatId.split("@")[0]); }
      catch (error) {
        const message = error instanceof Error ? error.message : "";
        const invalid = message.toLocaleLowerCase("pt-BR").includes("cpf/cnpj inválido");
        if (message.toLocaleLowerCase("pt-BR").includes("confirmar o telefone")) {
          const finance = await this.prisma.department.findFirst({ where: { tenantId: channel.tenantId, isActive: true, OR: [{ key: "FINANCE" }, { name: { contains: "finance", mode: "insensitive" } }] } });
          await this.prisma.conversation.update({ where: { id: conversationId }, data: { handlingMode: "HUMAN", departmentId: finance?.id ?? null, assigneeId: null, status: "OPEN", botState: {} } });
          if (finance?.id) await this.distribution.assign(channel.tenantId, conversationId, finance.id);
          this.events.publish(channel.tenantId, "conversation.updated", { id: conversationId, handlingMode: "HUMAN", departmentId: finance?.id ?? null, status: "OPEN" });
          await this.sendBotReply(channel, chatId, conversationId, "Por segurança, não consegui confirmar que este WhatsApp corresponde ao cadastro financeiro. Não vou exibir cobranças por aqui. Encaminhei a conversa para o Financeiro verificar sua identidade. 🙌");
          return true;
        }
        await this.sendBotReply(channel, chatId, conversationId, invalid ? "O CPF/CNPJ não passou na validação. Confira os números e tente novamente, ou digite *cancelar*." : "Não consegui consultar o Asaas neste momento. Confira o documento e tente novamente mais tarde, ou digite *cancelar*.");
        return true;
      }
      const environmentNote = result.environment === "SANDBOX" ? "🧪 TESTE · ambiente Sandbox; nenhuma cobrança real será feita.\n\n" : "";
      if (!result.debts.length) {
        await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: { flow: "ASAAS", step: "NO_DEBTS" } } });
        await this.sendBotReply(channel, chatId, conversationId, environmentNote + "Não encontrei cobranças em aberto para esse documento.\n\n1. Falar com o Financeiro\n2. Consultar outro documento\n\nDigite *cancelar* para sair.");
        return true;
      }
      const debts = result.debts.slice(0, 10).map((debt) => ({ id: debt.id, value: Number(debt.value), dueDate: debt.dueDate, status: debt.status, description: debt.description || "Cobrança" }));
      await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: { flow: "ASAAS", step: "PICK_DEBT", debts } } });
      const lines = debts.map((debt, index) => `${index + 1}. ${debt.description} — ${debt.value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} — venc. ${formatDateBR(debt.dueDate) || "não informado"}${debt.status === "OVERDUE" ? " (vencida)" : ""}`);
      await this.sendBotReply(channel, chatId, conversationId, environmentNote + `Encontrei estas cobranças em aberto:\n\n${lines.join("\n")}\n\nResponda com o número da cobrança desejada.`);
      return true;
    }
    if (step === "NO_DEBTS") {
      if (/^2$/.test(normalized)) {
        await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: { flow: "ASAAS", step: "DOCUMENT" } } });
        await this.sendBotReply(channel, chatId, conversationId, "Envie o CPF ou CNPJ do titular (com ou sem pontuação).");
      } else if (/^1$/.test(normalized)) {
        const finance = await this.prisma.department.findFirst({ where: { tenantId: channel.tenantId, isActive: true, OR: [{ key: "FINANCE" }, { name: { contains: "finance", mode: "insensitive" } }] } });
        await this.prisma.conversation.update({ where: { id: conversationId }, data: { handlingMode: "HUMAN", departmentId: finance?.id ?? null, assigneeId: null, status: "OPEN", botState: {} } });
          if (finance?.id) await this.distribution.assign(channel.tenantId, conversationId, finance.id);
        this.events.publish(channel.tenantId, "conversation.updated", { id: conversationId, handlingMode: "HUMAN", departmentId: finance?.id ?? null, status: "OPEN" });
        await this.sendBotReply(channel, chatId, conversationId, "Certo! Vou encaminhar sua conversa para o Financeiro. Um atendente continuará por aqui. 🙌");
      } else await this.sendBotReply(channel, chatId, conversationId, "Responda 1 para falar com o Financeiro ou 2 para consultar outro documento.");
      return true;
    }
    if (step === "PICK_DEBT") {
      const debts = Array.isArray(state.debts) ? state.debts as Array<{ id: string; value: number; dueDate: string; description: string; status: string }> : [];
      const choice = /^\d+$/.test(normalized) ? Number(normalized) : 0;
      if (choice < 1 || choice > debts.length) {
        await this.sendBotReply(channel, chatId, conversationId, "Número inválido. Responda com um dos números da lista, ou digite *cancelar*.");
        return true;
      }
      const debt = debts[choice - 1];
      if (!debt) {
        await this.sendBotReply(channel, chatId, conversationId, "Não consegui localizar essa cobrança. Envie o número novamente.");
        return true;
      }
      await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: { ...state, step: "PAYMENT_METHOD", selectedDebt: debt } as any } });
      await this.sendBotReply(channel, chatId, conversationId, `Cobrança selecionada: ${debt.value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} — venc. ${formatDateBR(debt.dueDate) || "não informado"}.\n\nEscolha a forma de pagamento:\n1. Boleto / PDF\n2. Linha digitável\n3. Pix copia e cola\n4. Fatura completa (outras formas disponíveis no Asaas)`);
      return true;
    }
    if (step === "PAYMENT_METHOD") {
      const choice = Number(normalized);
      if (![1, 2, 3, 4].includes(choice)) {
        await this.sendBotReply(channel, chatId, conversationId, "Escolha 1 para boleto, 2 para linha digitável, 3 para Pix ou 4 para fatura completa.");
        return true;
      }
      const selected = state.selectedDebt && typeof state.selectedDebt === "object" ? state.selectedDebt as { id: string; value: number; dueDate: string } : null;
      if (!selected) {
        await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: {} } });
        await this.sendBotReply(channel, chatId, conversationId, "A seleção expirou. Escreva *financeiro* para iniciar novamente.");
        return true;
      }
      try {
        const detail = await this.asaas.paymentDetails(channel.tenantId, selected.id);
        const conversationRecord = await this.prisma.conversation.findFirst({ where: { id: conversationId, tenantId: channel.tenantId }, select: { contactId: true } });
        if (conversationRecord) {
          await this.prisma.payment.upsert({
            where: { tenantId_provider_externalId: { tenantId: channel.tenantId, provider: "ASAAS", externalId: detail.id } },
            create: { tenantId: channel.tenantId, conversationId, contactId: conversationRecord.contactId, provider: "ASAAS", externalId: detail.id, amount: detail.value, status: detail.status || "PENDING", billingType: ({ 1: "BOLETO", 2: "BOLETO_LINE", 3: "PIX", 4: "INVOICE" } as Record<number, string>)[choice], invoiceUrl: detail.invoiceUrl, bankSlipUrl: detail.bankSlipUrl, pixPayload: detail.pixPayload, environment: detail.environment },
            update: { amount: detail.value, status: detail.status || "PENDING", billingType: ({ 1: "BOLETO", 2: "BOLETO_LINE", 3: "PIX", 4: "INVOICE" } as Record<number, string>)[choice], invoiceUrl: detail.invoiceUrl, bankSlipUrl: detail.bankSlipUrl, pixPayload: detail.pixPayload, environment: detail.environment },
          });
        }
        const heading = (detail.environment === "SANDBOX" ? "🧪 TESTE · Sandbox, sem pagamento real\n" : "") + `Cobrança de ${detail.value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} — venc. ${formatDateBR(detail.dueDate || selected.dueDate) || "não informado"}`;
        let response = heading;
        if (choice === 1) response += "\n\nBoleto / PDF: " + (detail.bankSlipUrl || detail.invoiceUrl || "O boleto não está disponível nesta cobrança.");
        else if (choice === 2) response += "\n\nLinha digitável: " + (detail.identificationField || "Não disponibilizada pelo Asaas. Use a fatura: " + (detail.invoiceUrl || "indisponível"));
        else if (choice === 3) response += "\n\nPix copia e cola:\n" + (detail.pixPayload || "Pix não está disponível para esta cobrança. Fatura: " + (detail.invoiceUrl || "indisponível"));
        else response += "\n\nFatura completa: " + (detail.invoiceUrl || "Não disponibilizada pelo Asaas.");
        if (detail.invoiceUrl && choice !== 4) response += "\n\nOutras formas de pagamento: " + detail.invoiceUrl;
        await this.sendBotReply(channel, chatId, conversationId, response);
        await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: {} } });
      } catch {
        const finance = await this.prisma.department.findFirst({ where: { tenantId: channel.tenantId, isActive: true, OR: [{ key: "FINANCE" }, { name: { contains: "finance", mode: "insensitive" } }] } });
        await this.prisma.conversation.update({ where: { id: conversationId }, data: { handlingMode: "HUMAN", departmentId: finance?.id ?? null, assigneeId: null, status: "OPEN", botState: {} } });
          if (finance?.id) await this.distribution.assign(channel.tenantId, conversationId, finance.id);
        this.events.publish(channel.tenantId, "conversation.updated", { id: conversationId, handlingMode: "HUMAN", departmentId: finance?.id ?? null, status: "OPEN" });
        await this.sendBotReply(channel, chatId, conversationId, "Não consegui obter os dados de pagamento agora. Encaminhei sua conversa para o Financeiro verificar. Um atendente continuará por aqui.");
      }
      return true;
    }
    await this.prisma.conversation.update({ where: { id: conversationId }, data: { botState: {} } });
    return false;
  }

  private async sendBotReply(channel: { id: string; tenantId: string; sessionName: string } & Parameters<WahaService["sendText"]>[0], chatId: string, conversationId: string, content: string): Promise<void> {
    const queued = await this.prisma.message.create({
      data: { tenantId: channel.tenantId, conversationId, direction: "OUTBOUND", status: "QUEUED", content, contentType: "text", senderName: "Assistente virtual", metadata: { provider: "WAHA", bot: true } },
    });
    this.events.publish(channel.tenantId, "message.queued", { conversationId, message: { id: queued.id, direction: queued.direction, status: queued.status, content: queued.content } });
    try {
      const providerMessageId = await this.waha.sendText(channel, chatId, content);
      const sent = await this.prisma.message.update({ where: { id: queued.id }, data: { status: "SENT", providerMessageId } });
      await this.prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: sent.occurredAt } });
      this.events.publish(channel.tenantId, "message.sent", { conversationId, message: { id: sent.id, direction: sent.direction, status: sent.status, content: sent.content, occurredAt: sent.occurredAt.toISOString() } });
    } catch {
      const failed = await this.prisma.message.update({ where: { id: queued.id }, data: { status: "FAILED", metadata: { provider: "WAHA", bot: true, errorCode: "BOT_SEND_FAILED" } } });
      this.events.publish(channel.tenantId, "message.failed", { conversationId, message: { id: failed.id, status: failed.status, content: failed.content } });
    }
  }

  private providerMessageId(value: unknown): string | null {
    if (typeof value === "string") return value;
    if (value && typeof value === "object" && "_serialized" in value) {
      const serialized = (value as { _serialized?: unknown })._serialized;
      return typeof serialized === "string" ? serialized : null;
    }
    return null;
  }
}

