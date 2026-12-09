import { createHash } from "node:crypto";
import { DocumentSignatureController } from "./document-signature.controller";
import {
  cleanSignInput,
  cleanSignerNames,
  defaultSignerNames,
  signatureState,
} from "./document-signature";
import { hashSignerToken } from "../modules/school-enrollments/signature";

const CONTENT =
  "CONTRATO DE PRESTAÇÃO DE SERVIÇOS\n\nCONTRATADA: Véxora Agência LTDA.\n\nCONTRATANTE: Maria Cliente, CPF 000.000.000-00.\n\nObjeto: criação de site. Pagamento: R$ 1.500,00 em 3 parcelas.\n\nAssinaturas ao final.";

const pngDataUrl = () => {
  const bytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(160, 1),
  ]);
  return `data:image/png;base64,${bytes.toString("base64")}`;
};

function fakePrisma() {
  const store: any = {
    documents: [
      {
        id: "doc-1", tenantId: "tenant-1", name: "Contrato de serviços", kind: "CONTRACT",
        contactName: "Maria Cliente", content: CONTENT, createdAt: new Date(),
        values: { nome_cliente: "Maria Cliente", email: "maria@example.com", empresa_nome: "Véxora Agência LTDA" },
      },
      {
        id: "doc-2", tenantId: "tenant-1", name: "Contrato dois", kind: "CONTRACT",
        contactName: "João Cliente", content: CONTENT, createdAt: new Date(), values: {},
      },
      {
        id: "doc-3", tenantId: "tenant-2", name: "Contrato de outra empresa", kind: "CONTRACT",
        contactName: "Outra Pessoa", content: CONTENT, createdAt: new Date(), values: {},
      },
    ],
    requests: [] as any[],
    signers: [] as any[],
    audits: [] as any[],
    seq: 0,
  };
  const withSigners = (request: any) =>
    request && ({ ...request, signers: store.signers.filter((s: any) => s.requestId === request.id) });
  const matchRequest = (request: any, where: any) => {
    if (where.tenantId && request.tenantId !== where.tenantId) return false;
    if (where.generatedDocumentId && request.generatedDocumentId !== where.generatedDocumentId) return false;
    if (where.status && request.status !== where.status) return false;
    if (where.id && request.id !== where.id) return false;
    return true;
  };
  const prisma: any = {
    store,
    tenant: {
      findUnique: async ({ where }: any) => ({
        name: where.id === "tenant-1" ? "Véxora Agência" : "Outra Empresa",
        integrations: { organization: { legalName: "Véxora Agência LTDA" } },
      }),
    },
    generatedDocument: {
      findFirst: async ({ where }: any) =>
        store.documents.find((d: any) => d.id === where.id && d.tenantId === where.tenantId) ?? null,
    },
    documentSignatureRequest: {
      findFirst: async ({ where }: any) =>
        withSigners([...store.requests].reverse().find((r: any) => matchRequest(r, where))) ?? null,
      findMany: async ({ where }: any) =>
        [...store.requests].reverse()
          .filter((r: any) => matchRequest(r, where))
          .map(withSigners),
      findUnique: async ({ where }: any) =>
        withSigners(store.requests.find((r: any) => r.id === where.id)) ?? null,
      create: async ({ data }: any) => {
        const { signers, ...rest } = data;
        const request = {
          id: `req-${++store.seq}`, finalPdf: null, finalHash: null,
          completedAt: null, cancelledAt: null, createdAt: new Date(), ...rest,
        };
        store.requests.push(request);
        for (const signer of signers.create) {
          store.signers.push({
            id: `signer-${++store.seq}`, requestId: request.id, status: "PENDING",
            method: null, typedName: null, signatureImage: null, consentAt: null,
            signedAt: null, ip: null, userAgent: null, audit: {}, ...signer,
          });
        }
        return withSigners(request);
      },
      update: async ({ where, data }: any) => {
        const request = store.requests.find((r: any) => r.id === where.id);
        Object.assign(request, data);
        return withSigners(request);
      },
    },
    documentSignatureSigner: {
      findUnique: async ({ where }: any) => {
        const signer = where.tokenHash
          ? store.signers.find((s: any) => s.tokenHash === where.tokenHash)
          : store.signers.find((s: any) => s.id === where.id);
        if (!signer) return null;
        const request = store.requests.find((r: any) => r.id === signer.requestId);
        return { ...signer, request: withSigners(request) };
      },
      findMany: async ({ where }: any) =>
        store.signers.filter((s: any) =>
          s.requestId === where.requestId && (!where.tenantId || s.tenantId === where.tenantId)),
      update: async ({ where, data }: any) => {
        const signer = store.signers.find((s: any) => s.id === where.id);
        Object.assign(signer, data);
        return signer;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const signer of store.signers) {
          if (signer.requestId === where.requestId && signer.tenantId === where.tenantId && signer.role === where.role) {
            Object.assign(signer, data);
            count += 1;
          }
        }
        return { count };
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        store.audits.push(data);
        return data;
      },
    },
    $executeRaw: async () => 1,
    $transaction: async (callback: any) => callback(prisma),
  };
  return prisma;
}

