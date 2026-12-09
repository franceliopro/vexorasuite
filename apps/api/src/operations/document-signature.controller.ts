import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  GoneException,
  Headers,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";
import { createHash } from "node:crypto";

import { PrismaService } from "../prisma/prisma.service";
import { AuthGuard, Public } from "../auth/auth.guard";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { administrative } from "../auth/module-policy";
import { EventsService } from "./events.service";
import { companyHeader } from "./document-helpers";
import {
  SIGNATURE_BLOCKED_MESSAGES,
  cleanSignInput,
  cleanSignerNames,
  defaultSignerNames,
  documentBodyHash,
  isSignatureActive,
  signatureNextStep,
  signatureState,
} from "./document-signature";
import {
  SIGNER_ROLES,
  SIGNER_TOKEN_RE,
  buildSignedPdf,
  hashSignerToken,
  newSignerToken,
  normalizeSignatureFields,
  parseSignatureImage,
  signatureStatus,
  type SignerRole,
} from "../modules/school-enrollments/signature";

/**
 * Assinatura genérica dentro do documento visual (Fatia 3).
 * A equipe prepara os campos de contratante/contratado sobre o texto real
 * do documento gerado (inclusive o recebido pelo formulário público),
 * cada parte assina pelo seu link seguro e, ao completar, o PDF final é
 * congelado com assinaturas nos campos, hash e trilha de auditoria.
 * Reutiliza as primitivas do fluxo escolar sem alterá-lo; os modelos são
 * próprios (DocumentSignatureRequest/Signer) e tenant-scoped.
 */
