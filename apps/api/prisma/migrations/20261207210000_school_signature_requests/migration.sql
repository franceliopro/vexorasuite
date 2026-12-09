-- Assinatura eletrônica própria da Véxora para contratos de matrícula.
-- Aditivo: envelopes Documenso antigos (school_envelopes) permanecem legíveis.
CREATE TABLE "school_signature_requests" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'VEXORA',
    "status" TEXT NOT NULL DEFAULT 'WAITING_CONTRACTOR',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "document_hash" TEXT NOT NULL,
    "fields" JSONB NOT NULL DEFAULT '[]',
    "final_pdf" BYTEA,
    "final_hash" TEXT,
    "expires_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "school_signature_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "school_signature_signers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "token_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "method" TEXT,
    "typed_name" TEXT,
    "signature_image" BYTEA,
    "consent_at" TIMESTAMP(3),
    "signed_at" TIMESTAMP(3),
    "ip" TEXT,
    "user_agent" TEXT,
    "audit" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "school_signature_signers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "school_signature_signers_token_hash_key" ON "school_signature_signers"("token_hash");
CREATE UNIQUE INDEX "school_signature_signers_request_id_role_key" ON "school_signature_signers"("request_id", "role");
CREATE INDEX "school_signature_requests_tenant_id_status_idx" ON "school_signature_requests"("tenant_id", "status");
CREATE INDEX "school_signature_requests_submission_id_created_at_idx" ON "school_signature_requests"("submission_id", "created_at");
CREATE INDEX "school_signature_signers_tenant_id_status_idx" ON "school_signature_signers"("tenant_id", "status");

ALTER TABLE "school_signature_requests" ADD CONSTRAINT "school_signature_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_signature_requests" ADD CONSTRAINT "school_signature_requests_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "school_enrollment_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_signature_signers" ADD CONSTRAINT "school_signature_signers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_signature_signers" ADD CONSTRAINT "school_signature_signers_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "school_signature_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
