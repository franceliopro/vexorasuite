import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaService } from "../prisma/prisma.service";
import { AsaasService } from "./asaas.service";

/**
 * A constraint `school_people_asaas_sync_check` aceita apenas PENDING, LINKED e FAILED.
 * O vocabulário do contato (ASAAS_SYNCED) não vale aqui: gravar fora da lista faz o
 * Postgres recusar o INSERT/UPDATE e a importação responde 500 sem explicar nada.
 */
function allowedSchoolAsaasSyncStatuses(): string[] {
  const sql = readFileSync(
    join(process.cwd(), "prisma/migrations/20261128160000_music_school_simplified_records/migration.sql"),
    "utf8",
  );
  const match = /school_people_asaas_sync_check[\s\S]{0,200}?IN \(([^)]+)\)/.exec(sql);
  if (!match) throw new Error("Constraint school_people_asaas_sync_check não encontrada na migração.");
  return [...match[1]!.matchAll(/'([^']+)'/g)].map((item) => item[1]!);
}

describe("AsaasService.syncCustomersAsStudents", () => {
  function setup(existingStudents: Array<Record<string, unknown>>, customers: Array<Record<string, unknown>>) {
    const created: Array<Record<string, unknown>> = [];
    const updated: Array<Record<string, unknown>> = [];
    const prisma = {
      schoolPerson: {
        findMany: jest.fn().mockResolvedValue(existingStudents),
        create: jest.fn((args: { data: Record<string, unknown> }) => { created.push(args.data); return Promise.resolve(args.data); }),
        update: jest.fn((args: { data: Record<string, unknown> }) => { updated.push(args.data); return Promise.resolve(args.data); }),
      },
      $transaction: jest.fn((callback: (client: unknown) => unknown) => callback(prisma)),
    } as unknown as PrismaService;
    const service = new AsaasService(prisma);
    jest.spyOn(service as any, "credentials").mockResolvedValue({ key: "k", sandbox: true });
    jest.spyOn(service as any, "request").mockResolvedValue({ data: customers, hasMore: false });
    return { service, prisma, created, updated };
  }

  it("importa clientes do Asaas como alunos tenant-scoped sem criar fonte paralela", async () => {
    const { service, created } = setup([], [
      { id: "cus_1", name: "Francelio Alves da Silva", email: "F@x.com", cpfCnpj: "123.456.789-00", mobilePhone: "(65) 99999-9999", address: "Rua A", addressNumber: "10", cityName: "Cuiabá", state: "MT" },
      { id: "cus_2", name: "   ", email: "vazio@x.com" },
    ]);
    const result = await service.syncCustomersAsStudents("tenant-1", "user-1");
    expect(result.total).toBe(2);
    expect(result.created).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.environment).toBe("SANDBOX");
    expect(created).toHaveLength(1);
    const student = created[0]!;
    expect(student.tenantId).toBe("tenant-1");
    expect(student.createdById).toBe("user-1");
    expect(student.kind).toBe("STUDENT");
    expect(student.name).toBe("Francelio Alves da Silva");
    expect(student.email).toBe("F@x.com");
    expect(student.cpf).toBe("12345678900");
    expect(student.asaasCustomerId).toBe("cus_1");
    expect(student.asaasSyncStatus).toBe("LINKED");
  });

  it("não duplica por nome igual e reconcilia por asaasCustomerId", async () => {
    const existing = [{
      id: "stu_1", tenantId: "tenant-1", kind: "STUDENT", name: "Mateus Lima", email: null, phone: null, cpf: null,
      addressLine: null, active: true, metadata: {}, asaasCustomerId: "cus_9",
    }];
    const { service, created } = setup(existing, [{ id: "cus_9", name: "Mateus Lima" }]);
    const result = await service.syncCustomersAsStudents("tenant-1", "user-1");
    expect(result.created).toBe(0);
    expect(created).toHaveLength(0);
    expect(result.unchanged + result.updated).toBe(1);
  });

  it("nunca mescla quando dois alunos batem no mesmo dado (ambíguo)", async () => {
    const dup = (id: string) => ({ id, tenantId: "tenant-1", kind: "STUDENT", name: "Mateus Lima", email: null, phone: null, cpf: "11122233344", addressLine: null, active: true, metadata: {}, asaasCustomerId: null });
    const { service, created } = setup([dup("a"), dup("b")], [{ id: "cus_x", name: "Mateus Lima", email: null, phone: null, cpfCnpj: "111.222.333-44" }]);
    const result = await service.syncCustomersAsStudents("tenant-1", "user-1");
    expect(result.ambiguous).toBe(1);
    expect(result.created).toBe(0);
    expect(created).toHaveLength(0);
  });

  it("grava somente valores aceitos pela constraint do banco, na criação e na atualização", async () => {
    const allowed = allowedSchoolAsaasSyncStatuses();
    expect(allowed).toEqual(expect.arrayContaining(["PENDING", "LINKED", "FAILED"]));
    const existing = [{
      id: "stu_1", tenantId: "tenant-1", kind: "STUDENT", name: "Mateus Lima", email: null, phone: null, cpf: null,
      addressLine: null, active: true, metadata: {}, asaasCustomerId: null,
    }];
    const { service, created, updated } = setup(existing, [
      { id: "cus_9", name: "Mateus Lima", email: "mateus@x.com" },
      { id: "cus_10", name: "Novo Aluno", email: "novo@x.com" },
    ]);
    await service.syncCustomersAsStudents("tenant-1", "user-1");
    const written = [...created, ...updated].map((row) => row.asaasSyncStatus);
    expect(written.length).toBeGreaterThan(0);
    for (const status of written) {
      expect(allowed).toContain(status);
    }
  });
});
