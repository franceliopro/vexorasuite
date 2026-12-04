CREATE TABLE "studio_brand_profiles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "logo_url" TEXT,
    "primary_color" TEXT NOT NULL DEFAULT '#2563EB',
    "secondary_color" TEXT NOT NULL DEFAULT '#0F172A',
    "accent_color" TEXT NOT NULL DEFAULT '#F59E0B',
    "heading_font_family" TEXT NOT NULL DEFAULT 'Inter',
    "body_font_family" TEXT NOT NULL DEFAULT 'Inter',
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "studio_brand_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "studio_brand_profiles_tenant_id_key" ON "studio_brand_profiles"("tenant_id");
ALTER TABLE "studio_brand_profiles" ADD CONSTRAINT "studio_brand_profiles_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "studio_projects" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "deliverable" TEXT NOT NULL,
    "channel_format" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "destination_details" TEXT,
    "approved_source" TEXT NOT NULL,
    "approver" TEXT NOT NULL,
    "deadline" DATE NOT NULL,
    "brand_snapshot" JSONB NOT NULL,
    "conversation" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "studio_projects_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "studio_projects_tenant_id_status_created_at_idx" ON "studio_projects"("tenant_id", "status", "created_at");
ALTER TABLE "studio_projects" ADD CONSTRAINT "studio_projects_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