const req = (tenantId = "tenant-1", role = "OWNER"): any => ({
  user: { tenantId, role, sub: "user-1" },
  ip: "203.0.113.10",
  socket: { remoteAddress: "203.0.113.10" },
});

function controller() {
  const prisma = fakePrisma();
  const events: any = { published: [] as any[], publish: (...args: any[]) => events.published.push(args) };
  return { prisma, events, api: new DocumentSignatureController(prisma, events) };
}

const tokenOf = (path: string) => path.replace("/assinar-documento/", "");

describe("assinatura genérica: funções puras", () => {
  it("estado distingue aguardando, concluído, cancelado e expirado", () => {
    expect(signatureState({ status: "WAITING_CONTRACTOR" })).toBe("WAITING_CONTRACTOR");
    expect(signatureState({ status: "WAITING_CONTRACTED" })).toBe("WAITING_CONTRACTED");
    expect(signatureState({ status: "COMPLETED", expiresAt: new Date(0) })).toBe("COMPLETED");
    expect(signatureState({ status: "WAITING_CONTRACTOR", cancelledAt: new Date() })).toBe("CANCELLED");
    expect(signatureState({ status: "WAITING_CONTRACTOR", expiresAt: new Date(0) })).toBe("EXPIRED");
  });

  it("nomes padrão vêm do documento e da empresa, sem inventar", () => {
    const defaults = defaultSignerNames(
      { contactName: "Maria Cliente", values: { email: "maria@example.com", empresa_nome: "Véxora Agência LTDA" } },
      "Véxora Agência",
    );
    expect(defaults).toEqual({
      contractorName: "Maria Cliente",
      contractorEmail: "maria@example.com",
      contractedName: "Véxora Agência LTDA",
      contractedEmail: null,
    });
    const { errors } = cleanSignerNames({ contractorEmail: "invalido" }, defaults);
    expect(errors).toContain("e-mail do contratante");
  });

  it("consentimento e método são obrigatórios para assinar", () => {
    expect(cleanSignInput({ method: "TYPED", typedName: "Maria Cliente" }).error)
      .toMatch(/consentimento/);
    expect(cleanSignInput({ consent: true, method: "CLIQUE" }).error).toMatch(/Escolha/);
    expect(cleanSignInput({ consent: true, method: "TYPED", typedName: "Maria" }).error)
      .toMatch(/nome completo/);
    expect(cleanSignInput({ consent: true, method: "DRAWN" }).value?.method).toBe("DRAWN");
  });
});

