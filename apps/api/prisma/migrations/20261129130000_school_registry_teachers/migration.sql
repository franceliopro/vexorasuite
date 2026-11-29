-- Cadastro escolar próprio do tenant: professores, separado de contatos/usuários genéricos.

CREATE TABLE IF NOT EXISTS "school_registry_teachers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "cpf" TEXT,
  "formation" TEXT,
  "notes" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "school_registry_teachers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "school_registry_teachers_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "school_registry_teachers_tenant_id_active_name_idx"
  ON "school_registry_teachers" ("tenant_id", "active", "name");
CREATE INDEX IF NOT EXISTS "school_registry_teachers_tenant_id_created_at_idx"
  ON "school_registry_teachers" ("tenant_id", "created_at");
