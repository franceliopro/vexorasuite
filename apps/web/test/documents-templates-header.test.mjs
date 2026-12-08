import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");

test("documentos têm tipos por perfil e modelos iniciais", () => {
  const workspace = read("../src/app/documents-workspace.tsx");
  for (const label of ["Ficha do Aluno", "Ficha de Clientes", "Catálogo de Cursos", "Catálogo de Produtos", "Recibos", "Ordens de serviço"]) {
    assert.match(workspace, new RegExp(label));
  }
  assert.match(workspace, /Criar modelos iniciais/);
  assert.match(workspace, /Itens do catálogo \(preço real\)/);
  assert.match(workspace, /catalogItems: Object\.entries\(catalogSelection\)/);
  assert.match(workspace, /Preenchido \{autofilled\[variable\.key\]\}/);
  assert.match(workspace, /CPF deve ter 11 dígitos/);
});

test("construtor tem bloco de cabeçalho em colunas com logotipo redimensionável", () => {
  const builder = read("../src/app/contract-builder.tsx");
  assert.match(builder, /Cabeçalho \(acima de todos os blocos\)/);
  assert.match(builder, /1ª coluna · Logotipo/);
  assert.match(builder, /2ª coluna · Dados da empresa/);
  assert.match(builder, /3ª coluna · Número/);
  assert.match(builder, /Tamanho do logotipo/);
  assert.match(builder, /type="range"/);
});
