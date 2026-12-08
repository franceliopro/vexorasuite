import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  GoneException,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";

import { PrismaService } from "../prisma/prisma.service";
import { AuthGuard, Public } from "../auth/auth.guard";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { administrative } from "../auth/module-policy";
import { EventsService } from "./events.service";
import {
  AUTOMATIC_LABELS,
  companyAutofill,
  companyHeader,
  contactAutofill,
  object,
  trim,
} from "./document-helpers";
import {
  FORM_LINK_MESSAGES,
  cleanFormAnswers,
  createFormToken,
  effectiveSource,
  formLinkState,
  formNextStep,
  formPreview,
  formQuestions,
  hashFormToken,
  isFormTokenShape,
  missingTeamValues,
  renderFormDocument,
  type FormVariable,
} from "./document-form";
import {
  applyLeadAttribution,
  leadIdentityKeys,
  normalizeEmail,
  normalizePhoneDigits,
} from "./lead-foundation";

/**
 * Formulário público do cliente ligado ao modelo de contrato/documento.
 * A equipe gera o link a partir do modelo (Documentos), o cliente responde
 * só o que é dele, confere a prévia completa e envia com consentimento.
 * O envio cria/atualiza o lead sem duplicar (mesma fundação da Fatia 0),
 * gera o documento e deixa assinatura/pagamento como próximo passo —
 * nunca finge que assinou ou pagou. O fluxo escolar /m/[token] é outro
 * caminho e não é tocado aqui.
 */