describe("assinatura genérica: fluxo completo", () => {
  it("prepara sobre o documento, assina nas duas partes e congela o PDF final", async () => {
    const { prisma, api } = controller();

    // Isolamento: documento de outra empresa não existe para esta equipe.
    await expect(api.prepare(req(), "doc-3", {})).rejects.toThrow(/não encontrado/);
    await expect(api.detail(req("tenant-2"), "doc-1")).rejects.toThrow(/não encontrado/);
    // Somente administradores preparam.
    await expect(api.prepare(req("tenant-1", "ATTENDANT"), "doc-1", {}))
      .rejects.toThrow(/administradores/);

    const prepared: any = await api.prepare(req(), "doc-1", {
      fields: [
        { role: "CONTRACTOR", page: 1, x: 0.08, y: 0.8, width: 0.38, height: 0.07 },
        { role: "CONTRACTED", page: 1, x: 0.54, y: 0.8, width: 0.38, height: 0.07 },
      ],
    });
    expect(prepared.signature.status).toBe("WAITING_CONTRACTOR");
    expect(prepared.signature.signers.map((s: any) => s.name))
      .toEqual(expect.arrayContaining(["Maria Cliente", "Véxora Agência LTDA"]));
    const contractorToken = tokenOf(prepared.contractorPath);
    const contractedToken = tokenOf(prepared.contractedPath);
    expect(contractorToken).not.toBe(contractedToken);
    // Só o hash do token é persistido.
    for (const signer of prisma.store.signers) {
      expect(signer.tokenHash).not.toContain(contractorToken);
      expect(signer.tokenHash).not.toContain(contractedToken);
    }
    expect(prisma.store.signers.find((s: any) => s.role === "CONTRACTOR").tokenHash)
      .toBe(hashSignerToken(contractorToken));

    // Re-preparar sem assinatura atualiza sem duplicar e mantém os links.
    const reprepared: any = await api.prepare(req(), "doc-1", {
      fields: [{ role: "CONTRACTOR", page: 2, x: 0.1, y: 0.7, width: 0.4, height: 0.08 }],
    });
    expect(reprepared.contractorPath).toBeNull();
    expect(prisma.store.requests).toHaveLength(1);
    expect(reprepared.signature.fields[0].page).toBe(2);

    // Página pública mostra contrato completo, campo e estado das partes.
    const publicView: any = await api.publicSignature(contractorToken);
    expect(publicView.body).toContain("Objeto: criação de site");
    expect(publicView.signer.role).toBe("CONTRACTOR");
    expect(publicView.signers).toHaveLength(2);
    expect(publicView.status).toBe("WAITING_CONTRACTOR");

    // Sem consentimento não assina.
    await expect(api.sign(contractorToken, {
      method: "TYPED", typedName: "Maria Cliente", imageDataUrl: pngDataUrl(),
    }, req(), "jest")).rejects.toThrow(/consentimento/);

    const first: any = await api.sign(contractorToken, {
      consent: true, method: "TYPED", typedName: "Maria Cliente", imageDataUrl: pngDataUrl(),
    }, req(), "jest");
    expect(first.status).toBe("WAITING_CONTRACTED");

    // Repetir é idempotente e não muda posições depois de assinar.
    const repeat: any = await api.sign(contractorToken, {
      consent: true, method: "TYPED", typedName: "Maria Cliente", imageDataUrl: pngDataUrl(),
    }, req(), "jest");
    expect(repeat.alreadySigned).toBe(true);
    await expect(api.prepare(req(), "doc-1", {})).rejects.toThrow(/não podem mais mudar/);

    const second: any = await api.sign(contractedToken, {
      consent: true, method: "DRAWN", imageDataUrl: pngDataUrl(),
    }, req(), "jest");
    expect(second.status).toBe("COMPLETED");

    const request = prisma.store.requests[0];
    expect(Buffer.from(request.finalPdf).subarray(0, 4).toString()).toBe("%PDF");
    expect(request.finalHash).toBe(
      createHash("sha256").update(Buffer.from(request.finalPdf)).digest("hex"),
    );
    expect(request.documentHash).toBe(
      createHash("sha256").update(CONTENT, "utf8").digest("hex"),
    );
    expect(prisma.store.audits.map((a: any) => a.action)).toEqual(
      expect.arrayContaining([
        "document_signature.prepared",
        "document_signature.signed",
        "document_signature.completed",
      ]),
    );

    // Assinar de novo depois de concluído não regenera o PDF.
    const hashBefore = request.finalHash;
    const again: any = await api.sign(contractedToken, {
      consent: true, method: "DRAWN", imageDataUrl: pngDataUrl(),
    }, req(), "jest");
    expect(again.alreadySigned).toBe(true);
    expect(prisma.store.requests[0].finalHash).toBe(hashBefore);

    // Download do PDF final pela equipe e estado na lista.
    const headers: Record<string, string> = {};
    let sent: Buffer | null = null;
    const res: any = {
      setHeader: (key: string, value: string) => { headers[key] = value; },
      send: (body: Buffer) => { sent = body; },
    };
    await api.finalPdf(req(), "doc-1", res);
    expect(headers["content-type"]).toBe("application/pdf");
    expect(sent!.subarray(0, 4).toString()).toBe("%PDF");
    await expect(api.finalPdf(req("tenant-2"), "doc-1", res)).rejects.toThrow(/não encontrado/);

    const summary: any = await api.summary(req());
    expect(summary.signatures["doc-1"].status).toBe("COMPLETED");
    const otherSummary: any = await api.summary(req("tenant-2"));
    expect(otherSummary.signatures["doc-1"]).toBeUndefined();
  });

  it("token inválido, cancelamento, expiração e rotação têm erro claro", async () => {
    const { prisma, api } = controller();
    await expect(api.publicSignature("token-invalido")).rejects.toThrow(/inválido/);
    await expect(api.publicSignature("a".repeat(64))).rejects.toThrow(/inválido/);

    const prepared: any = await api.prepare(req(), "doc-2", {});
    const oldToken = tokenOf(prepared.contractorPath);
    const rotated: any = await api.rotateLink(req(), "doc-2", "CONTRACTOR");
    const newToken = tokenOf(rotated.path);
    await expect(api.publicSignature(oldToken)).rejects.toThrow(/inválido/);
    expect((await api.publicSignature(newToken) as any).status).toBe("WAITING_CONTRACTOR");

    await api.cancel(req(), "doc-2");
    const cancelled: any = await api.publicSignature(newToken);
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.message).toMatch(/cancelada/);
    await expect(api.sign(newToken, {
      consent: true, method: "DRAWN", imageDataUrl: pngDataUrl(),
    }, req(), "jest")).rejects.toThrow(/cancelada/);
    // Cancelar de novo é idempotente.
    expect((await api.cancel(req(), "doc-2") as any).status).toBe("CANCELLED");

    // Nova preparação depois do cancelamento cria solicitação nova.
    const again: any = await api.prepare(req(), "doc-2", {});
    expect(prisma.store.requests).toHaveLength(2);
    const expiringToken = tokenOf(again.contractorPath);
    prisma.store.requests[1].expiresAt = new Date(Date.now() - 1000);
    const expired: any = await api.publicSignature(expiringToken);
    expect(expired.status).toBe("EXPIRED");
    expect(expired.message).toMatch(/expirou/);
    await expect(api.sign(expiringToken, {
      consent: true, method: "DRAWN", imageDataUrl: pngDataUrl(),
    }, req(), "jest")).rejects.toThrow(/expirou/);
  });

  it("contratado pode assinar primeiro e o estado mostra quem falta", async () => {
    const { api } = controller();
    const prepared: any = await api.prepare(req(), "doc-2", {});
    const contractedFirst: any = await api.sign(tokenOf(prepared.contractedPath), {
      consent: true, method: "DRAWN", imageDataUrl: pngDataUrl(),
    }, req(), "jest");
    expect(contractedFirst.status).toBe("WAITING_CONTRACTOR");
    const view: any = await api.publicSignature(tokenOf(prepared.contractorPath));
    expect(view.nextStep).toMatch(/Falta o contratante/);
  });
});
