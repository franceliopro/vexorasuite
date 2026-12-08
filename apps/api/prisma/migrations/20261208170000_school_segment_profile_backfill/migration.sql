-- Perfil da escola acadêmica (segmento "school", ex.: Faeter) para empresas
-- já criadas: elas nasceram sem o módulo SCHOOL nos entitlements e caíam no
-- perfil genérico. Este backfill materializa somente os módulos contratados
-- do segmento e o vocabulário acadêmico, preservando o provedor financeiro
-- já escolhido (ex.: InfinitePay), os demais entitlements e qualquer módulo
-- já materializado (união, sem remover acesso). Idempotente e sem apagar
-- dados: rodar de novo não muda o resultado.
WITH school_modules AS (
  SELECT ARRAY['SCHOOL','INBOX','CALENDAR','FINANCE','AUTOMATION','CHANNELS','SETTINGS']::text[] AS modules
),
-- Limites de quem ainda não tinha snapshot: sem isto, materializar só os
-- módulos zeraria atendentes/bots/IA na resolução de entitlements.
school_baseline AS (
  SELECT jsonb_build_object(
    'attendants', 999,
    'bots', 99,
    'iaLimit', 999999,
    'iaTier', 'standard',
    'sites', 0,
    'socialAccounts', 999,
    'marketingPublishing', false,
    'followups', true,
    'finance', true,
    'crm', false,
    'dynamicSites', false,
    'forms', true,
    'paymentProvider', 'ASAAS'
  ) AS value
)
UPDATE "tenants" AS t
SET
  "integrations" = COALESCE(t."integrations", '{}'::jsonb) || jsonb_build_object(
    'segment', COALESCE(t."integrations"->'segment', '{}'::jsonb) || jsonb_build_object(
      'id', 'school',
      'name', 'Escola',
      'vocabulary', jsonb_build_object(
        'aluno', 'aluno',
        'responsavel', 'responsável',
        'curso', 'curso',
        'turma', 'turma',
        'disciplina', 'disciplina',
        'matricula', 'matrícula',
        'presenca', 'presença',
        'professor', 'professor',
        'aula', 'aula',
        'mensalidade', 'mensalidade',
        'secretaria', 'secretaria acadêmica',
        'coordenacao', 'coordenação',
        'inadimplencia', 'inadimplência'
      )
    )
  ),
  "entitlements" = jsonb_set(
    (SELECT value FROM school_baseline) || COALESCE(t."entitlements", '{}'::jsonb),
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
        SELECT unnest((SELECT modules FROM school_modules))
      ) AS modules_to_grant
    )
  )
WHERE COALESCE(t."kind", 'COMPANY') <> 'PLATFORM'
  AND COALESCE(
        t."integrations"->'onboarding'->>'segmentId',
        t."integrations"->'segment'->>'id',
        ''
      ) = 'school';
