import {
  documentPreview,
  parseVariables,
  renderTemplate,
  validateTemplateSync,
} from "./document-helpers";

describe("document-helpers — contrato visual (fatia 1)", () => {
  it("variável opcional vazia não vaza a chave literal", () => {
    expect(renderTemplate("Cliente {{nome_cliente}} · Telefone: {{telefone}}", { nome_cliente: "Maria" }))
      .toBe("Cliente Maria · Telefone: ");
    expect(renderTemplate("{{desconhecida}}", {})).not.toContain("{{");
  });

  it("modelo antigo gera o mesmo conteúdo", () => {
    const body = "CONTRATO\n\nCONTRATANTE: {{nome_cliente}}\n\nValor: {{valor}}";
    expect(renderTemplate(body, { nome_cliente: "Maria", valor: "R$ 1.500,00" }))
      .toBe("CONTRATO\n\nCONTRATANTE: Maria\n\nValor: R$ 1.500,00");
  });

  it("parseVariables aceita group/source opcionais e mantém formato antigo", () => {
    expect(parseVariables([{ key: "valor", label: "Valor", type: "money", required: true, group: "pagamento", source: "manual" }]))
      .toEqual([{ key: "valor", label: "Valor", type: "money", required: true, group: "pagamento", source: "manual" }]);
    expect(parseVariables([{ key: "valor", label: "Valor", type: "money", required: true }]))
      .toEqual([{ key: "valor", label: "Valor", type: "money", required: true }]);
    // group/source inválidos são ignorados, não quebram o modelo.
    expect(parseVariables([{ key: "valor", label: "Valor", group: "xpto", source: "y" }]))
      .toEqual([{ key: "valor", label: "Valor", type: "text", required: false }]);
    expect(() => parseVariables([
      { key: "valor", label: "Valor" },
      { key: "valor", label: "Outro valor" },
    ])).toThrow(/duplicada/);
  });

  it("validação corpo×variáveis aponta divergência com erro claro", () => {
    expect(() => validateTemplateSync("Valor {{valor}}", []))
      .toThrow(/não declaradas: valor/);
    expect(() => validateTemplateSync("Sem variáveis aqui, só texto.", [{ key: "valor", label: "Valor" }]))
      .toThrow(/não usadas no texto: Valor/);
    // Chave automática da empresa/sistema não precisa ser declarada.
    expect(() => validateTemplateSync(
      "Documento {{documento}} de {{empresa_nome}} para {{nome_cliente}}",
      [{ key: "nome_cliente", label: "Nome do cliente" }],
    )).not.toThrow();
  });

  it("prévia devolve texto, faltantes e origem por chave sem gravar", () => {
    const preview = documentPreview(
      "{{empresa_nome}} contrata {{nome_cliente}} por {{valor}}. Telefone: {{telefone}}",
      [
        { key: "nome_cliente", label: "Nome do cliente", required: true, group: "cliente", source: "contato" },
        { key: "valor", label: "Valor", required: true, group: "pagamento", source: "manual" },
        { key: "telefone", label: "Telefone", required: false, group: "cliente", source: "contato" },
      ],
      { empresa_nome: "Véxora LTDA", nome_cliente: "Maria" },
      { empresa_nome: "empresa", nome_cliente: "contato" },
    );
    expect(preview.content).toBe("Véxora LTDA contrata Maria por . Telefone: ");
    expect(preview.content).not.toContain("{{");
    expect(preview.missing).toEqual([
      { key: "valor", label: "Valor", required: true },
      { key: "telefone", label: "Telefone", required: false },
    ]);
    expect(preview.sources).toContainEqual(expect.objectContaining({
      key: "empresa_nome", group: "empresa", source: "empresa", filled: true,
    }));
    expect(preview.sources).toContainEqual(expect.objectContaining({
      key: "valor", group: "pagamento", source: "manual", filled: false,
    }));
  });
});
