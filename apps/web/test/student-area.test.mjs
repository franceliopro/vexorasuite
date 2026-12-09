import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");

test("área do aluno consome record/materials do próprio login, sem :id livre", () => {
  const workspace = read("../src/app/student-area-workspace.tsx");
  assert.match(workspace, /school\/student\/record/);
  assert.match(workspace, /school\/student\/materials/);
  assert.doesNotMatch(workspace, /school\/students\//);
  for (const label of ["Matrículas e matérias", "Presença e faltas", "Notas", "Provas", "Mensalidades", "Recibos", "Materiais e aulas"]) {
    assert.match(workspace, new RegExp(label));
  }
  // YouTube embutido pelo embedUrl do backend; cobrança em aberto paga pelo link.
  assert.match(workspace, /embedUrl/);
  assert.match(workspace, /checkoutUrl/);
  assert.doesNotMatch(workspace, /amber/);
});

test("rota Área do aluno exige SCHOOL e abre no page", () => {
  const access = read("../src/lib/navigation-access.ts");
  assert.match(access, /"Área do aluno": \{ module: "SCHOOL", renderable: true \}/);
  const page = read("../src/app/page.tsx");
  assert.match(page, /student-area-workspace/);
  assert.match(page, /active === "Área do aluno"/);
});

test("documentos expõem abas Certificados e EJA — Aprovação", () => {
  const workspace = read("../src/app/documents-workspace.tsx");
  assert.match(workspace, /\{ id: "CERTIFICATE", label: "Certificados" \}/);
  assert.match(workspace, /\{ id: "EJA_APPROVAL", label: "EJA — Aprovação" \}/);
});
