import { compare } from "bcryptjs";
import { ForbiddenException } from "@nestjs/common";
import { AuthService } from "./auth.service";

describe("temporary administrative passwords", () => {
  const throttle = { assertAllowed: jest.fn(), recordFailure: jest.fn(), clear: jest.fn() };
  const jwt = {} as any;

  it("generates a unique temporary password for a new user", async () => {
    const created = { id: "user-1", name: "Ana", email: "ana@example.com", avatarUrl: null };
    const userCreate = jest.fn().mockResolvedValue(created);
    const prisma: any = {
      $transaction: jest.fn(async (callback: any) => callback({
        user: { findUnique: jest.fn().mockResolvedValue(null), create: userCreate },
        membership: { create: jest.fn() },
      })),
    };
    const service = new AuthService(prisma, jwt, throttle as any);
    const result = await service.createUser("tenant-1", "OWNER", false, {
      name: "Ana",
      email: "ana@example.com",
      role: "AGENT",
    });

    expect(result.temporaryPassword).toMatch(/^Vx![A-Za-z0-9_-]{32}$/);
    expect(result.temporaryPassword).not.toBe("Senha@123");
    await expect(compare(result.temporaryPassword!, userCreate.mock.calls[0][0].data.passwordHash)).resolves.toBe(true);
  }, 15000);

  function resetSetup(options: { targetIsPlatformAdmin?: boolean; otherTenants?: number } = {}) {
    const userUpdate = jest.fn().mockResolvedValue({});
    const targetFindUnique = jest.fn().mockResolvedValue({ isPlatformAdmin: options.targetIsPlatformAdmin === true });
    const membershipCount = jest.fn().mockResolvedValue(options.otherTenants ?? 0);
    const prisma: any = {
      $transaction: jest.fn(async (callback: any) => callback({
        $queryRaw: jest.fn(),
        membership: {
          findUnique: jest.fn().mockResolvedValue({ id: "membership-1", user: { isPlatformAdmin: options.targetIsPlatformAdmin === true } }),
          count: membershipCount,
        },
        user: { findUnique: targetFindUnique, update: userUpdate },
      })),
    };
    const service = new AuthService(prisma, jwt, throttle as any);
    return { service, userUpdate, targetFindUnique, membershipCount };
  }

  it("generates a new temporary password when resetting a user of this company", async () => {
    const { service, userUpdate, membershipCount } = resetSetup();
    const result = await service.resetUserPassword("tenant-1", "ADMIN", false, "user-1");

    expect(result.temporaryPassword).toMatch(/^Vx![A-Za-z0-9_-]{32}$/);
    expect(result.temporaryPassword).not.toBe("Senha@123");
    expect(membershipCount).toHaveBeenCalledWith({ where: { userId: "user-1", tenantId: { not: "tenant-1" } } });
    await expect(compare(result.temporaryPassword!, userUpdate.mock.calls[0][0].data.passwordHash)).resolves.toBe(true);
  }, 15000);

  it("never resets a user that also belongs to another company", async () => {
    const { service, userUpdate } = resetSetup({ otherTenants: 1 });
    await expect(service.resetUserPassword("tenant-1", "ADMIN", false, "user-1")).rejects.toBeInstanceOf(ForbiddenException);
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it("never resets a platform administrator from a company context", async () => {
    const { service, userUpdate } = resetSetup({ targetIsPlatformAdmin: true });
    await expect(service.resetUserPassword("tenant-1", "ADMIN", false, "user-1")).rejects.toBeInstanceOf(ForbiddenException);
    expect(userUpdate).not.toHaveBeenCalled();
  });
});
