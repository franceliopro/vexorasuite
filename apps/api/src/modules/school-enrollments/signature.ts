import { BadRequestException } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import PDFDocument from "pdfkit";
import type { CompanyPdfHeader } from "../../operations/document-helpers";

export const SIGNER_ROLES = ["CONTRACTOR", "CONTRACTED"] as const;
export type SignerRole = (typeof SIGNER_ROLES)[number];

export interface SignatureField {
  role: SignerRole;
  page: number; // 1-based; clamped to the last page when applying
  x: number; y: number; width: number; height: number; // normalized 0..1
}

export const DEFAULT_SIGNATURE_FIELDS: SignatureField[] = [
  { role: "CONTRACTOR", page: 1, x: 0.08, y: 0.84, width: 0.38, height: 0.07 },
  { role: "CONTRACTED", page: 1, x: 0.54, y: 0.84, width: 0.38, height: 0.07 },
];

const clamp01 = (value: unknown, fallback: number) => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
};

export function normalizeSignatureFields(input: unknown): SignatureField[] {
  const raw = Array.isArray(input) ? input : [];
  return SIGNER_ROLES.map((role) => {
    const found = raw.find((item: any) => item && typeof item === "object" && item.role === role) as any;
    const base = DEFAULT_SIGNATURE_FIELDS.find((field) => field.role === role)!;
    if (!found) return { ...base };
    const width = Math.min(0.9, Math.max(0.12, clamp01(found.width, base.width)));
    const height = Math.min(0.3, Math.max(0.03, clamp01(found.height, base.height)));
    const x = Math.min(1 - width, clamp01(found.x, base.x));
    const y = Math.min(1 - height, clamp01(found.y, base.y));
    const pageRaw = Math.trunc(Number(found.page));
    const page = Number.isFinite(pageRaw) ? Math.min(200, Math.max(1, pageRaw)) : base.page;
    return { role, page, x, y, width, height };
  });
}

export function signatureStatus(signers: Array<{ role: string; status: string }>): string {
  const contractor = signers.find((s) => s.role === "CONTRACTOR");
  const contracted = signers.find((s) => s.role === "CONTRACTED");
  if (contractor?.status === "SIGNED" && contracted?.status === "SIGNED") return "COMPLETED";
  if (contractor?.status !== "SIGNED") return "WAITING_CONTRACTOR";
  return "WAITING_CONTRACTED";
}

export function newSignerToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("hex");
  return { token, tokenHash: hashSignerToken(token) };
}

export function hashSignerToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export const SIGNER_TOKEN_RE = /^[a-f0-9]{64}$/;

export function parseSignatureImage(value: unknown): Buffer {
  if (typeof value !== "string") throw new BadRequestException("Assinatura não recebida.");
  const match = value.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new BadRequestException("Assinatura deve ser uma imagem PNG do canvas.");
  const bytes = Buffer.from(match[1]!, "base64");
  if (bytes.length < 100 || bytes.length > 600_000) {
    throw new BadRequestException("Imagem de assinatura fora do tamanho aceito.");
  }
  // PNG signature
  if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
    throw new BadRequestException("Imagem de assinatura inválida.");
  }
  return bytes;
}

export interface AppliedSignature {
  role: SignerRole;
  name: string;
  method: string;
  signedAt: Date;
  image: Buffer;
  ip?: string | null;
  userAgent?: string | null;
}

/**
 * Monta o PDF final do contrato: mesmo layout textual do buildPdf, com as
 * assinaturas aplicadas nas posições normalizadas e uma página de trilha de
 * auditoria. Assinatura eletrônica simples — sem certificado ICP-Brasil.
 */
