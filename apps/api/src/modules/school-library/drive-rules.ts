import { createHash } from "node:crypto";

/**
 * Regras puras do Drive por aluno (testáveis sem rede):
 * pasta identificada por appProperties { vexoraStudentId, vexoraTenantId } —
 * criar/adotar é idempotente mesmo se o registro local se perder — e arquivo
 * deduplicado por hash SHA-256 do conteúdo (appProperties.vexoraContentHash).
 */

export const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
export const MAX_DRIVE_PDF_BYTES = 20 * 1024 * 1024;

export const STUDENT_DOCUMENT_KINDS = ["ENROLLMENT_FORM", "CONTRACT"] as const;
export type StudentDocumentKind = (typeof STUDENT_DOCUMENT_KINDS)[number];

export const sha256Hex = (bytes: Buffer | Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Escapa valor para a linguagem de consulta do Drive (q=...). */
export const driveQueryEscape = (value: string) => value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

export function studentFolderQuery(tenantId: string, studentId: string, rootFolderId: string): string {
  return [
    `mimeType = '${DRIVE_FOLDER_MIME}'`,
    "trashed = false",
    `'${driveQueryEscape(rootFolderId)}' in parents`,
    `appProperties has { key='vexoraStudentId' and value='${driveQueryEscape(studentId)}' }`,
    `appProperties has { key='vexoraTenantId' and value='${driveQueryEscape(tenantId)}' }`,
  ].join(" and ");
}

export function studentFileQuery(folderId: string, contentHash: string): string {
  return [
    "trashed = false",
    `'${driveQueryEscape(folderId)}' in parents`,
    `appProperties has { key='vexoraContentHash' and value='${driveQueryEscape(contentHash)}' }`,
  ].join(" and ");
}

export function studentFolderName(studentName: string, studentId: string): string {
  const clean = studentName.replace(/[\r\n\0/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Aluno";
  return `${clean} (${studentId.slice(0, 8)})`;
}

export function studentDocumentFileName(kind: string, studentName: string): string {
  const label = kind === "CONTRACT" ? "Contrato" : kind === "ENROLLMENT_FORM" ? "Ficha de matrícula" : "Documento";
  const clean = studentName.replace(/[\r\n\0/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "Aluno";
  return `${label} - ${clean}.pdf`;
}

export interface DriveFileLike {
  id: string;
  name?: string;
  mimeType?: string;
  webViewLink?: string;
  appProperties?: Record<string, string>;
  trashed?: boolean;
}

/**
 * Decisão de dedupe: já existe arquivo com o mesmo hash (local ou no Drive)
 * => não sobe de novo; devolve o existente. Hash diferente => sobe (nova
 * versão do documento convive; nada é apagado no Drive do cliente).
 */
export function dedupeDecision(
  contentHash: string,
  local: { contentHash: string; driveFileId: string; driveFileUrl: string | null; status: string } | null,
  remote: DriveFileLike[],
): { action: "skip-local" | "adopt-remote" | "upload"; driveFileId?: string; driveFileUrl?: string | null } {
  if (local && local.contentHash === contentHash && local.status === "SYNCED" && local.driveFileId) {
    return { action: "skip-local", driveFileId: local.driveFileId, driveFileUrl: local.driveFileUrl };
  }
  const found = remote.find(
    (file) => !file.trashed && file.mimeType !== DRIVE_FOLDER_MIME && file.appProperties?.vexoraContentHash === contentHash,
  );
  if (found) return { action: "adopt-remote", driveFileId: found.id, driveFileUrl: found.webViewLink ?? null };
  return { action: "upload" };
}

/** Pasta existente adotável: mesma appProperty de aluno+tenant, não excluída. */
export function adoptableFolder(remote: DriveFileLike[], tenantId: string, studentId: string): DriveFileLike | null {
  return (
    remote.find(
      (file) =>
        !file.trashed &&
        file.mimeType === DRIVE_FOLDER_MIME &&
        file.appProperties?.vexoraStudentId === studentId &&
        file.appProperties?.vexoraTenantId === tenantId,
    ) ?? null
  );
}

export function assertDriveId(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^[\w-]{10,180}$/.test(value)) {
    throw new Error(`${label} inválido. Confira o identificador no Google Drive.`);
  }
  return value;
}
