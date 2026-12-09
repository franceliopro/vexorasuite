-- Entrega do PDF colorido da prova por WhatsApp: status/erro/idempotência.
ALTER TABLE "school_exam_attempts"
  ADD COLUMN "pdf_delivery_status" TEXT,
  ADD COLUMN "pdf_delivery_error" TEXT,
  ADD COLUMN "pdf_delivery_key" TEXT,
  ADD COLUMN "pdf_message_id" TEXT,
  ADD COLUMN "pdf_sent_at" TIMESTAMP(3);
