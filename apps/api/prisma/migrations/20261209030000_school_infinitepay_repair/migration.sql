-- Reparo: o backfill 20261208170000 materializou paymentProvider='ASAAS'
-- em empresas do segmento "school" sem provedor, e a migration seguinte só
-- preenchia vazio. Escola acadêmica (Faeter) cobra por InfinitePay: troca
-- ASAAS/vazio por INFINITEPAY somente nesse segmento. Stripe explícito e
-- os demais segmentos (Fermata/Rastreabem no Asaas) ficam intactos.
-- Histórico financeiro não é apagado nem reescrito.
UPDATE "tenants" AS t
SET "entitlements" = COALESCE(t."entitlements", '{}'::jsonb)
  || jsonb_build_object('paymentProvider', 'INFINITEPAY')
WHERE COALESCE(t."kind", 'COMPANY') <> 'PLATFORM'
  AND COALESCE(
        t."integrations"->'onboarding'->>'segmentId',
        t."integrations"->'segment'->>'id',
        ''
      ) = 'school'
  AND COALESCE(t."entitlements"->>'paymentProvider', '') IN ('', 'ASAAS', 'asaas');
