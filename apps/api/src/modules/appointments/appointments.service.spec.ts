import { BadRequestException, NotFoundException } from "@nestjs/common";
import { AppointmentsService, normalizeReminderMinutes, reminderAtFor } from "./appointments.service";
import { routeModules } from "../../auth/module-policy";

const TENANT = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const CONTACT = "44444444-4444-4444-8444-444444444444";
const APPT = "55555555-5555-4555-8555-555555555555";
const actor = { tenantId: TENANT, userId: USER };
const START = new Date("2026-12-10T14:00:00.000Z");

function baseAppointment(overrides: Record<string, any> = {}) {
  return {
    id: APPT,
    tenantId: TENANT,
    contactId: CONTACT,
    conversationId: null,
    departmentId: null,
    assigneeId: USER,
    createdById: USER,
    title: "Reunião com lead",
    description: "",
    location: null,
    status: "SCHEDULED",
    source: "MANUAL",
    startsAt: START,
    endsAt: new Date(START.getTime() + 3600_000),
    reminderMinutesBefore: 60,
    reminderAt: new Date(START.getTime() - 3600_000),
    reminderSentAt: null,
    reminderTaskId: null,
    followUpEnabled: true,
    followUpTaskId: null,
    contact: { name: "Ana" },
    ...overrides,
  };
}

function setup(overrides: Record<string, any> = {}) {
  const prisma: any = {
    appointment: {
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: APPT, ...data })),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(baseAppointment()),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ ...baseAppointment(), ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    contact: { findFirst: jest.fn().mockResolvedValue({ id: CONTACT }) },
    conversation: { findFirst: jest.fn().mockResolvedValue(null) },
    department: { findFirst: jest.fn().mockResolvedValue(null) },
    membership: { findFirst: jest.fn().mockResolvedValue({ id: "m-1" }) },
    workTask: {
      create: jest.fn().mockResolvedValue({ id: "task-1" }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn().mockImplementation(async (fn: any) => fn(prisma)),
    ...overrides,
  };
  return { service: new AppointmentsService(prisma), prisma };
}

