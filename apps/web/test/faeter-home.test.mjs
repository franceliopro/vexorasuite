import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const home = readFileSync(new URL("../src/app/school-faeter-home.tsx", import.meta.url), "utf8");
const experience = readFileSync(new URL("../src/app/school-experience.tsx", import.meta.url), "utf8");
const glyphs = readFileSync(new URL("../src/app/faeter-glyphs.tsx", import.meta.url), "utf8");

test("home Faeter mostra operação acadêmica real, sem cópia da Fermata", () => {
  for (const label of [
    "Turmas e chamada",
    "Turma 03/2025 – 2ª-feira",
    "Escatologia - Aula 2",
    "Alunos ativos",
    "Matérias pendentes",
    "Provas registradas",
    "Desistentes",
    "winback",
    "Mensalidades em atraso",
    "Cursos teológicos, EJA e documentos",
    "remarketing",
  ]) assert.match(home, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  for (const forbidden of ["Data e hora", "Clima", "Calendário", "Planos individuais", "Aulas restantes", "reposição", "Nova aula"]) {
    assert.doesNotMatch(home, new RegExp(forbidden, "i"), `home Faeter não pode conter "${forbidden}"`);
  }
});

test("Faeter usa home própria e poucos destinos; Fermata mantém a dela", () => {
  assert.match(experience, /academic \? \(\s*<>\s*<FaeterHome/);
  assert.match(experience, /<SchoolHomeWorkspace onOpenTeam=\{onOpenTeam\} \/>/);
  const academicNav = experience.slice(experience.indexOf("const navigation"), experience.indexOf("const navTiles"));
  assert.match(academicNav, /label: "Turmas"/);
  assert.match(academicNav, /label: "Mensalidades"/);
  // Destinos duplicados só no ramo da escola de música.
  const academicPart = academicNav.slice(0, academicNav.indexOf(": [", academicNav.indexOf("Mensalidades")));
  assert.doesNotMatch(academicPart, /label: "Aulas"|label: "Matrículas"|label: "Aula"/);
});

test("Matrículas/Aulas da Fermata não vazam para a Faeter", () => {
  assert.match(experience, /tab === "enrollments" && !academic \? <SchoolEnrollmentsWorkspace/);
  assert.match(experience, /tab === "history" && !academic/);
  assert.match(experience, /\(tab === "lesson" \|\| tab === "history" \|\| tab === "enrollments"\) && academic/);
});

test("Faeter tem família de glifos própria, sem quadradinho de fundo", () => {
  for (const name of ["home", "cohorts", "students", "finance", "subjects", "exams", "certificate"]) {
    assert.match(glyphs, new RegExp(`${name}: \{`));
  }
  assert.match(home, /FaeterGlyph/);
  assert.doesNotMatch(home, /lucide-react/);
  assert.match(home, /Hero da instituição/);
  assert.match(home, /heroImageDataUrl/);
  assert.match(home, /rounded-3xl/);
  assert.match(experience, /FaeterGlyph name=\{item\.glyph/);
});

