import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  blocksToBody, extractVariableKeys, importTextToTemplate, inferVariable,
  moveBlock, parseBodyToBlocks, previewSegments, renderPreviewText, syncVariables,
} from "../src/lib/contract-blocks.ts";

const OLD_CONTRACT = [
  "CONTRATO DE PRESTAÇÃO DE SERVIÇOS",
  "CONTRATANTE: {{nome_cliente}}, CPF/CNPJ {{cpf_cnpj}}, com sede/residência em {{endereco}}.",
  "CONTRATADA: empresa prestadora dos serviços.",
  "1. OBJETO\n{{objetivo}}",
  "4. VALOR E PAGAMENTO\nO valor acordado é de {{valor}}, pago da seguinte forma: {{forma_pagamento}}.",
  "CONTRATANTE: ______________________________\nCONTRATADA: ______________________________",
].join("\n\n");

test("modelo antigo abre em blocos e volta ao mesmo texto", () => {
  const blocks = parseBodyToBlocks(OLD_CONTRACT);
  assert.equal(blocks[0].kind, "title");
  assert.equal(blocks[3].kind, "section");
  assert.equal(blocks[blocks.length - 1].kind, "signature");
  assert.equal(blocksToBody(blocks), OLD_CONTRACT);
  // Gerar o modelo antigo produz o mesmo conteúdo de antes.
  const values = { nome_cliente: "Maria", cpf_cnpj: "123", endereco: "Rua A", objetivo: "Marketing", valor: "R$ 1.500,00", forma_pagamento: "Pix" };
  assert.equal(
    renderPreviewText(blocksToBody(blocks), values),
    renderPreviewText(OLD_CONTRACT, values),
  );
});

test("reordenar blocos muda a ordem do texto", () => {
  const blocks = parseBodyToBlocks("TÍTULO\n\nPrimeiro.\n\nSegundo.");
  assert.equal(blocksToBody(moveBlock(blocks, 2, 1)), "TÍTULO\n\nSegundo.\n\nPrimeiro.");
  assert.equal(moveBlock(blocks, 0, 99), blocks);
});

test("extrai chaves sem duplicar e sincroniza variáveis com o corpo", () => {
  assert.deepEqual(extractVariableKeys("{{valor}} e {{valor}} e {{empresa_nome}}"), ["valor", "empresa_nome"]);
  const synced = syncVariables("Olá {{nome_cliente}}, valor {{valor}} da {{empresa_nome}}.", [
    { key: "telefone", label: "Telefone", type: "text", required: false },
    { key: "valor", label: "Valor combinado", type: "money", required: true },
  ]);
  // telefone saiu do texto; empresa_nome é automática e não vira campo.
  assert.deepEqual(synced.map((v) => v.key), ["nome_cliente", "valor"]);
  assert.equal(synced[1].label, "Valor combinado");
  assert.equal(synced[0].group, "cliente");
});

test("inferência propõe grupo, rótulo e tipo em linguagem simples", () => {
  assert.equal(inferVariable("valor_mensalidade").type, "money");
  assert.equal(inferVariable("valor_mensalidade").group, "pagamento");
  assert.equal(inferVariable("data_inicio").group, "datas");
  assert.equal(inferVariable("assinatura_testemunha").group, "assinaturas");
  const unknown = inferVariable("cor_favorita");
  assert.equal(unknown.group, "formulario");
  assert.equal(unknown.unknown, true);
});

test("importação .txt/.md detecta {{chave}}, {chave} e [Rótulo] para revisão", () => {
  const imported = importTextToTemplate(
    "# CONTRATO\n\nContratante: [Nome do cliente]\nValor: {valor}\nCor: {{cor_favorita}}\n\nCONTRATANTE: ____________________",
    "modelo.md",
  );
  assert.ok(imported.body.includes("{{nome_do_cliente}}"));
  assert.ok(imported.body.includes("{{valor}}"));
  assert.deepEqual(imported.unknownKeys, ["cor_favorita", "nome_do_cliente"].filter((k) => imported.unknownKeys.includes(k)));
  assert.ok(imported.unknownKeys.includes("cor_favorita"));
  assert.ok(imported.variables.some((v) => v.key === "valor" && v.group === "pagamento"));
});

test("importação .html vira texto com blocos e variáveis", () => {
  const imported = importTextToTemplate(
    "<h1>CONTRATO</h1><p>Cliente: {{nome_cliente}}</p><p>Objeto: {{objetivo}}</p>",
    "modelo.html",
  );
  assert.ok(imported.body.includes("CONTRATO"));
  assert.ok(!imported.body.includes("<p>"));
  assert.deepEqual(imported.variables.map((v) => v.key), ["nome_cliente", "objetivo"]);
});

