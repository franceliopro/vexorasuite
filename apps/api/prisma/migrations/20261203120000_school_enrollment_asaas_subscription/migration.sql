-- Assinatura recorrente do Asaas vinculada a uma matricula.
-- NULL continua permitido e significa "nenhuma assinatura vinculada"; so grava
-- quando o Asaas devolve o identificador da assinatura.
ALTER TABLE "school_enrollments"
    ADD COLUMN IF NOT EXISTS "asaas_subscription_id" TEXT;

-- O mesmo identificador de assinatura nao pode apontar para duas matriculas do
-- mesmo tenant. Postgres aceita varios NULL nesta chave unica.
CREATE UNIQUE INDEX IF NOT EXISTS "school_enrollments_tenant_id_asaas_subscription_id_key"
    ON "school_enrollments"("tenant_id", "asaas_subscription_id");

COMMENT ON COLUMN "school_enrollments"."asaas_subscription_id" IS
    'Identificador da assinatura no Asaas; preenchido apenas com resposta confirmada do provedor.';
