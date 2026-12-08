-- Reparo de empresa escolar já existente (ex.: Faeter) que não exibe a home
-- acadêmica: segmento salvo ausente/desconhecido, mas módulo SCHOOL
-- contratado nos entitlements. Materializa segment/onboarding como
-- "school" e garante os módulos do segmento por união. Idempotente, sem
-- apagar dados e sem tocar em music-school (Fermata) nem em quem não tem
-- SCHOOL contratado (Rastreabem/Véxora).
UPDATE "tenants" AS t
SET
  "integrations" = COALESCE(t."integrations", '{}'::jsonb)
    || jsonb_build_object(
      'onboarding', COALESCE(t."integrations"->'onboarding', '{}'::jsonb)
        || jsonb_build_object('segmentId', 'school'),
      'segment', COALESCE(t."integrations"->'segment', '{}'::jsonb)
        || jsonb_build_object('id', 'school', 'name', 'Escola')
    ),
  "entitlements" = jsonb_set(
    COALESCE(t."entitlements", '{}'::jsonb),
    '{modules}',
    (
      SELECT to_jsonb(array_agg(DISTINCT module ORDER BY module))
      FROM (
        SELECT module
        FROM jsonb_array_elements_text(
          CASE
            WHEN jsonb_typeof(t."entitlements"->'modules') = 'array'
              THEN t."entitlements"->'modules'
            ELSE '[]'::jsonb
          END
        ) AS module
        UNION ALL
        SELECT unnest(ARRAY['SCHOOL','INBOX','CALENDAR','FINANCE','AUTOMATION','CHANNELS','SETTINGS']::text[])
      ) AS modules_to_grant
    )
  )
WHERE COALESCE(t."kind", 'COMPANY') <> 'PLATFORM'
  AND COALESCE(
        t."integrations"->'onboarding'->>'segmentId',
        t."integrations"->'segment'->>'id',
        ''
      ) NOT IN ('school', 'music-school', 'vehicle-tracking')
  AND jsonb_typeof(t."entitlements"->'modules') = 'array'
  AND t."entitlements"->'modules' @> '["SCHOOL"]'::jsonb;
