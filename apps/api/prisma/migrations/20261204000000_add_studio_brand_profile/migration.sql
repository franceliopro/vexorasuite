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
