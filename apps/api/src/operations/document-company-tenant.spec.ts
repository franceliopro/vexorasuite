import { companyAutofill, AUTOMATIC_KEYS, extractVariableKeys } from "./document-helpers";
import { buildFormValues } from "./document-form";
import { documentSeedsForSegment } from "./document-seeds";

const faeter = { organization: { subtitle: "Faculdade de Teologia", phone: "65 1111", email: "contato@faeter.example", address: "Rua A", city: "Cuiabá", state: "MT" } };
const fermata = { organization: { subtitle: "Escola de Música", phone: "65 2222", email: "contato@fermata.example", address: "Rua B", city: "Várzea Grande", state: "MT" } };

describe("variáveis da empresa por tenant", () => {
  it("Faeter resolve Faeter e Fermata resolve Fermata, sem vazar", () => {
    const a = companyAutofill(faeter, "Faeter");
    const b = companyAutofill(fermata, "Fermata");
    expect(a.empresa_nome).toBe("Faeter");
    expect(a.empresa_subtitulo).toBe("Faculdade de Teologia");
    expect(a.empresa_contatos).toContain("contato@faeter.example");
    expect(a.empresa_endereco).toContain("Rua A");
    expect(b.empresa_nome).toBe("Fermata");
    expect(JSON.stringify(b)).not.toContain("Faeter");
    expect(JSON.stringify(a)).not.toContain("Fermata");
  });

  it("preset/resposta não sobrescreve empresa vigente", () => {
    const { merged, origins } = buildFormValues({
      variables: [], company: companyAutofill(faeter, "Faeter"), contact: {},
      preset: { empresa_nome: "Véxora" }, answers: { empresa_nome: "Outra", nome_cliente: "Maria" },
      linkId: "00000000-0000-0000-0000-000000000001",
    });
    expect(merged.empresa_nome).toBe("Faeter");
    expect(origins.empresa_nome).toBe("empresa");
    expect(merged.nome_cliente).toBe("Maria");
  });

  it("todo seed tem cabeçalho configurável e variáveis declaradas/automáticas", () => {
    for (const segment of ["school", "music-school", "agency", "vehicle-tracking"]) {
      for (const seed of documentSeedsForSegment(segment)) {
        expect(seed.header.enabled).toBe(true);
        for (const key of ["empresa_nome", "empresa_subtitulo", "empresa_contatos", "empresa_endereco"]) {
          expect(seed.header.companyText).toContain(`{{${key}}}`);
        }
        const declared = new Set(seed.variables.map((v: any) => String(v.key).toLowerCase()));
        for (const key of extractVariableKeys(seed.body)) {
          expect(AUTOMATIC_KEYS.has(key) || declared.has(key)).toBe(true);
        }
      }
    }
  });
});

import { parseFieldLine, buildPdf } from "./document-helpers";
describe("formato bonito de campos", () => {
  it("rótulo negrito/resposta normal: parse de campo", () => {
    expect(parseFieldLine("Nome: Francélio Alves da Silva")).toEqual({ label: "Nome", value: "Francélio Alves da Silva" });
    expect(parseFieldLine("Endereço: Rua tal nº 99")).toEqual({ label: "Endereço", value: "Rua tal nº 99" });
    expect(parseFieldLine("Texto corrido sem campo")).toBeNull();
  });
  it("PDF gera com blocos de campo e cabeçalho da empresa vigente", async () => {
    const pdf = await buildPdf("Ficha", "FICHA\n\nNome: Maria\nEndereço: Rua tal nº 99", { title: "Faeter" }, { values: { empresa_nome: "Faeter" } });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(500);
  });
});
