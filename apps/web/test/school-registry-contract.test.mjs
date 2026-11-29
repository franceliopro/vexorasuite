import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
const page = read("../src/app/page.tsx");
const experience = read("../src/app/school-experience.tsx");
const ui = read("../src/app/school-ui.tsx");
const registry = read("../src/app/school-registry-workspace.tsx");
const controller = read("../../api/src/modules/school-registry/school-registry.controller.ts");
const service = read("../../api/src/modules/school-registry/school-registry.service.ts");
const schema = read("../../api/prisma/schema.prisma");
const migration = read("../../api/prisma/migrations/20261129120000_school_registry/migration.sql");
const policy = read("../../api/src/auth/module-policy.ts");
const templates = read("../../api/src/operations/business-templates.ts");

test("menus separados de cadastros, alunos e cursos existem no perfil e na navegação", () => {
  assert.ok(page.includes('"Cadastros":()=>import("./school-registry-workspace")'));
  assert.ok(page.includes('"Alunos":()=>import("./school-registry-workspace")'));
  assert.ok(page.includes('"Cursos":()=>import("./school-registry-workspace")'));
  assert.match(page, /active === "Cadastros" \|\| active === "Alunos" \|\| active === "Cursos"/);
  assert.match(templates, /label: 'Cadastros', target: 'Cadastros'/);
  assert.match(templates, /label: 'Alunos', target: 'Alunos'/);
  assert.match(templates, /label: 'Cursos', target: 'Cursos'/);
  assert.doesNotMatch(experience, /Catálogo de cursos/);
});

test("cadastro escolar usa janelas próprias e CRUD completo", () => {
  for (const token of [
    "school-registry-tabs",
    "school-registry-student-create",
    "school-registry-course-create",
    "school-registry-teacher-create",
    "school-registry-form",
    "school-registry-save",
    "school-registry-details",
    "school-registry-delete-sheet",
    "school-registry-confirm-delete",
    "Editar",
    "Excluir",
    "Ver ficha",
  ]) assert.ok(registry.includes(token), `token ausente: ${token}`);
  assert.match(registry, /SchoolSheet/);
  assert.match(registry, /api<\{ items/);
  assert.match(registry, /school-registry\/students/);
  assert.match(registry, /school-registry\/courses/);
  assert.match(registry, /school-registry\/teachers/);
  assert.match(registry, /method: dialog\.mode === "create" \? "POST" : "PATCH"/);
  assert.match(registry, /method: "DELETE"/);
});

test("API de cadastro escolar é tenant-scoped e manager-only", () => {
  assert.match(controller, /@Controller\("school-registry"\)/);
  assert.match(controller, /@UseGuards\(AuthGuard\)/);
  for (const token of ["listStudents", "createStudent", "updateStudent", "deleteStudent", "listCourses", "createCourse", "updateCourse", "deleteCourse", "listTeachers", "createTeacher", "updateTeacher", "deleteTeacher"]) {
    assert.ok(controller.includes(token), `handler ausente: ${token}`);
  }
  assert.match(service, /assertManager\(role\)/);
  assert.match(service, /tenantId/);
  assert.match(service, /findFirst\(\{ where: \{ id, tenantId \}/);
  assert.match(service, /tenantId\/tenant_id|tenantId !== undefined/);
  assert.match(service, /createdById !== undefined/);
  assert.match(policy, /school-registry\(\?:\\\/\|\$\)/);
});

test("banco próprio do cadastro escolar existe no schema e migration", () => {
  const migrationTeachers = read("../../api/prisma/migrations/20261129130000_school_registry_teachers/migration.sql");
  for (const token of ["model SchoolRegistryStudent", "model SchoolRegistryCourse", "model SchoolRegistryTeacher", "school_registry_students", "school_registry_courses", "school_registry_teachers", "tenantId"]) {
    assert.ok(schema.includes(token), `schema ausente: ${token}`);
  }
  assert.match(migration, /CREATE TABLE IF NOT EXISTS "school_registry_students"/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS "school_registry_courses"/);
  assert.match(migrationTeachers, /CREATE TABLE IF NOT EXISTS "school_registry_teachers"/);
  assert.match(migration, /REFERENCES "tenants"\("id"\) ON DELETE CASCADE/);
  assert.match(migrationTeachers, /REFERENCES "tenants"\("id"\) ON DELETE CASCADE/);
  assert.match(migration, /school_registry_students_tenant_id_active_name_idx/);
  assert.match(migration, /school_registry_courses_tenant_id_active_name_idx/);
  assert.match(migrationTeachers, /school_registry_teachers_tenant_id_active_name_idx/);
});

test("ajustes visuais da home escolar foram aplicados", () => {
  assert.match(ui, /navTile: "[^"]*p-2[^"]*"/);
  assert.match(ui, /navTileIcon: "[^"]*size-14[^"]*sm:size-16"/);
  assert.match(ui, /cardActions/);
  assert.match(ui, /cardActionSoft/);
  assert.match(ui, /cardActionPrimary/);
  assert.doesNotMatch(experience, /Catálogo de cursos/);
});
