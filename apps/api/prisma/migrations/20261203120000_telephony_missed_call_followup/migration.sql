-- CreateTable
CREATE TABLE "telephony_missed_call_followups" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "external_call_id" TEXT NOT NULL,
    "caller_phone" TEXT NOT NULL,
    "reason" TEXT,
    "channel_connection_id" UUID,
    "contact_id" UUID,
    "conversation_id" UUID,
    "message_id" UUID,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "telephony_missed_call_followups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "telephony_missed_call_followups_idempotency_key" ON "telephony_missed_call_followups"("tenant_id", "provider", "external_call_id");

-- CreateIndex
CREATE INDEX "telephony_missed_call_followups_tenant_id_created_at_idx" ON "telephony_missed_call_followups"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "telephony_missed_call_followups_tenant_id_status_idx" ON "telephony_missed_call_followups"("tenant_id", "status");

-- AddForeignKey
ALTER TABLE "telephony_missed_call_followups" ADD CONSTRAINT "telephony_missed_call_followups_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
