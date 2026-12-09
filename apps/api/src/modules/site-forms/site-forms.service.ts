/**
 * Formulários de sites publicados.
 *
 * A identidade do formulário é derivada de siteId + id do bloco no SiteDocument,
 * então não depende de um cadastro prévio nem de configurações do cliente. Nada é aceito
 * de um site que não esteja publicado, e os campos aceitos vêm do documento salvo.
 */
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "../../generated/prisma/client";
import { createHash } from "node:crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { applyLeadAttribution, normalizeEmail, normalizePhoneDigits } from "../../operations/lead-foundation";

type AnyRecord = Record<string, unknown>;
type FormNode = { id?: unknown; type?: unknown; props?: unknown; children?: unknown };

function isRecord(value: unknown): value is AnyRecord {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

type SubmitInput = {
  values?: unknown;
  website?: unknown;
  startedAt?: unknown;
  attribution?: unknown;
  consent?: unknown;
  idempotencyKey?: unknown;
};

const MAX_VALUES_CHARS = 8_000;
const MAX_FIELD_LENGTH = 2_000;
const SUBMIT_LIMIT = 8;
const SUBMIT_WINDOW_MS = 10 * 60_000;
const MIN_FILL_MS = 800;

const rateWindows = new Map<string, number[]>();

function rateLimit(key: string): boolean {
  const now = Date.now();
  const hits = (rateWindows.get(key) ?? []).filter((stamp) => now - stamp < SUBMIT_WINDOW_MS);
  if (hits.length >= SUBMIT_LIMIT) return false;
  hits.push(now);
  if (rateWindows.size > 5_000) rateWindows.clear();
  rateWindows.set(key, hits);
  return true;
}

/** UUIDv5 estável: o mesmo bloco sempre resolve para o mesmo SiteForm, sem corrida. */
function formUuid(seed: string): string {
  const bytes = Buffer.from(createHash("sha1").update(`vexora-site-form:v1:${seed}`).digest().subarray(0, 16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function normalizeField(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

function findFormBlock(node: unknown, blockId: string, depth = 0): FormNode | null {
  if (!node || typeof node !== "object" || depth > 24) return null;
  const item = node as FormNode;
  if (item.type === "form" && String(item.id ?? "") === blockId) return item;
  for (const child of Array.isArray(item.children) ? item.children : []) {
    const found = findFormBlock(child, blockId, depth + 1);
    if (found) return found;
  }
  return null;
}

type LocatedForm = { block: FormNode; pageSlug: string };

/** Formulários podem viver na home ou em qualquer página secundária do SiteDocument. */
function findFormBlockInDocument(document: unknown, blockId: string): LocatedForm | null {
  if (!isRecord(document)) return null;
  const root = isRecord(document.root) ? document.root : document;
  const home = findFormBlock(root, blockId);
  if (home) return { block: home, pageSlug: "index" };
  const pages = Array.isArray(document.pages) ? document.pages : [];
  for (const page of pages) {
    if (!isRecord(page) || !isRecord(page.root)) continue;
    const block = findFormBlock(page.root, blockId);
    if (block) return { block, pageSlug: String(page.slug ?? "index") };
  }
  return null;
}

function allowedFields(block: FormNode): string[] {
  const props = block.props && typeof block.props === "object" ? (block.props as AnyRecord) : {};
  const raw = Array.isArray(props.fields) ? props.fields : ["nome", "email", "mensagem"];
  return [...new Set(raw.map(normalizeField).filter(Boolean))].slice(0, 20);
}

/**
 * Destino de roteamento do formulário (`SiteForm.targets`).
 * Formato gravado: [{ kind: "DEPARTMENT", departmentId } | { kind: "USER", userId }].
 * A origem declarada é o bloco do SiteDocument (`props.targets`, ou os atalhos
 * `props.departmentId` / `props.assigneeId`); a configuração autenticada
 * (`PUT sites/:siteId/forms/:blockId/targets`) grava o mesmo formato. Na submissão
 * os targets são relidos e validados dentro da empresa — destino removido/inativo
 * é ignorado e a captação segue para a entrada geral, nunca quebra.
 */
export type SiteFormTarget =
  | { kind: "DEPARTMENT"; departmentId: string }
  | { kind: "USER"; userId: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeTargets(raw: unknown): SiteFormTarget[] {
  const items: unknown[] = Array.isArray(raw) ? raw : isRecord(raw) ? [raw] : [];
  const targets: SiteFormTarget[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!isRecord(item)) continue;
    const kind = String(item.kind ?? item.type ?? "").trim().toUpperCase();
    const departmentId = typeof item.departmentId === "string" ? item.departmentId.trim() : "";
    const userId = typeof item.userId === "string" ? item.userId.trim() : "";
    let target: SiteFormTarget | null = null;
    if ((kind === "DEPARTMENT" || (!kind && departmentId)) && UUID_RE.test(departmentId)) {
      target = { kind: "DEPARTMENT", departmentId };
    } else if ((kind === "USER" || kind === "ASSIGNEE" || (!kind && userId)) && UUID_RE.test(userId)) {
      target = { kind: "USER", userId };
    }
    if (!target) continue;
    const key = target.kind === "DEPARTMENT" ? `D:${target.departmentId}` : `U:${target.userId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push(target);
    if (targets.length >= 5) break;
  }
  return targets;
}

/** Targets declarados no bloco do documento publicado (props.targets/departmentId/assigneeId). */
export function declaredTargets(block: FormNode): SiteFormTarget[] {
  const props = block.props && typeof block.props === "object" ? (block.props as AnyRecord) : {};
  const fromList = normalizeTargets(props.targets);
  if (fromList.length) return fromList;
  return normalizeTargets([
    ...(typeof props.departmentId === "string" ? [{ kind: "DEPARTMENT", departmentId: props.departmentId }] : []),
    ...(typeof props.assigneeId === "string" ? [{ kind: "USER", userId: props.assigneeId }] : []),
  ]);
}

function cleanValues(input: unknown, allowed: string[]): AnyRecord {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new BadRequestException("Preencha os campos do formulário.");
  }
  if (JSON.stringify(input).length > MAX_VALUES_CHARS) {
    throw new BadRequestException("Formulário muito grande. Envie uma mensagem mais curta.");
  }
  const permitted = new Set(allowed);
  const result: AnyRecord = {};
  for (const [key, raw] of Object.entries(input as AnyRecord)) {
    const field = normalizeField(key);
    if (!permitted.has(field)) continue;
    if (typeof raw !== "string" && typeof raw !== "number" && typeof raw !== "boolean") continue;
    const value = String(raw).trim().slice(0, MAX_FIELD_LENGTH);
    if (value) result[field] = value;
  }
  if (!Object.keys(result).length) throw new BadRequestException("Preencha ao menos um campo.");
  for (const [field, value] of Object.entries(result)) {
    if (field.replace(/_/g, "").includes("email") && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value))) {
      throw new BadRequestException("Informe um e-mail válido.");
    }
  }
  return result;
}

function leadOf(values: AnyRecord): { name: string; email: string | null; phone: string | null } {
  const pick = (fragments: string[]): string | null => {
    const key = Object.keys(values).find((field) => fragments.some((part) => field.includes(part)));
    return key ? String(values[key]) : null;
  };
  return {
    name: pick(["nome", "name"])?.slice(0, 120) || "Contato via site",
    email: pick(["email", "e_mail"])?.slice(0, 160) ?? null,
    phone: pick(["telefone", "celular", "phone"])?.slice(0, 30) ?? null,
  };
}

@Injectable()
export class SiteFormsService {
  constructor(private readonly prisma: PrismaService) {}

  async submit(siteId: string, blockId: string, input: SubmitInput, ip: string) {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(blockId)) throw new BadRequestException("Formulário inválido.");
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { id: true, tenantId: true, name: true, published: true },
    });
    if (!site || !site.published) throw new NotFoundException("Site não encontrado ou ainda não publicado.");

    const doc = await this.prisma.siteDocument.findUnique({ where: { siteId }, select: { document: true } });
    const located = findFormBlockInDocument(doc?.document, blockId);
    if (!located) throw new NotFoundException("Formulário não encontrado neste site.");
    const block = located.block;

    // Honeypot: responde sucesso sem gravar, para não educar bots.
    if (String(input?.website ?? "").trim()) return { ok: true, message: "Mensagem enviada. Obrigado pelo contato!" };
    if (!rateLimit(`${siteId}:${ip}`)) {
      throw new HttpException("Muitos envios em sequência. Aguarde alguns minutos.", HttpStatus.TOO_MANY_REQUESTS);
    }
    const startedAt = Number(input?.startedAt);
    if (Number.isFinite(startedAt) && startedAt > 0 && Date.now() - startedAt < MIN_FILL_MS) {
      throw new HttpException("Envio muito rápido. Tente novamente em instantes.", HttpStatus.TOO_MANY_REQUESTS);
    }

    const fields = allowedFields(block);
    const values = cleanValues(input?.values, fields);
    const declared = declaredTargets(block);
    const formId = formUuid(`${siteId}:${blockId}`);
    const lead = leadOf(values);

    const submission = await this.prisma.$transaction(async (tx) => {
      // Targets reais: o que o bloco declara tem precedência e é gravado; sem
      // declaração no bloco, preserva o que foi configurado na Véxora (PUT targets).
      const existingForm = await tx.siteForm.findUnique({ where: { id: formId }, select: { targets: true } });
      const targets = declared.length ? declared : normalizeTargets(existingForm?.targets);
      await tx.siteForm.upsert({
        where: { id: formId },
        create: {
          id: formId,
          siteId,
          name: `form:${blockId}`,
          fields: fields as Prisma.InputJsonValue,
          targets: targets as unknown as Prisma.InputJsonValue,
        },
        update: {
          fields: fields as Prisma.InputJsonValue,
          isActive: true,
          ...(declared.length ? { targets: targets as unknown as Prisma.InputJsonValue } : {}),
        },
      });
      // Roteamento: primeiro departamento ativo e primeiro atendente membro da
      // empresa; destino inválido/removido é ignorado (entrada geral).
      let routedDepartmentId: string | null = null;
      let routedAssigneeId: string | null = null;
      for (const target of targets) {
        if (target.kind === "DEPARTMENT" && !routedDepartmentId) {
          const department = await tx.department.findFirst({
            where: { id: target.departmentId, tenantId: site.tenantId, isActive: true },
            select: { id: true },
          });
          if (department) routedDepartmentId = department.id;
        }
        if (target.kind === "USER" && !routedAssigneeId) {
          const membership = await tx.membership.findFirst({
            where: { tenantId: site.tenantId, userId: target.userId, isActive: true },
            select: { userId: true },
          });
          if (membership) routedAssigneeId = membership.userId;
        }
      }
      const row = await tx.siteFormSubmission.create({
        data: { formId, siteId, pageSlug: located.pageSlug, values: values as Prisma.InputJsonValue },
      });
      // Lead único: dedupe tenant-scoped por e-mail/telefone normalizados.
      const email = normalizeEmail(lead.email);
      const phoneDigits = normalizePhoneDigits(lead.phone);
      const existing = (email || phoneDigits)
        ? await tx.contact.findFirst({
            where: {
              tenantId: site.tenantId,
              OR: [
                ...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : []),
                ...(phoneDigits ? [{ phone: { contains: phoneDigits.slice(-9) } }] : []),
              ],
            },
            orderBy: { createdAt: "asc" },
          })
        : null;
      const attribution = isRecord(input?.attribution) ? input.attribution : null;
      const consent = typeof input?.consent === "boolean" ? input.consent : null;
      const metadata = applyLeadAttribution(
        { ...(isRecord(existing?.metadata) ? existing.metadata : {}), siteId, formId, blockId, lastSubmissionId: row.id },
        { attribution, consent, source: `site-form:${siteId}` },
      );
      const contact = existing
        ? await tx.contact.update({
            where: { id: existing.id },
            data: {
              name: existing.name && existing.name !== "Contato via site" ? existing.name : lead.name,
              email: existing.email ?? lead.email,
              phone: existing.phone ?? lead.phone,
              metadata: metadata as Prisma.InputJsonValue,
            },
          })
        : await tx.contact.create({
            data: {
              tenantId: site.tenantId,
              name: lead.name,
              email: lead.email,
              phone: lead.phone,
              source: `Site: ${site.name}`.slice(0, 120),
              externalId: `site-form:${formId}:${email ?? phoneDigits ?? row.id}`,
              metadata: metadata as Prisma.InputJsonValue,
            },
          });
      // Conversa reutilizável: o lead entra na inbox e nos workflows CONTACT.
      let conversation = await tx.conversation.findFirst({
        where: { tenantId: site.tenantId, contactId: contact.id, channel: "WEBCHAT", status: { in: ["OPEN", "PENDING"] }, deletedAt: null },
        orderBy: { createdAt: "desc" },
      });
      if (!conversation) {
        conversation = await tx.conversation.create({
          data: {
            tenantId: site.tenantId, contactId: contact.id, channel: "WEBCHAT", status: "OPEN",
            handlingMode: "HUMAN", subject: `Formulário do site ${site.name}`.slice(0, 160),
            departmentId: routedDepartmentId, assigneeId: routedAssigneeId,
            lastMessageAt: new Date(),
          },
        });
      } else {
        // Conversa existente: só preenche destino vazio, nunca rouba de quem já atende.
        await tx.conversation.update({
          where: { id: conversation.id },
          data: {
            lastMessageAt: new Date(),
            ...(routedDepartmentId && !conversation.departmentId ? { departmentId: routedDepartmentId } : {}),
            ...(routedAssigneeId && !conversation.assigneeId ? { assigneeId: routedAssigneeId } : {}),
          },
        });
      }
      const summary = Object.entries(values).map(([k, v]) => `${k}: ${String(v)}`).join("\n").slice(0, 4000);
      await tx.message.create({
        data: {
          tenantId: site.tenantId, conversationId: conversation.id, direction: "INBOUND",
          content: summary, senderName: lead.name,
          providerMessageId: `site-form:${row.id}`,
          metadata: { siteId, formId, blockId, submissionId: row.id } as Prisma.InputJsonValue,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: site.tenantId,
          action: "site.form.submitted",
          entityType: "site_form",
          entityId: formId,
          details: { siteId, blockId, fieldCount: Object.keys(values).length, contactId: contact.id, conversationId: conversation.id, deduplicated: Boolean(existing), targets, routedDepartmentId, routedAssigneeId } as unknown as Prisma.InputJsonValue,
        },
      });
      return row;
    });

    return { ok: true, id: submission.id, message: "Mensagem enviada. Obrigado pelo contato!" };
  }

  /**
   * Configuração autenticada dos destinos de um formulário do site.
   * Valida site da empresa, bloco existente no documento e cada destino dentro
   * da empresa antes de gravar em `SiteForm.targets`.
   */
  async setTargets(siteId: string, tenantId: string, blockId: string, rawTargets: unknown, userId?: string) {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(blockId)) throw new BadRequestException("Formulário inválido.");
    const site = await this.prisma.site.findFirst({ where: { id: siteId, tenantId }, select: { id: true } });
    if (!site) throw new NotFoundException("Site não encontrado");
    const doc = await this.prisma.siteDocument.findUnique({ where: { siteId }, select: { document: true } });
    const located = findFormBlockInDocument(doc?.document, blockId);
    if (!located) throw new NotFoundException("Formulário não encontrado neste site.");
    const targets = normalizeTargets(rawTargets);
    if (Array.isArray(rawTargets) && rawTargets.length && !targets.length) {
      throw new BadRequestException("Informe destinos válidos (departamento ou atendente).");
    }
    for (const target of targets) {
      if (target.kind === "DEPARTMENT") {
        const department = await this.prisma.department.findFirst({
          where: { id: target.departmentId, tenantId, isActive: true },
          select: { id: true },
        });
        if (!department) throw new BadRequestException("Departamento de destino não encontrado nesta empresa.");
      } else {
        const membership = await this.prisma.membership.findFirst({
          where: { tenantId, userId: target.userId, isActive: true },
          select: { id: true },
        });
        if (!membership) throw new BadRequestException("Atendente de destino não pertence a esta empresa.");
      }
    }
    const formId = formUuid(`${siteId}:${blockId}`);
    const fields = allowedFields(located.block);
    const form = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.siteForm.upsert({
        where: { id: formId },
        create: {
          id: formId,
          siteId,
          name: `form:${blockId}`,
          fields: fields as Prisma.InputJsonValue,
          targets: targets as unknown as Prisma.InputJsonValue,
        },
        update: { targets: targets as unknown as Prisma.InputJsonValue, isActive: true },
        select: { id: true, name: true, targets: true },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: userId ?? null,
          action: "site.form.targets_updated",
          entityType: "site_form",
          entityId: formId,
          details: { siteId, blockId, targets } as unknown as Prisma.InputJsonValue,
        },
      });
      return saved;
    });
    return { ok: true, formId: form.id, blockId, targets: normalizeTargets(form.targets) };
  }

  /** Destinos atuais: gravados em SiteForm, ou os declarados no bloco se ainda não gravados. */
  async getTargets(siteId: string, tenantId: string, blockId: string) {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(blockId)) throw new BadRequestException("Formulário inválido.");
    const site = await this.prisma.site.findFirst({ where: { id: siteId, tenantId }, select: { id: true } });
    if (!site) throw new NotFoundException("Site não encontrado");
    const doc = await this.prisma.siteDocument.findUnique({ where: { siteId }, select: { document: true } });
    const located = findFormBlockInDocument(doc?.document, blockId);
    if (!located) throw new NotFoundException("Formulário não encontrado neste site.");
    const formId = formUuid(`${siteId}:${blockId}`);
    const form = await this.prisma.siteForm.findUnique({ where: { id: formId }, select: { targets: true } });
    const stored = normalizeTargets(form?.targets);
    return { formId, blockId, targets: stored.length ? stored : declaredTargets(located.block) };
  }

  async list(siteId: string, tenantId: string, limit: number) {
    const site = await this.prisma.site.findFirst({ where: { id: siteId, tenantId }, select: { id: true } });
    if (!site) throw new NotFoundException("Site não encontrado");
    const take = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const [total, rows] = await Promise.all([
      this.prisma.siteFormSubmission.count({ where: { siteId } }),
      this.prisma.siteFormSubmission.findMany({
        where: { siteId },
        orderBy: { createdAt: "desc" },
        take,
        select: { id: true, createdAt: true, values: true, form: { select: { name: true } } },
      }),
    ]);
    return {
      total,
      submissions: rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt,
        formName: row.form.name,
        values: row.values,
      })),
    };
  }
}

export { formUuid, findFormBlock, findFormBlockInDocument, allowedFields, cleanValues };
