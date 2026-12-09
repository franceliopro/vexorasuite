import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");

// O shell interno fixa html em h-dvh overflow-hidden; a página pública de
// assinatura precisa da própria rolagem, senão só o corpo do contrato rola
// e a área de assinatura fica inalcançável.
for (const page of ["../src/app/assinar-documento/[token]/page.tsx", "../src/app/assinar/[token]/page.tsx"]) {
  test(`página de assinatura rola até a assinatura: ${page}`, () => {
    const source = read(page);
    assert.match(source, /data-testid="signature-page-scroll"[^>]*h-dvh[^>]*overflow-y-auto/);
    assert.match(source, /<section id="assinatura"/);
    // corpo do contrato continua com rolagem própria limitada
    assert.match(source, /max-h-\[50dvh\] overflow-y-auto/);
  });
}

test("guiado mantém o modelo de cartões enquanto edita opções", () => {
  const workspace = read("../src/app/chatbot-workspace.tsx");
  assert.match(workspace, /guidedDraft&&guidedDraft\.flow===flow/);
  assert.match(workspace, /setGuidedDraft\(\{model,flow:compiled\}\)/);
  const model = read("../src/lib/guided-builder-model.ts");
  assert.match(model, /label: "Opção 1"/);
  assert.match(model, /label: "Opção 2"/);
  const builder = read("../src/app/chatbot-guided-builder.tsx");
  assert.match(builder, /Adicionar opção/);
  assert.match(builder, /label: `Opção \$\{\(card\.options \?\? \[\]\)\.length \+ 1\}`/);
});
