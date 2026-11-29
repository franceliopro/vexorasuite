import { ForbiddenException } from "@nestjs/common";
import { AuthService } from "./auth.service";

describe("AuthService password reset authorization", () => {
  const targetId = "target-user";

  function createService(targetIsPlatformAdmin: boolean, otherTenants = 0) {
    const userUpdate = jest.fn().mockResolvedValue({});
    const membershipCount = jest.fn().mockResolvedValue(otherTenants);
    const tx = {
      $queryRaw: jest.fn(),
      membership: {
        findUnique: jest.fn().mockResolvedValue({
          id: "membership-1",
          user: { isPlatformAdmin: targetIsPlatformAdmin },
        }),
        count: membershipCount,
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({ isPlatformAdmin: targetIsPlatformAdmin }),
        update: userUpdate,
      },
    };
    const prisma = { $transaction: jest.fn(async (callback: any) => callback(tx)) };
    return { service: new AuthService(prisma as any, {} as any), tx, userUpdate, membershipCount };
  }

  it("blocks OWNER/ADMIN reset of a platform administrator through auth/users/:id/reset-password", async () => {
    const { service, userUpdate } = createService(true);

    await expect(
      service.resetUserPassword("tenant-a", "ADMIN", false, targetId),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it("blocks a reset when the target also belongs to another company", async () => {
    const { service, userUpdate, membershipCount } = createService(false, 1);

    await expect(
      service.resetUserPassword("tenant-a", "ADMIN", false, targetId),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(membershipCount).toHaveBeenCalledWith({ where: { userId: targetId, tenantId: { not: "tenant-a" } } });
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it("allows a platform administrator to reset a platform administrator password", async () => {
    const { service, userUpdate } = createService(true);

    await expect(
      service.resetUserPassword("platform-tenant", "OWNER", true, targetId),
    ).resolves.toMatchObject({ ok: true });
    expect(userUpdate).toHaveBeenCalledTimes(1);
    expect(userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: targetId },
        data: expect.objectContaining({
          mustChangePassword: true,
          authVersion: { increment: 1 },
        }),
      }),
    );
  });
});
