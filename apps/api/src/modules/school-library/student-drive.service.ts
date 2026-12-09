import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { GoogleAccessService } from "../../operations/google-access.service";
import { PrismaService } from "../../prisma/prisma.service";
import { SchoolEnrollmentsService } from "../school-enrollments/school-enrollments.service";
import {
  adoptableFolder,
  assertDriveId,
  dedupeDecision,
  DRIVE_FOLDER_MIME,
  MAX_DRIVE_PDF_BYTES,
  sha256Hex,
  studentDocumentFileName,
  studentFileQuery,
  studentFolderName,
  studentFolderQuery,
  type DriveFileLike,
} from "./drive-rules";
import { isManagerRole } from "./library-rules";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRIVE_API = "https://www.googleapis.com/drive/v3/";
const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FILE_FIELDS = "id,name,mimeType,webViewLink,appProperties,trashed,parents";

/**
 * Google Drive: pasta por aluno com ficha de matrícula e contrato em PDF.
 * Usa a conta Google já conectada ao tenant (GoogleConnection + escopo drive
 * via GoogleAccessService) — nenhuma credencial nova é inventada. Sem conta
 * conectada/configurada, responde o bloqueio exato em vez de fingir sync.
 */
@Injectable()
export class StudentDriveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly google: GoogleAccessService,
    private readonly enrollments: SchoolEnrollmentsService,
  ) {}

  private assertManager(req: AuthenticatedRequest) {
    if (!isManagerRole(req.user.role)) {
      throw new ForbiddenException("Somente responsáveis pela escola gerenciam o Drive dos alunos.");
    }
  }
  private assertAdmin(req: AuthenticatedRequest) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) {
      throw new ForbiddenException("Configurar o Drive da escola é restrito a OWNER/ADMIN.");
    }
  }

  private async audit(req: AuthenticatedRequest, action: string, entityId: string, details: Record<string, unknown>) {
    await this.prisma.auditLog.create({
      data: { tenantId: req.user.tenantId, userId: req.user.sub, action, entityType: "school_student_drive", entityId, details: details as never },
    });
  }

  private async request(token: string, path: string, init: RequestInit = {}): Promise<Response> {
    const response = await fetch(DRIVE_API + path, {
      ...init,
      headers: { authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) {
      if ([401, 403, 404].includes(response.status)) {
        throw new ForbiddenException("O Google não autorizou esta operação. Confira a conta conectada, o escopo Drive e as permissões da pasta.");
      }
      throw new BadGatewayException("O Google Drive não confirmou a operação.");
    }
    return response;
  }

  private async getFile(token: string, id: string): Promise<DriveFileLike> {
    const query = new URLSearchParams({ fields: FILE_FIELDS, supportsAllDrives: "true" });
    return (await this.request(token, `files/${encodeURIComponent(id)}?${query}`)).json() as Promise<DriveFileLike>;
  }

  private async search(token: string, q: string): Promise<DriveFileLike[]> {
    const query = new URLSearchParams({
      q,
      fields: `files(${FILE_FIELDS})`,
      pageSize: "20",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    const data = (await (await this.request(token, `files?${query}`)).json()) as { files?: DriveFileLike[] };
    return data.files ?? [];
  }

  /** Estado da integração + contas Google do tenant elegíveis (escopo drive). */
  async config(req: AuthenticatedRequest) {
    this.assertManager(req);
    const [integration, connections] = await Promise.all([
      this.prisma.schoolDriveIntegration.findUnique({ where: { tenantId: req.user.tenantId } }),
      this.prisma.googleConnection.findMany({
        where: { tenantId: req.user.tenantId, NOT: { disabledServices: { has: "drive" } } },
        select: { id: true, email: true, scopes: true },
        take: 20,
      }),
    ]);
    const accounts = connections
      .filter((c) => c.scopes.split(" ").some((s) => s.includes("/auth/drive")))
      .map((c) => ({ id: c.id, email: c.email }));
    return {
      configured: Boolean(integration?.enabled),
      integration: integration
        ? {
            googleConnectionId: integration.googleConnectionId,
            rootFolderId: integration.rootFolderId,
            rootFolderName: integration.rootFolderName,
            enabled: integration.enabled,
            updatedAt: integration.updatedAt,
          }
        : null,
      accounts,
      blocker: integration?.enabled
        ? null
        : accounts.length
          ? "Escolha a conta Google e a pasta raiz para ativar a pasta por aluno."
          : "Nenhuma conta Google com acesso ao Drive conectada nesta empresa. Conecte em Configurações/Conexões (Google, serviço Drive) e depois configure a pasta raiz.",
    };
  }

  /** Configura conta + pasta raiz validando no Drive real (pasta existe e é pasta). */
  async configure(req: AuthenticatedRequest, body: Record<string, unknown>) {
    this.assertAdmin(req);
    const googleConnectionId = typeof body?.googleConnectionId === "string" ? body.googleConnectionId : "";
    if (!UUID.test(googleConnectionId)) throw new BadRequestException("Selecione a conta Google conectada.");
    let rootFolderId: string;
    try {
      rootFolderId = assertDriveId(body?.rootFolderId, "Pasta raiz");
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Pasta raiz inválida.");
    }
    const connection = await this.prisma.googleConnection.findFirst({
      where: { id: googleConnectionId, tenantId: req.user.tenantId },
      select: { id: true, email: true, scopes: true, disabledServices: true },
    });
    this.google.assertScope(connection, "drive");
    const token = await this.google.token(req.user.tenantId, googleConnectionId, "drive");
    const root = await this.getFile(token, rootFolderId);
    if (root.mimeType !== DRIVE_FOLDER_MIME || root.trashed) {
      throw new BadRequestException("A pasta raiz informada não é uma pasta válida no Drive dessa conta.");
    }
    const integration = await this.prisma.schoolDriveIntegration.upsert({
      where: { tenantId: req.user.tenantId },
      create: {
        tenantId: req.user.tenantId,
        googleConnectionId,
        rootFolderId,
        rootFolderName: root.name ?? null,
        enabled: true,
        configuredById: req.user.sub,
      },
      update: { googleConnectionId, rootFolderId, rootFolderName: root.name ?? null, enabled: true, configuredById: req.user.sub },
    });
    await this.audit(req, "school_drive.configured", req.user.tenantId, { rootFolderId, account: connection?.email });
    return { configured: true, rootFolderId: integration.rootFolderId, rootFolderName: integration.rootFolderName };
  }

  private async requireIntegration(tenantId: string) {
    const integration = await this.prisma.schoolDriveIntegration.findUnique({ where: { tenantId } });
    if (!integration?.enabled) {
      throw new ServiceUnavailableException(
        "Drive da escola não configurado: conecte uma conta Google com escopo Drive nesta empresa e configure a pasta raiz (PUT school-library/drive/config). Nenhum arquivo foi enviado.",
      );
    }
    return integration;
  }

  private async student(tenantId: string, studentId: string) {
    if (!UUID.test(studentId)) throw new NotFoundException("Aluno não encontrado.");
    const student = await this.prisma.schoolPerson.findFirst({
      where: { id: studentId, tenantId, kind: "STUDENT" },
      select: { id: true, name: true, email: true, metadata: true },
    });
    if (!student) throw new NotFoundException("Aluno não encontrado nesta empresa.");
    return student;
  }

  /** Pasta registrada do aluno + arquivos sincronizados (responsável ou o próprio aluno). */
  async studentStatus(req: AuthenticatedRequest, studentId: string) {
    const student = await this.student(req.user.tenantId, studentId);
    if (!isManagerRole(req.user.role)) {
      const user = await this.prisma.user.findUnique({ where: { id: req.user.sub }, select: { email: true } });
      if (!user?.email || !student.email || user.email.toLowerCase() !== student.email.toLowerCase()) {
        throw new ForbiddenException("Pasta de outro aluno não é acessível.");
      }
    }
    const [folder, files] = await Promise.all([
      this.prisma.schoolStudentDriveFolder.findUnique({
        where: { tenantId_studentId: { tenantId: req.user.tenantId, studentId } },
      }),
      this.prisma.schoolStudentDriveFile.findMany({
        where: { tenantId: req.user.tenantId, studentId },
        orderBy: { updatedAt: "desc" },
        take: 100,
      }),
    ]);
    return {
      student: { id: student.id, name: student.name },
      folder: folder ? { folderId: folder.folderId, folderUrl: folder.folderUrl, lastSyncedAt: folder.lastSyncedAt } : null,
      files: files.map((f) => ({
        id: f.id, kind: f.kind, name: f.name, status: f.status, error: f.error,
        driveFileId: f.driveFileId, driveFileUrl: f.driveFileUrl, contentHash: f.contentHash, syncedAt: f.syncedAt,
      })),
    };
  }

  /** Cria ou adota a pasta do aluno (appProperties) e registra o link no aluno. */
  private async ensureFolder(
    req: AuthenticatedRequest,
    token: string,
    integration: { googleConnectionId: string; rootFolderId: string },
    student: { id: string; name: string; metadata: unknown },
  ) {
    const tenantId = req.user.tenantId;
    const local = await this.prisma.schoolStudentDriveFolder.findUnique({
      where: { tenantId_studentId: { tenantId, studentId: student.id } },
    });
    let folder: DriveFileLike | null = null;
    if (local && local.googleConnectionId === integration.googleConnectionId && local.rootFolderId === integration.rootFolderId) {
      const existing = await this.getFile(token, local.folderId).catch(() => null);
      if (existing && existing.mimeType === DRIVE_FOLDER_MIME && !existing.trashed) folder = existing;
    }
    if (!folder) {
      const found = await this.search(token, studentFolderQuery(tenantId, student.id, integration.rootFolderId));
      folder = adoptableFolder(found, tenantId, student.id);
    }
    if (!folder) {
      const query = new URLSearchParams({ fields: FILE_FIELDS, supportsAllDrives: "true" });
      folder = (await (
        await this.request(token, `files?${query}`, {
          method: "POST",
          body: JSON.stringify({
            name: studentFolderName(student.name, student.id),
            mimeType: DRIVE_FOLDER_MIME,
            parents: [integration.rootFolderId],
            appProperties: { vexoraStudentId: student.id, vexoraTenantId: tenantId },
          }),
        })
      ).json()) as DriveFileLike;
    }
    const folderUrl = folder.webViewLink ?? `https://drive.google.com/drive/folders/${folder.id}`;
    const record = await this.prisma.schoolStudentDriveFolder.upsert({
      where: { tenantId_studentId: { tenantId, studentId: student.id } },
      create: {
        tenantId, studentId: student.id, googleConnectionId: integration.googleConnectionId,
        rootFolderId: integration.rootFolderId, folderId: folder.id, folderUrl, lastSyncedAt: new Date(),
      },
      update: {
        googleConnectionId: integration.googleConnectionId, rootFolderId: integration.rootFolderId,
        folderId: folder.id, folderUrl, lastSyncedAt: new Date(),
      },
    });
    // Link também no cadastro do aluno (metadata), preservando as demais chaves.
    const metadata = student.metadata && typeof student.metadata === "object" && !Array.isArray(student.metadata)
      ? { ...(student.metadata as Record<string, unknown>) }
      : {};
    metadata.drive = { folderId: folder.id, folderUrl, updatedAt: new Date().toISOString() };
    await this.prisma.schoolPerson.update({ where: { id: student.id }, data: { metadata: metadata as never } });
    return record;
  }

  private async uploadPdf(token: string, folderId: string, name: string, bytes: Buffer, appProperties: Record<string, string>) {
    const boundary = `vexora-${sha256Hex(bytes).slice(0, 24)}`;
    const metadata = JSON.stringify({ name, parents: [folderId], appProperties });
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\ncontent-type: application/pdf\r\n\r\n`),
      bytes,
      Buffer.from(`\r\n--${boundary}--`),
    ]);
    const query = new URLSearchParams({ uploadType: "multipart", fields: FILE_FIELDS, supportsAllDrives: "true" });
    const response = await fetch(`${DRIVE_UPLOAD}?${query}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": `multipart/related; boundary=${boundary}` },
      body: new Uint8Array(body),
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new BadGatewayException("O Google Drive não confirmou o envio do PDF.");
    return (await response.json()) as DriveFileLike;
  }

  /**
   * Sincroniza ficha/contrato do aluno: documentos informados ou, sem lista,
   * os da submissão de matrícula com o mesmo e-mail do aluno. Dedupe por hash:
   * mesmo PDF não sobe de novo; falha por arquivo fica registrada.
   */
  async syncStudent(req: AuthenticatedRequest, studentId: string, body: Record<string, unknown>) {
    this.assertManager(req);
    const tenantId = req.user.tenantId;
    const student = await this.student(tenantId, studentId);
    const integration = await this.requireIntegration(tenantId);
    const token = await this.google.token(tenantId, integration.googleConnectionId, "drive");
    const folder = await this.ensureFolder(req, token, integration, student);

    const requestedIds = Array.isArray(body?.documentIds)
      ? body.documentIds.filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, 20)
      : [];
    let documents = requestedIds.length
      ? await this.prisma.schoolEnrollmentDocument.findMany({
          where: { tenantId, id: { in: requestedIds }, kind: { in: ["CONTRACT", "ENROLLMENT_FORM"] } },
          select: { id: true, kind: true, name: true },
          take: 20,
        })
      : [];
    if (!requestedIds.length && student.email) {
      const submissions = await this.prisma.schoolEnrollmentSubmission.findMany({
        where: { tenantId, studentEmail: { equals: student.email, mode: "insensitive" } },
        select: { id: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      });
      documents = submissions.length
        ? await this.prisma.schoolEnrollmentDocument.findMany({
            where: { tenantId, submissionId: { in: submissions.map((s) => s.id) }, kind: { in: ["CONTRACT", "ENROLLMENT_FORM"] } },
            select: { id: true, kind: true, name: true },
            orderBy: { generatedAt: "desc" },
            take: 20,
          })
        : [];
      // Um documento vigente por tipo (o mais recente).
      const seen = new Set<string>();
      documents = documents.filter((d) => (seen.has(d.kind) ? false : (seen.add(d.kind), true)));
    }

    const results: Array<Record<string, unknown>> = [];
    for (const document of documents) {
      try {
        const file = await this.enrollments.documentFile(document.id, tenantId, req.user.role);
        const bytes = Buffer.from(file.bytes);
        if (!bytes.length || bytes.length > MAX_DRIVE_PDF_BYTES) {
          throw new BadRequestException("PDF vazio ou acima de 20 MB; não enviado.");
        }
        const contentHash = sha256Hex(bytes);
        const name = studentDocumentFileName(document.kind, student.name);
        const local = await this.prisma.schoolStudentDriveFile.findUnique({
          where: { tenantId_studentId_kind_contentHash: { tenantId, studentId: student.id, kind: document.kind, contentHash } },
        });
        const remote = local?.status === "SYNCED" ? [] : await this.search(token, studentFileQuery(folder.folderId, contentHash));
        const decision = dedupeDecision(
          contentHash,
          local ? { contentHash: local.contentHash, driveFileId: local.driveFileId ?? "", driveFileUrl: local.driveFileUrl, status: local.status } : null,
          remote,
        );
        let driveFileId = decision.driveFileId ?? null;
        let driveFileUrl = decision.driveFileUrl ?? null;
        if (decision.action === "upload") {
          const uploaded = await this.uploadPdf(token, folder.folderId, name, bytes, {
            vexoraStudentId: student.id,
            vexoraTenantId: tenantId,
            vexoraContentHash: contentHash,
            vexoraDocumentKind: document.kind,
          });
          driveFileId = uploaded.id;
          driveFileUrl = uploaded.webViewLink ?? `https://drive.google.com/file/d/${uploaded.id}/view`;
        }
        const record = await this.prisma.schoolStudentDriveFile.upsert({
          where: { tenantId_studentId_kind_contentHash: { tenantId, studentId: student.id, kind: document.kind, contentHash } },
          create: {
            tenantId, studentId: student.id, kind: document.kind, sourceDocumentId: document.id,
            contentHash, name, sizeBytes: bytes.length, driveFileId, driveFileUrl,
            status: "SYNCED", error: null, syncedAt: new Date(),
          },
          update: { sourceDocumentId: document.id, name, sizeBytes: bytes.length, driveFileId, driveFileUrl, status: "SYNCED", error: null, syncedAt: new Date() },
        });
        results.push({ documentId: document.id, kind: document.kind, action: decision.action, status: record.status, driveFileId, driveFileUrl, contentHash });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Falha ao sincronizar.";
        results.push({ documentId: document.id, kind: document.kind, action: "failed", status: "FAILED", error: message });
      }
    }

    await this.prisma.schoolStudentDriveFolder.update({
      where: { id: folder.id },
      data: { lastSyncedAt: new Date() },
    });
    await this.audit(req, "school_drive.student_synced", student.id, {
      folderId: folder.folderId,
      documents: results.map((r) => ({ kind: r.kind, action: r.action, status: r.status })),
    });
    return {
      student: { id: student.id, name: student.name },
      folder: { folderId: folder.folderId, folderUrl: folder.folderUrl },
      documents: results,
      message: documents.length
        ? undefined
        : "Pasta do aluno pronta, mas nenhum documento de matrícula (ficha/contrato) foi encontrado para este aluno. Gere os documentos na matrícula ou informe documentIds.",
    };
  }
}
