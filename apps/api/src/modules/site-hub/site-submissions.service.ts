import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { SUBMISSIONS_CLIENT, SubmissionsClient } from "./submissions-client";

const DECISIONS = ["APPROVED", "REJECTED"];
type Input = Record<string, unknown>;

type DecisionRow = {
  id: string;
  tenantId: string;
  submissionKey: string;
  directusId: string | null;
  decision: string;
  reason: string | null;
  actorId: string;
  status: string;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const NOTIFICATION = Object.freeze({
  status: "NOT_CONFIRMED",
  message: "Sem destino de submissões configurado, nenhum envio é executado nem confirmado.",
});

function text(value: unknown, field: string, max = 200): string {
  if (typeof value !== "string" || !value.trim()) throw new BadRequestException(`${field} é obrigatório.`);
  const clean = value.trim();
  if (clean.length > max) throw new BadRequestException(`${field} excede ${max} caracteres.`);
  return clean;
}

function optionalText(value: unknown, field: string, max = 1000): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") throw new BadRequestException(`${field} deve ser texto.`);
  const clean = value.trim();
  if (clean.length > max) throw new BadRequestException(`${field} excede ${max} caracteres.`);
  return clean || null;
}

function iso(value: unknown): string | null {
  const date = new Date(value as string);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Submissões de anunciantes no HUB de Sites.
 *
 * Payload e Directus foram removidos e não há destino configurado: listar e
 * decidir falham explicitamente até o processo do formulário ser revisto.
 * A tabela de decisões e o campo legado `directusId` permanecem no banco
 * para uma fatia posterior de migração; nenhum dado é apagado aqui.
 */
@Injectable()
export class SiteSubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(SUBMISSIONS_CLIENT) private readonly destination: SubmissionsClient,
  ) {}

  private assertManager(role: string) {
    if (!["OWNER", "ADMIN", "MANAGER"].includes(role)) {
      throw new ForbiddenException("Somente responsáveis pela empresa podem decidir sobre anúncios.");
    }
  }

  private view(row: DecisionRow | null | undefined) {
    if (!row) return null;
    return {
      decision: row.decision,
      reason: row.reason,
      actorId: row.actorId,
      status: row.status,
      lastError: row.lastError,
      decidedAt: iso(row.updatedAt),
    };
  }

  async list(tenantId: string, role: string) {
    this.assertManager(role);
    this.destination.assertConfigured(tenantId);

    const [submissions, decisions] = await Promise.all([
      this.destination.listPending(tenantId),
      this.prisma.siteHubSubmissionDecision.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
    ]);
    const byKey = new Map((decisions as DecisionRow[]).map((row) => [row.submissionKey, row]));

    return {
      configured: true,
      notification: NOTIFICATION,
      submissions: submissions.map((submission) => ({
        ...submission,
        decision: this.view(byKey.get(submission.submission_key)),
      })),
    };
  }

  async decide(submissionKey: string, input: Input, tenantId: string, role: string, userId: string) {
    this.assertManager(role);
    this.destination.assertConfigured(tenantId);

    const key = text(submissionKey, "submissionKey", 200);
    if (!/^[A-Za-z0-9._:-]+$/.test(key)) throw new BadRequestException("submissionKey contém caracteres inválidos.");
    const decision = text(input.decision, "decision", 20).toUpperCase();
    if (!DECISIONS.includes(decision)) throw new BadRequestException("decision deve ser APPROVED ou REJECTED.");
    const reason = optionalText(input.reason, "reason", 1000);
    if (decision === "REJECTED" && !reason) throw new BadRequestException("O motivo é obrigatório ao rejeitar um anúncio.");

    const where = { tenantId_submissionKey: { tenantId, submissionKey: key } };
    const prior = await this.prisma.siteHubSubmissionDecision.findUnique({ where }) as DecisionRow | null;

    if (prior?.status === "DECIDED") {
      if (prior.decision !== decision) {
        throw new BadRequestException("Esta submissão já recebeu uma decisão diferente. A decisão não pode ser alterada.");
      }
      return { ...this.view(prior), submissionKey: key, idempotent: true, notification: NOTIFICATION };
    }
    if (prior?.status === "PROCESSING") {
      throw new BadRequestException("Já existe uma decisão em andamento para esta submissão. Aguarde e tente novamente.");
    }

    let claim: DecisionRow;
    if (prior?.status === "FAILED") {
      claim = await this.prisma.siteHubSubmissionDecision.update({
        where: { id: prior.id },
        data: { decision, reason, actorId: userId, status: "PROCESSING", lastError: null },
      }) as DecisionRow;
    } else {
      try {
        claim = await this.prisma.siteHubSubmissionDecision.create({
          data: { tenantId, submissionKey: key, decision, reason, actorId: userId, status: "PROCESSING" },
        }) as DecisionRow;
      } catch {
        // Concorrência: outra requisição reivindicou a mesma submissão.
        const existing = await this.prisma.siteHubSubmissionDecision.findUnique({ where }) as DecisionRow | null;
        if (existing?.status === "DECIDED" && existing.decision === decision) {
          return { ...this.view(existing), submissionKey: key, idempotent: true, notification: NOTIFICATION };
        }
        throw new BadRequestException("Esta submissão já recebeu uma decisão; recarregue a lista.");
      }
    }

    try {
      const found = await this.destination.findByKey(tenantId, key);
      if (!found) throw new NotFoundException("Submissão não encontrada no destino configurado.");
      if (found.status !== "pending") throw new BadRequestException("Esta submissão não está mais pendente.");
      await this.destination.decide(tenantId, found.id, decision as "APPROVED" | "REJECTED", reason);

      const saved = await this.prisma.siteHubSubmissionDecision.update({
        where: { id: claim.id },
        data: { status: "DECIDED", directusId: found.id },
      }) as DecisionRow;
      return { ...this.view(saved), submissionKey: key, idempotent: false, notification: NOTIFICATION };
    } catch (error) {
      await this.prisma.siteHubSubmissionDecision.update({
        where: { id: claim.id },
        data: {
          status: "FAILED",
          lastError: error instanceof Error ? error.message.slice(0, 300) : "Falha desconhecida",
        },
      });
      throw error;
    }
  }
}
