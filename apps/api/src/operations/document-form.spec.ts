import { DocumentFormController } from "./document-form.controller";
import {
  cleanFormAnswers,
  formLinkState,
  formQuestions,
  hashFormToken,
  missingTeamValues,
} from "./document-form";

const VARIABLES = [
  { key: "empresa_nome", label: "Empresa (contratada)", type: "text", required: true, group: "empresa", source: "empresa" },
  { key: "nome_cliente", label: "Nome do cliente", type: "text", required: true, group: "cliente", source: "contato" },
  { key: "telefone", label: "Telefone", type: "text", required: true, group: "cliente", source: "contato" },
  { key: "email", label: "E-mail", type: "text", required: false, group: "cliente", source: "contato" },
  { key: "valor", label: "Valor", type: "money", required: true, group: "pagamento", source: "manual" },
  { key: "observacoes", label: "Observações", type: "longtext", required: false, group: "formulario", source: "formulario" },
  { key: "assinatura_contratante", label: "Assinatura do contratante", type: "text", required: false, group: "assinaturas", source: "manual" },
];
const BODY =
  "CONTRATO {{documento}}\n\nCONTRATADA: {{empresa_nome}}\nCONTRATANTE: {{nome_cliente}}, telefone {{telefone}}, e-mail {{email}}.\nValor: {{valor}}.\nObs: {{observacoes}}\nAssinatura: {{assinatura_contratante}}";

function fakePrisma() {
  const store: any = {
    templates: [{
      id: "tpl-1", tenantId: "tenant-1", kind: "CONTRACT", name: "Contrato de serviços",
      description: "", variables: VARIABLES, body: BODY,
    }],
    contacts: [] as any[],
    links: [] as any[],
    documents: [] as any[],
    audits: [] as any[],
    seq: 0,
  };
  const enrichLink = (link: any) => link && ({
    ...link,
    template: store.templates.find((t: any) => t.id === link.templateId),
    contact: store.contacts.find((c: any) => c.id === link.contactId) ?? null,
    generatedDocument: store.documents.find((d: any) => d.id === link.generatedDocumentId) ?? null,
  });
  const matchContact = (contact: any, where: any) => {
    if (where.tenantId && contact.tenantId !== where.tenantId) return false;
    if (where.id && contact.id !== where.id) return false;
    if (where.id?.in) return where.id.in.includes(contact.id);
    if (where.OR) {
      return where.OR.some((cond: any) => {
        if (cond.phone?.in) return cond.phone.in.includes(contact.phone);
        if (cond.email?.equals) return (contact.email || "").toLowerCase() === cond.email.equals.toLowerCase();
        return false;
      });
    }
    return true;
  };
  const prisma: any = {
    store,
    tenant: {
      findUnique: async ({ where }: any) =>
        where.id === "tenant-1"
          ? { name: "Véxora Agência", integrations: { organization: { legalName: "Véxora Agência LTDA" } } }
          : { name: "Outra", integrations: {} },
    },
    documentTemplate: {
      findFirst: async ({ where }: any) =>
        store.templates.find((t: any) => t.id === where.id && t.tenantId === where.tenantId) ?? null,
    },
    contact: {
      findFirst: async ({ where }: any) => store.contacts.find((c: any) => matchContact(c, where)) ?? null,
      findMany: async ({ where }: any) => store.contacts.filter((c: any) => matchContact(c, where)),
      create: async ({ data }: any) => {
        const contact = { id: `contact-${++store.seq}`, metadata: {}, ...data };
        store.contacts.push(contact);
        return contact;
      },
      update: async ({ where, data }: any) => {
        const contact = store.contacts.find((c: any) => c.id === where.id);
        Object.assign(contact, data);
        return contact;
      },
    },
    contactIdentity: { findMany: async () => [] },
    documentFormLink: {
      create: async ({ data, select }: any) => {
        const link = {
          id: `link-${++store.seq}`, status: "ACTIVE", answers: null, consentAt: null,
          submittedAt: null, revokedAt: null, generatedDocumentId: null,
          createdAt: new Date(), ...data,
        };
        store.links.push(link);
        return select ? Object.fromEntries(Object.keys(select).map((k) => [k, link[k]])) : link;
      },
      findMany: async ({ where, select }: any) =>
        store.links
          .filter((l: any) => l.tenantId === where.tenantId && l.templateId === where.templateId)
          .map((l: any) => {
            const full = enrichLink(l);
            return select
              ? Object.fromEntries(Object.keys(select).map((k) => [k, full[k] ?? null]))
              : full;
          }),
      findFirst: async ({ where }: any) =>
        store.links.find((l: any) => l.id === where.id && l.tenantId === where.tenantId) ?? null,
      findUnique: async ({ where }: any) => {
        const link = where.tokenHash
          ? store.links.find((l: any) => l.tokenHash === where.tokenHash)
          : store.links.find((l: any) => l.id === where.id);
        return enrichLink(link) ?? null;
      },
      update: async ({ where, data }: any) => {
        const link = store.links.find((l: any) => l.id === where.id);
        Object.assign(link, data);
        return link;
      },
    },
    generatedDocument: {
      create: async ({ data }: any) => {
        const document = { id: `doc-${++store.seq}`, createdAt: new Date(), ...data };
        store.documents.push(document);
        return { id: document.id, name: document.name, kind: document.kind };
      },
      findUnique: async ({ where }: any) => {
        const document = store.documents.find((d: any) => d.id === where.id);
        return document ? { id: document.id, name: document.name, kind: document.kind } : null;
      },
    },
    auditLog: { create: async ({ data }: any) => { store.audits.push(data); return data; } },
    $executeRaw: async () => 1,
    $transaction: async (cb: any) => cb(prisma),
  };
  return prisma;
}

