import { BadRequestException, HttpException, NotFoundException } from "@nestjs/common";
import {
  SiteFormsService,
  allowedFields,
  cleanValues,
  findFormBlock,
  findFormBlockInDocument,
  formUuid,
  normalizeTargets,
  declaredTargets,
} from "./site-forms.service";

const SITE = "11111111-1111-4111-8111-111111111111";
const TENANT = "22222222-2222-4222-8222-222222222222";

const documentWithForm = {
  root: {
    id: "root",
    type: "section",
    props: {},
    styles: {},
    children: [
      {
        id: "form_contato",
        type: "form",
        props: { fields: ["Nome", "Email", "Mensagem"] },
        styles: {},
        children: [],
      },
    ],
  },
};

function setup(overrides: Record<string, any> = {}) {
  const prisma: any = {
    site: {
      findUnique: jest.fn().mockResolvedValue({ id: SITE, tenantId: TENANT, name: "Site", published: true }),
      findFirst: jest.fn().mockResolvedValue({ id: SITE }),
    },
    siteDocument: { findUnique: jest.fn().mockResolvedValue({ document: documentWithForm }) },
    siteForm: {
      upsert: jest.fn().mockImplementation(async ({ create }: any) => ({ id: create.id, name: create.name, targets: create.targets })),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    department: { findFirst: jest.fn().mockResolvedValue(null) },
    membership: { findFirst: jest.fn().mockResolvedValue(null) },
    siteFormSubmission: {
      create: jest.fn().mockResolvedValue({ id: "99999999-9999-4999-8999-999999999999" }),
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([
        { id: "sub-1", createdAt: new Date(), values: { nome: "Ana" }, form: { name: "form:form_contato" } },
      ]),
    },
    contact: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: "contact-1" }),
      update: jest.fn().mockResolvedValue({ id: "contact-1" }),
    },
    conversation: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: "conv-1" }),
      update: jest.fn().mockResolvedValue({ id: "conv-1" }),
    },
    message: { create: jest.fn().mockResolvedValue({ id: "msg-1" }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn().mockImplementation(async (fn: any) => fn(prisma)),
    ...overrides,
  };
  return { service: new SiteFormsService(prisma), prisma };
}

