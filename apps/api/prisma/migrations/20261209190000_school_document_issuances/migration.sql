-- Histórico/idempotência: aprovação EJA (WhatsApp) e certificado em lote.
CREATE TABLE "school_document_issuances" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "subject_id" TEXT,
  "subject_name" TEXT NOT NULL,
  "course_name" TEXT NOT NULL,
  "competence" TEXT,
  "status" TEXT NOT NULL DEFAULT 'GENERATED',
  "message_id" TEXT,
  "error" TEXT,
  "content_hash" TEXT,
  "details" JSONB NOT NULL DEFAULT '{}',
  "created_by_id" UUID,
  "sent_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "school_document_issuances_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "school_document_issuances_tenant_id_idempotency_key_key"
  ON "school_document_issuances"("tenant_id", "idempotency_key");
CREATE INDEX "school_document_issuances_tenant_id_kind_created_at_idx"
  ON "school_document_issuances"("tenant_id", "kind", "created_at");
CREATE INDEX "school_document_issuances_tenant_id_subject_id_idx"
  ON "school_document_issuances"("tenant_id", "subject_id");
ALTER TABLE "school_document_issuances"
  ADD CONSTRAINT "school_document_issuances_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
