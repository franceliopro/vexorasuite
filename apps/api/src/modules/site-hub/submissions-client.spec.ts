import { createSubmissionsClient } from "./submissions-client";

describe("createSubmissionsClient", () => {
  const directus: any = { name: "directus" };
  const original = process.env.SUBMISSIONS_PROVIDER;

  afterEach(() => {
    if (original === undefined) delete process.env.SUBMISSIONS_PROVIDER;
    else process.env.SUBMISSIONS_PROVIDER = original;
  });

  it("mantém o Directus legado como padrão temporário", () => {
    delete process.env.SUBMISSIONS_PROVIDER;
    expect(createSubmissionsClient(directus)).toBe(directus);
  });

  it("aceita o Directus explicitamente", () => {
    expect(createSubmissionsClient(directus, " directus ")).toBe(directus);
  });

  it("recusa o Payload removido sem trocar o destino em silêncio", () => {
    expect(() => createSubmissionsClient(directus, "payload")).toThrow("Payload foi removido");
  });

  it("recusa valor desconhecido sem tentar nenhum cliente", () => {
    expect(() => createSubmissionsClient(directus, "outra-coisa")).toThrow("SUBMISSIONS_PROVIDER");
  });

  it("não vaza token ou estado de configuração na mensagem de erro", () => {
    process.env.SUBMISSIONS_PROVIDER = "secret-value";
    expect(() => createSubmissionsClient(directus)).not.toThrow(/secret-value/);
  });
});
