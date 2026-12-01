-- Grade de horários (dono da escola) e ocupação (matrícula).
-- A disponibilidade exibida é sempre grade ativa menos reservas ativas.

CREATE TABLE "school_schedule_slots" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "teacher_id" UUID NOT NULL,
    "course_id" UUID,
    "weekday" INTEGER NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "duration_minutes" INTEGER NOT NULL DEFAULT 50,
    "start_minute" INTEGER NOT NULL,
    "end_minute" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_schedule_slots_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "school_schedule_reservations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "slot_id" UUID,
    "submission_id" UUID,
    "enrollment_id" UUID,
    "teacher_id" UUID NOT NULL,
    "course_id" UUID,
    "weekday" INTEGER NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "start_minute" INTEGER NOT NULL,
    "end_minute" INTEGER NOT NULL,
    "student_name" VARCHAR(120) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_schedule_reservations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "school_schedule_slots_tenant_id_teacher_id_weekday_start__key"
    ON "school_schedule_slots"("tenant_id", "teacher_id", "weekday", "start_time");
CREATE INDEX "school_schedule_slots_tenant_id_teacher_id_weekday_idx"
    ON "school_schedule_slots"("tenant_id", "teacher_id", "weekday");
CREATE INDEX "school_schedule_slots_tenant_id_active_idx"
    ON "school_schedule_slots"("tenant_id", "active");

-- Garantia no banco: dois clientes não conseguem ocupar o mesmo início de aula
-- do mesmo professor, nem em requisições simultâneas.
CREATE UNIQUE INDEX "school_schedule_reservations_active_slot_key"
    ON "school_schedule_reservations"("tenant_id", "teacher_id", "weekday", "start_time")
    WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "school_schedule_reservations_submission_id_key"
    ON "school_schedule_reservations"("submission_id");
CREATE INDEX "school_schedule_reservations_tenant_id_teacher_id_weekday_status_idx"
    ON "school_schedule_reservations"("tenant_id", "teacher_id", "weekday", "status");
CREATE INDEX "school_schedule_reservations_tenant_id_status_idx"
    ON "school_schedule_reservations"("tenant_id", "status");

ALTER TABLE "school_schedule_slots" ADD CONSTRAINT "school_schedule_slots_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_schedule_reservations" ADD CONSTRAINT "school_schedule_reservations_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_schedule_reservations" ADD CONSTRAINT "school_schedule_reservations_slot_id_fkey"
    FOREIGN KEY ("slot_id") REFERENCES "school_schedule_slots"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "school_schedule_reservations" ADD CONSTRAINT "school_schedule_reservations_submission_id_fkey"
    FOREIGN KEY ("submission_id") REFERENCES "school_enrollment_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
