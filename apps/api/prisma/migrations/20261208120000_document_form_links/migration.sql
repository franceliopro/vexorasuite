-- Formulário público do cliente ligado ao modelo de documento (Fatia 2).
-- Aditivo: nenhuma tabela ou dado existente é alterado ou removido.
-- Só o hash do token do link é persistido.
CREATE TABLE "document_form_links" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "contact_id" UUID,
    "token_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "preset_values" JSONB NOT NULL DEFAULT '{}',
    "answers" JSONB,
    "consent_at" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "generated_document_id" UUID,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_form_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "document_form_links_token_hash_key" ON "document_form_links"("token_hash");
CREATE UNIQUE INDEX "document_form_links_generated_document_id_key" ON "document_form_links"("generated_document_id");
CREATE INDEX "document_form_links_tenant_id_status_idx" ON "document_form_links"("tenant_id", "status");
CREATE INDEX "document_form_links_tenant_id_template_id_created_at_idx" ON "document_form_links"("tenant_id", "template_id", "created_at");

ALTER TABLE "document_form_links" ADD CONSTRAINT "document_form_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_form_links" ADD CONSTRAINT "document_form_links_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "document_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_form_links" ADD CONSTRAINT "document_form_links_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "document_form_links" ADD CONSTRAINT "document_form_links_generated_document_id_fkey" FOREIGN KEY ("generated_document_id") REFERENCES "generated_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
