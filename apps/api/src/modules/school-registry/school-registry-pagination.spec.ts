import { PrismaService } from "../../prisma/prisma.service";
import { DEFAULT_LIST_PAGE_SIZE, LIST_PAGE_SIZES, SchoolRegistryService } from "./school-registry.service";

/** Lista de alunos/professores/cursos é paginada no servidor, com tamanho vindo da tela. */
describe("SchoolRegistryService listas paginadas", () => {
  function setup(personTotal: number, courseTotal = 0) {
    const prisma = {
      schoolPerson: {
        count: jest.fn().mockResolvedValue(personTotal),
        findMany: jest.fn().mockResolvedValue([]),
      },
      schoolCourse: {
        count: jest.fn().mockResolvedValue(courseTotal),
        findMany: jest.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;
    const service = new SchoolRegistryService(prisma);
    return { service, prisma: prisma as unknown as { schoolPerson: { count: jest.Mock; findMany: jest.Mock }; schoolCourse: { count: jest.Mock; findMany: jest.Mock } } };
  }

  it("começa em 30 por página e informa total, páginas e restante", async () => {
    const { service, prisma } = setup(120);
    const result = await service.listStudents("tenant-1");
    expect(LIST_PAGE_SIZES).toEqual([30, 60, 90, 120]);
    expect(DEFAULT_LIST_PAGE_SIZE).toBe(30);
    expect(result).toMatchObject({ total: 120, page: 1, pageSize: 30, pages: 4 });
    expect(prisma.schoolPerson.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 0, take: 30 }));
  });

  it("respeita a página e o tamanho escolhidos pela pessoa", async () => {
    const { service, prisma } = setup(120);
    const result = await service.listStudents("tenant-1", { page: "2", pageSize: "60" });
    expect(result).toMatchObject({ page: 2, pageSize: 60, pages: 2 });
    expect(prisma.schoolPerson.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 60, take: 60 }));
  });

  it("não aceita tamanho fora da lista nem página inválida", async () => {
    const { service, prisma } = setup(120);
    const result = await service.listStudents("tenant-1", { page: "0", pageSize: "1000" });
    expect(result).toMatchObject({ page: 1, pageSize: DEFAULT_LIST_PAGE_SIZE });
    expect(prisma.schoolPerson.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: DEFAULT_LIST_PAGE_SIZE }));
  });

  it("página acima do total volta para a última página existente", async () => {
    const { service, prisma } = setup(5);
    const result = await service.listStudents("tenant-1", { page: "9", pageSize: "30" });
    expect(result).toMatchObject({ page: 1, pages: 1, total: 5 });
    expect(prisma.schoolPerson.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 0 }));
  });

  it("busca no servidor por nome, contato e CPF sem pontuação", async () => {
    const { service, prisma } = setup(1);
    await service.listStudents("tenant-1", { search: "123.456.789-00" });
    const where = prisma.schoolPerson.count.mock.calls[0]![0].where;
    expect(where.tenantId).toBe("tenant-1");
    expect(where.kind).toBe("STUDENT");
    expect(where.OR).toEqual(expect.arrayContaining([
      { name: { contains: "123.456.789-00", mode: "insensitive" } },
      { cpf: { contains: "12345678900" } },
    ]));
  });

  it("professores também são paginados e a busca inclui formação", async () => {
    const { service, prisma } = setup(40);
    const result = await service.listTeachers("tenant-1", { page: "2", pageSize: "30", search: "piano" });
    expect(result).toMatchObject({ total: 40, page: 2, pageSize: 30, pages: 2 });
    const where = prisma.schoolPerson.count.mock.calls[0]![0].where;
    expect(where.kind).toBe("TEACHER");
    expect(where.OR).toEqual(expect.arrayContaining([{ formation: { contains: "piano", mode: "insensitive" } }]));
  });

  it("cursos usam a mesma paginação", async () => {
    const { service, prisma } = setup(0, 31);
    const result = await service.listCourses("tenant-1", { pageSize: "30" });
    expect(result).toMatchObject({ total: 31, pages: 2, page: 1, pageSize: 30 });
    expect(prisma.schoolCourse.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 0, take: 30 }));
  });
});