@Controller("documents")
@UseGuards(AuthGuard)
export class DocumentFormController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {}

  private adminOnly(req: AuthenticatedRequest) {
    if (!administrative(req.user.role)) {
      throw new ForbiddenException("Somente administradores gerenciam links de formulário.");
    }
  }

  private variablesOf(template: { variables: unknown }): FormVariable[] {
    return Array.isArray(template.variables)
      ? (template.variables as FormVariable[])
      : [];
  }

  private async templateFor(tenantId: string, templateId: string) {
    const template = await this.prisma.documentTemplate.findFirst({
      where: { id: templateId, tenantId },
    });
    if (!template) throw new NotFoundException("Modelo não encontrado nesta empresa.");
    return template;
  }

  private async contactFor(tenantId: string, contactId: string | null) {
    if (!contactId) return null;
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, tenantId },
      select: { id: true, name: true, phone: true, email: true, metadata: true },
    });
    if (!contact) throw new NotFoundException("Contato não encontrado nesta empresa.");
    return contact;
  }

  /** Valores que já existem antes do cliente responder (empresa/contato/equipe). */
  private async knownValues(
    tenantId: string,
    contact: { name: string; phone: string | null; email: string | null; metadata: unknown } | null,
    preset: Record<string, string>,
  ) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true, integrations: true },
    });
    const company = companyAutofill(tenant?.integrations, tenant?.name || "");
    const contactValues = contactAutofill(contact);
    return {
      tenantName: tenant?.name || "",
      header: companyHeader(tenant?.integrations, tenant?.name || ""),
      company,
      contact: contactValues,
      filled: { ...contactValues, ...company, ...preset },
    };
  }

  private cleanPreset(variables: FormVariable[], input: unknown) {
    const raw = object(input);
    const declared = new Map(variables.map((v) => [v.key.toLowerCase(), v]));
    const preset: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) {
      const variable = declared.get(key.toLowerCase());
      if (!variable) continue;
      const source = effectiveSource(variable);
      if (source === "empresa" || source === "sistema") continue;
      const clean = trim(value, 4000);
      if (clean) preset[key.toLowerCase()] = clean;
    }
    return preset;
  }

  @Post("templates/:id/form-links")
  async createLink(
    @Req() req: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) templateId: string,
    @Body() input: any,
  ) {
    this.adminOnly(req);
    const template = await this.templateFor(req.user.tenantId, templateId);
    const variables = this.variablesOf(template);
    const contactId = typeof input?.contactId === "string" && input.contactId.trim()
      ? input.contactId.trim()
      : null;
    const contact = await this.contactFor(req.user.tenantId, contactId);
    const preset = this.cleanPreset(variables, input?.presetValues);
    const known = await this.knownValues(req.user.tenantId, contact, preset);
    const missingTeam = missingTeamValues(variables, known.filled);
    if (missingTeam.length) {
      throw new BadRequestException(
        "Defina antes de gerar o link (o cliente não preenche isto): " +
          missingTeam.map((v) => v.label || v.key).join(", "),
      );
    }
    const daysRaw = Number(input?.expiresInDays);
    const days = Number.isFinite(daysRaw) ? Math.min(90, Math.max(1, Math.round(daysRaw))) : 30;
    const token = createFormToken();
    const link = await this.prisma.documentFormLink.create({
      data: {
        tenantId: req.user.tenantId,
        templateId: template.id,
        contactId: contact?.id ?? null,
        tokenHash: hashFormToken(token),
        presetValues: preset as any,
        expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
        createdById: req.user.sub,
      },
      select: { id: true, status: true, expiresAt: true, createdAt: true },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId: req.user.tenantId,
        userId: req.user.sub,
        action: "document_form.link_created",
        entityType: "document_form_link",
        entityId: link.id,
        details: { templateId: template.id, contactId: contact?.id ?? null, expiresAt: link.expiresAt.toISOString() },
      },
    });
    const questions = formQuestions(variables, known.filled);
    const hasIdentity = Boolean(contact) ||
      questions.some((q) => ["nome_cliente", "telefone", "email"].includes(q.key));
    return {
      link: { ...link, state: "ACTIVE" },
      // O token puro só aparece agora; depois só existe o hash no banco.
      path: `/contrato/${token}`,
      questions: questions.map((q) => q.label),
      ...(hasIdentity
        ? {}
        : {
            warning:
              "Este modelo não pede nome, telefone nem e-mail e nenhum contato foi vinculado: o documento será gerado sem lead. Inclua esses campos no modelo ou vincule um contato.",
          }),
    };
  }

  @Get("templates/:id/form-links")
  async listLinks(
    @Req() req: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) templateId: string,
  ) {
    await this.templateFor(req.user.tenantId, templateId);
    const links = await this.prisma.documentFormLink.findMany({
      where: { tenantId: req.user.tenantId, templateId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true, status: true, expiresAt: true, revokedAt: true,
        submittedAt: true, consentAt: true, answers: true, presetValues: true,
        contactId: true, generatedDocumentId: true, createdAt: true,
        contact: { select: { name: true, phone: true, email: true } },
        generatedDocument: { select: { id: true, name: true, kind: true, createdAt: true } },
      },
    });
    return {
      links: links.map((link) => ({
        ...link,
        state: formLinkState(link),
        nextStep: link.status === "SUBMITTED" ? formNextStep(link.generatedDocument?.kind || "") : null,
      })),
    };
  }

  @Post("form-links/:id/revoke")
  async revokeLink(
    @Req() req: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    this.adminOnly(req);
    const link = await this.prisma.documentFormLink.findFirst({
      where: { id, tenantId: req.user.tenantId },
      select: { id: true, status: true, expiresAt: true, revokedAt: true },
    });
    if (!link) throw new NotFoundException("Link não encontrado nesta empresa.");
    if (link.status === "SUBMITTED") {
      throw new BadRequestException("Este formulário já foi enviado; não há link ativo para cancelar.");
    }
    if (link.status !== "REVOKED") {
      await this.prisma.documentFormLink.update({
        where: { id: link.id },
        data: { status: "REVOKED", revokedAt: new Date() },
      });
      await this.prisma.auditLog.create({
        data: {
          tenantId: req.user.tenantId,
          userId: req.user.sub,
          action: "document_form.link_revoked",
          entityType: "document_form_link",
          entityId: link.id,
          details: {},
        },
      });
    }
    return { revoked: true, state: "REVOKED" };
  }

  private async publicLink(token: string) {
    if (!isFormTokenShape(token)) {
      throw new NotFoundException("Este link é inválido. Confira o endereço ou peça um novo link.");
    }
    const link = await this.prisma.documentFormLink.findUnique({
      where: { tokenHash: hashFormToken(token) },
      include: {
        template: { select: { id: true, name: true, description: true, kind: true, variables: true, body: true } },
        contact: { select: { id: true, name: true, phone: true, email: true, metadata: true } },
        generatedDocument: { select: { id: true, name: true, kind: true } },
      },
    });
    if (!link) {
      throw new NotFoundException("Este link é inválido. Confira o endereço ou peça um novo link.");
    }
    return link;
  }

  private async publicContext(link: Awaited<ReturnType<DocumentFormController["publicLink"]>>) {
    const variables = this.variablesOf(link.template);
    const preset = object(link.presetValues) as Record<string, string>;
    const known = await this.knownValues(link.tenantId, link.contact, preset);
    const questions = formQuestions(variables, known.filled);
    return { variables, preset, known, questions };
  }

  @Public()
  @Get("public/form/:token")
  async publicForm(@Param("token") token: string) {
    const link = await this.publicLink(token);
    const state = formLinkState(link);
    const { known, questions } = await this.publicContext(link);
    const base = {
      state,
      companyName: known.header?.title || known.tenantName,
      companyLine: known.header?.line || null,
      templateName: link.template.name,
      templateDescription: link.template.description,
      kind: link.template.kind,
      expiresAt: link.expiresAt,
    };
    if (state !== "ACTIVE") {
      return {
        ...base,
        message: FORM_LINK_MESSAGES[state],
        submittedAt: link.submittedAt,
        nextStep: state === "SUBMITTED" ? formNextStep(link.template.kind) : null,
      };
    }
    const labelOf = (key: string) =>
      this.variablesOf(link.template).find((v) => v.key.toLowerCase() === key)?.label ||
      AUTOMATIC_LABELS[key]?.label || key;
    const alreadyFilled = Object.entries(known.filled)
      .filter(([key]) => !questions.some((q) => q.key === key))
      .map(([key, value]) => ({ key, label: labelOf(key), value }));
    return { ...base, questions, alreadyFilled };
  }

  @Public()
  @Post("public/form/:token/preview")
  async publicPreview(@Param("token") token: string, @Body() input: any) {
    const link = await this.publicLink(token);
    const state = formLinkState(link);
    if (state !== "ACTIVE") throw new GoneException(FORM_LINK_MESSAGES[state]);
    const { variables, preset, known, questions } = await this.publicContext(link);
    const { answers, missing, invalid } = cleanFormAnswers(questions, input?.answers);
    if (invalid.length) {
      throw new BadRequestException("Confira estes campos: " + invalid.join(", "));
    }
    const preview = formPreview(link.template.body, {
      variables,
      company: known.company,
      contact: known.contact,
      preset,
      answers,
      linkId: link.id,
    });
    return { preview: { content: preview.content, missing: preview.missing, sources: preview.sources }, missingRequired: missing };
  }

  @Public()
  @Post("public/form/:token/submit")
  async publicSubmit(@Param("token") token: string, @Body() input: any) {
    const link = await this.publicLink(token);
    // Reenvio do mesmo link é idempotente: devolve o que já foi gerado.
    if (link.status === "SUBMITTED" && link.generatedDocument) {
      return {
        state: "SUBMITTED",
        alreadySubmitted: true,
        message: FORM_LINK_MESSAGES.SUBMITTED,
        document: link.generatedDocument,
        submittedAt: link.submittedAt,
        nextStep: formNextStep(link.template.kind),
      };
    }
    const state = formLinkState(link);
    if (state !== "ACTIVE") throw new GoneException(FORM_LINK_MESSAGES[state]);
    if (input?.consent !== true) {
      throw new BadRequestException("É preciso confirmar o consentimento para enviar o formulário.");
    }
    const { variables, preset, known, questions } = await this.publicContext(link);
    const { answers, missing, invalid } = cleanFormAnswers(questions, input?.answers);
    if (invalid.length) {
      throw new BadRequestException("Confira estes campos: " + invalid.join(", "));
    }
    if (missing.length) {
      throw new BadRequestException("Preencha: " + missing.join(", "));
    }
    const rendered = renderFormDocument(link.template.body, {
      variables,
      company: known.company,
      contact: known.contact,
      preset,
      answers,
      linkId: link.id,
    });
    const missingRequired = variables.filter(
      (v) => v.required === true && v.group !== "assinaturas" && !rendered.values[v.key.toLowerCase()]?.trim(),
    );
    if (missingRequired.length) {
      throw new BadRequestException(
        "Faltam dados obrigatórios: " + missingRequired.map((v) => v.label || v.key).join(", "),
      );
    }

    const name = trim(answers.nome_cliente || known.contact.nome_cliente, 160);
    const phone = normalizePhoneDigits(answers.telefone || known.contact.telefone);
    const email = normalizeEmail(answers.email || known.contact.email);
    const attribution = object(input?.attribution);
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      // Serializa envios concorrentes do mesmo link e da mesma pessoa.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"document-form:" + link.id}, 0))`;
      const identityKeys = leadIdentityKeys({ phone, email });
      for (const key of identityKeys) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${link.tenantId + ":lead:" + key}, 0))`;
      }
      const fresh = await tx.documentFormLink.findUnique({
        where: { id: link.id },
        select: { status: true, generatedDocumentId: true, submittedAt: true },
      });
      if (fresh?.status === "SUBMITTED" && fresh.generatedDocumentId) {
        const document = await tx.generatedDocument.findUnique({
          where: { id: fresh.generatedDocumentId },
          select: { id: true, name: true, kind: true },
        });
        return { alreadySubmitted: true, document, contactId: link.contactId, submittedAt: fresh.submittedAt };
      }
      if (fresh?.status !== "ACTIVE") {
        throw new GoneException("Este link não está mais ativo. Peça um novo link para continuar.");
      }

      let contactId: string | null = link.contactId;
      const leadMetadata = (metadata: unknown) => ({
        ...applyLeadAttribution(metadata, {
          attribution: Object.keys(attribution).length ? attribution : null,
          consent: true,
          source: "formulario-contrato",
        }, now),
        documentForm: { linkId: link.id, templateId: link.templateId, lastSubmittedAt: now.toISOString() },
      });

      if (contactId) {
        const existing = await tx.contact.findFirst({ where: { id: contactId, tenantId: link.tenantId } });
        if (!existing) throw new BadRequestException("O contato vinculado a este link não existe mais nesta empresa.");
        await tx.contact.update({
          where: { id: existing.id },
          data: {
            ...(existing.phone || !phone ? {} : { phone }),
            ...(existing.email || !email ? {} : { email }),
            metadata: leadMetadata(existing.metadata) as any,
          },
        });
      } else if (name || phone || email) {
        const or: any[] = [
          ...(phone ? [{ phone: { in: [phone, "+" + phone] } }] : []),
          ...(email ? [{ email: { equals: email, mode: "insensitive" } }] : []),
        ];
        const candidates = or.length
          ? await tx.contact.findMany({ where: { tenantId: link.tenantId, OR: or }, take: 10 })
          : [];
        if (phone) {
          const identityIds = (await tx.contactIdentity.findMany({
            where: { tenantId: link.tenantId, revokedAt: null, phone: { in: [phone, "+" + phone] } },
            select: { contactId: true },
            take: 10,
          })).map((row) => row.contactId);
          const knownIds = new Set(candidates.map((c) => c.id));
          const extra = [...new Set(identityIds)].filter((id) => !knownIds.has(id));
          if (extra.length) {
            candidates.push(...await tx.contact.findMany({
              where: { tenantId: link.tenantId, id: { in: extra } },
              take: 10,
            }));
          }
        }
        if (candidates.length > 1) {
          throw new BadRequestException(
            "Telefone e e-mail apontam para contatos diferentes nesta empresa. A equipe precisa confirmar a mesclagem antes do envio.",
          );
        }
        const existing = candidates[0];
        if (existing) {
          const updated = await tx.contact.update({
            where: { id: existing.id },
            data: {
              ...(existing.phone || !phone ? {} : { phone }),
              ...(existing.email || !email ? {} : { email }),
              ...(existing.source ? {} : { source: "formulario-contrato" }),
              metadata: leadMetadata(existing.metadata) as any,
            },
          });
          contactId = updated.id;
          await tx.auditLog.create({
            data: {
              tenantId: link.tenantId, userId: null, action: "contact.deduplicated",
              entityType: "contact", entityId: updated.id,
              details: { matchedKeys: identityKeys, via: "document_form", linkId: link.id },
            },
          });
        } else {
          const created = await tx.contact.create({
            data: {
              tenantId: link.tenantId,
              name: name || email || phone || "Cliente do formulário",
              phone,
              email,
              source: "formulario-contrato",
              metadata: leadMetadata({}) as any,
            },
          });
          contactId = created.id;
          await tx.auditLog.create({
            data: {
              tenantId: link.tenantId, userId: null, action: "contact.created",
              entityType: "contact", entityId: created.id,
              details: { source: "formulario-contrato", hasPhone: Boolean(phone), hasEmail: Boolean(email), linkId: link.id },
            },
          });
        }
      }

      const document = await tx.generatedDocument.create({
        data: {
          tenantId: link.tenantId,
          templateId: link.templateId,
          name: link.template.name,
          kind: link.template.kind,
          contactId,
          contactName: name || null,
          values: {
            ...rendered.values,
            _formulario: {
              linkId: link.id,
              respostas: answers,
              origens: rendered.origins,
              consentimentoEm: now.toISOString(),
              origem: "formulario-publico",
            },
          } as any,
          content: rendered.content,
        },
        select: { id: true, name: true, kind: true },
      });
      await tx.documentFormLink.update({
        where: { id: link.id },
        data: {
          status: "SUBMITTED",
          answers: answers as any,
          consentAt: now,
          submittedAt: now,
          contactId,
          generatedDocumentId: document.id,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: link.tenantId, userId: null, action: "document_form.submitted",
          entityType: "generated_document", entityId: document.id,
          details: { linkId: link.id, templateId: link.templateId, contactId },
        },
      });
      return { alreadySubmitted: false, document, contactId, submittedAt: now };
    });

    if (!result.alreadySubmitted) {
      this.events.publish(link.tenantId, "document_form.submitted", {
        linkId: link.id,
        documentId: result.document?.id,
        contactId: result.contactId,
      });
    }
    return {
      state: "SUBMITTED",
      alreadySubmitted: result.alreadySubmitted,
      message: result.alreadySubmitted
        ? FORM_LINK_MESSAGES.SUBMITTED
        : "Recebido! Suas respostas foram enviadas e o documento foi gerado.",
      document: result.document,
      submittedAt: result.submittedAt,
      nextStep: formNextStep(link.template.kind),
    };
  }
}
