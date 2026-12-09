import { jest as jestGlobals } from "@jest/globals";
const jest = jestGlobals as any;
import { ForbiddenException } from "@nestjs/common";
jest.mock("bcryptjs", () => ({ hash: jest.fn().mockResolvedValue("hashed-password") }));
import { TeamController } from "./team.controller";

describe("TeamController password reset authorization", () => {
  const targetId = "target-user";
  const baseRequest = {
    user: {
      sub: "tenant-admin",
      tenantId: "tenant-a",
      role: "OWNER",
      isPlatformAdmin: false,
    },
  } as any;

  function createController(targetIsPlatformAdmin: boolean, actorIsPlatformAdmin = false, otherTenants = 0) {
    const tx = {
      $queryRaw: jest.fn(),
      membership: {
        findFirst: jest.fn().mockResolvedValue({
          id: "membership-1",
          user: { isPlatformAdmin: targetIsPlatformAdmin },
        }),
        count: jest.fn().mockResolvedValue(otherTenants),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({ isPlatformAdmin: targetIsPlatformAdmin }),
        update: jest.fn().mockResolvedValue({}),
      },
      pushSubscription: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const events = { publish: jest.fn() };
    const controller = new TeamController(prisma as any, events as any);
    const request = {
      ...baseRequest,
      user: { ...baseRequest.user, isPlatformAdmin: actorIsPlatformAdmin },
    } as any;
    return { controller, request, tx };
  }

  it("blocks OWNER/ADMIN reset of a platform administrator through team/:id/reset-password", async () => {
    const { controller, request, tx } = createController(true);

    await expect(controller.resetPassword(request, targetId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.pushSubscription.deleteMany).not.toHaveBeenCalled();
  });

  it("blocks a company administrator from resetting a user linked to another company", async () => {
    const { controller, request, tx } = createController(false, false, 1);

    await expect(controller.resetPassword(request, targetId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(tx.membership.count).toHaveBeenCalledWith({
      where: { userId: targetId, tenantId: { not: "tenant-a" } },
    });
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.pushSubscription.deleteMany).not.toHaveBeenCalled();
  });

  it("allows a platform administrator to reset a platform administrator password", async () => {
    const { controller, request, tx } = createController(true, true);

    await expect(controller.resetPassword(request, targetId)).resolves.toMatchObject({
      reset: true,
      mustChangePassword: true,
    });
    expect(tx.user.update).toHaveBeenCalledTimes(1);
    expect(tx.pushSubscription.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "tenant-a", userId: targetId } });
  });
});

// Regressão: mesma identidade, papel/atividade independentes por empresa (caso Raiane).
describe("TeamController membership por empresa", () => {
  const ownerFaeter = {
    user: { sub: "owner-1", tenantId: "tenant-faeter", tenantSlug: "faeter", role: "OWNER", isPlatformAdmin: false, allowedModules: [] },
  } as any;

  function setup(existingMembership: any = null) {
    const tx = {
      $queryRaw: jest.fn(),
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: "user-raiane", name: "Raiane", email: "raianeats1@gmail.com", isActive: true, isPlatformAdmin: false, mustChangePassword: false }),
        update: jest.fn().mockResolvedValue({}),
      },
      membership: {
        findFirst: jest.fn().mockResolvedValue(existingMembership),
        create: jest.fn().mockResolvedValue({ id: "membership-faeter" }),
        update: jest.fn().mockResolvedValue({}),
      },
      department: { count: jest.fn().mockResolvedValue(0) },
      departmentMember: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }), createMany: jest.fn().mockResolvedValue({ count: 0 }) },
      refreshToken: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) };
    return { controller: new TeamController(prisma as any, { publish: jest.fn() } as any), tx };
  }

  it("vincula conta ativa de outra empresa como ADMIN aqui, sem trocar senha nem papel de lá", async () => {
    const { controller, tx } = setup(null);
    const result: any = await controller.create(ownerFaeter, { name: "Raiane", email: "raianeats1@gmail.com", role: "ADMIN" });
    expect(result).toMatchObject({ id: "user-raiane", role: "ADMIN", linkedExisting: true });
    expect(result.temporaryPassword).toBeUndefined();
    expect(tx.membership.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tenantId: "tenant-faeter", userId: "user-raiane", role: "ADMIN", isActive: true }),
    });
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it("rejeita vínculo duplicado ativo na mesma empresa", async () => {
    const { controller } = setup({ id: "m1", isActive: true, knownBy: "" });
    await expect(controller.create(ownerFaeter, { name: "Raiane", email: "raianeats1@gmail.com", role: "ADMIN" }))
      .rejects.toThrow("já está vinculada a esta empresa");
  });

  it("desativar atinge só a membership desta empresa", async () => {
    const { controller, tx } = setup({ id: "membership-faeter", user: { isPlatformAdmin: false } });
    await expect(controller.remove(ownerFaeter, "user-raiane")).resolves.toEqual({ deactivated: true });
    expect(tx.membership.update).toHaveBeenCalledWith({
      where: { id: "membership-faeter" },
      data: { isActive: false, authVersion: { increment: 1 } },
    });
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.refreshToken.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "tenant-faeter", userId: "user-raiane" } });
  });

  it("reativar membership com identidade ativa não gera senha temporária", async () => {
    const { controller, tx } = setup({ id: "membership-faeter", isActive: false, user: { isPlatformAdmin: false, isActive: true } });
    const result: any = await controller.reactivate(ownerFaeter, "user-raiane");
    expect(result).toEqual({ reactivated: true });
    expect(tx.membership.update).toHaveBeenCalledWith({ where: { id: "membership-faeter" }, data: { isActive: true } });
    expect(tx.user.update).not.toHaveBeenCalled();
  });
});
