import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
test("arquivos mortos da home foram removidos", () => {
  assert.equal(existsSync(new URL("../src/app/dashboard-welcome.tsx", import.meta.url)), false);
  assert.equal(existsSync(new URL("../src/app/onboarding-checklist.tsx", import.meta.url)), false);
});
test("tokens escolares sem hero e sem âmbar", () => {
  const ui = readFileSync(new URL("../src/app/school-ui.tsx", import.meta.url), "utf8");
  assert.match(ui, /pageHeader:/);
  assert.doesNotMatch(ui, /\bhero(Title|Copy)?:/);
  assert.doesNotMatch(ui, /amber-/);
});
