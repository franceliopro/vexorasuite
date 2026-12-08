-- Prontuário acadêmico Faeter/Escola: matérias pendentes/cumpridas por
-- matrícula e evasão auditável. Aditivo: nenhum dado ou tabela removido.
CREATE TABLE "school_subject_progress" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "enrollment_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "completed_at" TIMESTAMP(3),
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_subject_progress_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "school_subject_progress_tenant_id_enrollment_id_subject_id_key" ON "school_subject_progress"("tenant_id", "enrollment_id", "subject_id");
CREATE INDEX "school_subject_progress_tenant_id_enrollment_id_status_idx" ON "school_subject_progress"("tenant_id", "enrollment_id", "status");
CREATE INDEX "school_subject_progress_tenant_id_subject_id_idx" ON "school_subject_progress"("tenant_id", "subject_id");

ALTER TABLE "school_subject_progress" ADD CONSTRAINT "school_subject_progress_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_subject_progress" ADD CONSTRAINT "school_subject_progress_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "school_enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "school_enrollments" ADD COLUMN "dropout_at" TIMESTAMP(3);
ALTER TABLE "school_enrollments" ADD COLUMN "dropout_reason" TEXT;
ALTER TABLE "school_enrollments" ADD COLUMN "dropout_recorded_by_id" UUID;
