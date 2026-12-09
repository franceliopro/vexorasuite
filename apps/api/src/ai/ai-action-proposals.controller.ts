import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AuditCovered } from "../common/audit/audit.decorator";
import { AuthGuard } from "../auth/auth.guard";
import { AuthenticatedRequest } from "../auth/auth.types";
import { AiActionProposalsService, aiProposalHasExecutor } from "./ai-action-proposals.service";

/**
 * Registro central de propostas do Pergunte a IA. Tenant e autor vêm sempre da
 * sessão (nunca do corpo); decisão/execução exigem OWNER/ADMIN/MANAGER no serviço.
 */
@AuditCovered()
@Controller("assistant/action-proposals")
@UseGuards(AuthGuard)
export class AiActionProposalsController {
  constructor(private readonly proposals: AiActionProposalsService) {}

  private actor(req: AuthenticatedRequest) {
    return { tenantId: req.user.tenantId, userId: req.user.sub, role: req.user.role };
  }

  @Post()
  async create(@Req() req: AuthenticatedRequest, @Body() body: { actionType?: unknown; title?: unknown; summary?: unknown; payload?: unknown; source?: unknown }) {
    const proposal = await this.proposals.create(this.actor(req), body ?? {});
    return { proposal: { ...proposal, hasExecutor: aiProposalHasExecutor(proposal.actionType) } };
  }

  @Get()
  async list(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    const proposals = await this.proposals.list(this.actor(req), status || undefined);
    return {
      proposals: proposals.map(proposal => ({ ...proposal, hasExecutor: aiProposalHasExecutor(proposal.actionType) })),
      canDecide: ["OWNER", "ADMIN", "MANAGER"].includes(req.user.role),
    };
  }

  @Post(":id/approve")
  async approve(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: { note?: unknown }) {
    const proposal = await this.proposals.decide(this.actor(req), id, "APPROVED", body?.note);
    return { proposal: { ...proposal, hasExecutor: aiProposalHasExecutor(proposal.actionType) } };
  }

  @Post(":id/reject")
  async reject(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: { note?: unknown }) {
    const proposal = await this.proposals.decide(this.actor(req), id, "REJECTED", body?.note);
    return { proposal: { ...proposal, hasExecutor: aiProposalHasExecutor(proposal.actionType) } };
  }

  @Post(":id/execute")
  async execute(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    const proposal = await this.proposals.execute(this.actor(req), id);
    return { proposal: { ...proposal, hasExecutor: aiProposalHasExecutor(proposal.actionType) } };
  }
}
