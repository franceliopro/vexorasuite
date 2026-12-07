-- Cobrança mensal de mensalidade gerada pela Véxora (InfinitePay link avulso
-- por competência ou baixa em espécie). Aditivo: nenhuma tabela removida.
CREATE TABLE "school_tuition_charges" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "enrollment_id" UUID NOT NULL,
    "period_key" TEXT NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "due_date" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "provider" TEXT NOT NULL DEFAULT 'INFINITEPAY',
    "checkout_url" TEXT,
    "order_nsu" TEXT,
    "paid_at" TIMESTAMP(3),
    "paid_method" TEXT,
    "paid_amount_cents" INTEGER,
    "paid_by_user_id" UUID,
    "notes" TEXT,
    "duplicate_payment_at" TIMESTAMP(3),
    "duplicate_details" JSONB,
    "delivery_status" TEXT,
    "delivery_error" TEXT,
    "last_reminder_stage" TEXT,
    "last_reminder_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_tuition_charges_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "school_tuition_charges_order_nsu_key" ON "school_tuition_charges"("order_nsu");
CREATE UNIQUE INDEX "school_tuition_charges_tenant_id_enrollment_id_period_key_key" ON "school_tuition_charges"("tenant_id", "enrollment_id", "period_key");
CREATE INDEX "school_tuition_charges_tenant_id_status_due_date_idx" ON "school_tuition_charges"("tenant_id", "status", "due_date");
CREATE INDEX "school_tuition_charges_tenant_id_enrollment_id_idx" ON "school_tuition_charges"("tenant_id", "enrollment_id");

ALTER TABLE "school_tuition_charges" ADD CONSTRAINT "school_tuition_charges_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_tuition_charges" ADD CONSTRAINT "school_tuition_charges_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "school_enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Recebimento pode baixar uma cobrança mensal; baixa de provedor não tem
-- usuário humano e baixa manual pode ser estornada sem apagar o registro.
ALTER TABLE "school_payment_receipts" ADD COLUMN "charge_id" UUID;
ALTER TABLE "school_payment_receipts" ADD COLUMN "voided_at" TIMESTAMP(3);
ALTER TABLE "school_payment_receipts" ADD COLUMN "voided_by_id" UUID;
ALTER TABLE "school_payment_receipts" ADD COLUMN "void_reason" TEXT;
ALTER TABLE "school_payment_receipts" ALTER COLUMN "recorded_by_id" DROP NOT NULL;
CREATE INDEX "school_payment_receipts_tenant_id_charge_id_idx" ON "school_payment_receipts"("tenant_id", "charge_id");
