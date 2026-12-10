import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ops = readFileSync(new URL("../src/app/school-faeter-ops.tsx", import.meta.url), "utf8");
const home = readFileSync(new URL("../src/app/school-faeter-home.tsx", import.meta.url), "utf8");
const experience = readFileSync(new URL("../src/app/school-experience.tsx", import.meta.url), "utf8");

test("página Operações monta audiência, EJA e certificado fora da home", () => {
  assert.doesNotMatch(home, /<FaeterOps/);
  assert.match(experience, /tab === "ops" && academic/);
  assert.match(experience, /<FaeterOps people=\{people\} courses=\{courses\}/);
});

test("audiência consome endpoints existentes de remarketing/winback e opt-out", () => {
  assert.match(ops, /contacts\/audiences\/loose-courses/);
  assert.match(ops, /campaign-opt-out/);
  assert.match(ops, /loose-course-participation/);
  assert.match(ops, /Remarketing \(prospectos\)/);
  assert.match(ops, /Winback \(desistentes\)/);
});

test("EJA só Ensino Médio/Completo, com falha explícita sem fingir envio", () => {
  assert.match(ops, /school\/faeter-ops\/eja-approval/);
  assert.match(ops, /Ensino Médio/);
  assert.match(ops, /Completo/);
  assert.match(ops, /Não enviado:/);
  assert.match(ops, /já tinha sido enviada/);
});

test("certificado em lote com calibragem mm, página teste e anti-duplicação visível", () => {
  assert.match(ops, /school\/faeter-ops\/certificate-candidates/);
  assert.match(ops, /school\/faeter-ops\/certificates\/batch/);
  for (const label of ["Posição X (mm)", "Posição Y (mm)", "Largura do texto (mm)", "Página teste de calibragem", "1 aluno por página"]) {
    assert.match(ops, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(ops, /já tinha\(m\) certificado emitido/);
});
