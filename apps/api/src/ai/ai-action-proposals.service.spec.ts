import { jest as jestGlobals } from "@jest/globals";
const jest = jestGlobals as any;
import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { AiActionProposalsService } from "./ai-action-proposals.service";

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const OWNER = "33333333-3333-4333-8333-333333333333";
const AGENT = "44444444-4444-4444-8444-444444444444";
const PROPOSAL = "55555555-5555-4555-8555-555555555555";

function setup(status = "PENDING", actionType = "internal.record") {
  const row: any = { id: PROPOSAL, tenantId: TENANT_A, authorId: AGENT, source: "PERGUNTE_A_IA", actionType, title: "Registrar nota", summary: null, payload: {}, status, approverId: null, decisionNote: null, decidedAt: null, executedAt: null, executionResult: null, failureReason: null, createdAt: new Date(), updatedAt: new Date(), author: null, approver: null };
  const matches = (where: any) => (!where.id || where.id === row.id) && (!where.tenantId || where.tenantId === row.tenantId) && (!where.status || where.status === row.status);
  const db: any = {
    aiActionProposal: {
      create: jest.fn(async ({ data }: any) => Object.assign(row, data, { id: PROPOSAL })),
      findMany: jest.fn(async ({ where }: any) => (matches(where) ? [row] : [])),
      findFirst: jest.fn(async ({ where }: any) => (matches(where) ? row : null)),
      findFirstOrThrow: jest.fn(async ({ where }: any) => { if (!matches(where)) throw new Error("not found"); return row; }),
      updateMany: jest.fn(async ({ where, data }: any) => { if (!matches(where)) return { count: 0 }; Object.assign(row, data); return { count: 1 }; }),
    },
    auditLog: { create: jest.fn(async () => ({})) },
  };
  db.$transaction = jest.fn(async (fn: any) => fn(db));
  return { row, db, service: new AiActionProposalsService(db) };
}

const owner = { tenantId: TENANT_A, userId: OWNER, role: "OWNER" };
const agent = { tenantId: TENANT_A, userId: AGENT, role: "AGENT" };

describe("AiActionProposalsService", () => {
  it("creates a PENDING proposal scoped to the session tenant and audits it", async () => {
    const { row, db, service } = setup();
    const created: any = await service.create(agent, { actionType: "internal.record", title: "Registrar nota", payload: { note: "ok" } });
    expect(created.status).toBe("PENDING");
    expect(row.tenantId).toBe(TENANT_A);
    expect(row.authorId).toBe(AGENT);
    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "ai.action_proposal.created", tenantId: TENANT_A }) }));
  });

  it("lists only the actor tenant proposals", async () => {
    const { db, service } = setup();
    await service.list(owner, "PENDING");
    expect(db.aiActionProposal.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: TENANT_A, status: "PENDING" } }));
    const other = await service.list({ tenantId: TENANT_B, userId: OWNER, role: "OWNER" });
    expect(other).toEqual([]);
  });

  it("hides another tenant proposal as not found on decide (tenant isolation)", async () => {
    const { row, service } = setup();
    await expect(service.decide({ tenantId: TENANT_B, userId: OWNER, role: "OWNER" }, PROPOSAL, "APPROVED")).rejects.toBeInstanceOf(NotFoundException);
    expect(row.status).toBe("PENDING");
  });

  it("forbids AGENT from approving or rejecting", async () => {
    const { row, service } = setup();
    await expect(service.decide(agent, PROPOSAL, "APPROVED")).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.decide(agent, PROPOSAL, "REJECTED")).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.execute(agent, PROPOSAL)).rejects.toBeInstanceOf(ForbiddenException);
    expect(row.status).toBe("PENDING");
  });

  it("allows OWNER/ADMIN/MANAGER to decide and records approver + timestamp", async () => {
    for (const role of ["OWNER", "ADMIN", "MANAGER"]) {
      const { row, service } = setup();
      const decided: any = await service.decide({ tenantId: TENANT_A, userId: OWNER, role }, PROPOSAL, "APPROVED", "pode seguir");
      expect(decided.status).toBe("APPROVED");
      expect(row.approverId).toBe(OWNER);
      expect(row.decidedAt).toBeInstanceOf(Date);
      expect(row.decisionNote).toBe("pode seguir");
    }
  });

  it("rejects invalid status transitions (decide twice, execute pending/rejected)", async () => {
    const { service } = setup();
    await service.decide(owner, PROPOSAL, "REJECTED");
    await expect(service.decide(owner, PROPOSAL, "APPROVED")).rejects.toBeInstanceOf(ConflictException);
    await expect(service.execute(owner, PROPOSAL)).rejects.toBeInstanceOf(ConflictException);

    const pending = setup();
    await expect(pending.service.execute(owner, PROPOSAL)).rejects.toBeInstanceOf(ConflictException);
  });

  it("executes only the registered internal action and marks EXECUTED", async () => {
    const { row, db, service } = setup("APPROVED", "internal.record");
    const executed: any = await service.execute(owner, PROPOSAL);
    expect(executed.status).toBe("EXECUTED");
    expect(row.executedAt).toBeInstanceOf(Date);
    expect(row.executionResult).toEqual({ recorded: true, externalAction: false });
    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "ai.action_proposal.executed" }) }));
  });

  it("never invents an external execution: unknown type stays APPROVED", async () => {
    const { row, service } = setup("APPROVED", "social.publish");
    await expect(service.execute(owner, PROPOSAL)).rejects.toBeInstanceOf(ConflictException);
    expect(row.status).toBe("APPROVED");
    expect(row.executedAt).toBeNull();
  });
});
