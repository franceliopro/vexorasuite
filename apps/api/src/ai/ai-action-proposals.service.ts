import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { Prisma } from "../generated/prisma/client";

export type AiProposalActor = { tenantId: string; userId: string; role: string };
export type AiProposalStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXECUTED" | "FAILED";

export const AI_PROPOSAL_STATUSES: AiProposalStatus[] = ["PENDING", "APPROVED", "REJECTED", "EXECUTED", "FAILED"];
/** Somente estes papéis decidem (aprovam/rejeitam/executam) uma proposta. */
export const AI_PROPOSAL_DECIDER_ROLES = ["OWNER", "ADMIN", "MANAGER"];

const ACTION_TYPE_PATTERN = /^[a-z0-9][a-z0-9._-]{1,79}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PAYLOAD_BYTES = 32 * 1024;

type ProposalRow = { id: string; tenantId: string; actionType: string; status: AiProposalStatus; payload: unknown };

/**
 * Executores internos registrados. Aprovar NÃO dispara ação externa inventada:
 * só tipos listados aqui executam, e o único executor atual é o registro interno
 * (sem efeito fora do próprio registro/auditoria). Tipos sem executor permanecem
 * APPROVED até ganharem um executor real e revisado.
 */
const EXECUTORS: Record<string, (proposal: ProposalRow) => Promise<Record<string, unknown>>> = {
  "internal.record": async () => ({ recorded: true, externalAction: false }),
};

export function aiProposalHasExecutor(actionType: string): boolean {
  return Object.prototype.hasOwnProperty.call(EXECUTORS, actionType);
}

const proposalSelect = {
  id: true, tenantId: true, authorId: true, source: true, actionType: true, title: true,
  summary: true, payload: true, status: true, approverId: true, decisionNote: true,
  decidedAt: true, executedAt: true, executionResult: true, failureReason: true,
  createdAt: true, updatedAt: true,
  author: { select: { id: true, name: true, email: true } },
  approver: { select: { id: true, name: true, email: true } },
} satisfies Prisma.AiActionProposalSelect;