const req = (tenantId = "tenant-1", role = "ADMIN") =>
  ({ user: { tenantId, sub: "user-1", role } }) as any;

async function makeLink(controller: DocumentFormController, prisma: any) {
  const created: any = await controller.createLink(req(), "tpl-1", {
    presetValues: { valor: "R$ 1.500,00" },
  });
  const token = created.path.replace("/contrato/", "");
  return { created, token, link: prisma.store.links[0] };
}

const ANSWERS = { nome_cliente: "Maria da Silva", telefone: "(65) 99999-0000", email: "maria@exemplo.com.br" };

describe("document-form — perguntas e estado (puro)", () => {
  it("só pergunta o que é do cliente e ainda não existe", () => {
    const questions = formQuestions(VARIABLES as any, { empresa_nome: "Véxora LTDA", valor: "R$ 1.500,00" });
    expect(questions.map((q) => q.key)).toEqual(["nome_cliente", "telefone", "email", "observacoes"]);
    const withContact = formQuestions(VARIABLES as any, {
      empresa_nome: "Véxora LTDA", valor: "R$ 1.500,00", nome_cliente: "Maria", telefone: "65999990000",
    });
    expect(withContact.map((q) => q.key)).toEqual(["email", "observacoes"]);
  });

  it("valor manual obrigatório sem definição bloqueia a criação do link", () => {
    expect(missingTeamValues(VARIABLES as any, { empresa_nome: "Véxora LTDA" }).map((v) => v.key))
      .toEqual(["valor"]);
    expect(missingTeamValues(VARIABLES as any, { empresa_nome: "Véxora LTDA", valor: "R$ 10" }))
      .toEqual([]);
  });

  it("estado: expirado, revogado e enviado são claros", () => {
    const now = new Date("2026-12-08T12:00:00Z");
    expect(formLinkState({ status: "ACTIVE", expiresAt: new Date("2026-12-01T00:00:00Z") }, now)).toBe("EXPIRED");
    expect(formLinkState({ status: "REVOKED" }, now)).toBe("REVOKED");
    expect(formLinkState({ status: "SUBMITTED", expiresAt: new Date("2026-12-01T00:00:00Z") }, now)).toBe("SUBMITTED");
    expect(formLinkState({ status: "ACTIVE", expiresAt: new Date("2027-01-01T00:00:00Z") }, now)).toBe("ACTIVE");
  });

  it("resposta fora das perguntas é ignorada e obrigatória faltante aparece", () => {
    const questions = formQuestions(VARIABLES as any, { valor: "R$ 10" });
    const { answers, missing } = cleanFormAnswers(questions, { nome_cliente: "Maria", valor: "R$ 1" });
    expect(answers).toEqual({ nome_cliente: "Maria" });
    expect(missing).toEqual(["Telefone"]);
  });
});

