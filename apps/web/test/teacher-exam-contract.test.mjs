import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

test("painel do professor: QR de pareamento e editor real de questões", () => {
  const panel = read("../src/app/teacher-panel-workspace.tsx");
  assert.match(panel, /qrMatrix/);
  assert.match(panel, /QR Code de pareamento/);
  assert.match(panel, /Adicionar questão/);
  assert.match(panel, /Adicionar alternativa/);
  assert.match(panel, /alternativa correta/);
  assert.doesNotMatch(panel, /Questão 1.*Alternativa A/s);
  assert.match(panel, /PDF WhatsApp/);
});

test("tela do aluno responde sem gabarito antes do encerramento", () => {
  const student = read("../src/app/student-exam-workspace.tsx");
  assert.match(student, /exams-available/);
  assert.match(student, /gabarito aparece só depois do encerramento/);
  assert.match(student, /exam\.status === "CLOSED" && question\.correctIndex/);
  const page = read("../src/app/page.tsx");
  assert.match(page, /StudentExamWorkspace/);
  assert.doesNotMatch(page, /FaeterHero|faeter-hero/);
});

test("faeter-hero removido", () => {
  assert.equal(fs.existsSync(new URL("../src/app/faeter-hero.tsx", import.meta.url)), false);
});
