import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const workspace = read('../src/app/school-cohort-workspace.tsx');
const experience = read('../src/app/school-experience.tsx');
const home = read('../src/app/school-faeter-home.tsx');

test('Faeter usa turmas e chamada coletiva; Fermata mantém aula individual', () => {
  assert.match(experience, /\(tab === "lesson" \|\| tab === "history" \|\| tab === "enrollments"\) && academic/);
  assert.match(experience, /<SchoolCohortWorkspace/);
  assert.match(experience, /tab === "lesson" && !academic/);
  assert.match(home, /Turmas e chamada/);
});

test('aula da turma: data, matéria numerada, professor, substituto e chamada', () => {
  for (const label of [
    'Data da aula',
    'Número da aula na matéria',
    'Professor titular',
    'Professor substituto (só esta aula)',
    'Chamada feita',
    'No início da aula',
    'No fim da aula',
    'Turma 03/2025 – 2ª-feira',
    'Data de início da turma',
    'Salvar aula e chamada',
  ]) {
    assert.ok(workspace.includes(label), label);
  }
  assert.match(workspace, /- Aula \$\{lesson\.lessonNumber/);
  assert.match(workspace, /school\/cohort-lessons/);
  assert.match(workspace, /school\/cohorts/);
  // Sem bloco de presença de professor na turma presencial.
  assert.doesNotMatch(workspace, /Presença do professor|teacherStatus/);
});
