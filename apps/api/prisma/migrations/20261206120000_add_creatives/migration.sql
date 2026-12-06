-- CreateTable
CREATE TABLE "creatives" (
    "id" TEXT NOT NULL,
    "tenantId" UUID NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'IMAGE',
    "format" TEXT,
    "storage_url" TEXT NOT NULL,
    "thumbnail_url" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source" TEXT NOT NULL DEFAULT 'studio',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "creatives_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "creatives_tenantId_idx" ON "creatives"("tenantId");
CREATE INDEX "creatives_tenantId_type_idx" ON "creatives"("tenantId", "type");

-- AddForeignKey
ALTER TABLE "creatives" ADD CONSTRAINT "creatives_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;