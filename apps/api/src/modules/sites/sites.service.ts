import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "../../generated/prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { resolveEntitlements } from "../../auth/entitlements";
import { landingDocument } from "./landing-template";
import { promptDocument } from "./prompt-template";
import { buildSiteIllustrations } from "./site-images";
import { analyzeLayoutImage, parseLayoutImage } from "./layout-image";
import { SiteLayoutVisionService } from "./site-layout-vision.service";
import sharp from "sharp";
import type { Response } from "express";

/**
 * Sites: registros raiz do criador de sites.
 *
 * O documento visual (SiteDocument) é criado junto com o site para que o editor abra
 * imediatamente; páginas/blocos legados (SitePage/SiteBlock) continuam disponíveis para
 * conteúdo dinâmico (posts, produtos, imóveis) em etapas seguintes.
 */
export const SITE_KINDS = ["STATIC", "LANDING", "BLOG", "REAL_ESTATE", "ECOMMERCE"] as const;
export type SiteKindValue = (typeof SITE_KINDS)[number];

type CreateSiteInput = {
  name?: unknown;
  kind?: unknown;
  businessArea?: unknown;
  primaryColor?: unknown;
  accentColor?: unknown;
  prompt?: unknown;
  logoUrl?: unknown;
  layoutImage?: unknown;
};

type UpdateSiteInput = Partial<CreateSiteInput>;

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const ASSET_MAX_BYTES = 10 * 1024 * 1024;
const ASSET_MIME_EXTENSION: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "application/pdf": ".pdf",
};
const ASSET_MIMES = new Set(Object.keys(ASSET_MIME_EXTENSION));

function normalizeAssetFolder(input: unknown): string {
  const raw = typeof input === "string" ? input : "/";
  const parts = raw
    .replace(/\\/g, "/")
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => part !== "." && part !== "..")
    .map((part) => part.replace(/[^\p{L}\p{N}._ -]/gu, "-").replace(/\s+/g, " ").slice(0, 80))
    .filter(Boolean);
  return "/" + parts.join("/");
}

function parentAssetFolder(path: string): string {
  const index = path.lastIndexOf("/");
  return index <= 0 ? "/" : path.slice(0, index);
}

function assetLabel(path: string): string {
  if (path === "/") return "Raiz";
  return path.split("/").filter(Boolean).at(-1) || path;
}

function safeAssetName(input: unknown, mimetype: string): string {
  const raw = typeof input === "string" ? input.replace(/^.*[\\/]/, "") : "";
  const base = raw
    .replace(/[\u0000-\u001f]/g, "")
    .trim()
    .slice(0, 140) || "arquivo";
  const extension = ASSET_MIME_EXTENSION[mimetype] || "";
  return base.toLowerCase().endsWith(extension) ? base : base + extension;
}

function text(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== "string") throw new BadRequestException(`${field} deve ser texto.`);
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new BadRequestException(`${field} deve ter entre ${min} e ${max} caracteres.`);
  }
  return trimmed;
}

function kind(value: unknown): SiteKindValue {
  if (value === undefined || value === null || value === "") return "STATIC";
  if (typeof value !== "string") throw new BadRequestException("kind inválido.");
  const normalized = value.trim().toUpperCase().replace(/-/g, "_");
  if (!SITE_KINDS.includes(normalized as SiteKindValue)) {
    throw new BadRequestException(`kind deve ser um de: ${SITE_KINDS.join(", ")}.`);
  }
  return normalized as SiteKindValue;
}

function color(value: unknown, field: string, fallback: string): string {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string" || !HEX_COLOR.test(value.trim())) {
    throw new BadRequestException(`${field} deve ser uma cor hexadecimal (#RRGGBB).`);
  }
  return value.trim().toLowerCase();
}

function logo(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") throw new BadRequestException("logoUrl deve ser texto.");
  const candidate = value.trim();
  if (candidate.length > 500) throw new BadRequestException("logoUrl é longa demais.");
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:") throw new Error("protocolo");
    return url.toString();
  } catch {
    throw new BadRequestException("logoUrl deve ser uma URL https válida.");
  }
}

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function defaultDocument(name: string, siteKind: SiteKindValue, primary: string, accent: string) {
  return {
    version: 1,
    root: { id: "root", type: "section", props: {}, styles: {}, children: [] },
    meta: {
      title: name,
      type: siteKind.toLowerCase().replace(/_/g, "-"),
      theme: {
        primary,
        secondary: accent,
        background: "#ffffff",
        text: "#101d33",
        fontHeading: "Inter",
        fontBody: "Inter",
      },
    },
  };
}

