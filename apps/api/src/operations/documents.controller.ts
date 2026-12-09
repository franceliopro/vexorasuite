import { assertConversationClaim, lockConversationClaim } from "./conversation-claim";
import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";

import { PrismaService } from "../prisma/prisma.service";
import { AuthGuard } from "../auth/auth.guard";
import { AuthenticatedRequest } from "../auth/auth.types";
import { administrative } from "../auth/module-policy";
import { MailService } from "../mail/mail.service";
import { WahaService } from "./waha.service";
import { EventsService } from "./events.service";

import {
  KINDS,

  MAX_BODY,
  parseVariables,
  object,
  trim,
  renderTemplate,
  missingKeys,
  contactAutofill,
  AUTOMATIC_KEYS,
  companyAutofill,
  companyHeader,
  buildPdf,
  validateTemplateSync,
  documentPreview,
  parseDocumentHeader,
} from "./document-helpers";
import { documentSeedsForSegment } from "./document-seeds";
import { segmentIdFromIntegrations } from "./business-templates";

@Controller("documents")
@UseGuards(AuthGuard)
export class DocumentsController {
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService, private readonly waha: WahaService, private readonly events: EventsService) {}

  private adminOnly(req: AuthenticatedRequest) {
    if (!administrative(req.user.role)) throw new ForbiddenException("Somente administradores gerenciam modelos de documentos.");
  }

  private async companyHeaderFor(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, integrations: true } });
    return tenant ? companyHeader(tenant.integrations, tenant.name) : null;
  }

  private cleanBody(value: unknown) {
    const body = trim(value, MAX_BODY);
    if (body.length < 20) throw new BadRequestException("O conteúdo do modelo é muito curto.");
    if (/<script\b/i.test(body)) throw new BadRequestException("O modelo não pode conter scripts.");
    return body;
  }

  private formatCatalogMoney(cents: number, currency: string) {
    try {
      return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(cents / 100);
    } catch {
      return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
    }
  }

  private async resolveTemplate(tenantId: string, templateId: string, kindRaw: unknown) {
    const explicit = templateId.trim();
    const include = { tenant: { select: { name: true } } };
    if (explicit) {
      const template = await this.prisma.documentTemplate.findFirst({ where: { id: explicit, tenantId }, include });
      if (!template) throw new NotFoundException("Modelo não encontrado.");
      return template;
    }
    const kind = typeof kindRaw === "string" && KINDS.has(kindRaw) ? kindRaw : "QUOTE";
    const template = await this.prisma.documentTemplate.findFirst({
      where: { tenantId, kind },
      orderBy: { createdAt: "asc" },
      include,
    });
    if (!template) throw new BadRequestException(`Nenhum modelo ${kind} cadastrado nesta empresa.`);
    return template;
  }

  private async catalogValues(tenantId: string, input: any, templateKind: string) {
    const requested = new Map<string, number>();
    const raw = Array.isArray(input?.catalogItems) ? input.catalogItems : [];
    for (const entry of raw) {
      const id = typeof entry?.id === "string" ? entry.id.trim() : "";
      if (!id) continue;
      const parsed = Number(entry?.quantity);
      const quantity = Number.isFinite(parsed) ? Math.min(1000, Math.max(1, Math.round(parsed))) : 1;
      requested.set(id, (requested.get(id) ?? 0) + quantity);
    }
    if (!requested.size) return null;

    const items = await this.prisma.catalogItem.findMany({
      where: { tenantId, id: { in: [...requested.keys()] }, active: true },
      select: { id: true, kind: true, name: true, description: true, sku: true, priceCents: true, currency: true, unit: true, category: true },
    });
    if (items.length !== requested.size) throw new BadRequestException("Algum item do catálogo não está disponível nesta empresa.");

    const rows = [...requested.entries()].map(([id, quantity]) => {
      const item = items.find((candidate) => candidate.id === id)!;
      return { item, quantity, lineTotalCents: item.priceCents * quantity };
    });
    const currencies = [...new Set(rows.map((row) => row.item.currency || "BRL"))];
    if (currencies.length > 1) throw new BadRequestException("Itens com moedas diferentes não podem ser orçados juntos.");
    const currency = currencies[0] || "BRL";
    const totalCents = rows.reduce((sum, row) => sum + row.lineTotalCents, 0);
    const scope = rows
      .map((row) => {
        const details = [row.item.sku, row.item.unit, row.item.description].filter((value) => typeof value === "string" && value.trim()).join(" · ");
        return `• ${row.quantity}x ${row.item.name}${details ? ` (${details})` : ""} — ${this.formatCatalogMoney(row.lineTotalCents, row.item.currency || currency)}`;
      })
      .join("\n");

    return {
      values: {
        objetivo: templateKind === "QUOTE" ? "Orçamento de produtos e serviços" : "Produtos e serviços do catálogo",
        escopo: scope,
        valor: this.formatCatalogMoney(totalCents, currency),
        prazo: "A definir com o cliente",
        forma_pagamento: "A definir com o cliente",
      },
      snapshot: rows.map((row) => ({
        id: row.item.id,
        name: row.item.name,
        kind: row.item.kind,
        sku: row.item.sku,
        category: row.item.category,
        unit: row.item.unit,
        currency: row.item.currency,
        unitPriceCents: row.item.priceCents,
        quantity: row.quantity,
        lineTotalCents: row.lineTotalCents,
      })),
    };
  }

  @Get("templates")
  async listTemplates(@Req() req: AuthenticatedRequest, @Query("kind") kind?: string) {
    const where: any = { tenantId: req.user.tenantId };
    if (kind && KINDS.has(kind)) where.kind = kind;
    const templates = await this.prisma.documentTemplate.findMany({ where, orderBy: [{ kind: "asc" }, { name: "asc" }] });
    return { templates };
  }

  @Post("templates")
  async createTemplate(@Req() req: AuthenticatedRequest, @Body() input: any) {
    this.adminOnly(req);
    const kind = typeof input?.kind === "string" && KINDS.has(input.kind) ? input.kind : "QUOTE";
    const name = trim(input?.name, 120);
    if (name.length < 3) throw new BadRequestException("Dê um nome ao modelo.");
    const description = trim(input?.description, 240);
    const variables = parseVariables(input?.variables ?? []);
    const body = this.cleanBody(input?.body);
    validateTemplateSync(body, variables);
    const template = await this.prisma.documentTemplate.create({
      data: { tenantId: req.user.tenantId, kind, name, description, variables, body, header: (parseDocumentHeader(input?.header) ?? undefined) as any },
      select: { id: true, kind: true, name: true, description: true, variables: true, header: true },
    });
    return { template };
  }

  @Get("templates/:id")
  async templateDetail(@Req() req: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string) {
    const template = await this.prisma.documentTemplate.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { id: true, kind: true, name: true, description: true, variables: true, body: true, header: true, createdAt: true, updatedAt: true },
    });
    if (!template) throw new NotFoundException("Modelo não encontrado.");
    return { template };
  }

  @Put("templates/:id")
  async updateTemplate(@Req() req: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: any) {
    this.adminOnly(req);
    const existing = await this.prisma.documentTemplate.findFirst({ where: { id, tenantId: req.user.tenantId }, select: { id: true, body: true, variables: true } });
    if (!existing) throw new NotFoundException("Modelo não encontrado.");
    const data: any = {};
    if (input?.kind !== undefined) {
      if (!KINDS.has(String(input.kind))) throw new BadRequestException("Tipo inválido.");
      data.kind = input.kind;
    }
    if (input?.name !== undefined) {
      const name = trim(input.name, 120);
      if (name.length < 3) throw new BadRequestException("Dê um nome ao modelo.");
      data.name = name;
    }
    if (input?.description !== undefined) data.description = trim(input.description, 240);
    if (input?.variables !== undefined) data.variables = parseVariables(input.variables);
    if (input?.body !== undefined) data.body = this.cleanBody(input.body);
    if (input?.header !== undefined) data.header = parseDocumentHeader(input.header);
    if (data.body !== undefined || data.variables !== undefined) {
      const nextVariables = data.variables ?? (Array.isArray(existing.variables) ? existing.variables : []);
      validateTemplateSync(data.body ?? existing.body, nextVariables);
    }
    const template = await this.prisma.documentTemplate.update({ where: { id }, data, select: { id: true, kind: true, name: true, description: true, variables: true, header: true } });
    return { template };
  }

  @Delete("templates/:id")
  async deleteTemplate(@Req() req: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string) {
    this.adminOnly(req);
    const used = await this.prisma.generatedDocument.count({ where: { tenantId: req.user.tenantId, templateId: id } });
    if (used > 0) throw new BadRequestException("Não é possível excluir: há documentos já gerados com este modelo.");
    await this.prisma.documentTemplate.deleteMany({ where: { id, tenantId: req.user.tenantId } });
    return { deleted: true };
  }

  @Post("templates/seed")
  async seedTemplates(@Req() req: AuthenticatedRequest) {
    this.adminOnly(req);
    const tenant = await this.prisma.tenant.findUnique({ where: { id: req.user.tenantId }, select: { integrations: true } });
    const segmentId = segmentIdFromIntegrations(tenant?.integrations);
    const seeds = documentSeedsForSegment(segmentId);
    const created: any[] = [];
    for (const seed of seeds) {
      const exists = await this.prisma.documentTemplate.findFirst({ where: { tenantId: req.user.tenantId, kind: seed.kind, name: seed.name }, select: { id: true, body: true } });
      if (exists) {
        // Ficha Faeter antiga (seed anterior) é atualizada para o modelo
        // oficial; modelo já no formato novo não é sobrescrito.
        if (segmentId === "school" && seed.kind === "STUDENT_FORM" && !String(exists.body || "").includes("RG/Órgão Expedidor:")) {
          await this.prisma.documentTemplate.update({ where: { id: exists.id }, data: { description: seed.description, variables: seed.variables as any, body: seed.body, header: seed.header as any } });
          created.push({ kind: seed.kind, name: seed.name, skipped: false, updated: true });
          continue;
        }
        created.push({ kind: seed.kind, name: seed.name, skipped: true });
        continue;
      }
      if (segmentId === "school" && seed.name === "Cursos Teológicos") {
        const legacy = await this.prisma.documentTemplate.findFirst({ where: { tenantId: req.user.tenantId, kind: seed.kind, name: "Cursos Soltos" }, select: { id: true } });
        if (legacy) {
          await this.prisma.documentTemplate.update({ where: { id: legacy.id }, data: { name: seed.name, description: seed.description, body: seed.body } });
          created.push({ kind: seed.kind, name: seed.name, skipped: false, updated: true });
          continue;
        }
      }
      const template = await this.prisma.documentTemplate.create({
        data: { tenantId: req.user.tenantId, ...seed } as any,
        select: { id: true, kind: true, name: true },
      });
      created.push({ ...template, skipped: false });
    }
    return { created };
  }

  @Get("recent")
  async listRecent(@Req() req: AuthenticatedRequest, @Query("kind") kind?: string, @Query("limit") limitRaw?: string) {
    const limit = Math.max(1, Math.min(50, Number.parseInt(limitRaw || "20", 10) || 20));
    const where: any = { tenantId: req.user.tenantId };
    if (kind && KINDS.has(kind)) where.kind = kind;
    const documents = await this.prisma.generatedDocument.findMany({
      where,
      select: { id: true, name: true, kind: true, contactName: true, sentAt: true, sentTo: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return { documents };
  }

  /** Monta valores (contato/empresa/catálogo/manual) sem gravar nada. */
  private async prepareDocument(req: AuthenticatedRequest, input: any) {
    const templateId = typeof input?.templateId === "string" ? input.templateId : "";
    const template = await this.resolveTemplate(req.user.tenantId, templateId, input?.kind);
    const contactId = typeof input?.contactId === "string" ? input.contactId : "";
    let contact: any = null;
    if (contactId) {
      contact = await this.prisma.contact.findFirst({ where: { id: contactId, tenantId: req.user.tenantId }, select: { id: true, name: true, phone: true, email: true, metadata: true } });
      if (!contact) throw new NotFoundException("Contato não encontrado nesta empresa.");
    }
    const variables = Array.isArray(template.variables) ? (template.variables as Array<{ key: string; required?: boolean; label?: string; group?: string; source?: string }>) : [];
    const manual = object(input?.values);
    const tenantInfo = await this.prisma.tenant.findUnique({ where: { id: req.user.tenantId }, select: { name: true, integrations: true } });
    const merged: Record<string, string> = {};
    const origins: Record<string, string> = {};
    const apply = (values: Record<string, string>, source: string) => {
      for (const [key, value] of Object.entries(values)) {
        if (value) { merged[key] = value; origins[key] = source; }
      }
    };
    apply(contactAutofill(contact), "contato");
    for (const key of Object.keys(manual)) {
      // Variável automática da empresa/sistema nunca aceita valor manual:
      // empresa vigente (tenant atual) sempre vence, sem vazar outra empresa.
      if (AUTOMATIC_KEYS.has(key.toLowerCase())) continue;
      const value = trim(manual[key], 4000);
      if (value) { merged[key.toLowerCase()] = value; origins[key.toLowerCase()] = "manual"; }
    }
    apply(companyAutofill(tenantInfo?.integrations, tenantInfo?.name || ""), "empresa");
    const catalog = await this.catalogValues(req.user.tenantId, input, template.kind);
    if (catalog) apply(catalog.values, "catalogo");
    const today = new Date().toLocaleDateString("pt-BR");
    if (!merged.data) { merged.data = today; origins.data = "sistema"; }
    if (!merged.documento && !merged.protocolo) { merged.documento = String(Math.floor(Math.random() * 900000) + 100000); origins.documento = "sistema"; }
    if (contact?.name && !merged.nome_cliente) { merged.nome_cliente = String(contact.name); origins.nome_cliente = "contato"; }
    return { template, contact, variables, merged, origins, catalog };
  }

  /** Prévia completa sem gravar: texto, faltantes e origem de cada dado. */
  @Post("preview")
  async preview(@Req() req: AuthenticatedRequest, @Body() input: any) {
    const { template, variables, merged, origins } = await this.prepareDocument(req, input);
    return { preview: documentPreview(template.body, variables, merged, origins) };
  }

  @Post("generate")
  async generate(@Req() req: AuthenticatedRequest, @Body() input: any) {
    const { template, contact, variables, merged, catalog } = await this.prepareDocument(req, input);
    const missing = missingKeys(template.body, merged);
    if (missing.length) {
      const required = variables.filter((v) => v.required && missing.includes(v.key));
      if (required.length) throw new BadRequestException("Preencha: " + required.map((v) => v.label || v.key).join(", "));
    }
    const content = renderTemplate(template.body, merged);
    const documentValues: Record<string, any> = { ...merged, ...(catalog ? { catalogItems: catalog.snapshot } : {}), ...((template as any).header ? { __header: (template as any).header } : {}) };
    const document = await this.prisma.generatedDocument.create({
      data: {
        tenantId: req.user.tenantId,
        templateId: template.id,
        name: template.name,
        kind: template.kind,
        contactId: contact?.id ?? null,
        contactName: contact?.name ? String(contact.name).slice(0, 160) : null,
        values: documentValues as any,
        content,
      },
      select: { id: true, name: true, kind: true, contactName: true, createdAt: true },
    });
    return { document: { ...document, content, values: documentValues } };
  }

  @Get(":id")
  async detail(@Req() req: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string) {
    const document = await this.prisma.generatedDocument.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { id: true, name: true, kind: true, contactName: true, values: true, content: true, sentAt: true, sentTo: true, createdAt: true },
    });
    if (!document) throw new NotFoundException("Documento não encontrado.");
    return { document };
  }

  @Get(":id/pdf")
  async pdf(@Req() req: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Res() res: Response) {
    const document = await this.prisma.generatedDocument.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { name: true, content: true, values: true },
    });
    if (!document) throw new NotFoundException("Documento não encontrado.");
    const pdf = await buildPdf(document.name, document.content, await this.companyHeaderFor(req.user.tenantId), { headerConfig: parseDocumentHeader((document.values as any)?.__header), values: (document.values as any) ?? {} });
    res.setHeader("content-type", "application/pdf");
    res.setHeader("content-disposition", `attachment; filename="${document.name.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 80)}.pdf"`);
    res.send(pdf);
  }

  @Post(":id/send-whatsapp")
  async sendWhatsapp(@Req() req: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: any) {
    const conversationId = typeof input?.conversationId === "string" ? input.conversationId.trim() : "";
    if (!conversationId) throw new BadRequestException("Informe a conversa para enviar o documento.");
    const document = await this.prisma.generatedDocument.findFirst({ where: { id, tenantId: req.user.tenantId } });
    if (!document) throw new NotFoundException("Documento não encontrado.");
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId: req.user.tenantId, deletedAt: null, archivedAt: null },
      select: {
        id: true,
        assigneeId: true, claimedById: true, handlingMode: true, status: true,
        contact: { select: { externalId: true, phone: true, name: true } },
        channelConnection: { select: { id: true, provider: true, isActive: true } },
      },
    });
    if (!conversation) throw new NotFoundException("Conversa não encontrada nesta empresa.");
    assertConversationClaim(conversation, req.user.sub);
    if (!conversation.channelConnection || conversation.channelConnection.provider !== "WAHA" || !conversation.channelConnection.isActive) {
      throw new BadRequestException("O envio pelo WhatsApp exige um canal WAHA ativo para esta conversa.");
    }
    const externalId = conversation.contact.externalId ?? "";
    const chatId = externalId.includes("@") ? externalId : conversation.contact.phone ? `${conversation.contact.phone.replace(/\D/g, "")}@c.us` : null;
    if (!chatId) throw new BadRequestException("O contato não possui um identificador WhatsApp válido.");
    const pdf = await buildPdf(document.name, document.content, await this.companyHeaderFor(req.user.tenantId), { headerConfig: parseDocumentHeader((document.values as any)?.__header), values: (document.values as any) ?? {} });
    const base64 = pdf.toString("base64");
    const filename = document.name.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 80) + ".pdf";
    const member = await this.prisma.membership.findFirst({ where: { tenantId: req.user.tenantId, userId: req.user.sub }, select: { knownBy: true } });
    const senderName = (typeof member?.knownBy === "string" && member.knownBy.trim()) || "Atendimento";
    const queued = await this.prisma.$transaction(async tx => {
      await lockConversationClaim(tx, req.user.tenantId, conversation.id, req.user.sub);
      return tx.message.create({
        data: {
        tenantId: req.user.tenantId,
        conversationId: conversation.id,
        direction: "OUTBOUND",
        status: "QUEUED",
        contentType: "file",
        content: document.name,
        senderName,
        metadata: { provider: "WAHA", documentId: document.id, filename, mimetype: "application/pdf" },
      },
        select: { id: true, conversationId: true, direction: true, status: true, content: true },
      });
    });
    this.events.publish(req.user.tenantId, "message.queued", { conversationId: queued.conversationId, message: queued });
    try {
      const providerMessageId = await this.waha.sendMedia(conversation.channelConnection as any, chatId, "file", { mimetype: "application/pdf", filename, base64, caption: document.name });
      const sent = await this.prisma.message.update({ where: { id: queued.id }, data: { status: "SENT", providerMessageId }, select: { id: true, status: true, providerMessageId: true } });
      await this.prisma.generatedDocument.update({ where: { id: document.id }, data: { sentAt: new Date(), sentTo: chatId.startsWith("@g") ? "whatsapp:grupo" : `whatsapp:${chatId}` } });
      this.events.publish(req.user.tenantId, "message.sent", { conversationId: queued.conversationId, messageId: sent.id });
      return { sent: true, providerMessageId };
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 300) : "";
      const failed = await this.prisma.message.update({ where: { id: queued.id }, data: { status: "FAILED", metadata: { provider: "WAHA", documentId: document.id, filename, errorCode: "SEND_FAILED", providerDetail: detail || null } }, select: { id: true, status: true } });
      this.events.publish(req.user.tenantId, "message.failed", { conversationId: queued.conversationId, messageId: failed.id });
      throw new BadGatewayException("A mensagem não foi enviada." + (detail ? " " + detail : ""));
    }
  }

  @Post(":id/send")
  async send(@Req() req: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() input: any) {
    const to = typeof input?.email === "string" ? input.email.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new BadRequestException("Informe um e-mail de destino válido.");
    const document = await this.prisma.generatedDocument.findFirst({
      where: { id, tenantId: req.user.tenantId },
    });
    if (!document) throw new NotFoundException("Documento não encontrado.");
    if (!this.mail.configured) {
      throw new BadRequestException("O envio por e-mail está indisponível nesta instalação. Use o botão Baixar PDF e envie manualmente.");
    }
    const pdf = await buildPdf(document.name, document.content, await this.companyHeaderFor(req.user.tenantId), { headerConfig: parseDocumentHeader((document.values as any)?.__header), values: (document.values as any) ?? {} });
    const result = await this.mail.send({
      to,
      subject: document.name,
      text: document.content,
      html: `<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;color:#16243a;background:#f1f4f8;margin:0"><div style="max-width:640px;margin:24px auto;background:#fff;border-radius:12px;padding:24px"><h1 style="font-size:20px;margin:0 0 12px">${document.name}</h1><pre style="white-space:pre-wrap;font-family:inherit;line-height:1.5;margin:0">${document.content.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre></div></body></html>`,
      attachments: [{ filename: document.name.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 80) + ".pdf", content: pdf, contentType: "application/pdf" }],
    });
    if (!result.delivered) {
      return { sent: false, reason: result.reason ?? "O servidor de e-mail não aceitou a mensagem.", sentTo: to };
    }
    const updated = await this.prisma.generatedDocument.update({ where: { id: document.id }, data: { sentAt: new Date(), sentTo: to }, select: { id: true, sentAt: true, sentTo: true } });
    return { sent: true, ...updated };
  }
}
