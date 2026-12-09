import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const page = read("src/app/contrato/[token]/page.tsx");
const docs = read("src/app/documents-workspace.tsx");

test("página pública mostra empresa, progresso, revisão, prévia e consentimento", () => {
  for (const contrato of [
    "companyName",
    "Progresso do preenchimento",
    "Dados já definidos pela empresa",
    "Revisar e ver o documento completo",
    "Confira antes de enviar",
    "Documento completo",
    "Confirmo que as informações estão corretas",
    "Enviar não é assinar nem pagar",
    "documents/public/form/",
    "utm_source",
  ]) {
    assert.ok(page.includes(contrato), `contrato ausente na página pública: ${contrato}`);
  }
});

test("página pública trata link expirado/cancelado e estado recebido", () => {
  for (const contrato of ["Link expirado", "Link cancelado", "Recebido!", "Próximo passo"]) {
    assert.ok(page.includes(contrato), `estado ausente na página pública: ${contrato}`);
  }
});

test("Documentos gera, copia e cancela link com checklist Como fazer", () => {
  for (const contrato of [
    "Formulário do cliente",
    "Como fazer",
    "Gerar link do cliente",
    "Copiar link",
    "Cancelar link",
    "Aguardando o cliente",
    "documents/templates/${selected.id}/form-links",
    "definido pela equipe",
  ]) {
    assert.ok(docs.includes(contrato), `contrato ausente em Documentos: ${contrato}`);
  }
});
