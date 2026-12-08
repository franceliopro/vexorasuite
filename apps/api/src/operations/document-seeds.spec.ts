import { documentSeedsForSegment } from "./document-seeds";
import { parseDocumentHeader, validateTemplateSync } from "./document-helpers";

describe("modelos pré-prontos por perfil", () => {
  it("Faeter (school): ficha, contrato, recibo, catálogos e orçamento, sem música", () => {
    const seeds = documentSeedsForSegment("school");
    const kinds = seeds.map((seed) => seed.kind);
    expect(kinds).toEqual(expect.arrayContaining(["STUDENT_FORM", "CONTRACT", "RECEIPT", "COURSE_CATALOG", "QUOTE"]));
    expect(seeds.map((seed) => seed.name)).toContain("Cursos Soltos");
    const form = seeds.find((seed) => seed.kind === "STUDENT_FORM")!;
    expect(form.body).toContain("CURSO: {{curso}}");
    expect(form.body).toContain("FORMULÁRIO DE MATRÍCULA");
    expect(form.body).toContain("Ministério a que pertence");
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
    expect(form.body).toContain("Observações");
    expect(documentSeedsForSegment("school").map((seed) => seed.body).join(" ")).not.toContain("MUSICOTERAPIA");
  });

  it("demais empresas: ficha de clientes, contrato, recibo, orçamento, catálogo de produtos e OS", () => {
    const kinds = documentSeedsForSegment("agency").map((seed) => seed.kind);
    expect(kinds).toEqual(expect.arrayContaining(["CLIENT_FORM", "CONTRACT", "RECEIPT", "QUOTE", "PRODUCT_CATALOG", "WORK_ORDER"]));
  });

  it("todo modelo tem corpo e variáveis em sincronia e cabeçalho em colunas", () => {
    for (const segment of ["school", "music-school", "agency"]) {
      for (const seed of documentSeedsForSegment(segment)) {
        expect(() => validateTemplateSync(seed.body, seed.variables as Array<{ key: string }>)).not.toThrow();
        expect(seed.header.columns).toBe(3);
        expect(seed.header.companyText).toContain("{{empresa_nome}}");
      }
    }
  });

  it("cabeçalho valida logotipo e limites", () => {
    expect(parseDocumentHeader(null)).toBeNull();
    expect(parseDocumentHeader({ columns: 9, logoWidth: 9999 })?.columns).toBe(3);
    expect(parseDocumentHeader({ logoWidth: 9999 })?.logoWidth).toBe(220);
    expect(() => parseDocumentHeader({ logoDataUrl: "https://exemplo.com/logo.png" })).toThrow();
  });
});
