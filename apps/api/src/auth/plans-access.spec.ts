import { allowedModulesOf, hasPlansAccess, preservePlansAccess, withPlansAccess, entitlementsForModules, entitlementsForSegment, sanitizeModules } from "./entitlements";
import { MODULES, routeModules } from "./module-policy";

describe("Planos e preços como capacidade controlada pela plataforma", () => {
  it("não aparece para clientes sem liberação explícita", () => {
    expect(MODULES).toContain("PLANS");
    expect(allowedModulesOf("CLIENT", {})).not.toContain("PLANS");
    expect(allowedModulesOf("CLIENT", { modules: ["INBOX", "SETTINGS"] })).not.toContain("PLANS");
    expect(allowedModulesOf("PLATFORM", {})).not.toContain("PLANS");
  });

  it("entra apenas quando a administração libera para o tenant", () => {
    expect(allowedModulesOf("CLIENT", { modules: ["INBOX", "PLANS"] })).toContain("PLANS");
    expect(hasPlansAccess({ modules: ["PLANS"] })).toBe(true);
    expect(withPlansAccess({}, true).modules).toEqual(expect.arrayContaining(["PLANS", "SETTINGS"]));
    expect(withPlansAccess({ modules: ["INBOX", "PLANS"], bots: 2 }, false)).toEqual({
      modules: ["INBOX", "SETTINGS"],
      bots: 2,
    });
  });

  it("preserva a liberação quando um plano é reatribuído", () => {
    const next = { modules: ["INBOX", "SETTINGS"], finance: true };
    expect(preservePlansAccess({ modules: ["INBOX", "PLANS"] }, next).modules).toEqual(
      expect.arrayContaining(["INBOX", "SETTINGS", "PLANS"]),
    );
    expect(preservePlansAccess({ modules: ["INBOX"] }, next).modules).not.toContain("PLANS");
  });

  it("protege as rotas diretas de planos e cobrança", () => {
    expect(routeModules("/api/plans", "GET")).toEqual(["PLANS"]);
    expect(routeModules("/api/billing/activate", "POST")).toEqual(["PLANS"]);
    expect(routeModules("/api/auth/me", "GET")).toEqual([]);
  });
});

describe("módulos independentes por empresa", () => {
  it("Rastreabem: só atendimento/financeiro/chatbot/canais, IA desligada, Asaas", () => {
    const e = entitlementsForSegment(null, "vehicle-tracking") as any;
    expect(e.modules).toEqual(["INBOX","FINANCE","AUTOMATION","CHANNELS","SETTINGS"]);
    expect(e.iaLimit).toBe(0);
    expect(e.paymentProvider).toBe("ASAAS");
    expect(e.crm).toBe(false);
  });
  it("wizard grava exatamente os módulos escolhidos e rejeita inválidos na sanitização", () => {
    expect(sanitizeModules(["INBOX","NOPE","INBOX"])).toEqual(["INBOX"]);
    const e = entitlementsForModules(["INBOX","REPORTS"], "vehicle-tracking", { paymentProvider: "ASAAS", bots: 3 }, false) as any;
    expect(e.modules).toEqual(["INBOX","REPORTS","SETTINGS"]);
    expect(e.bots).toBe(3);
    expect(e.iaLimit).toBe(0);
  });
  it("relatórios/catálogo são rotas próprias, não herdadas de INBOX/SETTINGS", () => {
    expect(routeModules("/reports", "GET")).toEqual(["REPORTS"]);
    expect(routeModules("/api/assistant/reports/abc/pdf", "GET")).toEqual(["REPORTS"]);
    expect(routeModules("/catalog", "GET")).toContain("CATALOG");
  });
  it("legado de segmento conhecido usa o teto do segmento, sem CRM/Marketing/Sites", () => {
    expect(allowedModulesOf("CLIENT", null, "vehicle-tracking")).toEqual(["INBOX","FINANCE","AUTOMATION","CHANNELS","SETTINGS"]);
    expect(allowedModulesOf("CLIENT", {}, "music-school")).toEqual(["SCHOOL","CALENDAR","FINANCE","AUTOMATION","SETTINGS"]);
    expect(allowedModulesOf("CLIENT", null, "school")).not.toEqual(expect.arrayContaining(["CRM","MARKETING","SITES"]));
  });
  it("cliente nunca recebe MARKETING, nem legado nem snapshot antigo", () => {
    expect(allowedModulesOf("CLIENT", null)).not.toContain("MARKETING");
    expect(allowedModulesOf("CLIENT", { modules: ["INBOX","MARKETING","SETTINGS"] })).toEqual(["INBOX","SETTINGS"]);
    expect(allowedModulesOf("PLATFORM", null)).toContain("MARKETING");
  });
});

describe("IA por empresa", () => {
  it("só liga quando explicitamente habilitada", () => {
    expect((entitlementsForModules(["AUTOMATION"], "vehicle-tracking", {}, false) as any).iaLimit).toBe(0);
    expect((entitlementsForModules(["AUTOMATION"], "vehicle-tracking", {}, true) as any).iaLimit).toBeGreaterThan(0);
  });
});
