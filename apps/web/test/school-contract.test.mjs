import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
const page = read("../src/app/page.tsx");
const navigationAccess = read("../src/lib/navigation-access.ts");
const workspace = read("../src/app/school-workspace.tsx");
const registry = read("../src/app/school-registry-workspace.tsx");
const experience = read("../src/app/school-experience.tsx");
const ui = read("../src/app/school-ui.tsx");
const policy = read("../../api/src/auth/module-policy.ts");
const service = read("../../api/src/modules/school/school.service.ts");
const rules = read("../../api/src/modules/school/school-rules.ts");
const defaults = read("../../api/src/modules/school/music-school-defaults.ts");

test("a Gestão escolar antiga foi consolidada em Cadastros e o endereço anterior redireciona", () => {
  assert.match(navigationAccess, /\{ label: "Cadastros", icon: "graduation-cap" \}/);
  assert.doesNotMatch(page, /"Gestão escolar":\(\)=>import\("\.\/school-workspace"\)/);
  assert.match(page, /requested === "Gestão escolar"\) setActive\("Cadastros"\)/);
  assert.doesNotMatch(page, /active === "Gestão escolar"/);
  assert.ok(navigationAccess.includes('"Cadastros": { module: "SCHOOL"'));
  assert.doesNotMatch(page, /canConfigure \? <SchoolWorkspace \/>/);
  assert.doesNotMatch(page, /Escola de Música|music-school-workspace/);
  const override = read("../../api/src/operations/business-templates.ts");
  assert.match(override, /label: 'Cadastros', target: 'Cadastros'/);
  assert.doesNotMatch(override, /label: 'Gestão escolar'/);
  assert.ok(policy.includes('^school(?:\\/|$)'), "a política deve mapear school para SCHOOL");
  assert.ok(policy.includes('^school-registry(?:\\/|$)'), "a política deve mapear school-registry para SCHOOL");
  assert.match(policy, /return \["SCHOOL"\]/);
  assert.ok(policy.includes('"SCHOOL"'), "SCHOOL deve ser um módulo explícito");
  assert.doesNotMatch(policy, /Escola de Música herda CALENDAR/);
});
test("a gestão enxuta usa somente endpoints tenant-scoped e upload autenticado", () => {
  for (const endpoint of [
    "school/snapshot",
    "school/seed-default-courses",
    "school/records",
    "school/images/course",
  ]) {
    assert.ok(workspace.includes(endpoint), `endpoint ausente: ${endpoint}`);
  }
  assert.match(workspace, /fetch\(`\/api\/backend\/\$\{path\}`/);
  assert.match(workspace, /cache: "no-store"/);
  assert.match(workspace, /new FormData\(\)/);
  assert.doesNotMatch(workspace, /music-school\/|classId|school-class-form/);
});

test("cursos padrão seguem a ordem pedida e o formulário só tem nome, foto e descrição", () => {
  const names = [...defaults.matchAll(/name:\s*"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(names, ["Violão", "Baixo", "Teclado", "Bateria", "Sax", "Canto", "Musicoterapia", "Musicalização Infantil", "Mentoria, Workshop e Oficinas"]);
  const start = workspace.indexOf('data-testid="school-course-form"');
  const form = workspace.slice(start, workspace.indexOf('data-testid="school-teacher-form"', start));
  for (const token of [
    "Nome do curso", "Foto do computador", 'type="file"', 'data-testid="school-course-photo"',
    "Descrição / detalhes", "A foto é enviada e salva nesta empresa",
  ]) {
    assert.ok(form.includes(token), `campo ausente no cadastro de curso: ${token}`);
  }
  assert.doesNotMatch(form, /Nível|Duração|Mensalidade|turma|Turma/);
  assert.match(service, /kind: "COURSE"/);
});

test("capas padrão existem no app e o seed troca apenas a arte antiga", () => {
  const images = [...defaults.matchAll(/imageUrl:\s*"([^"]+)"/g)].map((match) => match[1]);
  assert.equal(images.length, 9, "todo curso padrão precisa de uma capa");
  const covers = images.filter((image) => image.startsWith("/courses/"));
  assert.equal(covers.length, 9, "as nove capas padrão usam as fotos enviadas");
  assert.equal(new Set(covers).size, 9, "cada curso tem sua própria capa");
  for (const cover of covers) {
    const file = new URL(`../public${cover}`, import.meta.url);
    assert.ok(fs.existsSync(file), `capa ausente no build: ${cover}`);
    assert.ok(fs.statSync(file).size > 20_000, `capa pequena demais: ${cover}`);
  }
  const seed = service.slice(service.indexOf("async seedDefaultCourses"), service.indexOf("const stored = await tx.schoolCourse"));
  assert.match(seed, /isPlaceholderCourseImage\(current\)/);
  assert.match(seed, /defaultCoverFileName\(current\)/);
  assert.match(seed, /existing\.imageUrl !== coverFor\(item\)/);
  assert.match(seed, /updated \+= 1/);
});

test("as capas padrão são importadas para o drive do próprio tenant", () => {
  // A pessoa precisa ver e gerenciar as capas no gerenciador de arquivos, não
  // apenas como arquivo estático do app. A importação grava um SiteAsset do
  // tenant atual e o curso passa a apontar para o conteúdo desse arquivo.
  const seed = service.slice(service.indexOf("async ensureCourseCoverFolder"), service.indexOf("async seedDefaultCourses"));
  assert.match(seed, /tenantId/);
  assert.match(seed, /COURSE_COVER_FOLDER/);
  assert.match(seed, /tx\.siteAsset\.create/);
  assert.match(seed, /tx\.siteFolder\.create/);
  assert.match(seed, /\/api\/backend\/sites\/assets\/\$\{id\}\/content/);
  assert.match(defaults, /COURSE_COVER_FOLDER = "\/Escola\/Capas dos cursos"/);
});

test("arte antiga do produto é reconhecida e a restauração de capas é explícita", () => {
  // A primeira versão da escola gravou placehold.co; a seguinte, SVG embutido.
  // As duas são arte do produto e o seed pode trocar; foto do dono nunca é tocada.
  assert.match(defaults, /placehold/);
  assert.match(defaults, /data:image\\\/svg/);
  assert.match(service, /forceCovers/);
  const registry = read("../src/app/school-registry-workspace.tsx");
  assert.match(registry, /school-registry-course-restore-covers/);
  assert.match(registry, /forceCovers: true/);
  assert.match(registry, /window\.confirm\(/);
});

test("o plano individual não aparece como turma na interface", () => {
  const registry = read("../src/app/school-registry-workspace.tsx");
  // Fermata (plano individual) nunca vira "turma"; turmas reais são só da
  // escola acadêmica (Faeter), atrás do segmento school.
  for (const file of [workspace, ui, page, registry]) {
    assert.doesNotMatch(file, />\s*Turma\b|\bTurmas\b|turma\(s\)/);
  }
  assert.match(experience, /tab === "lesson" && academic/);
  assert.match(experience, /tab === "lesson" && !academic/);
  assert.match(service, /individualClass\(/);
  assert.match(service, /Plano do aluno/);
});

test("a Visão geral mantém aula, presença pareada, resumo, saldo e gráficos", () => {
  for (const token of [
    "school-lesson-flow", "school-paired-attendance", "school-lesson-submit",
    "Aulas restantes", "Faltas", "Aulas ministradas", "<BarChart", "finance-chart-students",
    "Presença de aluno e professor",
  ]) {
    assert.ok(experience.includes(token) || workspace.includes(token), `fluxo ausente: ${token}`);
  }
  assert.match(ui, /role="img"/);
  assert.match(ui, /aria-label/);
  assert.match(experience, /De \$\{selectedBalance\.contracted\} contratadas/);
  assert.doesNotMatch(experience, /Catálogo de cursos/);
});

test("todos os formulários ativos possuem data-testid estável", () => {
  for (const testId of [
    "school-course-form", "school-course-photo", "school-teacher-form", "school-student-form",
    "school-enroll-form", "school-lesson-flow", "school-paired-attendance", "school-lesson-submit",
  ]) {
    const source = testId === "school-enroll-form" ? registry : testId.startsWith("school-lesson") || testId === "school-paired-attendance" ? experience : workspace;
    assert.ok(source.includes(`data-testid="${testId}"`), `formulário ausente: ${testId}`);
  }
  assert.match(workspace, /<details /);
});

test("cobranças, lembretes e notificações permanecem como configuração sem envio afirmado", () => {
  assert.match(workspace, /Nenhuma cobrança|nenhum envio é afirmado/i);
  assert.match(experience, /Nenhuma cobrança automática/);
  assert.match(experience, /Baixa informada por humano/);
  assert.match(experience, /Nenhuma mensagem foi enviada/);
  assert.doesNotMatch(workspace, /Pagamento confirmado|Mensagem enviada|Notificação enviada|Publicado/);
  assert.doesNotMatch(experience, /Pagamento confirmado|Mensagem enviada|Notificação enviada/);
  assert.match(service, /tuitionStatus: "SCHEDULED"/);
  assert.match(service, /status: "SCHEDULED"/);
  assert.match(service, /executed: false/);
  assert.match(service, /confirmed: false/);
});

test("requisitos Fermata são regras determinísticas e configuração, sem disparo real", () => {
  for (const token of [
    "Duas mensalidades em atraso", "20%", "30 minutos antes da aula", "5 dias antes",
    "Presença de aluno e professor", "resumo do que foi estudado", "dias de aula contabilizados",
  ]) {
    assert.ok(workspace.toLowerCase().includes(token.toLowerCase()), `regra ausente: ${token}`);
  }
  for (const token of [
    "teacherReminderMinutesBefore", "paymentReminderDaysBefore", "penaltyForBreach",
    "billingPeriodKey", "recordPairedAttendance", "cancellationStatus: status",
    '"SUGGESTED"', "notified: false",
  ]) {
    assert.ok(service.includes(token), `regra determinística ausente: ${token}`);
  }
  assert.match(rules, /CLASS_PERIODS = \["MANHA", "TARDE", "NOITE"\]/);
  assert.match(rules, /CONTRACT_PERIODS = \["MONTHLY", "QUARTERLY", "SEMESTER", "YEARLY"\]/);
});