export async function buildSignedPdf(input: {
  title: string;
  content: string;
  header?: CompanyPdfHeader | null;
  fields: SignatureField[];
  signatures: AppliedSignature[];
  documentHash: string;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 56, bottom: 56, left: 52, right: 52 },
      bufferPages: true,
      info: { Title: input.title },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    if (input.header?.title) {
      doc.fillColor("#204f9c").fontSize(13).text(input.header.title, { align: "left" });
      if (input.header.subtitle) doc.fontSize(8).fillColor("#5a6b86").text(input.header.subtitle);
      if (input.header.line) doc.fontSize(8).fillColor("#5a6b86").text(input.header.line);
      doc.moveDown(0.3);
      doc.strokeColor("#204f9c").lineWidth(1.1).moveTo(52, doc.y).lineTo(543, doc.y).stroke();
      doc.moveDown(0.6);
    } else {
      doc.fillColor("#2456a7").fontSize(10).text("VÉXORA SUITE", { align: "left" });
      doc.moveDown(0.4);
    }
    doc.fillColor("#16243a").fontSize(20).text(input.title, { lineGap: 4 });
    doc.moveDown(0.4);
    if (!input.header?.title) {
      doc.strokeColor("#204f9c").lineWidth(1.2).moveTo(52, doc.y).lineTo(543, doc.y).stroke();
      doc.moveDown(0.6);
    }
    doc.fillColor("#1f2a44").fontSize(11);
    for (const paragraph of input.content.split(/\n{2,}/)) {
      doc.text(paragraph.replace(/\n/g, " "), { lineGap: 3.5, paragraphGap: 4 });
    }

    const bufferedDoc = doc as typeof doc & {
      bufferedPageRange: () => { start: number; count: number };
      switchToPage: (page: number) => void;
      page: { width: number; height: number };
      image: (src: Buffer, x: number, y: number, options: { fit: [number, number]; align: string; valign: string }) => unknown;
    };
    const range = bufferedDoc.bufferedPageRange();
    const pageCount = range.count;
    for (const signature of input.signatures) {
      const field = input.fields.find((item) => item.role === signature.role)
        ?? DEFAULT_SIGNATURE_FIELDS.find((item) => item.role === signature.role)!;
      const pageIndex = Math.min(pageCount, Math.max(1, field.page)) - 1;
      bufferedDoc.switchToPage(range.start + pageIndex);
      const pageWidth = bufferedDoc.page.width;
      const pageHeight = bufferedDoc.page.height;
      const x = field.x * pageWidth;
      const y = field.y * pageHeight;
      const width = field.width * pageWidth;
      const height = field.height * pageHeight;
      try {
        bufferedDoc.image(signature.image, x, y, { fit: [width, height], align: "left", valign: "bottom" });
      } catch {
        doc.fillColor("#16243a").font("Times-Italic").fontSize(16)
          .text(signature.name, x, y + height - 20, { width, lineBreak: false });
      }
      doc.strokeColor("#5a6b86").lineWidth(0.7).moveTo(x, y + height + 2).lineTo(x + width, y + height + 2).stroke();
      doc.fillColor("#334155").font("Helvetica").fontSize(8)
        .text(`${signature.name} · ${signature.role === "CONTRACTOR" ? "Contratante" : "Contratado"} · ${signature.signedAt.toLocaleString("pt-BR")}`,
          x, y + height + 5, { width, lineBreak: false });
    }

    doc.addPage();
    doc.fillColor("#16243a").font("Helvetica-Bold").fontSize(16).text("Trilha de auditoria da assinatura");
    doc.moveDown(0.6);
    doc.font("Helvetica").fontSize(10).fillColor("#1f2a44");
    doc.text("Assinatura eletrônica simples registrada pela Véxora Suite, com consentimento explícito de cada signatário. Não é assinatura qualificada ICP-Brasil.");
    doc.moveDown(0.5);
    doc.text(`Hash SHA-256 do documento assinado (texto do contrato): ${input.documentHash}`);
    doc.moveDown(0.5);
    for (const signature of input.signatures) {
      doc.font("Helvetica-Bold").text(signature.role === "CONTRACTOR" ? "Contratante" : "Contratado");
      doc.font("Helvetica");
      doc.text(`Nome: ${signature.name}`);
      doc.text(`Método: ${signature.method === "TYPED" ? "nome completo em fonte cursiva" : "desenho com dedo/caneta/mouse"}`);
      doc.text(`Data/hora: ${signature.signedAt.toISOString()}`);
      if (signature.ip) doc.text(`IP: ${signature.ip}`);
      if (signature.userAgent) doc.text(`Dispositivo/navegador: ${signature.userAgent.slice(0, 240)}`);
      doc.moveDown(0.5);
    }
    doc.end();
  });
}