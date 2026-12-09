CREATE TABLE "school_presentation_sessions" (
  "id" UUID NOT NULL, "tenant_id" UUID NOT NULL, "title" TEXT NOT NULL,
  "material_url" TEXT, "slide_count" INTEGER NOT NULL DEFAULT 1,
  "current_slide" INTEGER NOT NULL DEFAULT 1, "notes" JSONB NOT NULL DEFAULT '[]',
  "code_hash" TEXT NOT NULL, "expires_at" TIMESTAMP(3) NOT NULL,
  "created_by_id" UUID NOT NULL, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "school_presentation_sessions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "school_presentation_sessions_tenant_id_expires_at_idx" ON "school_presentation_sessions"("tenant_id","expires_at");
ALTER TABLE "school_presentation_sessions" ADD CONSTRAINT "school_presentation_sessions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "school_exams" (
  "id" UUID NOT NULL, "tenant_id" UUID NOT NULL, "class_id" UUID,
  "subject_title" TEXT NOT NULL, "title" TEXT NOT NULL,
  "questions" JSONB NOT NULL DEFAULT '[]', "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "released_at" TIMESTAMP(3), "closed_at" TIMESTAMP(3),
  "created_by_id" UUID NOT NULL, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "school_exams_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "school_exams_tenant_id_status_idx" ON "school_exams"("tenant_id","status");
ALTER TABLE "school_exams" ADD CONSTRAINT "school_exams_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "school_exam_attempts" (
  "id" UUID NOT NULL, "tenant_id" UUID NOT NULL, "exam_id" UUID NOT NULL,
  "student_id" UUID NOT NULL, "answers" JSONB NOT NULL DEFAULT '{}',
  "score" DOUBLE PRECISION, "submitted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "school_exam_attempts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "school_exam_attempts_exam_id_student_id_key" ON "school_exam_attempts"("exam_id","student_id");
CREATE INDEX "school_exam_attempts_tenant_id_student_id_idx" ON "school_exam_attempts"("tenant_id","student_id");
ALTER TABLE "school_exam_attempts" ADD CONSTRAINT "school_exam_attempts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_exam_attempts" ADD CONSTRAINT "school_exam_attempts_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "school_exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
