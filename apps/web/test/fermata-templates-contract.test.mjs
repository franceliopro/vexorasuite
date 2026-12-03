import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");

test("modelos base da Fermata são automáticos e a interface não promete integração com Drive", () => {
  const workspace = read("../src/app/school-enrollments-workspace.tsx");
  assert.doesNotMatch(workspace, /Modelos do Drive|Carregar modelos da Fermata|driveFileId/);
  assert.match(workspace, /Crie links públicos e gerencie os documentos enviados pelos alunos/);
  assert.doesNotMatch(workspace, /metricGrid|readyItems|Matrícula externa/);
});

test("o contrato da Fermata usa variáveis mapeadas para dados do cliente", () => {
  const fs2 = fs;
  const templateFile = fs2.readFileSync(new URL("../../api/src/modules/school-enrollments/fermata-default-templates.ts", import.meta.url), "utf8");
  assert.match(templateFile, /{{nome_aluno}}/);
  assert.match(templateFile, /{{empresa_nome}}/);
  assert.match(templateFile, /{{professor_nome}}/);
  assert.match(templateFile, /{{valor_mensalidade}}/);
  assert.match(templateFile, /{{data_inicio}}/);
  assert.match(templateFile, /{{observacoes}}/);
});
