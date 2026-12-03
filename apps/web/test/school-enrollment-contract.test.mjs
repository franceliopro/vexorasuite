import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");

const enrollmentController = read("../../api/src/modules/school-enrollments/school-enrollments.controller.ts");
const enrollmentService = read("../../api/src/modules/school-enrollments/school-enrollments.service.ts");
const asaasController = read("../../api/src/operations/asaas.controller.ts");
const asaasService = read("../../api/src/operations/asaas.service.ts");
const schema = read("../../api/prisma/schema.prisma");
const migration = read("../../api/prisma/migrations/20261203120000_school_enrollment_asaas_subscription/migration.sql");
const workspace = read("../src/app/school-enrollments-workspace.tsx");
const experience = read("../src/app/school-experience.tsx");

test("contrato e ficha podem ser gerados antes da assinatura, marcados como minuta", () => {
  assert.match(enrollmentController, /@Post\("submissions\/:id\/documents"\)/);
  assert.match(enrollmentService, /async generateDocuments/);
  assert.match(enrollmentService, /tenantId_submissionId_kind/);
  assert.match(enrollmentService, /"Contrato \(minuta\)"/);
  assert.match(enrollmentService, /não substitui o contrato assinado/);
  assert.match(enrollmentService, /assinatura no Asaas continua bloqueada/);
});

test("documentos gerados podem ser baixados em PDF", () => {
  assert.match(enrollmentController, /@Get\("documents\/:id\/file"\)/);
  assert.match(enrollmentController, /Content-Disposition/);
  assert.match(enrollmentService, /async documentFile/);
  assert.match(enrollmentService, /buildPdf/);
});

test("envio ao cliente com um clique só marca SENT com identificador do provedor", () => {
  assert.match(enrollmentController, /@Post\("submissions\/:id\/documents\/send"\)/);
  assert.match(enrollmentService, /async sendDocumentsToClient/);
  assert.match(enrollmentService, /WHATSAPP_SEND_ID_MISSING/);
  assert.match(enrollmentService, /status: error \? "FAILED" : "SENT"/);
  assert.match(enrollmentService, /Nenhum envio foi confirmado/);
});

test("assinatura no Asaas só nasce com contrato assinado", () => {
  assert.match(asaasController, /@Post\("enrollments\/:enrollmentId\/subscription"\)/);
  assert.match(asaasService, /SIGNED_SUBMISSION_STATUSES/);
  assert.match(asaasService, /ainda não foi assinado/);
  assert.match(asaasService, /já tem assinatura no Asaas para este curso/);
  assert.match(asaasService, /asaasSyncStatus: "LINKED"/);
  assert.match(asaasService, /persistService: false/);
  assert.match(schema, /asaasSubscriptionId String\?\s+@map\("asaas_subscription_id"\)/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS "asaas_subscription_id"/);
});

test("tela de matrículas oferece gerar, baixar, enviar e criar assinatura", () => {
  for (const token of [
    "enrollment-generate-",
    "enrollment-send-",
    "enrollment-subscription-",
    "school-enrollments/documents/",
    "Enviar ao cliente",
    "Criar assinatura no Asaas",
    "Contrato ainda não assinado",
  ]) {
    assert.ok(workspace.includes(token), `a tela de matrículas deve conter ${token}`);
  }
});

test("financeiro permite criar a assinatura sem duplicar", () => {
  assert.ok(experience.includes("finance-subscription-"));
  assert.ok(experience.includes("Criar assinatura no Asaas"));
  assert.ok(experience.includes("balance.asaasSubscriptionId"));
});