@Injectable()
export class AiActionProposalsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(actor: AiProposalActor, input: { actionType?: unknown; title?: unknown; summary?: unknown; payload?: unknown; source?: unknown }) {
    const actionType = typeof input?.actionType === "string" ? input.actionType.trim() : "";
    if (!ACTION_TYPE_PATTERN.test(actionType)) throw new BadRequestException("Tipo de ação inválido.");
    const title = typeof input?.title === "string" ? input.title.trim() : "";
    if (!title || title.length > 160) throw new BadRequestException("Título da proposta inválido.");
    const summary = typeof input?.summary === "string" ? input.summary.trim().slice(0, 2000) : null;
    const payload = input?.payload === undefined ? {} : input.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new BadRequestException("Payload da proposta deve ser um objeto.");
    if (Buffer.byteLength(JSON.stringify(payload), "utf8") > MAX_PAYLOAD_BYTES) throw new BadRequestException("Payload da proposta excede 32 KB.");
    const source = typeof input?.source === "string" && /^[A-Z0-9_]{1,40}$/.test(input.source) ? input.source : "PERGUNTE_A_IA";
    return this.prisma.$transaction(async tx => {
      const proposal = await tx.aiActionProposal.create({
        data: { tenantId: actor.tenantId, authorId: actor.userId, source, actionType, title, summary, payload: payload as Prisma.InputJsonObject, status: "PENDING" },
        select: proposalSelect,
      });
      await tx.auditLog.create({ data: { tenantId: actor.tenantId, userId: actor.userId, action: "ai.action_proposal.created", entityType: "ai_action_proposal", entityId: proposal.id, details: { actionType, source } } });
      return proposal;
    });
  }

  async list(actor: AiProposalActor, status?: string) {
    if (status !== undefined && !AI_PROPOSAL_STATUSES.includes(status as AiProposalStatus)) throw new BadRequestException("Status inválido.");
    return this.prisma.aiActionProposal.findMany({
      where: { tenantId: actor.tenantId, ...(status ? { status: status as AiProposalStatus } : {}) },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: proposalSelect,
    });
  }

  async decide(actor: AiProposalActor, id: string, decision: "APPROVED" | "REJECTED", note?: unknown) {
    this.assertDecider(actor);
    const decisionNote = typeof note === "string" ? note.trim().slice(0, 1000) || null : null;
    return this.prisma.$transaction(async tx => {
      const current = await this.findInTenant(tx, actor.tenantId, id);
      if (current.status !== "PENDING") throw new ConflictException(`Proposta já decidida (${current.status}); transição inválida.`);
      const updated = await tx.aiActionProposal.updateMany({
        where: { id: current.id, tenantId: actor.tenantId, status: "PENDING" },
        data: { status: decision, approverId: actor.userId, decisionNote, decidedAt: new Date() },
      });
      if (updated.count !== 1) throw new ConflictException("Proposta já decidida por outra pessoa; recarregue a lista.");
      await tx.auditLog.create({ data: { tenantId: actor.tenantId, userId: actor.userId, action: decision === "APPROVED" ? "ai.action_proposal.approved" : "ai.action_proposal.rejected", entityType: "ai_action_proposal", entityId: current.id, details: { actionType: current.actionType, from: "PENDING", to: decision } } });
      return tx.aiActionProposal.findFirstOrThrow({ where: { id: current.id, tenantId: actor.tenantId }, select: proposalSelect });
    });
  }

  /**
   * Executa uma proposta APPROVED somente se houver executor interno registrado.
   * Sem executor: nada externo acontece e a proposta continua APPROVED (409).
   * Falha do executor: status FAILED com motivo, sem apagar a aprovação/auditoria.
   */
  async execute(actor: AiProposalActor, id: string) {
    this.assertDecider(actor);
    const current = await this.findInTenant(this.prisma, actor.tenantId, id);
    if (current.status !== "APPROVED") throw new ConflictException(`Somente proposta APPROVED pode executar (atual: ${current.status}).`);
    const executor = EXECUTORS[current.actionType];
    if (!executor) throw new ConflictException("Sem executor registrado para este tipo de ação; a proposta permanece aprovada, sem ação externa executada.");
    let result: Record<string, unknown>;
    try {
      result = await executor(current);
    } catch (error) {
      const failureReason = (error instanceof Error ? error.message : "Falha na execução.").slice(0, 1000);
      return this.prisma.$transaction(async tx => {
        const updated = await tx.aiActionProposal.updateMany({ where: { id: current.id, tenantId: actor.tenantId, status: "APPROVED" }, data: { status: "FAILED", failureReason } });
        if (updated.count !== 1) throw new ConflictException("Proposta mudou de status durante a execução; recarregue a lista.");
        await tx.auditLog.create({ data: { tenantId: actor.tenantId, userId: actor.userId, action: "ai.action_proposal.failed", entityType: "ai_action_proposal", entityId: current.id, details: { actionType: current.actionType, failureReason } } });
        return tx.aiActionProposal.findFirstOrThrow({ where: { id: current.id, tenantId: actor.tenantId }, select: proposalSelect });
      });
    }
    return this.prisma.$transaction(async tx => {
      const updated = await tx.aiActionProposal.updateMany({ where: { id: current.id, tenantId: actor.tenantId, status: "APPROVED" }, data: { status: "EXECUTED", executedAt: new Date(), executionResult: result as Prisma.InputJsonObject, failureReason: null } });
      if (updated.count !== 1) throw new ConflictException("Proposta mudou de status durante a execução; recarregue a lista.");
      await tx.auditLog.create({ data: { tenantId: actor.tenantId, userId: actor.userId, action: "ai.action_proposal.executed", entityType: "ai_action_proposal", entityId: current.id, details: { actionType: current.actionType } } });
      return tx.aiActionProposal.findFirstOrThrow({ where: { id: current.id, tenantId: actor.tenantId }, select: proposalSelect });
    });
  }

  private assertDecider(actor: AiProposalActor) {
    if (!AI_PROPOSAL_DECIDER_ROLES.includes(actor.role)) throw new ForbiddenException("Somente OWNER, ADMIN ou MANAGER podem decidir propostas da IA.");
  }

  /** Isolamento tenant: proposta de outra empresa é indistinguível de inexistente (404). */
  private async findInTenant(db: Pick<PrismaService, "aiActionProposal">, tenantId: string, id: string) {
    if (!UUID_PATTERN.test(id || "")) throw new NotFoundException("Proposta não encontrada.");
    const proposal = await db.aiActionProposal.findFirst({ where: { id, tenantId }, select: { id: true, tenantId: true, actionType: true, status: true, payload: true } });
    if (!proposal) throw new NotFoundException("Proposta não encontrada.");
    return proposal as ProposalRow;
  }
}
