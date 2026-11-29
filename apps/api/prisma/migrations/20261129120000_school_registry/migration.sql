-- Cadastros escolares próprios do tenant (alunos e cursos), separados do CRM/contatos genéricos.

CREATE TABLE IF NOT EXISTS "school_registry_students" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "cpf" TEXT,
  "address_line" TEXT,
  "notes" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "school_registry_students_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "school_registry_students_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "school_registry_students_tenant_id_active_name_idx"
  ON "school_registry_students" ("tenant_id", "active", "name");
CREATE INDEX IF NOT EXISTS "school_registry_students_tenant_id_created_at_idx"
  ON "school_registry_students" ("tenant_id", "created_at");

CREATE TABLE IF NOT EXISTS "school_registry_courses" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "summary" TEXT,
  "what_will_be_taught" TEXT,
  "level" TEXT,
  "duration_label" TEXT,
  "tuition_amount_cents" INTEGER,
  "image_url" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "school_registry_courses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "school_registry_courses_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "school_registry_courses_tuition_amount_cents_check"
    CHECK ("tuition_amount_cents" IS NULL OR "tuition_amount_cents" >= 0)
);

CREATE INDEX IF NOT EXISTS "school_registry_courses_tenant_id_active_name_idx"
  ON "school_registry_courses" ("tenant_id", "active", "name");
CREATE INDEX IF NOT EXISTS "school_registry_courses_tenant_id_created_at_idx"
  ON "school_registry_courses" ("tenant_id", "created_at");