describe("document-form — fluxo completo", () => {
  it("cria link guardando só o hash e exige definição da equipe", async () => {
    const prisma = fakePrisma();
    const controller = new DocumentFormController(prisma, { publish: jest.fn() } as any);
    await expect(controller.createLink(req(), "tpl-1", {})).rejects.toThrow(/Defina antes de gerar o link.*Valor/);
    const { token, link } = await makeLink(controller, prisma);
    expect(link.tokenHash).toBe(hashFormToken(token));
    expect(link.tokenHash).not.toContain(token);
    const form: any = await controller.publicForm(token);
    expect(form.state).toBe("ACTIVE");
    expect(form.companyName).toBe("Véxora Agência LTDA");
    expect(form.questions.map((q: any) => q.key)).toEqual(["nome_cliente", "telefone", "email", "observacoes"]);
  });

  it("prévia conferida é o contrato gerado; envio é idempotente e cria lead com consentimento/UTM", async () => {
    const prisma = fakePrisma();
    const controller = new DocumentFormController(prisma, { publish: jest.fn() } as any);
    const { token } = await makeLink(controller, prisma);
    const preview: any = await controller.publicPreview(token, { answers: ANSWERS });
    expect(preview.preview.content).toContain("Maria da Silva");
    expect(preview.preview.content).toContain("R$ 1.500,00");
    expect(preview.preview.content).not.toContain("{{");

    await expect(controller.publicSubmit(token, { answers: ANSWERS, consent: false }))
      .rejects.toThrow(/consentimento/);
    expect(prisma.store.documents).toHaveLength(0);

    const submitted: any = await controller.publicSubmit(token, {
      answers: ANSWERS,
      consent: true,
      attribution: { utm_source: "whatsapp", utm_campaign: "contrato-dezembro" },
    });
    expect(submitted.state).toBe("SUBMITTED");
    expect(submitted.nextStep).toMatch(/Nada foi assinado ou pago/);
    expect(prisma.store.documents).toHaveLength(1);
    expect(prisma.store.documents[0].content).toBe(preview.preview.content);
    expect(prisma.store.documents[0].values._formulario.origens.nome_cliente).toBe("formulario");
    expect(prisma.store.contacts).toHaveLength(1);
    expect(prisma.store.contacts[0].phone).toBe("65999990000");
    expect(prisma.store.contacts[0].metadata.consent.status).toBe("granted");
    expect(prisma.store.contacts[0].metadata.attribution.source).toBe("whatsapp");
    expect(prisma.store.audits.map((a: any) => a.action)).toContain("document_form.submitted");

    const replay: any = await controller.publicSubmit(token, { answers: ANSWERS, consent: true });
    expect(replay.alreadySubmitted).toBe(true);
    expect(replay.document.id).toBe(submitted.document.id);
    expect(prisma.store.documents).toHaveLength(1);
    expect(prisma.store.contacts).toHaveLength(1);
  });

  it("não duplica lead existente com mesmo telefone/e-mail", async () => {
    const prisma = fakePrisma();
    prisma.store.contacts.push({
      id: "contact-old", tenantId: "tenant-1", name: "Maria", phone: "65999990000",
      email: null, source: "whatsapp", metadata: {},
    });
    const controller = new DocumentFormController(prisma, { publish: jest.fn() } as any);
    const { token } = await makeLink(controller, prisma);
    await controller.publicSubmit(token, { answers: ANSWERS, consent: true });
    expect(prisma.store.contacts).toHaveLength(1);
    expect(prisma.store.contacts[0].email).toBe("maria@exemplo.com.br");
    expect(prisma.store.documents[0].contactId).toBe("contact-old");
  });

  it("falha explícita: obrigatória faltante, link expirado e revogado", async () => {
    const prisma = fakePrisma();
    const controller = new DocumentFormController(prisma, { publish: jest.fn() } as any);
    const { token, link } = await makeLink(controller, prisma);
    await expect(controller.publicSubmit(token, { answers: { nome_cliente: "Maria" }, consent: true }))
      .rejects.toThrow(/Preencha: Telefone/);
    expect(prisma.store.documents).toHaveLength(0);

    link.expiresAt = new Date(Date.now() - 1000);
    expect((await controller.publicForm(token) as any).state).toBe("EXPIRED");
    await expect(controller.publicSubmit(token, { answers: ANSWERS, consent: true }))
      .rejects.toThrow(/expirou/);

    link.expiresAt = new Date(Date.now() + 86_400_000);
    await controller.revokeLink(req(), link.id);
    expect((await controller.publicForm(token) as any).state).toBe("REVOKED");
    await expect(controller.publicSubmit(token, { answers: ANSWERS, consent: true }))
      .rejects.toThrow(/cancelado/);
    expect(prisma.store.documents).toHaveLength(0);
  });

  it("isolamento de tenant: outra empresa não cria, lista nem revoga", async () => {
    const prisma = fakePrisma();
    const controller = new DocumentFormController(prisma, { publish: jest.fn() } as any);
    const { link } = await makeLink(controller, prisma);
    await expect(controller.createLink(req("tenant-2"), "tpl-1", { presetValues: { valor: "R$ 1" } }))
      .rejects.toThrow(/não encontrado/);
    await expect(controller.listLinks(req("tenant-2"), "tpl-1")).rejects.toThrow(/não encontrado/);
    await expect(controller.revokeLink(req("tenant-2"), link.id)).rejects.toThrow(/não encontrado/);
    const listed: any = await controller.listLinks(req(), "tpl-1");
    expect(listed.links[0].state).toBe("ACTIVE");
    expect(listed.links[0].tokenHash).toBeUndefined();
  });
});
