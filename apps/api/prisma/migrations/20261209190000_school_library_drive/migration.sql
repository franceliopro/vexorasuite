-- Biblioteca HTML segura (apostilas/slides/provas/aulas) com versões e
-- Google Drive: pasta por aluno + arquivos deduplicados por hash.
-- Somente tabelas novas (aditivo); nenhum dado existente é alterado.

CREATE TABLE "school_library_materials" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "course_id" UUID,
    "subject_id" UUID,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'BOTH',
    "current_version" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_library_materials_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "school_library_material_versions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "material_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "html" TEXT,
    "external_url" TEXT,
    "content_hash" TEXT NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_library_material_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "school_drive_integrations" (
    "tenant_id" UUID NOT NULL,
    "google_connection_id" UUID NOT NULL,
    "root_folder_id" TEXT NOT NULL,
    "root_folder_name" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "configured_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_drive_integrations_pkey" PRIMARY KEY ("tenant_id")
);

CREATE TABLE "school_student_drive_folders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "google_connection_id" UUID NOT NULL,
    "root_folder_id" TEXT NOT NULL,
    "folder_id" TEXT NOT NULL,
    "folder_url" TEXT,
    "last_synced_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_student_drive_folders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "school_student_drive_files" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "source_document_id" UUID,
    "content_hash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "drive_file_id" TEXT,
    "drive_file_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SYNCED',
    "error" TEXT,
    "synced_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_student_drive_files_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "school_library_materials_tenant_id_course_id_subject_id_idx" ON "school_library_materials"("tenant_id", "course_id", "subject_id");
CREATE INDEX "school_library_materials_tenant_id_kind_active_idx" ON "school_library_materials"("tenant_id", "kind", "active");
CREATE UNIQUE INDEX "school_library_material_versions_tenant_id_material_id_version_key" ON "school_library_material_versions"("tenant_id", "material_id", "version");
CREATE INDEX "school_library_material_versions_tenant_id_material_id_idx" ON "school_library_material_versions"("tenant_id", "material_id");
CREATE UNIQUE INDEX "school_student_drive_folders_tenant_id_student_id_key" ON "school_student_drive_folders"("tenant_id", "student_id");
CREATE INDEX "school_student_drive_folders_tenant_id_folder_id_idx" ON "school_student_drive_folders"("tenant_id", "folder_id");
CREATE UNIQUE INDEX "school_student_drive_files_tenant_id_student_id_kind_content_hash_key" ON "school_student_drive_files"("tenant_id", "student_id", "kind", "content_hash");
CREATE INDEX "school_student_drive_files_tenant_id_student_id_idx" ON "school_student_drive_files"("tenant_id", "student_id");

ALTER TABLE "school_library_materials" ADD CONSTRAINT "school_library_materials_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_library_material_versions" ADD CONSTRAINT "school_library_material_versions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_library_material_versions" ADD CONSTRAINT "school_library_material_versions_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "school_library_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_drive_integrations" ADD CONSTRAINT "school_drive_integrations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_student_drive_folders" ADD CONSTRAINT "school_student_drive_folders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_student_drive_files" ADD CONSTRAINT "school_student_drive_files_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
