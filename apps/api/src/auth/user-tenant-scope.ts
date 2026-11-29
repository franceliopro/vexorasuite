import { ForbiddenException } from "@nestjs/common";

/**
 * Operações de equipe verificam a membership atual, mas User é global.
 * Antes de mutar campos globais, impedimos que um administrador de empresa
 * altere uma conta que também pertence a outra empresa ou à plataforma.
 * Chamá-la sempre dentro da transação que fez a checagem de membership.
 */
export async function assertTenantScopedUserMutation(
  tx: any,
  actor: { tenantId: string; isPlatformAdmin?: boolean },
  userId: string,
  tenantId: string = actor.tenantId,
): Promise<void> {
  if (actor.isPlatformAdmin === true) return;
  const target = await tx.user.findUnique({
    where: { id: userId },
    select: { isPlatformAdmin: true },
  });
  if (target?.isPlatformAdmin) {
    throw new ForbiddenException("A conta da administração Véxora só pode ser alterada pela plataforma.");
  }
  const otherTenants = await tx.membership.count({
    where: { userId, tenantId: { not: tenantId } },
  });
  if (otherTenants > 0) {
    throw new ForbiddenException("Esta conta está vinculada a outra empresa. Solicite a administração da Véxora.");
  }
}
