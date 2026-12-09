import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
const page = read("../src/app/page.tsx");
const navigationAccess = read("../src/lib/navigation-access.ts");
const experience = read("../src/app/school-experience.tsx");
const ui = read("../src/app/school-ui.tsx");
const policy = read("../../api/src/auth/module-policy.ts");
const service = read("../../api/src/modules/school/school.service.ts");
const rules = read("../../api/src/modules/school/school-rules.ts");
const readService = read("../../api/src/modules/school/school-read.service.ts");
const templates = read("../../api/src/operations/business-templates.ts");
const webPackage = read("../package.json");

test("a Visão geral do perfil escolar abre o app em vez do painel genérico", () => {
  assert.ok(page.includes('import { SchoolExperience, type SchoolTab } from "./school-experience"'));
  assert.match(page, /schoolProfile \? <SchoolExperience\s+userName=\{session\?\.user\?\.name \|\| ""\}\s+schoolName=\{session\?\.tenant\.name \|\| ""\}\s+tab=\{schoolTab\}\s+onTabChange=\{setSchoolTab\}\s+canConfigureAppearance=\{canConfigure\}\s+canOpenInbox=\{inboxVisible\}\s+onOpenAppearance=\{/);
  assert.ok(page.includes('const isOverview = active === "Visão geral";'));
  assert.ok(page.includes('"Matrículas":()=>import("./school-enrollments-workspace")'));
  assert.ok(navigationAccess.includes('"Matrículas": { module: "SCHOOL"'));
  assert.ok(policy.includes('if (/^school(?:\\/|$)/.test(p)) return ["SCHOOL"];'));
  assert.ok(policy.includes('if (/^school-enrollments(?:\\/|$)/.test(p)) return ["SCHOOL"];'));
  assert.ok(experience.includes('label: "Alunos"'), "prontuário do aluno ausente da navegação escolar");
  assert.ok(page.includes('{ id: "students", label: "Alunos", icon: "users" }'), "dock mobile sem Alunos");
  assert.ok(service.includes("setSubjectProgress"), "matéria pendente/cumprida ausente");
  assert.ok(service.includes("DROPPED_OUT"), "evasão ausente");
  assert.ok(readService.includes("studentRecord"), "prontuário consolidado ausente");
});

test("a Visão geral escolar concentra saudação, ações por ícone e seis blocos grandes no desktop", () => {
  assert.ok(!page.includes('schoolProfile ? "Visão geral da escola"'), "o título Visão geral da escola ainda existe");
  assert.match(page, /isOverview && !schoolProfile \? <section className=\{pageHeadingTw\}/);
  assert.match(page, /canConfigureAppearance=\{canConfigure\}/);
  assert.match(page, /canOpenInbox=\{inboxVisible\}/);
  assert.match(page, /onOpenAppearance=\{\(\{ right, bottom \}\) => openBrandPanel\(right - 320, bottom \+ 8\)\}/);
  assert.match(page, /onOpenInbox=\{\(\) => setActive\("Atendimento"\)\}/);

  assert.ok(!experience.includes("Fermata"), "a escola não pode exibir nome de cliente fixo");
  assert.ok(experience.includes('schoolName || "Sua escola"'), "a escola precisa mostrar o nome real do tenant");
  assert.match(experience, /Olá, \{shortName\(userName \|\| "professor"\)\}\./);
  assert.ok(!experience.includes("Escola · mobile first"), "o rótulo mobile first ainda existe");
  assert.ok(!experience.includes("Atualizar</button>"), "o botão atualizar ainda existe");
  assert.ok(!experience.includes("Atalhos</h3>"), "o título Atalhos ainda existe");
  assert.ok(!experience.includes("Botões grandes, um toque só"), "a explicação dos atalhos ainda existe");
  assert.ok(!experience.includes("school-tile-lesson"), "os antigos blocos de atalhos ainda existem");

  assert.match(experience, /aria-label="Aparência"/);
  assert.match(experience, /aria-label="Abrir atendimento"/);
  assert.match(experience, /<Palette size=\{18\} aria-hidden="true" \/>/);
  assert.match(experience, /<MessageSquare size=\{18\} aria-hidden="true" \/>/);

  assert.match(experience, /<nav className=\{academic \? "hidden grid-cols-4 gap-3 lg:grid" : schoolTw\.navTiles\} aria-label="Navegação principal">/);
  for (const label of ["Início", "Aula", "Aulas", "Alunos", "Financeiro", "Matrículas"]) {
    assert.ok(experience.includes(`label: "${label}"`), `destino ausente: ${label}`);
  }
  assert.match(experience, /data-testid=\{`school-nav-tile-\$\{item\.id\}`\}/);

  assert.match(ui, /navTiles: "[^"]*hidden grid-cols-6 gap-3 lg:grid"/);
  assert.match(ui, /navTile: "[^"]*min-h-36[^"]*p-2[^"]*"/);
  assert.match(ui, /navTileActive: "[^"]*min-h-36[^"]*p-2[^"]*"/);
  assert.doesNotMatch(ui, /nav: "[^"]*lg:hidden/, "o dock duplicado ainda existe no design system escolar");
  assert.doesNotMatch(experience, /schoolTw\.nav\b/, "a experiência escolar ainda renderiza um dock próprio");
});

