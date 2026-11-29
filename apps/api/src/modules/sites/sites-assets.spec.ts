import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { SitesService } from "./sites.service";

const TENANT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function pathMatches(path: string, condition: any): boolean {
  if (typeof condition === "string") return path === condition;
  if (condition && typeof condition === "object" && typeof condition.startsWith === "string") {
    return path.startsWith(condition.startsWith);
  }
  return true;
}

function fixture() {
  const assets: any[] = [];
  const folders: any[] = [];
  const prisma: any = {
    siteFolder: {
      findMany: jest.fn(async ({ where }: any) => folders.filter((row) =>
        row.tenantId === where.tenantId && (!where.OR || where.OR.some((condition: any) => pathMatches(row.path, condition))))),
      findFirst: jest.fn(async ({ where }: any) =>
        folders.find((row) => row.tenantId === where.tenantId && row.path === where.path) ?? null),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `folder-${folders.length + 1}`, ...data };
        folders.push(row);
        return row;
      }),
    },
    siteAsset: {
      findMany: jest.fn(async ({ where }: any) => assets.filter((row) =>
        row.tenantId === where.tenantId && row.folder === where.folder)),
      findFirst: jest.fn(async ({ where }: any) =>
        assets.find((row) => row.id === where.id && row.tenantId === where.tenantId) ?? null),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `asset-${assets.length + 1}`, createdAt: new Date("2026-11-29T00:00:00Z"), ...data };
        assets.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const row = assets.find((item) => item.id === where.id);
        if (!row) throw new Error("asset ausente");
        Object.assign(row, data);
        return row;
      }),
      delete: jest.fn(async ({ where }: any) => {
        const index = assets.findIndex((item) => item.id === where.id);
        if (index >= 0) assets.splice(index, 1);
        return { count: 1 };
      }),
    },
  };
  return { service: new SitesService(prisma), prisma, assets, folders };
}

const pdf = (name = "ficha.pdf") => ({
  buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
  size: 14,
  mimetype: "application/pdf",
  originalname: name,
});

describe("Drive do tenant — sites/assets", () => {
  it("sempre filtra listagem e pastas pela empresa da sessão", async () => {
    const { service, prisma, assets, folders } = fixture();
    folders.push({ id: "f1", tenantId: TENANT, path: "/Cursos/Piano" });
    folders.push({ id: "f2", tenantId: OTHER, path: "/Cursos/Piano" });
    folders.push({ id: "f3", tenantId: OTHER, path: "/Outros/Piano" });
    assets.push({ id: "a1", tenantId: TENANT, folder: "/Cursos", name: "ficha.pdf", mimeType: "application/pdf", kind: "file", width: 0, height: 0, createdAt: new Date() });
    assets.push({ id: "a2", tenantId: OTHER, folder: "/Cursos", name: "alheio.pdf", mimeType: "application/pdf", kind: "file", width: 0, height: 0, createdAt: new Date() });

    const list = await service.listAssets(TENANT, "/Cursos/");
    expect(list.folder).toBe("/Cursos");
    expect(list.parent).toBe("/");
    expect(list.assets.map((item: any) => item.id)).toEqual(["a1"]);
    expect(list.folders.map((item: any) => item.path)).toEqual(["/Cursos/Piano"]);
    expect(prisma.siteAsset.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ tenantId: TENANT, folder: "/Cursos" }),
    }));
    expect((await service.listAllAssetFolders(TENANT)).folders.map((item: any) => item.path)).toContain("/Cursos/Piano");
    expect((await service.listAllAssetFolders(TENANT)).folders.map((item: any) => item.path)).not.toContain("/Outros/Piano");
  });

  it("grava bytes como Uint8Array e cria a cadeia de pastas apenas no tenant", async () => {
    const { service, prisma, assets, folders } = fixture();
    const row = await service.uploadAsset(TENANT, "MANAGER", pdf("Ficha de piano.PDF"), "/Cursos/Piano");
    expect(row).toMatchObject({ name: "Ficha de piano.PDF", kind: "file", folder: "/Cursos/Piano", mimeType: "application/pdf" });
    expect(row.url).toBe(`/api/backend/sites/assets/${row.id}/content`);
    expect(assets[0].tenantId).toBe(TENANT);
    expect(assets[0].bytes).toBeInstanceOf(Uint8Array);
    expect(Buffer.from(assets[0].bytes).toString()).toContain("%PDF-1.4");
    expect(folders.map((item) => item.path)).toEqual(["/Cursos", "/Cursos/Piano"]);
    expect(prisma.siteFolder.create.mock.calls.every((call: any[]) => call[0].data.tenantId === TENANT)).toBe(true);
  });

  it("recusa não responsável, mime inválido e arquivo vazio", async () => {
    const { service } = fixture();
    await expect(service.uploadAsset(TENANT, "AGENT", pdf(), "/")).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.uploadAsset(TENANT, "OWNER", { ...pdf(), mimetype: "application/x-msdownload" }, "/")).rejects.toThrow(/imagem|PDF/i);
    await expect(service.uploadAsset(TENANT, "OWNER", { ...pdf(), buffer: Buffer.alloc(0), size: 0 }, "/")).rejects.toThrow(/vazio/);
  });

  it("serve apenas arquivos da empresa e devolve 404 para o vizinho", async () => {
    const { service, assets } = fixture();
    const upload = await service.uploadAsset(TENANT, "OWNER", pdf(), "/");
    assets.find((item) => item.id === upload.id)!.bytes = Uint8Array.from(Buffer.from("%PDF-1.4\n%%EOF\n"));
    const headers: Record<string, string> = {};
    const res: any = {
      setHeader: jest.fn((key: string, value: string) => { headers[key] = value; }),
      send: jest.fn(),
    };
    await service.serveAsset(TENANT, upload.id, res);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/pdf");
    expect(res.setHeader).toHaveBeenCalledWith("X-Content-Type-Options", "nosniff");
    expect(Buffer.from(res.send.mock.calls[0][0]).toString()).toContain("%PDF-1.4");
    await expect(service.serveAsset(OTHER, upload.id, res)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("renomeia, move e apaga somente o arquivo pertencente à empresa", async () => {
    const { service, prisma, assets } = fixture();
    const upload = await service.uploadAsset(TENANT, "ADMIN", pdf(), "/");
    const renamed = await service.renameAsset(TENANT, "ADMIN", upload.id, "Contrato.pdf");
    expect(renamed.name).toBe("Contrato.pdf");
    const moved = await service.moveAsset(TENANT, "ADMIN", upload.id, "/Contratos/2026");
    expect(moved.folder).toBe("/Contratos/2026");
    await expect(service.renameAsset(OTHER, "ADMIN", upload.id, "Roubado.pdf")).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.moveAsset(OTHER, "ADMIN", upload.id, "/")).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.removeAsset(OTHER, "ADMIN", upload.id)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.siteAsset.update).toHaveBeenCalledTimes(2);
    expect(assets.some((item) => item.name === "Roubado.pdf")).toBe(false);
    await expect(service.removeAsset(TENANT, "ADMIN", upload.id)).resolves.toEqual({ deleted: true, id: upload.id });
    expect(assets).toHaveLength(0);
  });

  it("normaliza caminhos sem traversal e não permite pasta raiz vazia", async () => {
    const { service } = fixture();
    expect(await service.createAssetFolder(TENANT, "OWNER", "/Cursos/../Contratos/")).toMatchObject({ path: "/Cursos/Contratos", name: "Contratos" });
    await expect(service.createAssetFolder(TENANT, "OWNER", "/")).rejects.toThrow(/nome da pasta/);
  });
});
