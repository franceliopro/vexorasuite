-- Fermata (music-school): somente escola, agenda, financeiro Asaas,
-- automações/chatbot e configurações. Preserva demais chaves materializadas.
UPDATE "tenants"
SET "entitlements" = COALESCE("entitlements", '{}'::jsonb) || jsonb_build_object(
  'modules', jsonb_build_array('SCHOOL','CALENDAR','FINANCE','AUTOMATION','SETTINGS'),
  'finance', true,
  'crm', false,
  'marketingPublishing', false,
  'dynamicSites', false,
  'sites', 0,
  'paymentProvider', 'ASAAS'
)
WHERE COALESCE("integrations"->'onboarding'->>'segmentId', "integrations"->'segment'->>'id') = 'music-school';
