import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

test('aba Navegador só existe na empresa PLATFORM', () => {
  const agents = read('../src/app/ai-agents-workspace.tsx');
  const page = read('../src/app/page.tsx');
  assert.match(agents, /platformTenant \? \[\{ name: "Navegador"/);
  assert.match(agents, /platformTenant&&workspaceTab==="Navegador"/);
  assert.match(page, /platformTenant=\{session\?\.tenant\.kind==="PLATFORM"\}/);
});

test('Inteligência Operacional exige REPORTS na aba, na URL e na renderização', () => {
  const crm = read('../src/app/crm-workspace.tsx');
  const page = read('../src/app/page.tsx');
  assert.match(crm, /canSeeReports \? <button id="crm-tab-reports"/);
  assert.match(crm, /canSeeReports&&!initialSearch/);
  assert.match(crm, /view === "reports" && canSeeReports/);
  assert.match(page, /canSeeReports=\{\(session\?\.allowedModules\|\|\[\]\)\.includes\("REPORTS"\)\}/);
});

test('progresso do curso é isolado por empresa', () => {
  const course = read('../src/app/course-workspace.tsx');
  const page = read('../src/app/page.tsx');
  assert.match(course, /vexora:course-progress:\$\{tenantId/);
  assert.doesNotMatch(course, /localStorage\.(?:getItem|setItem)\("vexora:course-progress"\)/);
  assert.match(page, /tenantId=\{session\?\.tenant\?\.id \|\| ""\}/);
});