@Injectable()
export class SitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly layoutVision?: SiteLayoutVisionService,
  ) {}

  private async ownedSite(siteId: string, tenantId: string) {
    const site = await this.prisma.site.findFirst({ where: { id: siteId, tenantId } });
    if (!site) throw new NotFoundException("Site não encontrado.");
    return site;
  }

  private assertManager(role: string) {
    if (!["OWNER", "ADMIN", "MANAGER"].includes(role)) {
      throw new ForbiddenException("Somente responsáveis pela empresa podem gerenciar sites.");
    }
  }

  private async assertQuota(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { kind: true, entitlements: true },
    });
    if (!tenant) throw new NotFoundException("Empresa não encontrada.");
    const limit = resolveEntitlements(tenant.entitlements).sites;
    // 0 significa "sem limite materializado" (empresas legadas). Planos com cota explícita
    // enviam o número de sites contratados.
    if (limit <= 0) return;
    const used = await this.prisma.site.count({ where: { tenantId } });
    if (used >= limit) {
      throw new BadRequestException(`O plano permite ${limit} site(s). Fale com a administração para ampliar.`);
    }
  }

  private async uniqueSlug(base: string): Promise<string> {
    const root = base || "site";
    let candidate = root;
    for (let attempt = 2; attempt < 1000; attempt += 1) {
      const exists = await this.prisma.site.findUnique({ where: { slug: candidate }, select: { id: true } });
      if (!exists) return candidate;
      candidate = `${root}-${attempt}`;
    }
    return `${root}-${Date.now().toString(36)}`;
  }

  async list(tenantId: string) {
    return this.prisma.site.findMany({
      where: { tenantId },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        name: true,
        slug: true,
        kind: true,
        domain: true,
        domainStatus: true,
        published: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { pages: true, siteDeployments: true } },
      },
    });
  }

  async get(siteId: string, tenantId: string) {
    const site = await this.prisma.site.findFirst({
      where: { id: siteId, tenantId },
      select: {
        id: true,
        name: true,
        slug: true,
        kind: true,
        businessArea: true,
        logoUrl: true,
        primaryColor: true,
        accentColor: true,
        domain: true,
        domainStatus: true,
        published: true,
        createdAt: true,
        updatedAt: true,
        pages: {
          orderBy: { sortOrder: "asc" },
          select: { id: true, slug: true, title: true, kind: true, hidden: true, sortOrder: true },
        },
        siteDeployments: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, status: true, cfDeploymentUrl: true, startedAt: true, finishedAt: true, errorMessage: true },
        },
      },
    });
    if (!site) throw new NotFoundException("Site não encontrado.");
    return site;
  }

  async create(tenantId: string, role: string, input: CreateSiteInput, userId?: string) {
    // Sem descrição e sem imagem, o comportamento permanece o de sempre: template de
    // landing ou documento vazio conforme o tipo. Com imagem, regras determinísticas
    // leem faixas e cores; um modelo com visão pode refinar apenas a estrutura, nunca
    // o conteúdo, que continua vindo do template.
    const hasPrompt = input.prompt !== undefined && input.prompt !== null && input.prompt !== "";
    const hasLayout = input.layoutImage !== undefined && input.layoutImage !== null && input.layoutImage !== "";
    if (!hasPrompt && !hasLayout) {
      return this.createWithDocument(tenantId, role, input);
    }
    const name = text(input.name, "name", 2, 100);
    const siteKind = kind(input.kind);
    const prompt = hasPrompt ? text(input.prompt, "prompt", 3, 2000) : "";
    const image = hasLayout ? await parseLayoutImage(input.layoutImage) : undefined;
    const analysis = image ? await analyzeLayoutImage(image) : undefined;
    const primary = color(input.primaryColor, "primaryColor", analysis?.primary ?? "#0E7A5C");
    const accent = color(input.accentColor, "accentColor", analysis?.accent ?? "#6258DF");
    const warnings: string[] = [];
    let layoutBrief;

    if (image) {
      if (!this.layoutVision) {
        warnings.push("A imagem foi recebida, mas nenhum modelo com visão a analisou; estrutura e paleta vieram de regras determinísticas.");
      } else {
        try {
          const analyzed = await this.layoutVision.analyze({ tenantId, userId, siteName: name, prompt, image });
          if (analyzed.brief) layoutBrief = analyzed.brief;
          if (analyzed.warning) warnings.push(analyzed.warning);
        } catch {
          warnings.push("A imagem foi recebida, mas a IA não pôde analisá-la; usamos regras determinísticas para estrutura e paleta.");
        }
      }
    }

    const images = await buildSiteIllustrations({ name, primary, accent });
    const document = promptDocument({
      prompt,
      name,
      kind: siteKind,
      primary,
      accent,
      logoUrl: logo(input.logoUrl),
      images,
      layoutBrief: layoutBrief ?? analysis?.brief ?? null,
    });
    const site = await this.createWithDocument(
      tenantId,
      role,
      { ...input, primaryColor: primary, accentColor: accent },
      document,
    );
    return warnings.length ? { ...site, warnings } : site;
  }

  /**
   * Criação usada pelos adapters de importação e pelo rascunho a partir de prompt.
   * O documento já vem convertido e validado por quem chama; o endpoint público sem
   * prompt continua gerando o documento padrão.
   */
  async createWithDocument(tenantId: string, role: string, input: CreateSiteInput, importedDocument?: unknown) {
    this.assertManager(role);
    await this.assertQuota(tenantId);

    const name = text(input.name, "name", 2, 100);
    const siteKind = kind(input.kind);
    const primary = color(input.primaryColor, "primaryColor", "#0E7A5C");
    const accent = color(input.accentColor, "accentColor", "#6258DF");
    const businessArea = input.businessArea === undefined || input.businessArea === null
      ? ""
      : text(input.businessArea, "businessArea", 0, 80);
    const logoUrl = logo(input.logoUrl);
    const slug = await this.uniqueSlug(slugify(name));

    return this.prisma.$transaction(async (tx) => {
      const site = await tx.site.create({
        data: { tenantId, name, slug, kind: siteKind, businessArea, primaryColor: primary, accentColor: accent, logoUrl },
        select: { id: true, name: true, slug: true, kind: true, domain: true, domainStatus: true, published: true, createdAt: true },
      });
      // Uma landing page já nasce com o funil completo: oferta, benefícios e formulário.
      // Importações continuam usando o documento convertido pelo adaptador.
      const document = importedDocument
        ?? (siteKind === "LANDING" ? landingDocument(name, primary, accent, logoUrl) : defaultDocument(name, siteKind, primary, accent));
      await tx.siteDocument.create({
        data: { siteId: site.id, document: document as Prisma.InputJsonValue, version: 1 },
      });
      return site;
    });
  }

  async update(siteId: string, tenantId: string, role: string, input: UpdateSiteInput) {
    this.assertManager(role);
    await this.ownedSite(siteId, tenantId);

    const data: { name?: string; kind?: string; businessArea?: string; primaryColor?: string; accentColor?: string; logoUrl?: string | null } = {};
    if (input.name !== undefined) data.name = text(input.name, "name", 2, 100);
    if (input.kind !== undefined) data.kind = kind(input.kind);
    if (input.businessArea !== undefined) data.businessArea = text(input.businessArea, "businessArea", 0, 80);
    if (input.primaryColor !== undefined) data.primaryColor = color(input.primaryColor, "primaryColor", "#0E7A5C");
    if (input.accentColor !== undefined) data.accentColor = color(input.accentColor, "accentColor", "#6258DF");
    if (input.logoUrl !== undefined) data.logoUrl = logo(input.logoUrl);
    if (!Object.keys(data).length) throw new BadRequestException("Informe ao menos um campo para atualizar.");

    return this.prisma.site.update({
      where: { id: siteId },
      data,
      select: { id: true, name: true, slug: true, kind: true, businessArea: true, primaryColor: true, accentColor: true, domain: true, domainStatus: true, published: true, updatedAt: true },
    });
  }

  async remove(siteId: string, tenantId: string, role: string) {
    if (!["OWNER", "ADMIN"].includes(role)) {
      throw new ForbiddenException("Somente administradores podem excluir um site.");
    }
    await this.ownedSite(siteId, tenantId);
    await this.prisma.site.delete({ where: { id: siteId } });
    return { deleted: true, siteId };
  }

  private async ensureAssetFolderChain(tenantId: string, folder: string) {
    if (folder === "/") return;
    let current = "";
    for (const part of folder.split("/").filter(Boolean)) {
      current += "/" + part;
      const existing = await this.prisma.siteFolder.findFirst({
        where: { tenantId, path: current },
        select: { id: true },
      });
      if (!existing) await this.prisma.siteFolder.create({ data: { tenantId, path: current } });
    }
  }

  private assetDto(asset: { id: string; name: string; kind: string; folder: string; mimeType: string; width: number; height: number; createdAt: Date }) {
    return {
      id: asset.id,
      name: asset.name,
      kind: asset.kind,
      folder: asset.folder,
      mimeType: asset.mimeType,
      width: asset.width,
      height: asset.height,
      url: asset.kind === "image"
        ? new URL("/api/backend/public/site-assets/" + asset.id, process.env.WEB_PUBLIC_URL || "https://app.vexorasuite.com.br").toString()
        : "/api/backend/sites/assets/" + asset.id + "/content",
      createdAt: asset.createdAt.toISOString(),
    };
  }

  private async ownedAsset(tenantId: string, id: string) {
    const asset = await this.prisma.siteAsset.findFirst({ where: { id, tenantId } });
    if (!asset) throw new NotFoundException("Arquivo não encontrado.");
    return asset;
  }

  async listAssets(tenantId: string, folderRaw: string) {
    const folder = normalizeAssetFolder(folderRaw || "/");
    const [folderRows, assets] = await Promise.all([
      this.prisma.siteFolder.findMany({
        where: {
          tenantId,
          ...(folder === "/" ? {} : { OR: [{ path: folder }, { path: { startsWith: folder + "/" } }] }),
        },
        select: { path: true },
        orderBy: { path: "asc" },
        take: 1000,
      }),
      this.prisma.siteAsset.findMany({
        where: { tenantId, folder },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
    ]);
    const depth = folder === "/" ? 1 : folder.split("/").filter(Boolean).length + 1;
    const folders = folderRows
      .map((row) => row.path)
      .filter((path) => path !== folder && path.split("/").filter(Boolean).length === depth)
      .map((path) => ({ path, name: assetLabel(path) }));
    return {
      folder,
      parent: parentAssetFolder(folder),
      folders,
      assets: assets.map((asset) => this.assetDto(asset)),
    };
  }

  async listAllAssetFolders(tenantId: string) {
    const rows = await this.prisma.siteFolder.findMany({
      where: { tenantId },
      select: { path: true },
      orderBy: { path: "asc" },
      take: 1000,
    });
    const paths = [...new Set(["/", ...rows.map((row) => normalizeAssetFolder(row.path))])].sort();
    return { folders: paths.map((path) => ({ path, name: assetLabel(path) })) };
  }

  async uploadAsset(tenantId: string, role: string, file: { buffer: Buffer; size: number; mimetype: string; originalname: string }, folderRaw: string) {
    this.assertManager(role);
    const mimetype = String(file.mimetype || "").toLowerCase().split(";")[0] || "";
    if (!ASSET_MIMES.has(mimetype)) {
      throw new BadRequestException("Envie uma imagem JPEG, PNG, WebP, GIF ou um PDF.");
    }
    if (!file.buffer?.length || file.size > ASSET_MAX_BYTES) {
      throw new BadRequestException("O arquivo está vazio ou ultrapassa 10 MB.");
    }
    const folder = normalizeAssetFolder(folderRaw || "/");
    let width = 0;
    let height = 0;
    if (mimetype.startsWith("image/")) {
      try {
        const metadata = await sharp(file.buffer).metadata();
        width = metadata.width || 0;
        height = metadata.height || 0;
      } catch {
        throw new BadRequestException("Não foi possível ler esta imagem.");
      }
    }
    await this.ensureAssetFolderChain(tenantId, folder);
    const asset = await this.prisma.siteAsset.create({
      data: {
        tenantId,
        name: safeAssetName(file.originalname, mimetype),
        kind: mimetype === "application/pdf" ? "file" : "image",
        folder,
        mimeType: mimetype,
        width,
        height,
        bytes: Uint8Array.from(file.buffer),
      },
    });
    return this.assetDto(asset);
  }

  async serveAsset(tenantId: string, id: string, res: Response) {
    const asset = await this.prisma.siteAsset.findFirst({
      where: { id, tenantId },
      select: { mimeType: true, bytes: true },
    });
    if (!asset) throw new NotFoundException("Arquivo não encontrado.");
    const bytes = Buffer.from(asset.bytes);
    res.setHeader("Content-Type", asset.mimeType);
    res.setHeader("Content-Length", String(bytes.length));
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(bytes);
  }

  async servePublicImage(id: string, res: Response) {
    const asset = await this.prisma.siteAsset.findFirst({
      where: { id, mimeType: { startsWith: "image/" } },
      select: { mimeType: true, bytes: true },
    });
    if (!asset) throw new NotFoundException("Imagem não encontrada.");
    const bytes = Buffer.from(asset.bytes);
    res.setHeader("Content-Type", asset.mimeType);
    res.setHeader("Content-Length", String(bytes.length));
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800");
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(bytes);
  }

  async renameAsset(tenantId: string, role: string, id: string, nameRaw: string) {
    this.assertManager(role);
    const asset = await this.ownedAsset(tenantId, id);
    const extension = asset.name.match(/\.[a-z0-9]{2,6}$/i)?.[0] || ASSET_MIME_EXTENSION[asset.mimeType] || "";
    const name = safeAssetName(nameRaw, "").replace(/\.[a-z0-9]{2,6}$/i, "") + extension;
    const updated = await this.prisma.siteAsset.update({ where: { id: asset.id }, data: { name } });
    return this.assetDto(updated);
  }

  async moveAsset(tenantId: string, role: string, id: string, folderRaw: string) {
    this.assertManager(role);
    const asset = await this.ownedAsset(tenantId, id);
    const folder = normalizeAssetFolder(folderRaw || "/");
    await this.ensureAssetFolderChain(tenantId, folder);
    const updated = await this.prisma.siteAsset.update({ where: { id: asset.id }, data: { folder } });
    return this.assetDto(updated);
  }

  async removeAsset(tenantId: string, role: string, id: string) {
    this.assertManager(role);
    await this.ownedAsset(tenantId, id);
    await this.prisma.siteAsset.delete({ where: { id } });
    return { deleted: true, id };
  }

  async createAssetFolder(tenantId: string, role: string, pathRaw: string) {
    this.assertManager(role);
    const path = normalizeAssetFolder(pathRaw);
    if (path === "/") throw new BadRequestException("Informe o nome da pasta.");
    await this.ensureAssetFolderChain(tenantId, path);
    return { path, name: assetLabel(path) };
  }

  async renameAssetFolder(tenantId: string, role: string, pathRaw: string, newPathRaw: string) {
    this.assertManager(role);
    const path = normalizeAssetFolder(pathRaw);
    const newPath = normalizeAssetFolder(newPathRaw);
    if (path === "/" || newPath === "/" || path === newPath) {
      throw new BadRequestException("Informe um novo nome válido para a pasta.");
    }
    const existing = await this.prisma.siteFolder.findFirst({ where: { tenantId, path }, select: { id: true } });
    if (!existing) throw new NotFoundException("Pasta não encontrada.");
    const descendants = await this.prisma.siteFolder.findMany({
      where: { tenantId, OR: [{ path }, { path: { startsWith: path + "/" } }] },
      select: { path: true },
    });
    const renames = descendants.map((row) => ({ from: row.path, to: newPath + row.path.slice(path.length) }));
    const clashes = await this.prisma.siteFolder.findMany({
      where: { tenantId, path: { in: renames.map((row) => row.to) } },
      select: { path: true },
    });
    if (clashes.some((row) => !descendants.some((item) => item.path === row.path))) {
      throw new BadRequestException("Já existe uma pasta com esse nome.");
    }
    await this.prisma.$transaction(async (tx) => {
      for (const row of renames.slice().sort((a, b) => b.from.length - a.from.length)) {
        await tx.siteFolder.updateMany({ where: { tenantId, path: row.from }, data: { path: row.to } });
      }
      const assets = await tx.siteAsset.findMany({
        where: { tenantId, OR: [{ folder: path }, { folder: { startsWith: path + "/" } }] },
        select: { id: true, folder: true },
      });
      for (const asset of assets) {
        await tx.siteAsset.update({
          where: { id: asset.id },
          data: { folder: newPath + asset.folder.slice(path.length) },
        });
      }
    });
    return { path: newPath, name: assetLabel(newPath) };
  }

  async deleteAssetFolder(tenantId: string, role: string, pathRaw: string) {
    this.assertManager(role);
    const path = normalizeAssetFolder(pathRaw);
    if (path === "/") throw new BadRequestException("A raiz não pode ser excluída.");
    const existing = await this.prisma.siteFolder.findFirst({ where: { tenantId, path }, select: { id: true } });
    if (!existing) throw new NotFoundException("Pasta não encontrada.");
    return this.prisma.$transaction(async (tx) => {
      const removed = await tx.siteAsset.deleteMany({
        where: { tenantId, OR: [{ folder: path }, { folder: { startsWith: path + "/" } }] },
      });
      await tx.siteFolder.deleteMany({
        where: { tenantId, OR: [{ path }, { path: { startsWith: path + "/" } }] },
      });
      return { deleted: true, assetsDeleted: removed.count };
    });
  }
}
