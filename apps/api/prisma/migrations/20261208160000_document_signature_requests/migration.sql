-- Assinatura genérica dentro do documento visual (Fatia 3).
-- Aditivo: nenhuma tabela ou dado existente é alterado ou removido.
-- Fluxo escolar (school_signature_*) permanece intacto.
-- Só o hash do token de cada signatário é persistido.
CREATE TABLE "document_signature_requests" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "generated_document_id" UUID NOT NULL,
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

    CONSTRAINT "document_signature_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "document_signature_signers" (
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

    CONSTRAINT "document_signature_signers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "document_signature_signers_token_hash_key" ON "document_signature_signers"("token_hash");
CREATE UNIQUE INDEX "document_signature_signers_request_id_role_key" ON "document_signature_signers"("request_id", "role");
CREATE INDEX "document_signature_requests_tenant_id_status_idx" ON "document_signature_requests"("tenant_id", "status");
CREATE INDEX "document_signature_requests_generated_document_id_created_at_idx" ON "document_signature_requests"("generated_document_id", "created_at");
CREATE INDEX "document_signature_signers_tenant_id_status_idx" ON "document_signature_signers"("tenant_id", "status");

ALTER TABLE "document_signature_requests" ADD CONSTRAINT "document_signature_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_signature_requests" ADD CONSTRAINT "document_signature_requests_generated_document_id_fkey" FOREIGN KEY ("generated_document_id") REFERENCES "generated_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_signature_signers" ADD CONSTRAINT "document_signature_signers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_signature_signers" ADD CONSTRAINT "document_signature_signers_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "document_signature_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
