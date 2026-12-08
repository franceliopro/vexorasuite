-- Turma presencial Faeter: modalidade e início da turma; aula por matéria
-- numerada com professor titular/substituto e chamada coletiva.
ALTER TABLE "school_classes" ADD COLUMN IF NOT EXISTS "modality" TEXT NOT NULL DEFAULT 'INDIVIDUAL';
ALTER TABLE "school_classes" ADD COLUMN IF NOT EXISTS "start_date" DATE;
ALTER TABLE "school_sessions" ADD COLUMN IF NOT EXISTS "subject_id" UUID;
ALTER TABLE "school_sessions" ADD COLUMN IF NOT EXISTS "lesson_number" INTEGER;
ALTER TABLE "school_sessions" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "school_sessions" ADD COLUMN IF NOT EXISTS "teacher_id" UUID;
ALTER TABLE "school_sessions" ADD COLUMN IF NOT EXISTS "substitute_teacher_id" UUID;
ALTER TABLE "school_sessions" ADD COLUMN IF NOT EXISTS "attendance_phase" TEXT;
ALTER TABLE "school_sessions" ADD COLUMN IF NOT EXISTS "attendance_recorded_at" TIMESTAMP(3);
ALTER TABLE "school_sessions" ADD COLUMN IF NOT EXISTS "attendance_recorded_by_id" UUID;
