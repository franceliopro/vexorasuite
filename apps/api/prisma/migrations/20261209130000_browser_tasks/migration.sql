-- Agente de navegador somente-leitura: fila isolada por empresa.
-- O worker para em WAITING_APPROVAL diante de formulário/login/CAPTCHA;
-- nunca submete, publica ou compra nesta fundação.
CREATE TYPE "BrowserTaskStatus" AS ENUM ('QUEUED', 'RUNNING', 'WAITING_APPROVAL', 'DONE', 'FAILED', 'CANCELLED');

CREATE TABLE "browser_tasks" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "objective" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "status" "BrowserTaskStatus" NOT NULL DEFAULT 'QUEUED',
    "result" JSONB,
    "evidence" JSONB,
    "error" TEXT,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMP(3),
    "approval_note" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_by" TEXT,
    "locked_at" TIMESTAMP(3),
    "started_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "browser_tasks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "browser_tasks_tenant_id_created_at_idx" ON "browser_tasks"("tenant_id", "created_at");
CREATE INDEX "browser_tasks_status_created_at_idx" ON "browser_tasks"("status", "created_at");

ALTER TABLE "browser_tasks" ADD CONSTRAINT "browser_tasks_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "browser_tasks" ADD CONSTRAINT "browser_tasks_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "browser_tasks" ADD CONSTRAINT "browser_tasks_approved_by_id_fkey"
    FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
