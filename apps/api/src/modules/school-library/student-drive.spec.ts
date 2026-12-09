import { dedupeDecision, sha256Hex, studentFolderQuery } from "./drive-rules";
import { StudentDriveService } from "./student-drive.service";

const TENANT = "11111111-1111-4111-8111-111111111111";
const STUDENT = "22222222-2222-4222-8222-222222222222";
const DOC = "33333333-3333-4333-8333-333333333333";
const CONNECTION = "44444444-4444-4444-8444-444444444444";
const req = { user: { sub: "55555555-5555-4555-8555-555555555555", tenantId: TENANT, tenantSlug: "faeter", role: "ADMIN" } } as never;

describe("dedupe Drive (regras puras)", () => {
  const hash = sha256Hex(Buffer.from("%PDF-ficha"));
  it("mesmo hash local sincronizado não sobe de novo; remoto é adotado; novo sobe", () => {
    expect(
      dedupeDecision(hash, { contentHash: hash, driveFileId: "f1", driveFileUrl: "u", status: "SYNCED" }, []),
    ).toMatchObject({ action: "skip-local", driveFileId: "f1" });
    expect(
      dedupeDecision(hash, null, [{ id: "f2", mimeType: "application/pdf", appProperties: { vexoraContentHash: hash } }]),
    ).toMatchObject({ action: "adopt-remote", driveFileId: "f2" });
    expect(dedupeDecision(hash, null, [])).toEqual({ action: "upload" });
    expect(
      dedupeDecision(hash, { contentHash: hash, driveFileId: "", driveFileUrl: null, status: "FAILED" }, []),
    ).toEqual({ action: "upload" });
  });

  it("consulta da pasta usa appProperties de aluno e tenant", () => {
    const q = studentFolderQuery(TENANT, STUDENT, "rootFolder1");
    expect(q).toContain(`key='vexoraStudentId' and value='${STUDENT}'`);
    expect(q).toContain(`key='vexoraTenantId' and value='${TENANT}'`);
    expect(q).toContain("'rootFolder1' in parents");
  });
});

function makeService(overrides: { integration?: unknown; localFile?: unknown } = {}) {
  const prisma = {
    schoolDriveIntegration: {
      findUnique: jest.fn(async () =>
        overrides.integration === undefined
          ? { tenantId: TENANT, googleConnectionId: CONNECTION, rootFolderId: "rootFolder1", enabled: true }
          : overrides.integration,
      ),
    },
    schoolPerson: {
      findFirst: jest.fn(async () => ({ id: STUDENT, name: "Aluna Teste", email: "aluna@example.com", metadata: { origem: "matricula" } })),
      update: jest.fn(async () => ({})),
    },
    schoolStudentDriveFolder: {
      findUnique: jest.fn(async () => null),
      upsert: jest.fn(async ({ create }: never) => ({ id: "folder-row", ...(create as object) })),
      update: jest.fn(async () => ({})),
    },
    schoolEnrollmentDocument: {
      findMany: jest.fn(async () => [{ id: DOC, kind: "ENROLLMENT_FORM", name: "Ficha" }]),
    },
    schoolEnrollmentSubmission: { findMany: jest.fn(async () => [{ id: "sub-1" }]) },
    schoolStudentDriveFile: {
      findUnique: jest.fn(async () => overrides.localFile ?? null),
      upsert: jest.fn(async ({ create }: never) => ({ status: "SYNCED", ...(create as object) })),
    },
    auditLog: { create: jest.fn(async () => ({})) },
  };
  const google = { token: jest.fn(async () => "token-teste"), assertScope: jest.fn() };
  const enrollments = {
    documentFile: jest.fn(async () => ({ filename: "ficha.pdf", mimeType: "application/pdf", bytes: Buffer.from("%PDF-ficha") })),
  };
  const service = new StudentDriveService(prisma as never, google as never, enrollments as never);
  return { service, prisma, google, enrollments };
}

const jsonResponse = (data: unknown) => ({ ok: true, status: 200, json: async () => data }) as Response;

describe("StudentDriveService.syncStudent (mock Drive)", () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("cria pasta com appProperties, sobe o PDF com hash e registra link no aluno", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      if (String(url).includes("upload/drive")) {
        return jsonResponse({ id: "file-1", webViewLink: "https://drive.google.com/file/d/file-1/view" });
      }
      if (init?.method === "POST") {
        return jsonResponse({ id: "folder-1", mimeType: "application/vnd.google-apps.folder", webViewLink: "https://drive.google.com/drive/folders/folder-1" });
      }
      return jsonResponse({ files: [] });
    }) as never;
    const { service, prisma } = makeService();
    const result = await service.syncStudent(req, STUDENT, {});
    expect(result.folder.folderId).toBe("folder-1");
    expect(result.documents[0]).toMatchObject({ kind: "ENROLLMENT_FORM", action: "upload", status: "SYNCED", driveFileId: "file-1" });
    const createFolder = calls.find((c) => c.init?.method === "POST" && !c.url.includes("upload"));
    expect(String(createFolder?.init?.body)).toContain("vexoraStudentId");
    const upload = calls.find((c) => c.url.includes("upload/drive"));
    expect(Buffer.from(upload?.init?.body as Uint8Array).toString("utf8")).toContain(sha256Hex(Buffer.from("%PDF-ficha")));
    expect(prisma.schoolPerson.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { metadata: expect.objectContaining({ origem: "matricula", drive: expect.objectContaining({ folderId: "folder-1" }) }) } }),
    );
  });

  it("segunda sincronização com mesmo hash não sobe de novo (skip-local)", async () => {
    const hash = sha256Hex(Buffer.from("%PDF-ficha"));
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        return jsonResponse({ id: "folder-1", mimeType: "application/vnd.google-apps.folder" });
      }
      return jsonResponse({ files: [] });
    }) as never;
    const { service } = makeService({
      localFile: { contentHash: hash, driveFileId: "file-1", driveFileUrl: "https://drive.google.com/file/d/file-1/view", status: "SYNCED" },
    });
    const result = await service.syncStudent(req, STUDENT, {});
    expect(result.documents[0]).toMatchObject({ action: "skip-local", driveFileId: "file-1" });
    expect((global.fetch as jest.Mock).mock.calls.some(([url]) => String(url).includes("upload/drive"))).toBe(false);
  });

  it("sem integração configurada responde o bloqueio exato e não chama o Drive", async () => {
    global.fetch = jest.fn() as never;
    const { service } = makeService({ integration: null });
    await expect(service.syncStudent(req, STUDENT, {})).rejects.toThrow("Drive da escola não configurado");
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
