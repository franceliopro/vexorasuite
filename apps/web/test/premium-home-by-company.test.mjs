import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const ov = readFileSync(new URL("../src/app/overview-intelligence.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
test("home distingue agência de cliente pelas ações reais e módulos", () => {
  assert.match(ov, /variant\?: "agency" \| "client"/);
  assert.match(ov, /Prioridades da agência/);
  assert.match(ov, /Prioridades do atendimento/);
  assert.match(page, /variant=\{platformPanel \? "agency" : "client"\}/);
  assert.match(page, /canOpenRoute\("CRM", accessContext\)/);
  assert.match(page, /canOpenRoute\("Chatbots", accessContext\)/);
  assert.match(page, /canManage && canOpenRoute\("Financeiro", accessContext\)/);
});
test("cliente não herda KPI de agência nem card por slug", () => {
  assert.match(ov, /variant === "agency" \? <article[\s\S]*Contatos/);
  assert.doesNotMatch(page, /tenant\.slug === "rastreabem"/);
});
