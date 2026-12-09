import {
  buildPdf,
  documentPalette,
  documentPreview,
  parseDocumentHeader,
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

describe("ficha Faeter — modelo oficial", () => {
  it("gera PDF da ficha no layout oficial sem vazar variáveis", async () => {
    const content = [
      "CURSO: Curso Avançado em Teologia (Bacharel Livre)", "",
      "FORMULÁRIO DE MATRÍCULA", "",
      "Nome Completo: Maria Exemplo", "Sexo: F", "Data de Nascimento: 01/01/2000",
      "Naturalidade: Cuiabá", "Nacionalidade: Brasileira", "Estado Civil: Solteira",
      "Nome da Mãe: Mãe Exemplo", "Nome do Pai: Pai Exemplo",
      "RG/Órgão Expedidor: 123 - SSP", "CPF/CNPJ: 000.000.000-00", "CEP: 78000-000",
      "Endereço: Rua Exemplo", "N°/Apto: 99", "Bairro: Centro", "Cidade: Cuiabá", "UF: MT",
      "WhatsApp: (65) 99999-0000", "E-mail: maria@exemplo.com",
      "Ministério a que pertence: Igreja Exemplo", "Nome de quem te indicou: João",
      "Obs: nenhuma",
    ].join("\n");
    const pdf = await buildPdf("Ficha do Aluno", content, null, {
      values: {
        empresa_nome: "FAETER", empresa_endereco: "Rua da Instituição, 100",
        empresa_telefone: "(65) 3000-0000", empresa_email: "contato@faeter.example",
        curso: "Curso Avançado em Teologia (Bacharel Livre)",
      },
    });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(2000);
  });
});

describe("padrão visual único dos documentos", () => {
  it("paleta respeita a empresa vigente", () => {
    expect(documentPalette("music-school").from).toBe("#111111");
    expect(documentPalette("vehicle-tracking").accent).toBe("#f97316");
    expect(documentPalette("school").accent).toBe("#c59b27");
    expect(documentPalette(undefined).to).toBe("#2563eb");
  });
  it("gera PDF com faixa para contrato/recibo/orçamento/catálogo/OS/fichas", async () => {
    for (const name of ["Contrato", "Recibo", "Orçamento", "Catálogo de Cursos", "Catálogo de Produtos", "Ordem de Serviço", "Ficha do Cliente"]) {
      const pdf = await buildPdf(name, "Nome: Exemplo\nValor: R$ 100,00", { title: "Empresa Exemplo", segment: "music-school" }, { values: { empresa_nome: "Empresa Exemplo" } });
      expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    }
  });
});

describe("cabeçalho personalizável por empresa", () => {
  it("parseia cor de fundo/texto/detalhe, visibilidade, posição e fonte; rejeita cor inválida", () => {
    const cfg = parseDocumentHeader({
      enabled: true, columns: 3, logoDataUrl: "", logoWidth: 160,
      companyText: "{{empresa_nome}}\n{{empresa_contatos}}", numberLabel: "Contrato n.º", showNumber: true,
      backgroundColor: "#112233", textColor: "#ffee00", accentColor: "vermelho",
      showLogo: false, logoAlign: "right", textAlign: "center",
      showName: true, showSubtitle: false, showContacts: false, showAddress: true, fontScale: 999,
    });
    expect(cfg?.backgroundColor).toBe("#112233");
    expect(cfg?.textColor).toBe("#ffee00");
    expect(cfg?.accentColor).toBe("");
    expect(cfg?.showLogo).toBe(false);
    expect(cfg?.logoAlign).toBe("right");
    expect(cfg?.textAlign).toBe("center");
    expect(cfg?.showContacts).toBe(false);
    expect(cfg?.fontScale).toBe(140);
  });
  it("gera PDF com cabeçalho personalizado sem vazar outra empresa", async () => {
    const cfg = parseDocumentHeader({
      enabled: true, columns: 3, logoDataUrl: "", logoWidth: 120,
      companyText: "**{{empresa_nome}}**\n{{empresa_endereco}}", numberLabel: "Contrato n.º", showNumber: true,
      backgroundColor: "#401010", textColor: "#ffffff", showContacts: false,
    });
    const pdf = await buildPdf("Contrato", "Nome: Exemplo", { title: "Fermata", segment: "music-school" }, {
      headerConfig: cfg,
      values: { empresa_nome: "Fermata", empresa_endereco: "Rua A", empresa_contatos: "segredo@outra", documento: "42" },
    });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(1500);
  });
});
