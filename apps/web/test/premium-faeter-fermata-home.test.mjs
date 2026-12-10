import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const home = readFileSync(new URL("../src/app/school-faeter-home.tsx", import.meta.url), "utf8");
const exp = readFileSync(new URL("../src/app/school-experience.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
test("processos longos da Faeter saem da home para página própria", () => {
  assert.doesNotMatch(home, /FaeterOps/);
  assert.match(home, /onOpenOps/);
  assert.match(exp, /tab === "ops" && academic/);
  assert.match(exp, /<FaeterOps people=\{people\}/);
  assert.match(page, /\{ id: "ops", label: "Operações"/);
});
test("Faeter/Fermata sem cards duplicados, hero residual ou paleta fora do aprovado", () => {
  assert.doesNotMatch(home, /Matérias pendentes|Provas registradas/);
  assert.doesNotMatch(exp, /QuickAction|tw\.hero/);
  assert.doesNotMatch(exp, /bg-emerald-200|bg-rose-200|bg-violet-200/);
});
