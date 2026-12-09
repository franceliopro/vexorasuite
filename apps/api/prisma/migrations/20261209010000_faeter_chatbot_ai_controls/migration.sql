-- Escola acadêmica (Faeter) nasce com IA própria ativa, isolada por empresa.
-- Backfill idempotente apenas para o segmento "school" já criado: liga os
-- interruptores da empresa, o assistente e o agente da secretaria. Não toca
-- music-school (Fermata) nem vehicle-tracking (Rastreabem). A publicação do
-- fluxo, os anexos CHATBOT/IA do canal e o provedor continuam sendo
-- configuração da própria empresa.
UPDATE "tenants" AS t
SET "integrations" = COALESCE(t."integrations", '{}'::jsonb)
  || jsonb_build_object(
       'automationControls', jsonb_build_object('enabled', true, 'chatbot', true, 'ai', true),
       'assistant',
         COALESCE(t."integrations"->'assistant', '{}'::jsonb)
         || jsonb_build_object(
              'enabled', true,
              'agents', CASE
                WHEN jsonb_typeof(t."integrations"->'assistant'->'agents') = 'array' THEN
                  COALESCE((
                    SELECT jsonb_agg(
                      CASE
                        WHEN elem->>'role' = 'Secretaria acadêmica'
                          OR elem->>'name' = 'Assistente da secretaria'
                        THEN elem || jsonb_build_object('enabled', true)
                        ELSE elem
                      END
                    )
                    FROM jsonb_array_elements(t."integrations"->'assistant'->'agents') AS elem
                  ), '[]'::jsonb)
                ELSE COALESCE(t."integrations"->'assistant'->'agents', '[]'::jsonb)
              END
            )
     )
WHERE COALESCE(t."kind", 'COMPANY') <> 'PLATFORM'
  AND COALESCE(
        t."integrations"->'onboarding'->>'segmentId',
        t."integrations"->'segment'->>'id',
        ''
      ) = 'school';

-- Garante mínimo de chatbot/IA para a escola acadêmica quando um snapshot de
-- plano zerou os limites; valores maiores são preservados.
UPDATE "tenants" AS t
SET "entitlements" = COALESCE(t."entitlements", '{}'::jsonb)
  || jsonb_build_object(
       'bots', GREATEST(
         CASE WHEN COALESCE(t."entitlements"->>'bots', '') ~ '^[0-9]+$'
              THEN (t."entitlements"->>'bots')::int ELSE 0 END, 1),
       'iaLimit', GREATEST(
         CASE WHEN COALESCE(t."entitlements"->>'iaLimit', '') ~ '^[0-9]+$'
              THEN (t."entitlements"->>'iaLimit')::int ELSE 0 END, 1)
     )
WHERE COALESCE(t."kind", 'COMPANY') <> 'PLATFORM'
  AND COALESCE(
        t."integrations"->'onboarding'->>'segmentId',
        t."integrations"->'segment'->>'id',
        ''
      ) = 'school'
  AND t."entitlements" ? 'modules'
  AND (
    COALESCE(t."entitlements"->>'bots', '') !~ '^[1-9][0-9]*$'
    OR COALESCE(t."entitlements"->>'iaLimit', '') !~ '^[1-9][0-9]*$'
  );
