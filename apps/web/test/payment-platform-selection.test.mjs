import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
const page = read("../src/app/page.tsx");
const navigationAccess = read("../src/lib/navigation-access.ts");
const admin = read("../src/app/platform-admin-workspace.tsx");
const session = read("../src/app/auth-screen.tsx");
const controller = read("../../api/src/auth/plans.controller.ts");
const authController = read("../../api/src/auth/auth.controller.ts");
const entitlements = read("../../api/src/auth/entitlements.ts");

test("administração Véxora escolhe exatamente uma plataforma de pagamento por empresa", () => {
  assert.match(controller, /customers\/:id\/payment-provider/);
  assert.match(controller, /canonicalPaymentProvider\(/);
  assert.match(controller, /withPaymentProvider\(/);
  assert.match(controller, /preservePaymentProvider\(/);
  assert.match(entitlements, /paymentProvider: "ASAAS"/);
  assert.match(entitlements, /paymentProviderOf\(raw: unknown\): PaymentProvider/);
  assert.match(admin, /Plataforma de pagamento/);
  assert.match(admin, /data-testid="payment-platform-select"/);
  assert.match(admin, /Asaas \(Recomendado — mais completo\)/);
  assert.ok(admin.indexOf('id: "ASAAS"') < admin.indexOf('id: "STRIPE"'));
  assert.ok(admin.indexOf('id: "STRIPE"') < admin.indexOf('id: "INFINITEPAY"'));
  assert.match(admin, /As formas de pagamento disponíveis ao cliente não são alteradas aqui/);
});

test("menu mostra somente a plataforma escolhida, mesmo para admin da plataforma", () => {
  assert.match(session, /paymentProvider\?: "ASAAS" \| "STRIPE" \| "INFINITEPAY"/);
  assert.match(authController, /paymentProvider:paymentProviderForSegment\(tenant\?\.entitlements,/);
  assert.match(page, /const selectedPaymentProvider = session\?\.paymentProvider \|\| \(segmentProfile\?\.id === "school" \? "INFINITEPAY" : "ASAAS"\)/);
  assert.match(page, /const providerVisible = \(label: string\) => routeProviderVisible\(label, effectivePaymentProvider\)/);
  assert.match(page, /providerVisible\(target\)/);
  assert.match(page, /moduleVisible\(targetOf\(child\)\)&&providerVisible\(targetOf\(child\)\)&&\(!providerForRoute\(targetOf\(child\)\)\|\|canManage\)/);
  assert.match(page, /!canOpenRoute\(active, accessContext\)/);
  assert.match(navigationAccess, /EXPLICIT_CAPABILITIES = new Set\(\["SCHOOL", "PLANS", "REPORTS", "CATALOG", "EMAIL"\]\)/);
  assert.match(navigationAccess, /context\.tenantKind !== "PLATFORM" && allowed\.includes\(access\.module\)/);
});

test("perfil escolar respeita o provedor contratado, sem forçar Asaas nem esconder InfinitePay", () => {
  assert.match(page, /const effectivePaymentProvider = selectedPaymentProvider;/);
  assert.doesNotMatch(page, /schoolProfile \? "ASAAS" : selectedPaymentProvider/);
  assert.doesNotMatch(page, /schoolProfile && \(label === "Stripe" \|\| label === "InfinitePay"\)/);
  assert.match(page, /effectivePaymentProvider === "INFINITEPAY" \? "InfinitePay"/);
  assert.match(page, /const destination = target === "Financeiro" \? paymentProviderLabel : target;/);
});
