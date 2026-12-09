import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { PrismaService } from "../../prisma/prisma.service";
import { paidCredits } from "../school/faeter-cohorts";
import { sha256Hex } from "./drive-rules";
import {
  canAuthorMaterial,
  canReadMaterial,
  externalMaterialUrl,
  isManagerRole,
  parseLibraryKind,
  parseLibraryVisibility,
  sanitizeMaterialHtml,
  type EnrollmentAccess,
  type LibraryActor,
} from "./library-rules";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (value: unknown, label: string): string | null => {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !UUID.test(value)) throw new BadRequestException(`${label} inválido.`);
  return value;
};

@Injectable()
export class SchoolLibraryService {
  constructor(private readonly prisma: PrismaService) {}

  /** Ator da sessão: papel + vínculo professor/aluno pelo e-mail do cadastro escolar do tenant. */
  async actor(req: AuthenticatedRequest): Promise<LibraryActor & { studentId: string | null; teacherId: string | null }> {
    const { tenantId, sub, role } = req.user;
    const user = await this.prisma.user.findUnique({ where: { id: sub }, select: { email: true } });
    const people = user?.email
      ? await this.prisma.schoolPerson.findMany({
          where: { tenantId, active: true, email: { equals: user.email, mode: "insensitive" }, kind: { in: ["STUDENT", "TEACHER"] } },
          select: { id: true, kind: true },
          take: 4,
        })
      : [];
    const student = people.find((p) => p.kind === "STUDENT") ?? null;
    const teacher = people.find((p) => p.kind === "TEACHER") ?? null;
    const enrollments = student ? await this.enrollmentAccess(tenantId, student.id) : [];
    return {
      role,
      userId: sub,
      isTeacher: Boolean(teacher),
      isStudent: Boolean(student),
      enrollments,
      studentId: student?.id ?? null,
      teacherId: teacher?.id ?? null,
    };
  }

  /**
   * Acesso por matrícula ATIVA. Online: matéria liberada = N primeiras do
   * currículo (N mensalidades pagas confirmadas) + concluídas (nunca volta a
   * bloquear). Presencial/EJA/curso solto: matérias do curso da turma.
   */
  private async enrollmentAccess(tenantId: string, studentId: string): Promise<EnrollmentAccess[]> {
    const enrollments = await this.prisma.schoolEnrollment.findMany({
      where: { tenantId, studentId, status: "ACTIVE" },
      select: { id: true, classId: true },
      take: 50,
    });
    if (!enrollments.length) return [];
    const classes = await this.prisma.schoolClass.findMany({
      where: { tenantId, id: { in: enrollments.map((e) => e.classId) } },
      select: { id: true, courseId: true, modality: true },
      take: 50,
    });
    const classById = new Map(classes.map((c) => [c.id, c]));
    const courseIds = [...new Set(classes.map((c) => c.courseId))];
    const subjects = await this.prisma.schoolCourse.findMany({
      where: { tenantId, parentId: { in: courseIds }, kind: "SUBJECT", active: true },
      select: { id: true, parentId: true },
      orderBy: { createdAt: "asc" },
      take: 1000,
    });
    const charges = await this.prisma.schoolTuitionCharge.findMany({
      where: { tenantId, enrollmentId: { in: enrollments.map((e) => e.id) } },
      select: { enrollmentId: true, periodKey: true, status: true, paidAt: true },
      take: 1000,
    });
    const progress = await this.prisma.schoolSubjectProgress.findMany({
      where: { tenantId, enrollmentId: { in: enrollments.map((e) => e.id) }, status: "COMPLETED" },
      select: { enrollmentId: true, subjectId: true },
      take: 1000,
    });
    return enrollments.flatMap((enrollment) => {
      const klass = classById.get(enrollment.classId);
      if (!klass) return [];
      const subjectIds = subjects.filter((s) => s.parentId === klass.courseId).map((s) => s.id);
      const credits = paidCredits(
        charges
          .filter((c) => c.enrollmentId === enrollment.id)
          .map((c) => ({ periodKey: c.periodKey, status: c.status, paidAt: c.paidAt?.toISOString() ?? null })),
      );
      const completed = new Set(progress.filter((p) => p.enrollmentId === enrollment.id).map((p) => p.subjectId));
      const unlockedSubjectIds = subjectIds.filter((id, index) => index < credits || completed.has(id));
      return [{ courseId: klass.courseId, modality: klass.modality, subjectIds, unlockedSubjectIds }];
    });
  }

  private async audit(req: AuthenticatedRequest, action: string, entityId: string, details: Record<string, unknown>) {
    await this.prisma.auditLog.create({
      data: { tenantId: req.user.tenantId, userId: req.user.sub, action, entityType: "school_library_material", entityId, details: details as never },
    });
  }