describe("appointments locais", () => {
  it("rota exige módulo CALENDAR", () => {
    expect(routeModules("/api/appointments", "GET")).toEqual(["CALENDAR"]);
    expect(routeModules(`/api/appointments/${APPT}/status`, "POST")).toEqual(["CALENDAR"]);
  });

  it("calcula reminderAt e valida minutos de lembrete", () => {
    expect(reminderAtFor(START, 60)?.toISOString()).toBe("2026-12-10T13:00:00.000Z");
    expect(reminderAtFor(START, null)).toBeNull();
    expect(normalizeReminderMinutes(undefined)).toBe(60);
    expect(normalizeReminderMinutes(null)).toBeNull();
    expect(() => normalizeReminderMinutes(-1)).toThrow(BadRequestException);
    expect(() => normalizeReminderMinutes(999999)).toThrow(BadRequestException);
  });

  it("cria tenant-scoped com lembrete persistente e auditoria", async () => {
    const { service, prisma } = setup();
    const created: any = await service.create(actor, {
      contactId: CONTACT,
      title: "Reunião com lead",
      startsAt: START.toISOString(),
      assigneeId: USER,
    });
    expect(created.tenantId).toBe(TENANT);
    expect(created.reminderAt.toISOString()).toBe("2026-12-10T13:00:00.000Z");
    expect(created.endsAt.toISOString()).toBe("2026-12-10T15:00:00.000Z");
    expect(prisma.contact.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: CONTACT, tenantId: TENANT } }),
    );
    expect(prisma.membership.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tenantId: TENANT, userId: USER }) }),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: "appointment.created" }) }),
    );
  });

  it("rejeita vínculo de outra empresa e horário inválido", async () => {
    const { service, prisma } = setup();
    prisma.contact.findFirst.mockResolvedValue(null);
    await expect(
      service.create(actor, { contactId: CONTACT, startsAt: START.toISOString() }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const other = setup();
    await expect(
      other.service.create(actor, { startsAt: START.toISOString(), endsAt: START.toISOString() }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(other.service.create(actor, { startsAt: "não-é-data" })).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      other.service.create(actor, { startsAt: START.toISOString(), status: "COMPLETED" }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("conversa define contato e departamento; contato divergente é rejeitado", async () => {
    const { service, prisma } = setup();
    prisma.conversation.findFirst.mockResolvedValue({ id: "conv-1", contactId: CONTACT, departmentId: "dept-1" });
    prisma.department.findFirst.mockResolvedValue({ id: "dept-1" });
    const created: any = await service.create(actor, { conversationId: "conv-1", startsAt: START.toISOString() });
    expect(created.contactId).toBe(CONTACT);
    expect(created.departmentId).toBe("dept-1");

    await expect(
      service.create(actor, { conversationId: "conv-1", contactId: "outro-contato", startsAt: START.toISOString() }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("lista e leitura são tenant-scoped", async () => {
    const { service, prisma } = setup();
    await service.list(actor, { status: "SCHEDULED", from: "2026-12-10T00:00:00.000Z" });
    expect(prisma.appointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tenantId: TENANT, status: "SCHEDULED" }) }),
    );
    prisma.appointment.findFirst.mockResolvedValue(null);
    await expect(service.get(actor, APPT)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.list(actor, { status: "INVENTADO" })).rejects.toBeInstanceOf(BadRequestException);
  });

  it("scheduler gera uma única tarefa de lembrete (idempotente)", async () => {
    const { service, prisma } = setup();
    const now = new Date(START.getTime() - 30 * 60_000);
    prisma.appointment.findMany.mockResolvedValue([baseAppointment()]);
    prisma.appointment.updateMany
      .mockResolvedValueOnce({ count: 0 }) // expiração de vencidos
      .mockResolvedValueOnce({ count: 1 }); // reivindicação
    const first = await service.processDueReminders(now);
    expect(first).toMatchObject({ candidates: 1, created: 1, skipped: 0 });
    expect(prisma.workTask.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ tenantId: TENANT, assigneeId: USER, contactId: CONTACT, dueAt: START }),
      }),
    );
    expect(prisma.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { reminderTaskId: "task-1" } }),
    );

    // Segunda varredura: reivindicação falha (já enviado) e nada duplica.
    prisma.workTask.create.mockClear();
    prisma.appointment.updateMany.mockResolvedValue({ count: 0 });
    const second = await service.processDueReminders(now);
    expect(second).toMatchObject({ created: 0, skipped: 1 });
    expect(prisma.workTask.create).not.toHaveBeenCalled();
  });

  it("cancelar fecha a tarefa de lembrete e não gera follow-up", async () => {
    const { service, prisma } = setup();
    prisma.appointment.findFirst
      .mockResolvedValueOnce(baseAppointment({ reminderTaskId: "task-reminder" }))
      .mockResolvedValue(baseAppointment({ status: "CANCELLED", reminderTaskId: "task-reminder" }));
    await service.transition(actor, APPT, "CANCELLED");
    expect(prisma.workTask.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "task-reminder", tenantId: TENANT }),
        data: expect.objectContaining({ status: "DONE" }),
      }),
    );
    expect(prisma.workTask.create).not.toHaveBeenCalled();
  });

  it("no-show gera follow-up com dono e prazo de 24h; repetir não duplica", async () => {
    const { service, prisma } = setup();
    prisma.appointment.findFirst
      .mockResolvedValueOnce(baseAppointment())
      .mockResolvedValue(baseAppointment({ status: "NO_SHOW", followUpTaskId: "task-1" }));
    const before = Date.now();
    await service.transition(actor, APPT, "NO_SHOW");
    const taskData = prisma.workTask.create.mock.calls[0][0].data;
    expect(taskData.assigneeId).toBe(USER);
    expect(taskData.contactId).toBe(CONTACT);
    expect(taskData.dueAt.getTime()).toBeGreaterThanOrEqual(before + 24 * 3600_000 - 1000);
    expect(prisma.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { followUpTaskId: "task-1" } }),
    );

    prisma.workTask.create.mockClear();
    await service.transition(actor, APPT, "NO_SHOW"); // mesmo status: idempotente
    expect(prisma.workTask.create).not.toHaveBeenCalled();
  });

  it("concluir gera follow-up; transição inválida e edição de encerrado são rejeitadas", async () => {
    const { service, prisma } = setup();
    prisma.appointment.findFirst
      .mockResolvedValueOnce(baseAppointment({ status: "CONFIRMED" }))
      .mockResolvedValue(baseAppointment({ status: "COMPLETED", followUpTaskId: "task-1" }));
    await service.transition(actor, APPT, "COMPLETED");
    expect(prisma.workTask.create).toHaveBeenCalledTimes(1);

    prisma.appointment.findFirst.mockResolvedValue(baseAppointment({ status: "COMPLETED" }));
    await expect(service.transition(actor, APPT, "SCHEDULED")).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update(actor, APPT, { title: "Novo título" })).rejects.toBeInstanceOf(BadRequestException);
  });

  it("remarcar após lembrete gerado fecha a tarefa antiga e rearma", async () => {
    const { service, prisma } = setup();
    prisma.appointment.findFirst.mockResolvedValue(
      baseAppointment({ reminderSentAt: new Date(), reminderTaskId: "task-old" }),
    );
    const later = new Date(START.getTime() + 24 * 3600_000);
    await service.update(actor, APPT, { startsAt: later.toISOString(), endsAt: new Date(later.getTime() + 3600_000).toISOString() });
    expect(prisma.workTask.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: "task-old" }) }),
    );
    expect(prisma.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ reminderSentAt: null, reminderTaskId: null }),
      }),
    );
  });
});
