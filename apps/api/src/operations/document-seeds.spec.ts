import { documentSeedsForSegment } from "./document-seeds";

describe("modelos pré-prontos por perfil", () => {
  it("Faeter (school): ficha, contrato, recibo, catálogos e orçamento, sem música", () => {
    const seeds = documentSeedsForSegment("school");
    const kinds = seeds.map((seed) => seed.kind);
    expect(kinds).toEqual(expect.arrayContaining(["STUDENT_FORM", "CONTRACT", "RECEIPT", "COURSE_CATALOG", "QUOTE"]));
    expect(seeds.map((seed) => seed.name)).toContain("Cursos Teológicos");
    expect(seeds.map((seed) => seed.name)).not.toContain("Cursos Soltos");
    const form = seeds.find((seed) => seed.kind === "STUDENT_FORM")!;
    expect(form.body).toContain("CURSO: {{curso}}");
    expect(form.body).toContain("FORMULÁRIO DE MATRÍCULA");
    expect(form.body).toContain("Ministério a que pertence");
    expect(form.body).toContain("RG/Órgão Expedidor:");
    expect(form.body).toContain("Nome de quem te indicou:");
    expect(seeds.map((seed) => seed.body).join(" ")).not.toContain("MUSICOTERAPIA");
  });

  it("Fermata (music-school): contrato completo e ficha, só neste perfil", () => {
    const seeds = documentSeedsForSegment("music-school");
    const contract = seeds.find((seed) => seed.kind === "CONTRACT")!;
    expect(contract.body).toContain("13. ACEITAÇÃO E ASSINATURAS");
    expect(contract.body).toContain("MUSICOTERAPIA");
    expect(contract.body).toContain("{{professor_nome}}");
    const form = seeds.find((seed) => seed.kind === "STUDENT_FORM")!;
    expect(form.body).toContain("FICHA DE MATRÍCULA");
    expect(form.body).toContain("OBSERVAÇÕES");
    expect(documentSeedsForSegment("school").map((seed) => seed.body).join(" ")).not.toContain("MUSICOTERAPIA");
  });

  it("demais empresas: ficha de clientes, contrato, recibo, orçamento, catálogo de produtos e OS", () => {
    const kinds = documentSeedsForSegment("agency").map((seed) => seed.kind);
    expect(kinds).toEqual(expect.arrayContaining(["CLIENT_FORM", "CONTRACT", "RECEIPT", "QUOTE", "PRODUCT_CATALOG", "WORK_ORDER"]));
  });

  it("todo modelo tem cabeçalho em colunas com dados da empresa", () => {
    for (const segment of ["school", "music-school", "agency"]) {
      for (const seed of documentSeedsForSegment(segment)) {
        expect(seed.header.columns).toBe(3);
        expect(seed.header.companyText).toContain("empresa_nome");
        expect(seed.variables.length).toBeGreaterThan(0);
        expect(seed.body.length).toBeGreaterThan(50);
      }
    }
  });
});
