import {
  boundedScreenshot,
  canTransition,
  cleanBrowserUrl,
  cleanObjective,
  detectGate,
} from "./browser-task-policy";
import { runBrowserTask, type ReadOnlyPageDriver } from "./browser-runner";
import { claimNextBrowserTask, finishBrowserTask } from "./browser-queue";
import { BrowserTasksService, browserAgentAllowed } from "./browser-tasks.service";

describe("browser-task-policy", () => {
  it("só permite transições da fila documentadas", () => {
    expect(canTransition("QUEUED", "RUNNING")).toBe(true);
    expect(canTransition("RUNNING", "WAITING_APPROVAL")).toBe(true);
    expect(canTransition("WAITING_APPROVAL", "QUEUED")).toBe(true);
    expect(canTransition("DONE", "QUEUED")).toBe(false);
    expect(canTransition("QUEUED", "DONE")).toBe(false);
    expect(canTransition("CANCELLED", "RUNNING")).toBe(false);
  });

  it("aceita somente HTTPS sem credenciais embutidas", () => {
    expect(cleanBrowserUrl("https://exemplo.com.br/pagina")).toContain("https://exemplo.com.br");
    expect(() => cleanBrowserUrl("http://exemplo.com.br")).toThrow(/https/);
    expect(() => cleanBrowserUrl("https://user:pass@exemplo.com.br")).toThrow(/senha/);
    expect(() => cleanBrowserUrl("https://localhost/admin")).toThrow(/Host/);
    expect(() => cleanObjective("  ")).toThrow(/objetivo/);
  });

  it("detecta barreiras na ordem CAPTCHA > login > formulário", () => {
    const base = { hasPasswordField: false, formCount: 0, hasSubmitControl: false, captchaMarkers: [] };
    expect(detectGate(base)).toBeNull();
    expect(detectGate({ ...base, formCount: 1, hasSubmitControl: true })).toBe("FORM");
    expect(detectGate({ ...base, hasPasswordField: true, formCount: 1, hasSubmitControl: true })).toBe("LOGIN");
    expect(detectGate({ ...base, hasPasswordField: true, captchaMarkers: [".g-recaptcha"] })).toBe("CAPTCHA");
    expect(detectGate({ ...base, formCount: 1 })).toBeNull();
  });

  it("descarta screenshot acima do orçamento da evidência", () => {
    expect(boundedScreenshot("abc")).toBe("abc");
    expect(boundedScreenshot("x".repeat(400_001))).toBeNull();
    expect(boundedScreenshot(null)).toBeNull();
  });
});

function fakeDriver(signals = { hasPasswordField: false, formCount: 0, hasSubmitControl: false, captchaMarkers: [] as string[] }): ReadOnlyPageDriver & { closed: boolean } {
  const driver = {
    closed: false,
    async goto(url: string) { return { finalUrl: url, httpStatus: 200 }; },
    async signals() { return signals; },
    async extract() { return { title: "Página", text: "conteúdo visível", links: [] }; },
    async screenshotBase64() { return "aW1n"; },
    async close() { driver.closed = true; },
  };
  return driver;
}

describe("browser-runner (somente leitura)", () => {
  const task = { url: "https://exemplo.com.br/", objective: "ler a página", approvedAt: null };

  it("conclui página pública sem barreira", async () => {
    const driver = fakeDriver();
    const outcome = await runBrowserTask(task, driver);
    expect(outcome.status).toBe("DONE");
    expect(outcome.result.text).toBe("conteúdo visível");
    expect(driver.closed).toBe(true);
  });

  it("para em WAITING_APPROVAL diante de login, sem aprovação", async () => {
    const driver = fakeDriver({ hasPasswordField: true, formCount: 1, hasSubmitControl: true, captchaMarkers: [] });
    const outcome = await runBrowserTask(task, driver);
    expect(outcome.status).toBe("WAITING_APPROVAL");
    expect(outcome.result.gate).toBe("LOGIN");
    expect(String(outcome.result.waitingReason)).toMatch(/login/);
    expect(outcome.evidence.screenshotJpegBase64).toBe("aW1n");
  });

  it("com aprovação registrada conclui só a leitura do visível", async () => {
    const driver = fakeDriver({ hasPasswordField: false, formCount: 1, hasSubmitControl: true, captchaMarkers: [] });
    const outcome = await runBrowserTask({ ...task, approvedAt: new Date() }, driver);
    expect(outcome.status).toBe("DONE");
    expect(outcome.result.gate).toBe("FORM");
    expect(outcome.result.gateAcknowledgedByApproval).toBe(true);
  });
});

