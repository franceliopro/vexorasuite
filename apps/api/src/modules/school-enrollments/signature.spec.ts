import { BadRequestException, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { WahaService } from "../../operations/waha.service";
import { SchoolEnrollmentsService } from "./school-enrollments.service";
import {
  buildSignedPdf,
  hashSignerToken,
  newSignerToken,
  normalizeSignatureFields,
  parseSignatureImage,
  signatureStatus,
} from "./signature";

const pngDataUrl = () => {
  const bytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(160, 1),
  ]);
  return `data:image/png;base64,${bytes.toString("base64")}`;
};

describe("assinatura própria: campos e estados", () => {
  it("normaliza coordenadas dos dois signatários dentro da página", () => {
    const fields = normalizeSignatureFields([
      { role: "CONTRACTOR", page: 0, x: -1, y: 2, width: 2, height: 0 },
      { role: "CONTRACTED", page: 999, x: 0.95, y: 0.95, width: 0.38, height: 0.07 },
    ]);
    expect(fields).toHaveLength(2);
    for (const field of fields) {
      expect(field.x).toBeGreaterThanOrEqual(0);
      expect(field.y).toBeGreaterThanOrEqual(0);
      expect(field.x + field.width).toBeLessThanOrEqual(1);
      expect(field.y + field.height).toBeLessThanOrEqual(1);
      expect(field.page).toBeGreaterThanOrEqual(1);
      expect(field.page).toBeLessThanOrEqual(200);
    }
    expect(normalizeSignatureFields(undefined).map((field) => field.role))
      .toEqual(["CONTRACTOR", "CONTRACTED"]);
  });

  it("estado aguarda contratante, depois contratado, depois conclui", () => {
    expect(signatureStatus([
      { role: "CONTRACTOR", status: "PENDING" },
      { role: "CONTRACTED", status: "PENDING" },
    ])).toBe("WAITING_CONTRACTOR");
    expect(signatureStatus([
      { role: "CONTRACTOR", status: "SIGNED" },
      { role: "CONTRACTED", status: "PENDING" },
    ])).toBe("WAITING_CONTRACTED");
    expect(signatureStatus([
      { role: "CONTRACTOR", status: "SIGNED" },
      { role: "CONTRACTED", status: "SIGNED" },
    ])).toBe("COMPLETED");
  });

  it("token do signatário é aleatório e só o hash é persistível", () => {
    const first = newSignerToken();
    const second = newSignerToken();
    expect(first.token).toMatch(/^[a-f0-9]{64}$/);
    expect(first.token).not.toBe(second.token);
    expect(first.tokenHash).toBe(hashSignerToken(first.token));
    expect(first.tokenHash).not.toContain(first.token);
  });

  it("aceita somente PNG do canvas dentro do tamanho", () => {
    expect(parseSignatureImage(pngDataUrl()).length).toBeGreaterThan(100);
    expect(() => parseSignatureImage("data:image/jpeg;base64,AAAA")).toThrow(BadRequestException);
    expect(() => parseSignatureImage(undefined)).toThrow(BadRequestException);
  });

  it("PDF final aplica assinaturas e página de auditoria", async () => {
    const image = parseSignatureImage(pngDataUrl());
    const pdf = await buildSignedPdf({
      title: "Contrato de matrícula",
      content: "Cláusula primeira.\n\nCláusula segunda.",
      fields: normalizeSignatureFields(undefined),
      signatures: [
        { role: "CONTRACTOR", name: "Maria Contratante", method: "TYPED", signedAt: new Date(), image, ip: "127.0.0.1", userAgent: "jest" },
        { role: "CONTRACTED", name: "Escola Contratada", method: "DRAWN", signedAt: new Date(), image },
      ],
      documentHash: "a".repeat(64),
    });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(1000);
  });
});

describe("assinatura própria: token, tenant e consentimento", () => {
  function setup() {
    const { token, tokenHash } = newSignerToken();
    const signer = {
      id: "signer-1", tenantId: "tenant-1", role: "CONTRACTOR", name: "Maria Contratante",
      status: "PENDING", signedAt: null, tokenHash,
      request: {
        id: "request-1", tenantId: "tenant-1", submissionId: "submission-1",
        status: "WAITING_CONTRACTOR", title: "Contrato", body: "Texto do contrato",
        fields: normalizeSignatureFields(undefined), documentHash: "b".repeat(64),
        expiresAt: new Date(Date.now() + 86_400_000),
        signers: [
          { role: "CONTRACTOR", name: "Maria Contratante", status: "PENDING", signedAt: null, method: null },
          { role: "CONTRACTED", name: "Escola", status: "PENDING", signedAt: null, method: null },
        ],
        submission: { id: "submission-1", tenantId: "tenant-1", link: {} },
      },
    };
    const prisma = {
      schoolSignatureSigner: {
        findUnique: jest.fn(({ where }: any) => Promise.resolve(where.tokenHash === tokenHash ? signer : null)),
        update: jest.fn(),
        findMany: jest.fn(),
      },
      schoolSignatureRequest: { update: jest.fn() },
      tenant: { findUnique: jest.fn().mockResolvedValue({ name: "Escola Fermata" }) },
    } as unknown as PrismaService;
    const service = new SchoolEnrollmentsService(prisma, {} as unknown as WahaService);
    return { service, prisma: prisma as any, token };
  }

  it("link inválido não expõe contrato algum", async () => {
    const { service } = setup();
    await expect(service.publicSignature("token-invalido")).rejects.toThrow(NotFoundException);
    await expect(service.publicSignature("f".repeat(64))).rejects.toThrow(NotFoundException);
  });

  it("visão pública traz só o contrato do token, sem tenantId", async () => {
    const { service, token } = setup();
    const view = await service.publicSignature(token);
    expect(view.tenantName).toBe("Escola Fermata");
    expect(view.signer.role).toBe("CONTRACTOR");
    expect(JSON.stringify(view)).not.toContain("tenant-1");
  });

  it("sem consentimento explícito nada é assinado", async () => {
    const { service, prisma, token } = setup();
    await expect(service.signSignature(token, {
      method: "TYPED", typedName: "Maria Contratante", imageDataUrl: pngDataUrl(), consent: false,
    }, "127.0.0.1", "jest")).rejects.toThrow(BadRequestException);
    expect(prisma.schoolSignatureSigner.update).not.toHaveBeenCalled();
  });
});
