-- Unifica o cadastro escolar em uma única fonte de verdade.
-- Alunos e professores passam a viver em school_people (kind STUDENT/TEACHER)
-- e os cursos em school_courses (kind COURSE), as mesmas tabelas usadas pela
-- experiência escolar, pelo financeiro e pelos relatórios. As tabelas
-- paralelas school_registry_* deixam de existir para impedir divergência.

INSERT INTO "school_people" (
  "id", "tenant_id", "kind", "name", "email", "phone", "cpf", "address_line",
  "formation", "metadata", "active", "created_by_id", "created_at", "updated_at"
)
SELECT
  r."id", r."tenant_id", 'STUDENT', r."name", r."email", r."phone", r."cpf", r."address_line",
  NULL,
  CASE WHEN r."notes" IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('notes', r."notes") END,
  r."active", r."created_by_id", r."created_at", r."updated_at"
FROM "school_registry_students" r
WHERE NOT EXISTS (
  SELECT 1 FROM "school_people" p
  WHERE p."tenant_id" = r."tenant_id"
    AND p."kind" = 'STUDENT'
    AND lower(p."name") = lower(r."name")
);

INSERT INTO "school_people" (
  "id", "tenant_id", "kind", "name", "email", "phone", "cpf", "address_line",
  "formation", "metadata", "active", "created_by_id", "created_at", "updated_at"
)
SELECT
  r."id", r."tenant_id", 'TEACHER', r."name", r."email", r."phone", r."cpf", NULL,
  r."formation",
  CASE WHEN r."notes" IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('notes', r."notes") END,
  r."active", r."created_by_id", r."created_at", r."updated_at"
FROM "school_registry_teachers" r
WHERE NOT EXISTS (
  SELECT 1 FROM "school_people" p
  WHERE p."tenant_id" = r."tenant_id"
    AND p."kind" = 'TEACHER'
    AND lower(p."name") = lower(r."name")
);

INSERT INTO "school_courses" (
  "id", "tenant_id", "kind", "name", "parent_id", "active", "image_url", "summary",
  "what_will_be_taught", "level", "duration_label", "tuition_amount_cents",
  "created_by_id", "created_at", "updated_at"
)
SELECT
  r."id", r."tenant_id", 'COURSE', r."name", NULL, r."active", r."image_url", r."summary",
  r."what_will_be_taught", r."level", r."duration_label", r."tuition_amount_cents",
  r."created_by_id", r."created_at", r."updated_at"
FROM "school_registry_courses" r
WHERE NOT EXISTS (
  SELECT 1 FROM "school_courses" c
  WHERE c."tenant_id" = r."tenant_id"
    AND c."kind" = 'COURSE'
    AND lower(c."name") = lower(r."name")
);

DROP TABLE IF EXISTS "school_registry_students";
DROP TABLE IF EXISTS "school_registry_courses";
DROP TABLE IF EXISTS "school_registry_teachers";