test("o perfil music-school não expõe Atendimento, CRM nem agentes de IA", () => {
  const segment = templates.split("\n").find((line) => line.includes("id:'music-school'"));
  assert.ok(segment, "segmento music-school ausente");
  assert.match(segment, /modules:\['SCHOOL','CALENDAR','FINANCE','AUTOMATION','SETTINGS'\]/);
  assert.doesNotMatch(segment, /'INBOX'|'CRM'/);

  const start = templates.indexOf("const SCHOOL_PROFILE_OVERRIDES");
  const override = templates.slice(start, templates.indexOf("\n};", start));
  assert.match(override, /overview: 'SCHOOL'/);
  assert.match(override, /aiUses: \[\]/);
  assert.match(override, /Chatbot da escola/);
  assert.match(override, /label: 'Matrículas', target: 'Matrículas'/);
  assert.doesNotMatch(override, /Agentes de IA|Atendimento|CRM/);
});

test("o app é mobile first com botões grandes, cores e uma janela por vez", () => {
  for (const token of ["min-h-12", "min-h-14", "min-h-9", "tileGrid", "quickButton", "metricGrid", "blue-100", "orange-100", "border-orange-300"]) {
    assert.ok(ui.includes(token), `token de design ausente: ${token}`);
  }
  assert.match(ui, /export function ActionTile/);
  assert.match(ui, /export function QuickAction/);
  assert.match(ui, /export function MetricTile/);
  assert.match(ui, /export function BarChart/);
  assert.match(ui, /export function CourseCard/);
  assert.match(ui, /export function SchoolSheet/);
  assert.match(experience, /tab: SchoolTab;/);
  assert.match(experience, /const \[sheet, setSheet\]/);
  assert.match(experience, /onTabChange\(item\.id\); setSheet\(null\)/);
  assert.match(experience, /aria-current=\{tab === item\.id \? "page" : undefined\}/);
  assert.match(ui, /navTiles: "hidden grid-cols-6/);
  assert.ok(page.includes("ACADEMIC_DOCK_ITEMS : SCHOOL_DOCK_ITEMS"), "o dock mobile não renderiza os atalhos da escola");
  assert.ok(!page.includes("schoolProfile ? null"), "o dock mobile ainda some para o perfil escolar");
  assert.match(page, /className=\{isOverview && schoolTab === item\.id \? "active" : ""\}/);
  assert.match(webPackage, /"@tailwindcss\/postcss": "4\.3\.5"/);
  assert.match(webPackage, /"tailwindcss": "4\.3\.5"/);
});

test("o catálogo mostra foto, nome e detalhes com o mesmo padrão do formulário", () => {
  assert.match(ui, /course\.imageUrl \?/);
  assert.match(ui, /alt=\{`Foto do curso \$\{course\.name\}`\}/);
  assert.match(ui, /<Music2/);
  assert.match(ui, /course\.summary/);
  assert.match(ui, /<h3/);
  assert.match(ui, /cardActions/);
  assert.match(ui, /data-testid="school-course-actions"/);
  assert.match(ui, /cardActionSoft/);
  assert.match(ui, /cardActionPrimary/);
  assert.match(experience, /school-course-sheet/);
  const publicForm = read("../src/app/m/[token]/page.tsx");
  for (const token of ["schoolTw.card", "schoolTw.tile", "schoolTw.buttonPrimary", "data.course?.imageUrl", "Foto do curso"]) {
    assert.ok(publicForm.includes(token), `padrão visual ausente no formulário: ${token}`);
  }
});

test("o fluxo recorrente registra aula, conteúdo e presença pareada", () => {
  for (const token of [
    'kind: "SESSION"',
    'kind: "LESSON_PLAN"',
    "paired: true",
    "studentStatus:",
    "teacherStatus:",
    "school-lesson-flow",
    "school-paired-attendance",
    "school-lesson-submit",
  ]) {
    assert.ok(experience.includes(token), `fluxo de aula ausente: ${token}`);
  }
  for (const token of ['kind === "SESSION"', 'kind === "LESSON_PLAN"', "recordPairedAttendance"]) {
    assert.ok(service.includes(token), `regra de aula ausente: ${token}`);
  }
  assert.match(service, /studentStatus \?\? body\?\.status/);
  assert.match(service, /teacherStatus \?\? body\?\.status/);
  assert.match(rules, /ATTENDANCE_STATUSES = \["PRESENT", "ABSENT", "JUSTIFIED", "MAKEUP", "CANCELLED"\]/);
  assert.match(rules, /SESSION_STATUSES = \["SCHEDULED", "HELD", "CANCELLED"\]/);
});

test("consultas e gráficos mostram saldo, faltas, aulas ministradas e financeiro", () => {
  for (const token of [
    "Aulas restantes",
    "Faltas",
    "Aulas ministradas",
    "<BarChart",
    "finance-chart-students",
    'kind: "PAYMENT_RECEIPT"',
    'kind: "MARK_OVERDUE"',
  ]) {
    assert.ok(experience.includes(token), `indicador ausente: ${token}`);
  }
  assert.match(service, /balanceFor\(/);
  assert.match(readService, /attendanceStats\(/);
  assert.match(service, /kind === "PAYMENT_RECEIPT"/);
  assert.match(service, /kind === "MARK_OVERDUE"/);
  assert.match(service, /externalReference/);
  assert.match(service, /PROVIDER_CONFIRMED/);
});

test("baixas e atrasos permanecem como ações humanas, sem cobrança automática", () => {
  assert.match(experience, /Baixa informada por humano/);
  assert.match(experience, /Nenhuma cobrança automática/);
  assert.match(service, /executed: false/);
  assert.match(service, /confirmed: false/);
  assert.match(service, /notified: false/);
});

test("a área escolar unificada reúne widgets úteis, drive e documentos do tenant", () => {
  const wahaSource = read("../../api/src/operations/waha-webhook.controller.ts");
  const home = read("../src/app/school-home-workspace.tsx");
  assert.ok(experience.includes('<SchoolHomeWorkspace onOpenTeam={onOpenTeam} />'));
  for (const token of ["school-home-workspace", "school-home-widgets", "school-home-calendar-widget", "Data e hora", "Clima", "Calendário", "channels/waha", "documents/recent", "FileManager"]) {
    assert.ok(home.includes(token), "recurso ausente na área unificada: " + token);
  }
  for (const absent of ["Alunos e professores", "Cadastrar professor", "Novo aluno", "Dar acesso ao sistema"]) {
    assert.ok(!home.includes(absent), "conteúdo removido ainda presente na home: " + absent);
  }
  assert.ok(page.includes('onOpenTeam={() => { preloadWorkspace("Atendentes"); setActive("Atendentes"); setMenuOpen(false); }}'));
  assert.ok(!page.includes("isOverview ? <div className={welcomeExpanded || schoolProfile ?"), "o bloco vazio acima da saudação voltou");
  assert.ok(!wahaSource.includes("Ceeb Vision"), "menu fixo Ceeb Vision ainda existe");
  assert.ok(!wahaSource.includes("Rastreabem"), "menu fixo Rastreabem ainda existe");
  assert.match(ui, /navTileIcon: "[^"]*size-14[^"]*sm:size-16"/);
  assert.ok(experience.includes('<Icon size={28} strokeWidth={2.2} />'), "o ícone dos cinco destinos não foi ajustado");
  for (const tone of ["bg-blue-100", "bg-amber-100", "bg-emerald-100", "bg-violet-100", "bg-sky-100"]) {
    assert.ok(experience.includes(tone), "cor do ícone ausente: " + tone);
  }
});