  private parseContent(body: Record<string, unknown>): { html: string | null; externalUrl: string | null; contentHash: string } {
    const hasHtml = typeof body?.html === "string" && body.html.trim().length > 0;
    const hasUrl = typeof body?.externalUrl === "string" && body.externalUrl.trim().length > 0;
    if (hasHtml === hasUrl) {
      throw new BadRequestException("Envie o HTML do material OU um link externo, não os dois.");
    }
    try {
      if (hasHtml) {
        const html = sanitizeMaterialHtml(body.html);
        return { html, externalUrl: null, contentHash: sha256Hex(Buffer.from(html, "utf8")) };
      }
      const externalUrl = externalMaterialUrl(body.externalUrl);
      return { html: null, externalUrl, contentHash: sha256Hex(Buffer.from(externalUrl, "utf8")) };
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Conteúdo inválido.");
    }
  }

  /** Valida curso/matéria do tenant; matéria precisa ser SUBJECT filha do curso (ou define o curso). */
  private async resolveCourseSubject(tenantId: string, courseId: string | null, subjectId: string | null) {
    let course = courseId;
    if (subjectId) {
      const subject = await this.prisma.schoolCourse.findFirst({
        where: { id: subjectId, tenantId, kind: "SUBJECT" },
        select: { id: true, parentId: true },
      });
      if (!subject) throw new BadRequestException("Matéria não encontrada nesta empresa.");
      if (course && subject.parentId && subject.parentId !== course) {
        throw new BadRequestException("A matéria não pertence ao curso informado.");
      }
      course = course ?? subject.parentId;
    }
    if (course) {
      const found = await this.prisma.schoolCourse.findFirst({
        where: { id: course, tenantId, kind: "COURSE" },
        select: { id: true },
      });
      if (!found) throw new BadRequestException("Curso não encontrado nesta empresa.");
    }
    return { courseId: course, subjectId };
  }

  async list(req: AuthenticatedRequest, query: { courseId?: string; subjectId?: string; kind?: string }) {
    const actor = await this.actor(req);
    const materials = await this.prisma.schoolLibraryMaterial.findMany({
      where: {
        tenantId: req.user.tenantId,
        ...(query.courseId ? { courseId: uuidOrNull(query.courseId, "Curso") } : {}),
        ...(query.subjectId ? { subjectId: uuidOrNull(query.subjectId, "Matéria") } : {}),
        ...(query.kind ? { kind: parseLibraryKind(query.kind) } : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: 500,
    });
    const visible = materials.filter((m) => canReadMaterial(actor, m));
    const names = await this.courseNames(req.user.tenantId, visible);
    return {
      canAuthor: canAuthorMaterial(actor),
      materials: visible.map((m) => this.summary(m, names)),
    };
  }

  private async courseNames(tenantId: string, materials: Array<{ courseId: string | null; subjectId: string | null }>) {
    const ids = [...new Set(materials.flatMap((m) => [m.courseId, m.subjectId]).filter(Boolean) as string[])];
    if (!ids.length) return new Map<string, string>();
    const rows = await this.prisma.schoolCourse.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, name: true },
      take: 1000,
    });
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  private summary(
    m: { id: string; courseId: string | null; subjectId: string | null; kind: string; title: string; visibility: string; currentVersion: number; active: boolean; createdById: string; createdAt: Date; updatedAt: Date },
    names: Map<string, string>,
  ) {
    return {
      id: m.id,
      courseId: m.courseId,
      courseName: m.courseId ? names.get(m.courseId) ?? null : null,
      subjectId: m.subjectId,
      subjectName: m.subjectId ? names.get(m.subjectId) ?? null : null,
      kind: m.kind,
      title: m.title,
      visibility: m.visibility,
      currentVersion: m.currentVersion,
      active: m.active,
      createdById: m.createdById,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
    };
  }

  private async ownMaterial(req: AuthenticatedRequest, id: string) {
    if (!UUID.test(id)) throw new NotFoundException("Material não encontrado.");
    const material = await this.prisma.schoolLibraryMaterial.findFirst({ where: { id, tenantId: req.user.tenantId } });
    if (!material) throw new NotFoundException("Material não encontrado nesta empresa.");
    return material;
  }

  async create(req: AuthenticatedRequest, body: Record<string, unknown>) {
    const actor = await this.actor(req);
    if (!canAuthorMaterial(actor)) {
      throw new ForbiddenException("Somente responsáveis pela escola ou professor vinculado podem enviar material.");
    }
    const title = typeof body?.title === "string" ? body.title.trim().slice(0, 200) : "";
    if (!title) throw new BadRequestException("Informe o título do material.");
    const kind = parseLibraryKind(body?.kind);
    const visibility = parseLibraryVisibility(body?.visibility);
    const { courseId, subjectId } = await this.resolveCourseSubject(
      req.user.tenantId,
      uuidOrNull(body?.courseId, "Curso"),
      uuidOrNull(body?.subjectId, "Matéria"),
    );
    const content = this.parseContent(body ?? {});
    const material = await this.prisma.$transaction(async (tx) => {
      const created = await tx.schoolLibraryMaterial.create({
        data: { tenantId: req.user.tenantId, courseId, subjectId, kind, title, visibility, currentVersion: 1, createdById: req.user.sub },
      });
      await tx.schoolLibraryMaterialVersion.create({
        data: { tenantId: req.user.tenantId, materialId: created.id, version: 1, ...content, createdById: req.user.sub },
      });
      return created;
    });
    await this.audit(req, "school_library.created", material.id, { kind, visibility, courseId, subjectId });
    return { ...this.summary(material, await this.courseNames(req.user.tenantId, [material])), version: 1 };
  }