@Controller("documents")
@UseGuards(AuthGuard)
export class DocumentSignatureController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {}

  private adminOnly(req: AuthenticatedRequest) {
    if (!administrative(req.user.role)) {
      throw new ForbiddenException("Somente administradores preparam assinaturas.");
    }
  }

  private async documentFor(tenantId: string, documentId: string) {
    const document = await this.prisma.generatedDocument.findFirst({
      where: { id: documentId, tenantId },
      select: {
        id: true, name: true, kind: true, contactName: true,
        values: true, content: true, createdAt: true,
      },
    });
    if (!document) throw new NotFoundException("Documento não encontrado nesta empresa.");
    return document;
  }

  private async latestRequest(tenantId: string, documentId: string) {
    return this.prisma.documentSignatureRequest.findFirst({
      where: { tenantId, generatedDocumentId: documentId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, status: true, title: true, fields: true,
        documentHash: true, finalHash: true, expiresAt: true,
        completedAt: true, cancelledAt: true, createdAt: true,
        signers: {
          select: {
            role: true, name: true, email: true, status: true,
            method: true, signedAt: true,
          },
          orderBy: { role: "asc" },
        },
      },
    });
  }

  private view(request: any) {
    if (!request) return null;
    const state = signatureState(request);
    return {
      id: request.id,
      status: state,
      title: request.title,
      fields: normalizeSignatureFields(request.fields),
      documentHash: request.documentHash,
      finalHash: request.finalHash,
      hasFinalPdf: Boolean(request.finalPdf) || state === "COMPLETED",
      expiresAt: request.expiresAt,
      completedAt: request.completedAt,
      cancelledAt: request.cancelledAt,
      createdAt: request.createdAt,
      signers: (request.signers ?? []).map((signer: any) => ({
        role: signer.role,
        name: signer.name,
        email: signer.email ?? null,
        status: signer.status,
        method: signer.method ?? null,
        signedAt: signer.signedAt ?? null,
      })),
      nextStep: signatureNextStep(state),
    };
  }

  /** Estado da assinatura para a lista de documentos/formulários. */
  @Get("generated/signature-summary")
  async summary(@Req() req: AuthenticatedRequest) {
    const requests = await this.prisma.documentSignatureRequest.findMany({
      where: { tenantId: req.user.tenantId },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true, generatedDocumentId: true, status: true, expiresAt: true,
        cancelledAt: true, completedAt: true, finalHash: true,
        signers: { select: { role: true, name: true, status: true, signedAt: true } },
      },
    });
    const byDocument: Record<string, unknown> = {};
    for (const request of requests) {
      if (byDocument[request.generatedDocumentId]) continue;
      const state = signatureState(request);
      byDocument[request.generatedDocumentId] = {
        requestId: request.id,
        status: state,
        expiresAt: request.expiresAt,
        completedAt: request.completedAt,
        finalHash: request.finalHash,
        signers: request.signers,
        nextStep: signatureNextStep(state),
      };
    }
    return { signatures: byDocument };
  }

  @Get("generated/:id/signature")
  async detail(
    @Req() req: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) documentId: string,
  ) {
    const document = await this.documentFor(req.user.tenantId, documentId);
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: req.user.tenantId },
      select: { name: true },
    });
    const request = await this.latestRequest(req.user.tenantId, documentId);
    return {
      document: {
        id: document.id, name: document.name, kind: document.kind,
        contactName: document.contactName, content: document.content,
        createdAt: document.createdAt,
      },
      defaults: defaultSignerNames(document, tenant?.name || ""),
      signature: this.view(request),
    };
  }

  @Post("generated/:id/signature/prepare")
  async prepare(
    @Req() req: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) documentId: string,
    @Body() input: any,
  ) {
    this.adminOnly(req);
    const document = await this.documentFor(req.user.tenantId, documentId);
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: req.user.tenantId },
      select: { name: true },
    });
    const { signers, errors } = cleanSignerNames(
      input,
      defaultSignerNames(document, tenant?.name || ""),
    );
    if (errors.length) {
      throw new BadRequestException("Confira: " + errors.join(", ") + ".");
    }
    const fields = normalizeSignatureFields(input?.fields);
    const daysRaw = Number(input?.expiresInDays);
    const days = Number.isFinite(daysRaw)
      ? Math.min(90, Math.max(1, Math.round(daysRaw)))
      : 30;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const body = document.content;
    const documentHash = documentBodyHash(body);

    const result = await this.prisma.$transaction(async (tx) => {
      // Serializa preparações concorrentes do mesmo documento.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"document-signature:" + documentId}, 0))`;
      const existing = await tx.documentSignatureRequest.findFirst({
        where: { tenantId: req.user.tenantId, generatedDocumentId: documentId },
        orderBy: { createdAt: "desc" },
        include: { signers: true },
      });
      if (existing && existing.status === "COMPLETED") {
        return { kind: "completed" as const, request: existing };
      }
      if (existing && isSignatureActive(signatureState(existing))) {
        if (existing.signers.some((signer: any) => signer.status === "SIGNED")) {
          throw new BadRequestException(
            "Já há assinatura registrada; as posições e os nomes não podem mais mudar.",
          );
        }
        // Re-preparar sem duplicar: atualiza campos/nomes e mantém os links.
        const updated = await tx.documentSignatureRequest.update({
          where: { id: existing.id },
          data: {
            title: document.name, body, documentHash,
            fields: JSON.parse(JSON.stringify(fields)), expiresAt,
          },
          include: { signers: true },
        });
        for (const signer of updated.signers) {
          await tx.documentSignatureSigner.update({
            where: { id: signer.id },
            data: signer.role === "CONTRACTOR"
              ? { name: signers.contractorName, email: signers.contractorEmail }
              : { name: signers.contractedName, email: signers.contractedEmail },
          });
        }
        const fresh = await tx.documentSignatureRequest.findUnique({
          where: { id: existing.id },
          include: { signers: true },
        });
        return { kind: "updated" as const, request: fresh };
      }
      const contractor = newSignerToken();
      const contracted = newSignerToken();
      const created = await tx.documentSignatureRequest.create({
        data: {
          tenantId: req.user.tenantId,
          generatedDocumentId: documentId,
          status: "WAITING_CONTRACTOR",
          title: document.name,
          body,
          documentHash,
          fields: JSON.parse(JSON.stringify(fields)),
          expiresAt,
          createdById: req.user.sub,
          signers: {
            create: [
              {
                tenantId: req.user.tenantId, role: "CONTRACTOR",
                name: signers.contractorName, email: signers.contractorEmail,
                tokenHash: contractor.tokenHash,
              },
              {
                tenantId: req.user.tenantId, role: "CONTRACTED",
                name: signers.contractedName, email: signers.contractedEmail,
                tokenHash: contracted.tokenHash,
              },
            ],
          },
        },
        include: { signers: true },
      });
      await tx.auditLog.create({
        data: {
          tenantId: req.user.tenantId,
          userId: req.user.sub,
          action: "document_signature.prepared",
          entityType: "generated_document",
          entityId: documentId,
          details: { requestId: created.id, documentHash, expiresAt: expiresAt.toISOString() },
        },
      });
      return {
        kind: "created" as const,
        request: created,
        contractorPath: `/assinar-documento/${contractor.token}`,
        contractedPath: `/assinar-documento/${contracted.token}`,
      };
    });

    if (result.kind === "completed") {
      return {
        signature: this.view(result.request),
        alreadyCompleted: true,
        contractorPath: null,
        contractedPath: null,
        message: "Este documento já foi assinado pelas duas partes. Baixe o PDF final.",
      };
    }
    if (result.kind === "updated") {
      return {
        signature: this.view(result.request),
        contractorPath: null,
        contractedPath: null,
        message:
          "Posições e nomes salvos. Os links já enviados continuam valendo; gere um novo link de signatário se precisar reenviar.",
      };
    }
    return {
      signature: this.view(result.request),
      // Os tokens puros só aparecem agora; depois só existe o hash no banco.
      contractorPath: result.contractorPath,
      contractedPath: result.contractedPath,
      message:
        "Assinatura preparada sobre o documento. Envie cada link somente ao respectivo signatário — eles só aparecem agora.",
    };
  }

  @Post("generated/:id/signature/signers/:role/link")
  async rotateLink(
    @Req() req: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) documentId: string,
    @Param("role") role: string,
  ) {
    this.adminOnly(req);
    if (!SIGNER_ROLES.includes(role as SignerRole)) {
      throw new BadRequestException("Signatário inválido.");
    }
    await this.documentFor(req.user.tenantId, documentId);
    const request = await this.latestRequest(req.user.tenantId, documentId);
    if (!request || !isSignatureActive(signatureState(request))) {
      throw new NotFoundException("Assinatura ativa não encontrada neste documento.");
    }
    const signer = request.signers.find((item: any) => item.role === role);
    if (!signer) throw new NotFoundException("Signatário não encontrado.");
    if (signer.status === "SIGNED") {
      throw new BadRequestException("Este signatário já assinou.");
    }
    const fresh = newSignerToken();
    await this.prisma.documentSignatureSigner.updateMany({
      where: { requestId: request.id, tenantId: req.user.tenantId, role },
      data: { tokenHash: fresh.tokenHash },
    });
    return {
      role,
      path: `/assinar-documento/${fresh.token}`,
      message: "Novo link gerado; o anterior deixou de funcionar.",
    };
  }

  @Post("generated/:id/signature/cancel")
  async cancel(
    @Req() req: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) documentId: string,
  ) {
    this.adminOnly(req);
    await this.documentFor(req.user.tenantId, documentId);
    const request = await this.latestRequest(req.user.tenantId, documentId);
    if (!request) throw new NotFoundException("Assinatura não encontrada neste documento.");
    const state = signatureState(request);
    if (state === "COMPLETED") {
      throw new BadRequestException("Este documento já foi assinado; não há o que cancelar.");
    }
    if (state !== "CANCELLED") {
      await this.prisma.documentSignatureRequest.update({
        where: { id: request.id },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
      await this.prisma.auditLog.create({
        data: {
          tenantId: req.user.tenantId,
          userId: req.user.sub,
          action: "document_signature.cancelled",
          entityType: "generated_document",
          entityId: documentId,
          details: { requestId: request.id },
        },
      });
    }
    return { status: "CANCELLED", message: "Assinatura cancelada. Os links deixaram de funcionar." };
  }

  @Get("generated/:id/signature/final-pdf")
  async finalPdf(
    @Req() req: AuthenticatedRequest,
    @Param("id", ParseUUIDPipe) documentId: string,
    @Res() res: Response,
  ) {
    const document = await this.documentFor(req.user.tenantId, documentId);
    const request = await this.prisma.documentSignatureRequest.findFirst({
      where: {
        tenantId: req.user.tenantId,
        generatedDocumentId: documentId,
        status: "COMPLETED",
      },
      orderBy: { completedAt: "desc" },
      select: { finalPdf: true, finalHash: true },
    });
    if (!request?.finalPdf) {
      throw new NotFoundException(
        "PDF final ainda não existe: ele é gerado quando as duas partes assinam.",
      );
    }
    const pdf = Buffer.from(request.finalPdf as Uint8Array);
    res.setHeader("content-type", "application/pdf");
    res.setHeader(
      "content-disposition",
      `attachment; filename="${document.name.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 80)}-assinado.pdf"`,
    );
    if (request.finalHash) res.setHeader("x-document-final-hash", request.finalHash);
    res.send(pdf);
  }

  private async signerByToken(token: string) {
    if (!SIGNER_TOKEN_RE.test(token || "")) {
      throw new NotFoundException("Link de assinatura inválido. Confira o endereço ou peça um novo link.");
    }
    const signer = await this.prisma.documentSignatureSigner.findUnique({
      where: { tokenHash: hashSignerToken(token) },
      include: {
        request: {
          include: {
            signers: {
              select: { role: true, name: true, status: true, signedAt: true, method: true },
            },
          },
        },
      },
    });
    if (!signer) {
      throw new NotFoundException("Link de assinatura inválido. Confira o endereço ou peça um novo link.");
    }
    return signer;
  }

  @Public()
  @Get("public/signature/:token")
  async publicSignature(@Param("token") token: string) {
    const signer = await this.signerByToken(token);
    const request = signer.request;
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: request.tenantId },
      select: { name: true },
    });
    const document = await this.prisma.generatedDocument.findFirst({
      where: { id: request.generatedDocumentId, tenantId: request.tenantId },
      select: { values: true },
    });
    const docValues = (document?.values && typeof document.values === "object" && !Array.isArray(document.values))
      ? document.values as Record<string, unknown> : {};
    const companyValues = Object.fromEntries(
      Object.entries(docValues).filter(([k, v]) => (k.startsWith("empresa_") || k === "documento") && typeof v === "string"),
    );
    const state = signatureState(request);
    return {
      tenantName: tenant?.name || "",
      header: docValues.__header ?? null,
      companyValues,
      title: request.title,
      body: request.body,
      fields: normalizeSignatureFields(request.fields),
      documentHash: request.documentHash,
      status: state,
      expiresAt: request.expiresAt,
      signer: {
        role: signer.role, name: signer.name,
        status: signer.status, signedAt: signer.signedAt,
      },
      signers: request.signers,
      message: SIGNATURE_BLOCKED_MESSAGES[state] ?? null,
      nextStep: signatureNextStep(state),
    };
  }

  @Public()
  @Post("public/signature/:token/sign")
  async sign(
    @Param("token") token: string,
    @Body() input: any,
    @Req() req: AuthenticatedRequest,
    @Headers("user-agent") userAgent: string | undefined,
  ) {
    const signer = await this.signerByToken(token);
    const ip = (req as any).ip || (req as any).socket?.remoteAddress || "unknown";
    const requestId = signer.request.id;

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"document-signature-request:" + requestId}, 0))`;
      const freshSigner = await tx.documentSignatureSigner.findUnique({
        where: { id: signer.id },
        include: { request: true },
      });
      if (!freshSigner) throw new NotFoundException("Link de assinatura inválido.");
      const request = freshSigner.request;
      const state = signatureState(request);
      // Idempotente: repetir o envio não assina de novo nem regenera o PDF.
      if (state === "COMPLETED" || freshSigner.status === "SIGNED") {
        return {
          status: state, signed: true, alreadySigned: true,
          message: state === "COMPLETED"
            ? "Sua assinatura já estava registrada e o contrato está assinado pelas duas partes."
            : "Sua assinatura já estava registrada. Falta a outra parte assinar.",
        };
      }
      if (state === "CANCELLED" || state === "EXPIRED") {
        if (state === "EXPIRED" && request.status !== "EXPIRED") {
          await tx.documentSignatureRequest.update({
            where: { id: request.id },
            data: { status: "EXPIRED" },
          });
        }
        throw new GoneException(SIGNATURE_BLOCKED_MESSAGES[state]);
      }
      const { value, error } = cleanSignInput(input);
      if (!value) throw new BadRequestException(error);
      const image = parseSignatureImage(input?.imageDataUrl);
      const now = new Date();
      await tx.documentSignatureSigner.update({
        where: { id: freshSigner.id },
        data: {
          status: "SIGNED",
          method: value.method,
          typedName: value.typedName || freshSigner.name,
          signatureImage: new Uint8Array(image),
          consentAt: now,
          signedAt: now,
          ip: String(ip).slice(0, 80),
          userAgent: (userAgent || "").slice(0, 500),
          audit: JSON.parse(JSON.stringify({
            consent: true, method: value.method, documentHash: request.documentHash,
          })),
        },
      });
      const signers = await tx.documentSignatureSigner.findMany({
        where: { requestId: request.id, tenantId: request.tenantId },
      });
      const status = signatureStatus(signers);
      await tx.auditLog.create({
        data: {
          tenantId: request.tenantId,
          userId: null,
          action: "document_signature.signed",
          entityType: "generated_document",
          entityId: request.generatedDocumentId,
          details: { requestId: request.id, role: freshSigner.role, method: value.method },
        },
      });
      if (status !== "COMPLETED") {
        await tx.documentSignatureRequest.update({
          where: { id: request.id },
          data: { status },
        });
        return {
          status, signed: true, alreadySigned: false,
          message: status === "WAITING_CONTRACTED"
            ? "Assinatura do contratante registrada. Falta a assinatura do contratado."
            : "Assinatura registrada. Falta a outra parte assinar.",
        };
      }
      const tenant = await tx.tenant.findUnique({
        where: { id: request.tenantId },
        select: { name: true, integrations: true },
      });
      const finalPdf = await buildSignedPdf({
        title: request.title,
        content: request.body,
        header: companyHeader(tenant?.integrations, tenant?.name || ""),
        fields: normalizeSignatureFields(request.fields),
        signatures: signers.map((item: any) => ({
          role: item.role,
          name: item.typedName || item.name,
          method: item.method || "DRAWN",
          signedAt: item.signedAt || now,
          image: Buffer.from(item.signatureImage),
          ip: item.ip,
          userAgent: item.userAgent,
        })),
        documentHash: request.documentHash,
      });
      const finalHash = createHash("sha256").update(finalPdf).digest("hex");
      await tx.documentSignatureRequest.update({
        where: { id: request.id },
        data: {
          status: "COMPLETED",
          completedAt: now,
          finalPdf: new Uint8Array(finalPdf),
          finalHash,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: request.tenantId,
          userId: null,
          action: "document_signature.completed",
          entityType: "generated_document",
          entityId: request.generatedDocumentId,
          details: { requestId: request.id, documentHash: request.documentHash, finalHash },
        },
      });
      return {
        status: "COMPLETED", signed: true, alreadySigned: false,
        message:
          "Contrato assinado pelas duas partes. O PDF final foi gerado com hash e trilha de auditoria.",
      };
    });

    if (!result.alreadySigned) {
      this.events.publish(signer.tenantId, "document_signature.signed", {
        requestId,
        documentId: signer.request.generatedDocumentId,
        role: signer.role,
        status: result.status,
      });
    }
    return result;
  }
}
