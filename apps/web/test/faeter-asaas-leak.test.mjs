import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");

test("school/InfinitePay nunca resolve Asaas (deny-by-default)", () => {
  const ent = read("../../api/src/auth/entitlements.ts");
  assert.match(ent, /segmentId === "school"\) return explicit === "STRIPE" \? "STRIPE" : "INFINITEPAY"/);
  const migration = read("../../api/prisma/migrations/20261209030000_school_infinitepay_repair/migration.sql");
  assert.match(migration, /IN \('', 'ASAAS', 'asaas'\)/);
  assert.match(migration, /= 'school'/);
});

test("API Asaas exige Asaas contratado", () => {
  const controller = read("../../api/src/operations/asaas.controller.ts");
  assert.equal((controller.match(/assertAsaasContracted\(request\)/g) || []).length, 6);
  assert.match(controller, /assertContracted\(request\.user\.tenantId, "ASAAS"\)/);
});

test("telas escolares e chatbot só mostram Asaas com Asaas contratado", () => {
  for (const file of ["../src/app/school-registry-workspace.tsx", "../src/app/school-enrollments-workspace.tsx"]) {
    const src = read(file);
    assert.match(src, /paymentProvider = ""/);
    assert.match(src, /const isAsaas = paymentProvider === "ASAAS"/);
  }
  const page = read("../src/app/page.tsx");
  assert.match(page, /SchoolRegistryWorkspace key=\{active\}[^>]*paymentProvider=\{effectivePaymentProvider\}/);
  assert.match(page, /SchoolEnrollmentsWorkspace paymentProvider=\{effectivePaymentProvider\} segmentId=/);
  assert.match(page, /ChatbotWorkspace[^>]*paymentProvider=\{effectivePaymentProvider\}/);
  const chatbot = read("../src/app/chatbot-workspace.tsx");
  assert.match(chatbot, /paymentProvider==="ASAAS"\|\|!kind\.startsWith\("asaas\."\)/);
});

test("nenhum componente assume Asaas por padrão", () => {
  for (const file of ["channels-integrations", "catalog-settings", "settings-catalog", "operations-settings"]) {
    assert.doesNotMatch(read(`../src/app/${file}.tsx`), /paymentProvider ?[=:] ?"ASAAS"/, file);
  }
});

test("rota escolar duplicada de assinatura também exige Asaas contratado", () => {
  const controller = read("../../api/src/modules/school/school.controller.ts");
  assert.match(controller, /assertContracted\(req\.user\.tenantId, "ASAAS"\)/);
});
