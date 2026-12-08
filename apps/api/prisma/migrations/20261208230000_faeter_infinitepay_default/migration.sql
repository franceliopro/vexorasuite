-- Escola acadêmica (Faeter) cobra por InfinitePay. Empresa existente criada
-- sem provedor explícito caía no padrão Asaas no Financeiro. Materializa
-- INFINITEPAY apenas onde o segmento é "school" e nenhum provedor foi
-- escolhido; escolha explícita (inclusive Asaas) é preservada. Idempotente.
UPDATE "tenants" AS t
SET "entitlements" = COALESCE(t."entitlements", '{}'::jsonb)
  || jsonb_build_object('paymentProvider', 'INFINITEPAY')
WHERE COALESCE(t."kind", 'COMPANY') <> 'PLATFORM'
  AND COALESCE(
        t."integrations"->'onboarding'->>'segmentId',
        t."integrations"->'segment'->>'id',
        ''
      ) = 'school'
  AND COALESCE(t."entitlements"->>'paymentProvider', '') = '';