describe("browser-queue", () => {
  it("claim devolve a tarefa travada e finish é condicional ao worker", async () => {
    const db: any = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: "t1" }]),
      browserTask: {
        findUnique: jest.fn().mockResolvedValue({ id: "t1", status: "RUNNING" }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    await expect(claimNextBrowserTask(db, "w1")).resolves.toMatchObject({ id: "t1" });
    await expect(finishBrowserTask(db, "t1", "w1", "DONE", { result: {} })).resolves.toBe(true);
    expect(db.browserTask.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "t1", status: "RUNNING", lockedBy: "w1" } }),
    );
  });

  it("claim vazio e finish perdedor (cancelada no meio) retornam null/false", async () => {
    const db: any = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      browserTask: {
        findUnique: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    await expect(claimNextBrowserTask(db, "w1")).resolves.toBeNull();
    await expect(finishBrowserTask(db, "t1", "w1", "DONE", {})).resolves.toBe(false);
  });
});

describe("BrowserTasksService (tenant + acesso somente agência)", () => {
  const actor = { sub: "u1", tenantId: "tenant-a", role: "OWNER" };

  function serviceWith(tenant: unknown, task: unknown = null) {
    const prisma: any = {
      tenant: { findUnique: jest.fn().mockResolvedValue(tenant) },
      browserTask: {
        create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: "t1", ...data })),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(task),
        findFirstOrThrow: jest.fn().mockResolvedValue({ id: "t1", status: "QUEUED" }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    return { service: new BrowserTasksService(prisma), prisma };
  }

  it("somente PLATFORM pode; cliente com MARKETING ou legado não pode", () => {
    expect(browserAgentAllowed("PLATFORM", { modules: [] })).toBe(true);
    expect(browserAgentAllowed("CLIENT", { modules: ["INBOX", "MARKETING"] })).toBe(false);
    expect(browserAgentAllowed("CLIENT", null)).toBe(false);
    expect(browserAgentAllowed("CLIENT", { modules: ["INBOX"] })).toBe(false);
  });

  it("nega criação para empresa cliente mesmo com MARKETING legado", async () => {
    const { service } = serviceWith({ kind: "CLIENT", entitlements: { modules: ["INBOX", "MARKETING"] } });
    await expect(
      service.create(actor, { objective: "ler", url: "https://exemplo.com.br/" }),
    ).rejects.toThrow(/exclusivo da agência/);
  });

  it("lista sempre escopada ao tenant da sessão", async () => {
    const { service, prisma } = serviceWith({ kind: "PLATFORM", entitlements: {} });
    await service.list(actor);
    expect(prisma.browserTask.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: "tenant-a" } }),
    );
  });

  it("aprovar só a partir de WAITING_APPROVAL e registra aprovador", async () => {
    const { service, prisma } = serviceWith(
      { kind: "PLATFORM", entitlements: {} },
      { id: "t1", status: "WAITING_APPROVAL" },
    );
    await service.approve(actor, "t1", { note: "pode ler" });
    expect(prisma.browserTask.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "t1", tenantId: "tenant-a", status: "WAITING_APPROVAL" },
        data: expect.objectContaining({ status: "QUEUED", approvedById: "u1", approvalNote: "pode ler" }),
      }),
    );
  });

  it("cancelar tarefa concluída é conflito; de outro tenant é 404", async () => {
    const done = serviceWith({ kind: "PLATFORM", entitlements: {} }, { id: "t1", status: "DONE" });
    await expect(done.service.cancel(actor, "t1")).rejects.toThrow(/DONE para CANCELLED/);
    const other = serviceWith({ kind: "PLATFORM", entitlements: {} }, null);
    await expect(other.service.cancel(actor, "t-de-outro-tenant")).rejects.toThrow(/não encontrada/);
  });
});
