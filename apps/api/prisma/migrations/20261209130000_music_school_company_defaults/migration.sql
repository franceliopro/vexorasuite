-- Defaults da contratada saem do código (constante de um cliente) e passam
-- a viver no cadastro da própria empresa (integrations.organization).
-- Esta migração única move os valores históricos para o tenant dono deles
-- (segmento music-school cujo nome/brand é Fermata), preenchendo apenas
-- chaves ausentes: cadastro já feito pela empresa nunca é sobrescrito.
-- Depois dela, nenhum código decide por nome de empresa; o gate dos
-- modelos de matrícula é o segmento music-school.
UPDATE "tenants" AS t
SET "integrations" = COALESCE(t."integrations", '{}'::jsonb) || jsonb_build_object(
  'organization',
  jsonb_build_object(
    'cnpj', '46.249.206/0001-50',
    'phone', '(66) 92001-4560',
    'address', 'Rua Dom Pedro II, nº 1287, Centro, Rondonópolis – MT, CEP 78720-102',
    'teacherName', 'Mateus Lima',
    'teacherCpf', '072.941.872-31',
    'teacherFormation', 'Licenciatura em Música, pós-graduação em Música Clássica, especialização em Piano Clássico e atuação em Musicoterapia.'
  ) || COALESCE(t."integrations"->'organization', '{}'::jsonb)
)
WHERE COALESCE(
        t."integrations"->'onboarding'->>'segmentId',
        t."integrations"->'segment'->>'id',
        ''
      ) = 'music-school'
  AND (
    t."name" ILIKE '%fermata%'
    OR COALESCE(t."integrations"->'brand'->>'companyName', '') ILIKE '%fermata%'
  );
