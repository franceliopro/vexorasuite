-- Rastreabem (vehicle-tracking): somente Atendimento, Financeiro Asaas,
-- Chatbot/automações de cobrança e Canais. IA desligada (iaLimit 0).
-- Preserva demais chaves de entitlements já materializadas.
UPDATE "tenants"
SET "entitlements" = COALESCE("entitlements", '{}'::jsonb) || jsonb_build_object(
  'modules', jsonb_build_array('INBOX','FINANCE','AUTOMATION','CHANNELS','SETTINGS'),
  'finance', true,
  'crm', false,
  'marketingPublishing', false,
  'dynamicSites', false,
  'sites', 0,
  'iaLimit', 0,
  'paymentProvider', 'ASAAS'
)
WHERE COALESCE("integrations"->'onboarding'->>'segmentId', "integrations"->'segment'->>'id') = 'vehicle-tracking';
