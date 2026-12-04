import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "../../generated/prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { parseRegistryCourse, parseRegistryStudent, parseRegistryTeacher } from "./school-registry.rules";

type RegistryRole = string;
type RegistryPersonKind = "STUDENT" | "TEACHER";

/** Tamanhos de página oferecidos na interface, sempre de 30 em 30. */
export const LIST_PAGE_SIZES = [30, 60, 90, 120] as const;
export const DEFAULT_LIST_PAGE_SIZE = 30;
const MAX_SEARCH_LENGTH = 120;

export type RegistryListQuery = { page?: unknown; pageSize?: unknown; search?: unknown };

/** Página e tamanho nunca vêm do cliente sem limite; valor inválido cai no padrão de 30. */
function parseListQuery(input: RegistryListQuery | undefined): { page: number; pageSize: number; search: string } {
  const requestedPage = Math.floor(Number(input?.page));
  const requestedSize = Math.floor(Number(input?.pageSize));
  return {
    page: Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1,
    pageSize: (LIST_PAGE_SIZES as readonly number[]).includes(requestedSize) ? requestedSize : DEFAULT_LIST_PAGE_SIZE,
    search: typeof input?.search === "string" ? input.search.trim().slice(0, MAX_SEARCH_LENGTH) : "",
  };
}

/** Resposta única das listas escolares: a tela mostra total, por página e restante. */
type RegistryListResult<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
};

/** Campos comuns de aluno/professor já validados pelo cadastro escolar. */
type RegistryPersonData = {
  name: string;
  email: string | null | undefined;
  phone: string | null | undefined;
  cpf: string | null | undefined;
  addressLine?: string | null;
  formation?: string | null;
  notes: string | null | undefined;
  active: boolean;
};

/**
 * O cadastro escolar não tem banco paralelo: alunos e professores vivem em
 * school_people e os cursos em school_courses, as mesmas tabelas que a
 * experiência escolar e o financeiro usam. Assim, o que é criado aqui aparece
 * em qualquer lista do sistema e o que já existe aparece aqui.
 */
const PERSON_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  cpf: true,
  addressLine: true,
  formation: true,
  active: true,
  metadata: true,
  createdAt: true,
  updatedAt: true,
};

function isManager(role: RegistryRole): boolean {
  return ["OWNER", "ADMIN", "MANAGER"].includes(role);
}

function assertManager(role: RegistryRole) {
  if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela escola podem gerenciar cadastros escolares.");
}

function assertUuid(id: string, label: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id || "")) {
    throw new BadRequestException(`${label} inválido.`);
  }
}

function rethrow(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new BadRequestException("Já existe um cadastro com esses dados nesta escola.");
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
    throw new BadRequestException("Este cadastro possui vínculos na escola. Desative-o em vez de excluir.");
  }
  if (error instanceof BadRequestException || error instanceof ForbiddenException || error instanceof NotFoundException) throw error;
  throw new BadRequestException(error instanceof Error ? error.message : "Não foi possível concluir esta operação.");
}

/** Observações do cadastro ficam em metadata para não criar colunas paralelas. */
function notesOf(metadata: Prisma.JsonValue | null | undefined): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const notes = (metadata as Record<string, Prisma.JsonValue>).notes;
  return typeof notes === "string" && notes.trim() ? notes : null;
}

function personMetadata(notes: string | null | undefined, current?: Prisma.JsonValue | null): Prisma.InputJsonValue {
  const base: Record<string, Prisma.JsonValue> = current && typeof current === "object" && !Array.isArray(current)
    ? { ...(current as Record<string, Prisma.JsonValue>) }
    : {};
  if (notes === undefined) return base as Prisma.InputJsonValue;
  if (notes === null) delete base.notes;
  else base.notes = notes;
  return base as Prisma.InputJsonValue;
}

function withNotes<T extends { metadata: Prisma.JsonValue | null }>(person: T) {
  const { metadata, ...rest } = person;
  return { ...rest, notes: notesOf(metadata) };
}

