ALTER TABLE "memberships"
  ADD COLUMN IF NOT EXISTS "auth_version" INTEGER NOT NULL DEFAULT 0;

COMMENT ON COLUMN "memberships"."auth_version" IS
  'Versão de sessão por empresa: encerra a sessão de um tenant sem revogar as demais.';
