import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "../../generated/prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { parseRegistryCourse, parseRegistryStudent, parseRegistryTeacher } from "./school-registry.rules";

type RegistryRole = string;

function isManager(role: RegistryRole): boolean {
  return ["OWNER", "ADMIN", "MANAGER"].includes(role);
}

function assertManager(role: RegistryRole) {
  if (!isManager(role)) throw new ForbiddenException("Somente responsáveis pela empresa podem gerenciar cadastros escolares.");
}

function assertUuid(id: string, label: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id || "")) {
    throw new BadRequestException(`${label} inválido.`);
  }
}

function rethrow(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new BadRequestException("Já existe um cadastro com esses dados nesta empresa.");
  }
  if (error instanceof BadRequestException || error instanceof ForbiddenException || error instanceof NotFoundException) throw error;
  throw new BadRequestException(error instanceof Error ? error.message : "Não foi possível concluir esta operação.");
}

@Injectable()
export class SchoolRegistryService {
  constructor(private readonly prisma: PrismaService) {}

  private async lockTenant(tx: Prisma.TransactionClient, tenantId: string) {
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
  }

  async listStudents(tenantId: string) {
    const items = await this.prisma.schoolRegistryStudent.findMany({
      where: { tenantId },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      take: 500,
    });
    return { items };
  }

  async createStudent(body: Record<string, unknown>, tenantId: string, role: RegistryRole, userId: string) {
    assertManager(role);
    const data = parseRegistryStudent(body);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        return tx.schoolRegistryStudent.create({
          data: { tenantId, createdById: userId, ...data },
        });
      });
    } catch (error) {
      rethrow(error);
    }
  }

  async updateStudent(id: string, body: Record<string, unknown>, tenantId: string, role: RegistryRole) {
    assertManager(role);
    assertUuid(id, "Aluno");
    if (body?.tenantId !== undefined || body?.tenant_id !== undefined || body?.createdById !== undefined || body?.created_by_id !== undefined) {
      throw new BadRequestException("A identidade e a empresa do registro não podem ser alteradas.");
    }
    const data = parseRegistryStudent(body);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const existing = await tx.schoolRegistryStudent.findFirst({ where: { id, tenantId }, select: { id: true } });
        if (!existing) throw new NotFoundException("Registro não encontrado nesta empresa: aluno.");
        return tx.schoolRegistryStudent.update({ where: { id }, data });
      });
    } catch (error) {
      rethrow(error);
    }
  }

  async deleteStudent(id: string, tenantId: string, role: RegistryRole) {
    assertManager(role);
    assertUuid(id, "Aluno");
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const existing = await tx.schoolRegistryStudent.findFirst({ where: { id, tenantId }, select: { id: true } });
        if (!existing) throw new NotFoundException("Registro não encontrado nesta empresa: aluno.");
        await tx.schoolRegistryStudent.delete({ where: { id } });
        return { id, removed: true };
      });
    } catch (error) {
      rethrow(error);
    }
  }

  async listCourses(tenantId: string) {
    const items = await this.prisma.schoolRegistryCourse.findMany({
      where: { tenantId },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      take: 500,
    });
    return { items };
  }

  async createCourse(body: Record<string, unknown>, tenantId: string, role: RegistryRole, userId: string) {
    assertManager(role);
    const data = parseRegistryCourse(body);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        return tx.schoolRegistryCourse.create({
          data: { tenantId, createdById: userId, ...data },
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
      throw new BadRequestException("A identidade e a empresa do registro não podem ser alteradas.");
    }
    const data = parseRegistryCourse(body);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const existing = await tx.schoolRegistryCourse.findFirst({ where: { id, tenantId }, select: { id: true } });
        if (!existing) throw new NotFoundException("Registro não encontrado nesta empresa: curso.");
        return tx.schoolRegistryCourse.update({ where: { id }, data });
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
        const existing = await tx.schoolRegistryCourse.findFirst({ where: { id, tenantId }, select: { id: true } });
        if (!existing) throw new NotFoundException("Registro não encontrado nesta empresa: curso.");
        await tx.schoolRegistryCourse.delete({ where: { id } });
        return { id, removed: true };
      });
    } catch (error) {
      rethrow(error);
    }
  }

  async listTeachers(tenantId: string) {
    const items = await this.prisma.schoolRegistryTeacher.findMany({
      where: { tenantId },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      take: 500,
    });
    return { items };
  }

  async createTeacher(body: Record<string, unknown>, tenantId: string, role: RegistryRole, userId: string) {
    assertManager(role);
    const data = parseRegistryTeacher(body);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        return tx.schoolRegistryTeacher.create({ data: { tenantId, createdById: userId, ...data } });
      });
    } catch (error) {
      rethrow(error);
    }
  }

  async updateTeacher(id: string, body: Record<string, unknown>, tenantId: string, role: RegistryRole) {
    assertManager(role);
    assertUuid(id, "Professor");
    if (body?.tenantId !== undefined || body?.tenant_id !== undefined || body?.createdById !== undefined || body?.created_by_id !== undefined) {
      throw new BadRequestException("A identidade e a empresa do registro não podem ser alteradas.");
    }
    const data = parseRegistryTeacher(body);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const existing = await tx.schoolRegistryTeacher.findFirst({ where: { id, tenantId }, select: { id: true } });
        if (!existing) throw new NotFoundException("Registro não encontrado nesta empresa: professor.");
        return tx.schoolRegistryTeacher.update({ where: { id }, data });
      });
    } catch (error) {
      rethrow(error);
    }
  }

  async deleteTeacher(id: string, tenantId: string, role: RegistryRole) {
    assertManager(role);
    assertUuid(id, "Professor");
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockTenant(tx, tenantId);
        const existing = await tx.schoolRegistryTeacher.findFirst({ where: { id, tenantId }, select: { id: true } });
        if (!existing) throw new NotFoundException("Registro não encontrado nesta empresa: professor.");
        await tx.schoolRegistryTeacher.delete({ where: { id } });
        return { id, removed: true };
      });
    } catch (error) {
      rethrow(error);
    }
  }
}
