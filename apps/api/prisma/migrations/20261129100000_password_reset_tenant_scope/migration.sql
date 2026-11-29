ALTER TABLE "password_reset_tokens"
  ADD COLUMN IF NOT EXISTS "tenant_id" UUID;

CREATE INDEX IF NOT EXISTS "password_reset_tokens_tenant_id_expires_at_idx"
  ON "password_reset_tokens"("tenant_id", "expires_at");

ALTER TABLE "password_reset_tokens"
  DROP CONSTRAINT IF EXISTS "password_reset_tokens_tenant_id_fkey";

ALTER TABLE "password_reset_tokens"
  ADD CONSTRAINT "password_reset_tokens_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

COMMENT ON COLUMN "password_reset_tokens"."tenant_id" IS
  'Company context of the recovery link; a global password reset must not cross tenant boundaries.';