describe("formulários de sites publicados", () => {
  it("deriva um UUID estável de site + bloco", () => {
    const first = formUuid(`${SITE}:form_contato`);
    expect(first).toBe(formUuid(`${SITE}:form_contato`));
    expect(first).not.toBe(formUuid(`${SITE}:outro_bloco`));
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("localiza o bloco e normaliza os campos aceitos", () => {
    const block = findFormBlock(documentWithForm.root, "form_contato");
    expect(block).toBeTruthy();
    expect(findFormBlock(documentWithForm.root, "inexistente")).toBeNull();
    expect(allowedFields(block!)).toEqual(["nome", "email", "mensagem"]);
  });

  it("aceita apenas campos declarados e valida e-mail", () => {
    const values = cleanValues(
      { nome: " Ana ", email: "ana@example.com", mensagem: "Olá", segredo: "ignorado" },
      ["nome", "email", "mensagem"],
    );
    expect(values).toEqual({ nome: "Ana", email: "ana@example.com", mensagem: "Olá" });
    expect(() => cleanValues({ email: "invalido", nome: "Ana" }, ["nome", "email"])).toThrow(BadRequestException);
    expect(() => cleanValues({ e_mail: "invalido", nome: "Ana" }, ["nome", "e_mail"])).toThrow(BadRequestException);
    expect(() => cleanValues({ segredo: "x" }, ["nome"])).toThrow(BadRequestException);
    expect(() => cleanValues([], ["nome"])).toThrow(BadRequestException);
  });

  it("persiste submissão, contato e auditoria em uma transação", async () => {
    const { service, prisma } = setup();
    const result = await service.submit(
      SITE,
      "form_contato",
      {
        values: { nome: "Ana", email: "ana@example.com", mensagem: "Olá" },
        startedAt: Date.now() - 5_000,
      },
      "198.51.100.10",
    );

    expect(result.ok).toBe(true);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.siteFormSubmission.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ siteId: SITE, values: expect.objectContaining({ nome: "Ana" }) }),
      }),
    );
    expect(prisma.conversation.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ tenantId: TENANT, contactId: "contact-1", channel: "WEBCHAT" }) }),
    );
    expect(prisma.message.create).toHaveBeenCalled();
    expect(prisma.contact.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ tenantId: TENANT, name: "Ana", email: "ana@example.com" }),
      }),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: "site.form.submitted" }) }),
    );
  });

  it("localiza formulário em página secundária e registra o slug correto", async () => {
    const document = {
      root: { id: "root", type: "section", props: {}, styles: {}, children: [] },
      pages: [
        {
          slug: "contato",
          title: "Contato",
          kind: "content",
          root: {
            id: "contato_root",
            type: "section",
            props: {},
            styles: {},
            children: [
              {
                id: "contato_form",
                type: "form",
                props: { fields: ["Nome", "Email"] },
                styles: {},
                children: [],
              },
            ],
          },
        },
      ],
    };
    const located = findFormBlockInDocument(document, "contato_form");
    expect(located?.pageSlug).toBe("contato");

    const { service, prisma } = setup({
      siteDocument: { findUnique: jest.fn().mockResolvedValue({ document }) },
    });
    await service.submit(
      SITE,
      "contato_form",
      { values: { nome: "Ana", email: "ana@example.com" } },
      "198.51.100.20",
    );

    expect(prisma.siteFormSubmission.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ siteId: SITE, pageSlug: "contato" }),
      }),
    );
  });

  it("não aceita site não publicado nem bloco ausente", async () => {
    const unpublished = setup();
    unpublished.prisma.site.findUnique.mockResolvedValue({ id: SITE, tenantId: TENANT, name: "Site", published: false });
    await expect(unpublished.service.submit(SITE, "form_contato", {}, "1.2.3.4")).rejects.toBeInstanceOf(NotFoundException);

    const missing = setup();
    missing.prisma.siteDocument.findUnique.mockResolvedValue({ document: { root: { type: "section", children: [] } } });
    await expect(missing.service.submit(SITE, "form_contato", {}, "1.2.3.5")).rejects.toBeInstanceOf(NotFoundException);
  });

  it("honeypot responde sucesso sem gravar", async () => {
    const { service, prisma } = setup();
    const result = await service.submit(SITE, "form_contato", { website: "spam.com" }, "198.51.100.11");
    expect(result.ok).toBe(true);
    expect(prisma.siteFormSubmission.create).not.toHaveBeenCalled();
  });

  it("bloqueia envio rápido demais e excesso de requisições", async () => {
    const { service } = setup();
    await expect(
      service.submit(SITE, "form_contato", { values: { nome: "Ana" }, startedAt: Date.now() }, "198.51.100.12"),
    ).rejects.toBeInstanceOf(HttpException);

    const other = "33333333-3333-4333-8333-333333333333";
    const limited = setup();
    limited.prisma.site.findUnique.mockResolvedValue({ id: other, tenantId: TENANT, name: "Site", published: true });
    limited.prisma.siteDocument.findUnique.mockResolvedValue({
      document: { root: { id: "root", type: "section", children: [{ id: "form_contato", type: "form", props: { fields: ["nome"] }, children: [] }] } },
    });
    for (let index = 0; index < 8; index += 1) {
      await limited.service.submit(other, "form_contato", { values: { nome: "Ana" } }, "198.51.100.13");
    }
    await expect(
      limited.service.submit(other, "form_contato", { values: { nome: "Ana" } }, "198.51.100.13"),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it("lista respostas apenas do site da empresa", async () => {
    const { service, prisma } = setup();
    const result = await service.list(SITE, TENANT, 500);
    expect(result.total).toBe(1);
    expect(result.submissions[0]).toMatchObject({ id: "sub-1", formName: "form:form_contato" });
    expect(prisma.siteFormSubmission.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 100 }));

    prisma.site.findFirst.mockResolvedValue(null);
    await expect(service.list(SITE, "outro-tenant", 50)).rejects.toBeInstanceOf(NotFoundException);
  });

  const DEPT = "66666666-6666-4666-8666-666666666666";
  const AGENT = "77777777-7777-4777-8777-777777777777";

  it("normaliza targets e lê os declarados no bloco", () => {
    expect(normalizeTargets([{ kind: "DEPARTMENT", departmentId: DEPT }, { kind: "USER", userId: AGENT }, { kind: "DEPARTMENT", departmentId: DEPT }, { kind: "USER", userId: "lixo" }, "x"])).toEqual([
      { kind: "DEPARTMENT", departmentId: DEPT },
      { kind: "USER", userId: AGENT },
    ]);
    expect(normalizeTargets([])).toEqual([]);
    expect(normalizeTargets(null)).toEqual([]);
    expect(declaredTargets({ type: "form", props: { departmentId: DEPT, assigneeId: AGENT } } as any)).toEqual([
      { kind: "DEPARTMENT", departmentId: DEPT },
      { kind: "USER", userId: AGENT },
    ]);
    expect(declaredTargets({ type: "form", props: { targets: [{ kind: "USER", userId: AGENT }], departmentId: DEPT } } as any)).toEqual([
      { kind: "USER", userId: AGENT },
    ]);
  });

  it("grava targets declarados e roteia a conversa para departamento/atendente", async () => {
    const document = {
      root: { id: "root", type: "section", props: {}, children: [
        { id: "form_contato", type: "form", props: { fields: ["Nome", "Email"], targets: [{ kind: "DEPARTMENT", departmentId: DEPT }, { kind: "USER", userId: AGENT }] }, children: [] },
      ] },
    };
    const { service, prisma } = setup({ siteDocument: { findUnique: jest.fn().mockResolvedValue({ document }) } });
    prisma.department.findFirst.mockResolvedValue({ id: DEPT });
    prisma.membership.findFirst.mockResolvedValue({ userId: AGENT });
    const result = await service.submit(SITE, "form_contato", { values: { nome: "Ana", email: "ana@example.com" } }, "198.51.100.30");
    expect(result.ok).toBe(true);
    expect(prisma.siteForm.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ targets: [{ kind: "DEPARTMENT", departmentId: DEPT }, { kind: "USER", userId: AGENT }] }),
      update: expect.objectContaining({ targets: [{ kind: "DEPARTMENT", departmentId: DEPT }, { kind: "USER", userId: AGENT }] }),
    }));
    expect(prisma.department.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: DEPT, tenantId: TENANT }) }));
    expect(prisma.conversation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ departmentId: DEPT, assigneeId: AGENT }),
    }));
  });

  it("sem declaração no bloco, usa targets gravados e só preenche destino vazio da conversa existente", async () => {
    const { service, prisma } = setup();
    prisma.siteForm.findUnique.mockResolvedValue({ targets: [{ kind: "DEPARTMENT", departmentId: DEPT }] });
    prisma.department.findFirst.mockResolvedValue({ id: DEPT });
    prisma.conversation.findFirst.mockResolvedValue({ id: "conv-1", departmentId: null, assigneeId: "dono-atual" });
    await service.submit(SITE, "form_contato", { values: { nome: "Ana", email: "ana@example.com" } }, "198.51.100.31");
    // Não sobrescreve a configuração gravada quando o bloco não declara targets.
    const upsertArg = prisma.siteForm.upsert.mock.calls[0][0];
    expect(upsertArg.update.targets).toBeUndefined();
    expect(prisma.conversation.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ departmentId: DEPT }),
    }));
    expect(prisma.conversation.update.mock.calls[0][0].data.assigneeId).toBeUndefined();
  });

  it("target de outra empresa/removido é ignorado sem quebrar a captação", async () => {
    const document = {
      root: { id: "root", type: "section", props: {}, children: [
        { id: "form_contato", type: "form", props: { fields: ["Nome"], departmentId: DEPT }, children: [] },
      ] },
    };
    const { service, prisma } = setup({ siteDocument: { findUnique: jest.fn().mockResolvedValue({ document }) } });
    prisma.department.findFirst.mockResolvedValue(null);
    const result = await service.submit(SITE, "form_contato", { values: { nome: "Ana" } }, "198.51.100.32");
    expect(result.ok).toBe(true);
    expect(prisma.conversation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ departmentId: null, assigneeId: null }),
    }));
    expect(prisma.message.create).toHaveBeenCalled();
  });

  it("setTargets valida empresa/destinos e grava; getTargets relê", async () => {
    const { service, prisma } = setup();
    prisma.department.findFirst.mockResolvedValue({ id: DEPT });
    const saved = await service.setTargets(SITE, TENANT, "form_contato", [{ kind: "DEPARTMENT", departmentId: DEPT }], "user-1");
    expect(saved.targets).toEqual([{ kind: "DEPARTMENT", departmentId: DEPT }]);
    expect(prisma.siteForm.upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.objectContaining({ targets: [{ kind: "DEPARTMENT", departmentId: DEPT }] }),
    }));

    prisma.department.findFirst.mockResolvedValue(null);
    await expect(service.setTargets(SITE, TENANT, "form_contato", [{ kind: "DEPARTMENT", departmentId: DEPT }]))
      .rejects.toBeInstanceOf(BadRequestException);
    prisma.site.findFirst.mockResolvedValue(null);
    await expect(service.setTargets(SITE, "outro-tenant", "form_contato", [])).rejects.toBeInstanceOf(NotFoundException);

    const read = setup();
    read.prisma.siteForm.findUnique.mockResolvedValue({ targets: [{ kind: "USER", userId: AGENT }] });
    await expect(read.service.getTargets(SITE, TENANT, "form_contato")).resolves.toMatchObject({
      targets: [{ kind: "USER", userId: AGENT }],
    });
  });
});
