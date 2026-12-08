import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const page = read("src/app/assinar-documento/[token]/page.tsx");
const panel = read("src/app/document-signature-panel.tsx");
const docs = read("src/app/documents-workspace.tsx");
const school = read("src/app/school-enrollments-workspace.tsx");

test("página pública mostra contrato completo, campo, estado, revisão e consentimento", () => {
  for (const contrato of [
    "Leia o contrato completo",
    "Onde você assina no documento",
    "Você assina aqui",
    "Quem já assinou e quem falta",
    "Nome cursivo",
    "Desenhar",
    "dedo, caneta ou mouse",
    "concordo em assiná-lo eletronicamente",
    "Revisar antes de assinar",
    "Confira antes de confirmar",
    "Confirmar assinatura",
    "Assinar não é pagar",
    "documents/public/signature/",
    "Hash do documento",
  ]) {
    assert.ok(page.includes(contrato), `contrato ausente na página de assinatura: ${contrato}`);
  }
});

test("página pública trata link expirado/cancelado e assinatura registrada", () => {
  for (const contrato of ["EXPIRED", "CANCELLED", "Sua assinatura está registrada", "Falta a outra parte assinar"]) {
    assert.ok(page.includes(contrato), `estado ausente na página de assinatura: ${contrato}`);
  }
});

test("Documentos prepara assinatura sobre o texto real com checklist e links separados", () => {
  for (const contrato of [
    "Como fazer — assinatura dentro do documento",
    "texto real do contrato",
    "Preparar assinatura",
    "Link do contratante (copie agora)",
    "Link do contratado (copie agora)",
    "Novo link do contratante",
    "Cancelar assinatura",
    "Baixar PDF final assinado",
    "documents/generated/${documentId}/signature/prepare",
    "signature/final-pdf",
  ]) {
    assert.ok(panel.includes(contrato), `contrato ausente no painel de assinatura: ${contrato}`);
  }
  for (const contrato of [
    "Preparar assinatura",
    "documents/generated/signature-summary",
    "DocumentSignaturePanel",
    "signatureLabel",
  ]) {
    assert.ok(docs.includes(contrato), `contrato ausente em Documentos: ${contrato}`);
  }
});

test("editor escolar posiciona campos sobre o texto real, sem barras cinza", () => {
  assert.ok(school.includes("request?.body"), "editor escolar deve usar o corpo real do contrato");
  assert.ok(school.includes("texto real do contrato"), "editor escolar deve explicar o texto real");
  assert.equal(school.includes("bg-gray-200"), false, "barras cinza não podem voltar ao editor escolar");
});
