-- Registro central de propostas/aprovações do Pergunte a IA (aditivo).
DO $$ BEGIN
  CREATE TYPE "AiActionProposalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXECUTED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "ai_action_proposals" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "author_id" UUID,
  "source" TEXT NOT NULL DEFAULT 'PERGUNTE_A_IA',
  "action_type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "summary" TEXT,
  "payload" JSONB NOT NULL DEFAULT '{}',
  "status" "AiActionProposalStatus" NOT NULL DEFAULT 'PENDING',
  "approver_id" UUID,
  "decision_note" TEXT,
  "decided_at" TIMESTAMP(3),
  "executed_at" TIMESTAMP(3),
  "execution_result" JSONB,
  "failure_reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ai_action_proposals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ai_action_proposals_tenant_id_status_created_at_idx"
  ON "ai_action_proposals" ("tenant_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "ai_action_proposals_tenant_id_author_id_idx"
  ON "ai_action_proposals" ("tenant_id", "author_id");

DO $$ BEGIN
  ALTER TABLE "ai_action_proposals"
    ADD CONSTRAINT "ai_action_proposals_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ai_action_proposals"
    ADD CONSTRAINT "ai_action_proposals_author_id_fkey"
    FOREIGN KEY ("author_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ai_action_proposals"
    ADD CONSTRAINT "ai_action_proposals_approver_id_fkey"
    FOREIGN KEY ("approver_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
