-- AlterTable
ALTER TABLE "school_enrollment_links" ADD COLUMN "available_slots" JSONB NOT NULL DEFAULT '[]';
