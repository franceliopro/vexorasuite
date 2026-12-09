import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../src/app');
const preview = readFileSync(resolve(root, 'faeter-enrollment-preview.tsx'), 'utf8');
const workspace = readFileSync(resolve(root, 'documents-workspace.tsx'), 'utf8');
const builder = readFileSync(resolve(root, 'contract-builder.tsx'), 'utf8');
const signature = readFileSync(resolve(root, 'assinar-documento/[token]/page.tsx'), 'utf8');

test('ficha Faeter replica o modelo oficial HTML', () => {
  assert.match(preview, /linear-gradient\(135deg,#162a45 0%,#1f3b61 100%\)/);
  assert.match(preview, /border-bottom:3px solid #c59b27/);
  assert.match(preview, /faeter-logo-badge/);
  assert.match(preview, /background-color:#eef2f7/);
  assert.match(preview, /Formulário de Matrícula/);
  assert.match(preview, /grid-template-columns:1\.5fr 1fr \.7fr/);
  assert.match(preview, /grid-template-columns:1\.6fr \.7fr 1\.2fr/);
  assert.match(preview, /grid-template-columns:1fr 1\.35fr/);
  for (const label of ['Nome Completo', 'Sexo', 'Data de Nascimento', 'Naturalidade',
    'Nacionalidade', 'Estado Civil', 'Nome da Mãe', 'Nome do Pai', 'RG/Órgão Expedidor',
    'CPF/CNPJ', 'CEP', 'Endereço', 'N°/Apto', 'Bairro', 'Cidade', 'UF', 'WhatsApp',
    'E-mail', 'Ministério a que pertence', 'Nome de quem te indicou', 'Assinatura', 'Obs:']) {
    assert.ok(preview.includes(label), `rótulo ausente: ${label}`);
  }
  for (const key of ['empresa_telefone', 'empresa_celular', 'empresa_email', 'empresa_social', 'empresa_site']) {
    assert.ok(preview.includes(key), `variável de contato ausente: ${key}`);
  }
});

test('layout Faeter só na ficha Faeter, em preview, editor e assinatura', () => {
  assert.match(preview, /isFaeterEnrollmentContent/);
  assert.match(workspace, /FaeterEnrollmentPreview/);
  assert.match(builder, /FaeterEnrollmentPreview/);
  assert.match(signature, /FaeterEnrollmentPreview/);
});

test("padrão visual único nos demais documentos com paleta da empresa", () => {
  const sheet = readFileSync(resolve(root, "document-sheet-preview.tsx"), "utf8");
  for (const marker of ["paletteForSegment", "music-school", "vehicle-tracking", "doc-head", "doc-banner", "doc-field", "doc-sign"]) assert.ok(sheet.includes(marker), marker);
  for (const file of ["documents-workspace.tsx", "contract-builder.tsx", "assinar-documento/[token]/page.tsx"]) {
    assert.ok(readFileSync(resolve(root, file), "utf8").includes("DocumentSheetPreview"), file);
  }
});
