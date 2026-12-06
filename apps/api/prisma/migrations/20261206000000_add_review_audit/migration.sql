-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'INVITED');

-- CreateTable
CREATE TABLE "review_audits" (
    "id" TEXT NOT NULL,
    "tenantId" UUID NOT NULL,
    "contactId" TEXT,
    "conversationId" TEXT,
    "contactName" TEXT,
    "contactPhone" TEXT,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "origin" TEXT NOT NULL DEFAULT 'WHATSAPP',
    "status" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewerId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "googleInvitedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "review_audits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "review_audits_tenantId_status_idx" ON "review_audits"("tenantId", "status");
CREATE INDEX "review_audits_tenantId_createdAt_idx" ON "review_audits"("tenantId", "createdAt");

-- AddForeignKey
ALTER TABLE "review_audits" ADD CONSTRAINT "review_audits_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;