-- Papel/permissões/atividade são por empresa (membership), não da identidade global.
ALTER TABLE "memberships" ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true;
-- Preserva o estado legado: conta globalmente desativada tinha todas as empresas desativadas.
UPDATE "memberships" m SET "is_active" = false FROM "users" u WHERE u."id" = m."user_id" AND u."is_active" = false;