test("prévia destaca faltantes e nunca vaza chave literal", () => {
  const { segments, missing } = previewSegments(
    "Cliente {{nome_cliente}}, telefone {{telefone}}.",
    { nome_cliente: "Maria" },
    [{ key: "telefone", label: "Telefone", type: "text" }],
  );
  assert.deepEqual(missing, ["telefone"]);
  assert.ok(segments.some((segment) => segment.missing && segment.text.includes("Telefone")));
  assert.equal(renderPreviewText("Telefone: {{telefone}}", {}), "Telefone: ");
  assert.ok(!renderPreviewText("Telefone: {{telefone}}", {}).includes("{{"));
});

test("UI usa builder visual, importação com limite explícito e prévia antes de gerar", () => {
  const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const builder = read("src/app/contract-builder.tsx");
  const workspace = read("src/app/documents-workspace.tsx");
  assert.ok(builder.includes(".docx") && builder.includes(".pdf"));
  assert.ok(builder.includes("Revisei os campos importados"));
  assert.ok(builder.includes("Mover bloco para cima"));
  assert.ok(workspace.includes("ContractBuilder"));
  assert.ok(workspace.includes("documents/preview"));
  assert.ok(workspace.includes("Ver prévia completa"));
  assert.ok(!workspace.includes("Variáveis (use {{chave}} no texto)"));
});

test("prévia resolve empresa vigente, nunca exemplo Véxora", async () => {
  const { exampleValues, VARIABLE_CATALOG, DEFAULT_DOCUMENT_HEADER } = await import("../src/lib/contract-blocks.ts");
  const body = "{{empresa_nome}} {{empresa_subtitulo}} {{empresa_contatos}} {{empresa_endereco}}";
  const faeter = exampleValues(body, [], { empresa_nome: "Faeter", empresa_subtitulo: "Teologia", empresa_contatos: "a@faeter", empresa_endereco: "Rua A" });
  assert.equal(faeter.empresa_nome, "Faeter");
  assert.equal(faeter.empresa_contatos, "a@faeter");
  assert.ok(!JSON.stringify(faeter).includes("Véxora"));
  for (const key of ["empresa_nome", "empresa_subtitulo", "empresa_contatos", "empresa_endereco"]) {
    assert.ok(VARIABLE_CATALOG.some((entry) => entry.key === key && entry.automatic), key);
    assert.ok(DEFAULT_DOCUMENT_HEADER.companyText.includes(`{{${key}}}`), key);
  }
});

test("campo bonito: rótulo e resposta separados", async () => {
  const { parseFieldLine } = await import("../src/lib/contract-blocks.ts");
  assert.deepEqual(parseFieldLine("Nome: Francélio Alves da Silva"), { label: "Nome", value: "Francélio Alves da Silva" });
  assert.equal(parseFieldLine("Texto corrido"), null);
});

test("colunas até 8: larguras somam 12, adicionar/mover/remover ao lado", async () => {
  const { columnWidths, setBlockColumns, addSegmentBeside, moveSegment, removeSegment } = await import("../src/lib/contract-blocks.ts");
  for (let cols = 1; cols <= 8; cols += 1) {
    const widths = columnWidths(cols);
    assert.equal(widths.length, cols);
    assert.equal(widths.reduce((a, b) => a + b, 0), 12, `cols=${cols}`);
  }
  const eight = setBlockColumns("A: 1\nB: 2\nC: 3\nD: 4\nE: 5\nF: 6\nG: 7\nH: 8", 8);
  assert.equal(eight.split("||").length, 8);
  assert.ok(eight.startsWith("[2] A: 1"));
  const added = addSegmentBeside("[6] Nome: Ana || [6] CPF: 123");
  assert.equal(added.split("||").length, 3);
  assert.ok(added.includes("Novo campo"));
  const full = addSegmentBeside(eight);
  assert.equal(full.split("\n").length, 2, "linha cheia abre linha nova");
  const moved = moveSegment("[6] A: 1 || [6] B: 2", 0, 0, 1);
  assert.ok(moved.startsWith("[6] B: 2"));
  const removed = removeSegment("[4] A: 1 || [4] B: 2 || [4] C: 3", 0, 1);
  assert.equal(removed, "[6] A: 1 || [6] C: 3");
});

test('arrastar divisória redistribui proporcional e respeita mínimos', async () => {
  const { resizeSegment, minWidthForSegment } = await import('../src/lib/contract-blocks.ts');
  const row = '[6] Cidade: {{cidade}} || [3] UF: {{uf}} || [3] CEP: {{cep}}';
  const out = resizeSegment(row, 0, 0, 8);
  const widths = [...out.matchAll(/\[(\d+)\]/g)].map(m => Number(m[1]));
  assert.equal(widths.reduce((a,b)=>a+b,0), 12);
  assert.equal(widths[0], 8);
  assert.ok(widths[1] >= 1 && widths[2] >= 2);
  assert.equal(minWidthForSegment('UF:'), 1);
  assert.equal(minWidthForSegment('Cidade:'), 3);
  assert.equal(minWidthForSegment('CEP:'), 2);
});