@Injectable()
export class SchoolRegistryService {
  constructor(private readonly prisma: PrismaService) {}

  private async lockTenant(tx: Prisma.TransactionClient, tenantId: string) {
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
  }

  private async listPeople(
    tenantId: string,
    kind: RegistryPersonKind,
    query?: RegistryListQuery,
    extraSearch?: (search: string) => Prisma.SchoolPersonWhereInput[],
  ): Promise<RegistryListResult<ReturnType<typeof withNotes> & { enrollments?: any[] }>> {
    const { page, pageSize, search } = parseListQuery(query);
    const terms: Prisma.SchoolPersonWhereInput[] = search
      ? [
        { name: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { phone: { contains: search } },
        { cpf: { contains: search } },
        ...(extraSearch ? extraSearch(search) : []),
      ]
      : [];
    const digits = search.replace(/\D/g, "");
    if (digits && digits !== search) terms.push({ cpf: { contains: digits } });
    const where: Prisma.SchoolPersonWhereInput = { tenantId, kind, ...(terms.length ? { OR: terms } : {}) };
    const total = await this.prisma.schoolPerson.count({ where });
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(page, pages);
    const items = await this.prisma.schoolPerson.findMany({
      where,
      orderBy: [{ active: "desc" }, { name: "asc" }],
      skip: (currentPage - 1) * pageSize,
      take: pageSize,
      select: PERSON_SELECT,
    });
    const base = items.map(withNotes);
    if (kind !== "STUDENT" || base.length === 0) {
      return { items: base, total, page: currentPage, pageSize, pages };
    }
    const studentIds = base.map((p) => p.id);
    const enrollments = await this.prisma.schoolEnrollment.findMany({
      where: { tenantId, studentId: { in: studentIds } },
      select: {
        id: true, studentId: true, classId: true, status: true, tuitionAmountCents: true, tuitionCycle: true,
        contractPeriod: true, contractedSessions: true, asaasSubscriptionId: true, asaasSyncStatus: true,
      },
      orderBy: { createdAt: "desc" },
    });
    const classIds = [...new Set(enrollments.map((e) => e.classId))];
    const classes = classIds.length ? await this.prisma.schoolClass.findMany({
      where: { tenantId, id: { in: classIds } },
      select: { id: true, name: true, courseId: true, weekday: true, startTime: true, period: true },
    }) : [];
    const courseIds = [...new Set(classes.map((c) => c.courseId))];
    const courses = courseIds.length ? await this.prisma.schoolCourse.findMany({
      where: { tenantId, id: { in: courseIds } },
      select: { id: true, name: true },
    }) : [];
    const classById = new Map(classes.map((c) => [c.id, c]));
    const courseById = new Map(courses.map((c) => [c.id, c]));
    const byStudent = new Map<string, any[]>();
    for (const e of enrollments) {
      const cls = classById.get(e.classId);
      const course = cls ? courseById.get(cls.courseId) : undefined;
      const row = {
        id: e.id,
        status: e.status,
        classId: e.classId,
        className: cls?.name || null,
        courseId: cls?.courseId || null,
        courseName: course?.name || null,
        weekday: cls?.weekday ?? null,
        startTime: cls?.startTime ?? null,
        period: cls?.period ?? null,
        tuitionAmountCents: e.tuitionAmountCents,
        tuitionCycle: e.tuitionCycle,
        contractPeriod: e.contractPeriod,
        contractedSessions: e.contractedSessions,
        asaasSubscriptionId: e.asaasSubscriptionId,
        asaasSyncStatus: e.asaasSyncStatus,
      };
      const arr = byStudent.get(e.studentId) || [];
      arr.push(row);
      byStudent.set(e.studentId, arr);
    }
    return { items: base.map((p) => ({ ...p, enrollments: byStudent.get(p.id) || [] })), total, page: currentPage, pageSize, pages };
  }

  private async createPerson(
    body: Record<string, unknown>,
    tenantId: string,
    role: RegistryRole,
    userId: string,
    kind: RegistryPersonKind,
    parse: (body: Record<string, unknown>) => RegistryPersonData,
  ) {
    assertManager(role);
    const { notes, addressLine, formation, ...rest } = parse(body);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const person = await tx.schoolPerson.create({
          data: {
            tenantId,
            createdById: userId,
            kind,
            ...rest,
            addressLine: addressLine ?? null,
            formation: formation ?? null,
            metadata: personMetadata(notes),
          },
          select: PERSON_SELECT,
        });
        return withNotes(person);
      });
    } catch (error) {
      rethrow(error);
    }
  }

  private async updatePerson(
    id: string,
    body: Record<string, unknown>,
    tenantId: string,
    role: RegistryRole,
    kind: RegistryPersonKind,
    label: string,
    parse: (body: Record<string, unknown>) => RegistryPersonData,
  ) {
    assertManager(role);
    assertUuid(id, label);
    if (body?.tenantId !== undefined || body?.tenant_id !== undefined || body?.createdById !== undefined || body?.created_by_id !== undefined) {
      throw new BadRequestException("A identidade e a escola do registro não podem ser alteradas.");
    }
    const { notes, addressLine, formation, ...rest } = parse(body);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const existing = await tx.schoolPerson.findFirst({
          where: { id, tenantId, kind },
          select: { id: true, metadata: true },
        });
        if (!existing) throw new NotFoundException(`Registro não encontrado nesta escola: ${label.toLowerCase()}.`);
        const person = await tx.schoolPerson.update({
          where: { id },
          data: {
            ...rest,
            addressLine: addressLine ?? null,
            formation: formation ?? null,
            metadata: personMetadata(notes, existing.metadata),
          },
          select: PERSON_SELECT,
        });
        return withNotes(person);
      });
    } catch (error) {
      rethrow(error);
    }
  }

  private async deletePerson(id: string, tenantId: string, role: RegistryRole, kind: RegistryPersonKind, label: string) {
    assertManager(role);
    assertUuid(id, label);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const existing = await tx.schoolPerson.findFirst({ where: { id, tenantId, kind }, select: { id: true } });
        if (!existing) throw new NotFoundException(`Registro não encontrado nesta escola: ${label.toLowerCase()}.`);
        await tx.schoolPerson.delete({ where: { id } });
        return { id, removed: true };
      });
    } catch (error) {
      rethrow(error);
    }
  }

  async listStudents(tenantId: string, query?: RegistryListQuery) {
    return this.listPeople(tenantId, "STUDENT", query);
  }

  async createStudent(body: Record<string, unknown>, tenantId: string, role: RegistryRole, userId: string) {
    return this.createPerson(body, tenantId, role, userId, "STUDENT", parseRegistryStudent);
  }

  async updateStudent(id: string, body: Record<string, unknown>, tenantId: string, role: RegistryRole) {
    return this.updatePerson(id, body, tenantId, role, "STUDENT", "Aluno", parseRegistryStudent);
  }

  async deleteStudent(id: string, tenantId: string, role: RegistryRole) {
    return this.deletePerson(id, tenantId, role, "STUDENT", "Aluno");
  }

  async listCourses(tenantId: string, query?: RegistryListQuery) {
    const { page, pageSize, search } = parseListQuery(query);
    const where: Prisma.SchoolCourseWhereInput = {
      tenantId,
      kind: "COURSE",
      ...(search
        ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { summary: { contains: search, mode: "insensitive" } },
            { level: { contains: search, mode: "insensitive" } },
          ],
        }
        : {}),
    };
    const total = await this.prisma.schoolCourse.count({ where });
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(page, pages);
    const items = await this.prisma.schoolCourse.findMany({
      where,
      orderBy: [{ active: "desc" }, { name: "asc" }],
      skip: (currentPage - 1) * pageSize,
      take: pageSize,
    });
    const courseIds = items.map((c) => c.id);
    const classes = courseIds.length ? await this.prisma.schoolClass.findMany({
      where: { tenantId, courseId: { in: courseIds } },
      select: { id: true, courseId: true },
    }) : [];
    const classIds = classes.map((c) => c.id);
    const enrollments = classIds.length ? await this.prisma.schoolEnrollment.findMany({
      where: { tenantId, classId: { in: classIds }, status: "ACTIVE" },
      select: { classId: true, studentId: true },
    }) : [];
    const classToCourse = new Map(classes.map((c) => [c.id, c.courseId]));
    const counts = new Map<string, Set<string>>();
    for (const e of enrollments) {
      const courseId = classToCourse.get(e.classId);
      if (!courseId) continue;
      const set = counts.get(courseId) || new Set<string>();
      set.add(e.studentId);
      counts.set(courseId, set);
    }
    const allStudentIds = Array.from(new Set(enrollments.map((e) => e.studentId)));
    const students = allStudentIds.length ? await this.prisma.schoolPerson.findMany({
      where: { tenantId, id: { in: allStudentIds }, kind: "STUDENT" },
      select: { id: true, name: true },
    }) : [];
    const studentNameById = new Map(students.map((st) => [st.id, st.name]));
    return {
      items: items.map((c) => {
        const ids = Array.from(counts.get(c.id) || []);
        return {
          ...c,
          enrolledStudents: ids.length,
          enrolledStudentList: ids.map((id) => ({ id, name: studentNameById.get(id) || "Aluno" })).slice(0, 100),
        };
      }),
      total, page: currentPage, pageSize, pages,
    };
  }

  async createCourse(body: Record<string, unknown>, tenantId: string, role: RegistryRole, userId: string) {
    assertManager(role);
    const data = parseRegistryCourse(body);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        return tx.schoolCourse.create({
          data: { tenantId, createdById: userId, kind: "COURSE", ...data },
        });
      });
    } catch (error) {
      rethrow(error);
    }
  }

  async updateCourse(id: string, body: Record<string, unknown>, tenantId: string, role: RegistryRole) {
    assertManager(role);
    assertUuid(id, "Curso");
    if (body?.tenantId !== undefined || body?.tenant_id !== undefined || body?.createdById !== undefined || body?.created_by_id !== undefined) {
      throw new BadRequestException("A identidade e a escola do registro não podem ser alteradas.");
    }
    const data = parseRegistryCourse(body);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const existing = await tx.schoolCourse.findFirst({ where: { id, tenantId, kind: "COURSE" }, select: { id: true } });
        if (!existing) throw new NotFoundException("Registro não encontrado nesta escola: curso.");
        return tx.schoolCourse.update({ where: { id }, data });
      });
    } catch (error) {
      rethrow(error);
    }
  }

  async deleteCourse(id: string, tenantId: string, role: RegistryRole) {
    assertManager(role);
    assertUuid(id, "Curso");
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const existing = await tx.schoolCourse.findFirst({ where: { id, tenantId, kind: "COURSE" }, select: { id: true } });
        if (!existing) throw new NotFoundException("Registro não encontrado nesta escola: curso.");
        await tx.schoolCourse.delete({ where: { id } });
        return { id, removed: true };
      });
    } catch (error) {
      rethrow(error);
    }
  }

  async listTeachers(tenantId: string, query?: RegistryListQuery) {
    return this.listPeople(tenantId, "TEACHER", query, (search) => [
      { formation: { contains: search, mode: "insensitive" } },
    ]);
  }

  async createTeacher(body: Record<string, unknown>, tenantId: string, role: RegistryRole, userId: string) {
    return this.createPerson(body, tenantId, role, userId, "TEACHER", parseRegistryTeacher);
  }

  async updateTeacher(id: string, body: Record<string, unknown>, tenantId: string, role: RegistryRole) {
    return this.updatePerson(id, body, tenantId, role, "TEACHER", "Professor", parseRegistryTeacher);
  }

  async deleteTeacher(id: string, tenantId: string, role: RegistryRole) {
    return this.deletePerson(id, tenantId, role, "TEACHER", "Professor");
  }
}
