ALTER TABLE "school_courses"
  ADD COLUMN IF NOT EXISTS "what_will_be_taught" TEXT;

COMMENT ON COLUMN "school_courses"."what_will_be_taught" IS
  'Conteúdo programático do curso, exibido em Ver detalhes no tenant.';
