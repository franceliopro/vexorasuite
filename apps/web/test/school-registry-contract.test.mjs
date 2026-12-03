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
  assert.match(registry, /api<RegistryList</);
  assert.match(registry, /school-registry\/\$\{path\}/);
  assert.match(registry, /entityPath\(confirmDelete\.entity\)/);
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
  assert.match(service, /findFirst\(\{\s*where: \{ id, tenantId/);
  assert.match(service, /tenantId\/tenant_id|tenantId !== undefined/);
  assert.match(service, /createdById !== undefined/);
  assert.match(policy, /school-registry\(\?:\\\/\|\$\)/);
});

test("cadastro escolar usa a mesma base da experiência escolar", () => {
  const unified = read("../../api/prisma/migrations/20261129140000_school_registry_unified/migration.sql");
  assert.doesNotMatch(schema, /model SchoolRegistry/);
  assert.match(service, /schoolPerson\.findMany/);
  assert.match(service, /schoolCourse\.findMany/);
  assert.match(service, /"STUDENT"/);
  assert.match(service, /"TEACHER"/);
  assert.match(service, /kind: "COURSE"/);
  assert.match(unified, /INSERT INTO "school_people"/);
  assert.match(unified, /INSERT INTO "school_courses"/);
  assert.match(unified, /DROP TABLE IF EXISTS "school_registry_students"/);
  assert.match(unified, /DROP TABLE IF EXISTS "school_registry_courses"/);
  assert.match(unified, /DROP TABLE IF EXISTS "school_registry_teachers"/);
});

test("o cadastro escolar fala escola, nunca empresa", () => {
  assert.doesNotMatch(registry, /empresa/i);
  assert.ok(registry.includes("Nenhum aluno cadastrado nesta escola."));
  assert.ok(registry.includes("Nenhum curso cadastrado nesta escola."));
  assert.ok(registry.includes("Nenhum professor cadastrado nesta escola."));
  assert.ok(registry.includes("schoolName"), "a tela precisa do nome real da escola, sem cliente fixo");
});

test("alunos podem ser importados dos clientes do Asaas pela própria tela", () => {
  assert.ok(registry.includes("integrations/asaas/customers/sync-students"), "a tela precisa chamar a importação real");
  assert.ok(registry.includes('data-testid="school-registry-student-import-asaas"'));
  assert.ok(registry.includes("school-registry-asaas-import-sheet"), "a janela de importação precisa existir");
  assert.ok(registry.includes('data-testid="school-registry-asaas-import-result"'));
  assert.match(registry, /importResult\.environment/);
  assert.match(registry, /importResult\.created/);
  assert.match(registry, /Não cria cobrança, assinatura, matrícula nem mensalidade/);
});

test("alunos são paginados de 30 em 30 e a pessoa escolhe quantos ver", () => {
  assert.match(controller, /@Query\(\) query: Record<string, unknown>/);
  assert.match(service, /LIST_PAGE_SIZES = \[30, 60, 90, 120\]/);
  assert.match(service, /DEFAULT_LIST_PAGE_SIZE = 30/);
  assert.match(service, /skip: \(currentPage - 1\) \* pageSize/);
  assert.match(service, /take: pageSize/);
  assert.doesNotMatch(service, /take: 500\b/, "a lista não pode ter teto fixo que esconde registros");
  assert.match(registry, /LIST_PAGE_SIZES = \[30, 60, 90, 120\]/);
  assert.match(registry, /DEFAULT_PAGE_SIZE = 30/);
  assert.match(registry, /restam \{remaining\}/);
  assert.match(registry, /de \{total\} · \{pageSize\} por página/);
  assert.match(registry, /school-registry-students-pager/);
  assert.match(registry, /school-registry-courses-pager/);
  assert.match(registry, /school-registry-teachers-pager/);
  assert.match(registry, /pageSize/);
});

test("ajustes visuais da home escolar foram aplicados", () => {
  assert.match(ui, /navTile: "[^"]*p-2[^"]*"/);
  assert.match(ui, /navTileIcon: "[^"]*size-14[^"]*sm:size-16"/);
  assert.match(ui, /cardActions/);
  assert.match(ui, /cardActionSoft/);
  assert.match(ui, /cardActionPrimary/);
  assert.doesNotMatch(experience, /Catálogo de cursos/);
});
