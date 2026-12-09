-- Lembretes da escola de música (mensalidade/aula): registro de disparo
-- idempotente. A única (tenant_id, dedupe_key) garante que scheduler
-- repetido/concorrente nunca envia o mesmo lembrete duas vezes.
CREATE TABLE IF NOT EXISTS "school_reminder_dispatches" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "dedupe_key" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "recipient_person_id" UUID,
  "status" TEXT NOT NULL DEFAULT 'CLAIMED',
  "attempts" INTEGER NOT NULL DEFAULT 1,
  "message_id" TEXT,
  "error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "school_reminder_dispatches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "school_reminder_dispatches_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "school_reminder_dispatches_tenant_id_dedupe_key_key"
  ON "school_reminder_dispatches"("tenant_id", "dedupe_key");
CREATE INDEX IF NOT EXISTS "school_reminder_dispatches_tenant_id_status_idx"
  ON "school_reminder_dispatches"("tenant_id", "status");
