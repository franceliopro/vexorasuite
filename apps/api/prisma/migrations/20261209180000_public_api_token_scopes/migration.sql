ALTER TABLE "public_api_tokens" ADD COLUMN IF NOT EXISTS "scopes" TEXT[] NOT NULL DEFAULT ARRAY['read','write'];
ALTER TABLE "public_api_tokens" ADD COLUMN IF NOT EXISTS "expires_at" TIMESTAMP(3);
ALTER TABLE "public_api_tokens" ADD COLUMN IF NOT EXISTS "created_by_id" UUID;