  /** Nova versão preserva a anterior; conteúdo idêntico não cria versão repetida. */
  async addVersion(req: AuthenticatedRequest, id: string, body: Record<string, unknown>) {
    const actor = await this.actor(req);
    const material = await this.ownMaterial(req, id);
    if (!canAuthorMaterial(actor, material)) {
      throw new ForbiddenException("Você não pode editar este material.");
    }
    const content = this.parseContent(body ?? {});
    const current = await this.prisma.schoolLibraryMaterialVersion.findFirst({
      where: { tenantId: req.user.tenantId, materialId: material.id, version: material.currentVersion },
    });
    if (current && current.contentHash === content.contentHash) {
      return { id: material.id, version: material.currentVersion, unchanged: true };
    }
    const nextVersion = material.currentVersion + 1;
    await this.prisma.$transaction([
      this.prisma.schoolLibraryMaterialVersion.create({
        data: { tenantId: req.user.tenantId, materialId: material.id, version: nextVersion, ...content, createdById: req.user.sub },
      }),
      this.prisma.schoolLibraryMaterial.update({ where: { id: material.id }, data: { currentVersion: nextVersion } }),
    ]);
    await this.audit(req, "school_library.version_created", material.id, { version: nextVersion });
    return { id: material.id, version: nextVersion, unchanged: false };
  }

  /** Metadados editáveis (título/tipo/visibilidade/curso/matéria/ativo), sem mexer no conteúdo. */
  async update(req: AuthenticatedRequest, id: string, body: Record<string, unknown>) {
    const actor = await this.actor(req);
    const material = await this.ownMaterial(req, id);
    if (!canAuthorMaterial(actor, material)) throw new ForbiddenException("Você não pode editar este material.");
    const data: Record<string, unknown> = {};
    if (body?.title !== undefined) {
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
      if (!title) throw new BadRequestException("Informe o título do material.");
      data.title = title;
    }
    if (body?.kind !== undefined) data.kind = parseLibraryKind(body.kind);
    if (body?.visibility !== undefined) data.visibility = parseLibraryVisibility(body.visibility);
    if (body?.active !== undefined) {
      if (typeof body.active !== "boolean") throw new BadRequestException("Estado inválido.");
      data.active = body.active;
    }
    if (body?.courseId !== undefined || body?.subjectId !== undefined) {
      const resolved = await this.resolveCourseSubject(
        req.user.tenantId,
        body.courseId !== undefined ? uuidOrNull(body.courseId, "Curso") : material.courseId,
        body.subjectId !== undefined ? uuidOrNull(body.subjectId, "Matéria") : material.subjectId,
      );
      data.courseId = resolved.courseId;
      data.subjectId = resolved.subjectId;
    }
    if (!Object.keys(data).length) throw new BadRequestException("Nada para atualizar.");
    const updated = await this.prisma.schoolLibraryMaterial.update({ where: { id: material.id }, data });
    await this.audit(req, "school_library.updated", material.id, { fields: Object.keys(data) });
    return this.summary(updated, await this.courseNames(req.user.tenantId, [updated]));
  }

  async versions(req: AuthenticatedRequest, id: string) {
    const actor = await this.actor(req);
    const material = await this.ownMaterial(req, id);
    if (!canReadMaterial(actor, material) && !isManagerRole(actor.role)) {
      throw new ForbiddenException("Material não liberado para o seu acesso.");
    }
    const rows = await this.prisma.schoolLibraryMaterialVersion.findMany({
      where: { tenantId: req.user.tenantId, materialId: material.id },
      select: { version: true, externalUrl: true, contentHash: true, createdById: true, createdAt: true, html: true },
      orderBy: { version: "desc" },
      take: 200,
    });
    return rows.map(({ html, ...row }) => ({ ...row, hasHtml: Boolean(html), current: row.version === material.currentVersion }));
  }

  /** Conteúdo de uma versão (padrão: vigente), já sanitizado na escrita. */
  async content(req: AuthenticatedRequest, id: string, version?: number) {
    const actor = await this.actor(req);
    const material = await this.ownMaterial(req, id);
    if (!canReadMaterial(actor, material)) {
      throw new ForbiddenException(
        actor.isStudent
          ? "Material não liberado: confira matrícula ativa e, no online, a mensalidade da matéria."
          : "Material não liberado para o seu acesso.",
      );
    }
    const target = version && Number.isInteger(version) && version > 0 ? version : material.currentVersion;
    const row = await this.prisma.schoolLibraryMaterialVersion.findFirst({
      where: { tenantId: req.user.tenantId, materialId: material.id, version: target },
    });
    if (!row) throw new NotFoundException("Versão não encontrada.");
    return {
      ...this.summary(material, await this.courseNames(req.user.tenantId, [material])),
      version: row.version,
      html: row.html,
      externalUrl: row.externalUrl,
      contentHash: row.contentHash,
    };
  }
}
