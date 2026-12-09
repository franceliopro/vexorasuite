/**
 * Compromissos locais da empresa (Appointment), independentes do Google Calendar.
 *
 * - CRUD sempre tenant-scoped: contato, conversa, departamento e responsável são
 *   validados dentro da empresa da sessão; nada de outra empresa é aceito nem lido.
 * - Lembrete persistente: `reminderAt` é calculado na criação/edição e o scheduler
 *   (`processDueReminders`) gera UMA tarefa (WorkTask) com dono e prazo, reivindicando
 *   a linha com updateMany condicional (`reminderSentAt: null`) — rodar duas vezes,
 *   ou em dois processos, não duplica. Cancelar/concluir/faltar encerra o lembrete
 *   (fecha a tarefa aberta, se já gerada) e o scheduler ignora status terminal.
 * - Follow-up automático: ao concluir ou registrar falta (NO_SHOW), gera UMA tarefa
 *   de follow-up com dono (responsável ou criador) e prazo, guardada em
 *   `followUpTaskId`; repetir a transição não duplica.
 * - As tarefas geradas entram no fluxo existente de tarefas/lembretes (push TASK_DUE
 *   do RemindersService), sem um segundo sistema de notificação.
 */
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

export const APPOINTMENT_STATUSES = ["SCHEDULED", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export const ACTIVE_STATUSES: AppointmentStatus[] = ["SCHEDULED", "CONFIRMED"];
export const TERMINAL_STATUSES: AppointmentStatus[] = ["COMPLETED", "CANCELLED", "NO_SHOW"];

/** Transições permitidas; status terminal é final (crie um novo compromisso). */
export const STATUS_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  SCHEDULED: ["CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"],
  CONFIRMED: ["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

const DEFAULT_REMINDER_MINUTES = 60;
const MAX_REMINDER_MINUTES = 7 * 24 * 60;
const FOLLOW_UP_DUE_HOURS: Record<string, number> = { NO_SHOW: 24, COMPLETED: 72 };

export type AppointmentActor = { tenantId: string; userId: string };

export type AppointmentInput = {
  contactId?: unknown;
  conversationId?: unknown;
  departmentId?: unknown;
  assigneeId?: unknown;
  title?: unknown;
  description?: unknown;
  location?: unknown;
  status?: unknown;
  source?: unknown;
  startsAt?: unknown;
  endsAt?: unknown;
  /** Minutos antes do início; `null` desliga o lembrete. Ausente = padrão (60). */
  reminderMinutesBefore?: unknown;
  followUpEnabled?: unknown;
};

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function optionalId(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return typeof value === "string" ? value : null;
}

function parseDate(value: unknown, label: string): Date {
  const date = value instanceof Date ? value : new Date(String(value ?? ""));
  if (!Number.isFinite(date.getTime())) throw new BadRequestException(`Informe um horário válido para ${label}.`);
  return date;
}

export function normalizeStatus(value: unknown): AppointmentStatus | null {
  const status = String(value ?? "").trim().toUpperCase();
  return (APPOINTMENT_STATUSES as readonly string[]).includes(status) ? (status as AppointmentStatus) : null;
}

export function normalizeReminderMinutes(value: unknown): number | null {
  if (value === undefined) return DEFAULT_REMINDER_MINUTES;
  if (value === null || value === "") return null;
  const minutes = Math.floor(Number(value));
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > MAX_REMINDER_MINUTES) {
    throw new BadRequestException("Lembrete deve ficar entre 0 e 10080 minutos antes do compromisso.");
  }
  return minutes;
}

export function reminderAtFor(startsAt: Date, reminderMinutesBefore: number | null): Date | null {
  if (reminderMinutesBefore === null) return null;
  return new Date(startsAt.getTime() - reminderMinutesBefore * 60_000);
}

const INCLUDE = {
  contact: { select: { id: true, name: true, phone: true, email: true } },
  conversation: { select: { id: true, channel: true, status: true, subject: true } },
  department: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true, email: true } },
} as const;

@Injectable()
export class AppointmentsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Valida vínculos dentro da empresa e resolve contato/departamento a partir da conversa. */
  private async resolveLinks(
    tenantId: string,
    input: AppointmentInput,
    existing?: { contactId: string | null; conversationId: string | null; departmentId: string | null; assigneeId: string | null },
  ) {
    let contactId = optionalId(input.contactId);
    let conversationId = optionalId(input.conversationId);
    let departmentId = optionalId(input.departmentId);
    const assigneeId = optionalId(input.assigneeId);
    if (contactId === undefined) contactId = existing?.contactId ?? null;
    if (conversationId === undefined) conversationId = existing?.conversationId ?? null;
    if (departmentId === undefined) departmentId = existing?.departmentId ?? null;

    if (conversationId) {
      const conversation = await this.prisma.conversation.findFirst({
        where: { id: conversationId, tenantId, deletedAt: null },
        select: { id: true, contactId: true, departmentId: true },
      });
      if (!conversation) throw new BadRequestException("Conversa não encontrada nesta empresa.");
      if (contactId && contactId !== conversation.contactId) {
        throw new BadRequestException("A conversa não pertence ao contato informado.");
      }
      contactId = conversation.contactId;
      if (departmentId === null && input.departmentId === undefined && !existing) {
        departmentId = conversation.departmentId;
      }
    }
    if (contactId) {
      const contact = await this.prisma.contact.findFirst({ where: { id: contactId, tenantId }, select: { id: true } });
      if (!contact) throw new BadRequestException("Contato não encontrado nesta empresa.");
    }
    if (departmentId) {
      const department = await this.prisma.department.findFirst({
        where: { id: departmentId, tenantId, isActive: true },
        select: { id: true },
      });
      if (!department) throw new BadRequestException("Departamento não encontrado nesta empresa.");
    }
    const resolvedAssignee = assigneeId === undefined ? (existing?.assigneeId ?? null) : assigneeId;
    if (resolvedAssignee) {
      const membership = await this.prisma.membership.findFirst({
        where: { tenantId, userId: resolvedAssignee, isActive: true },
        select: { id: true },
      });
      if (!membership) throw new BadRequestException("Responsável não pertence a esta empresa.");
    }
    return { contactId, conversationId, departmentId, assigneeId: resolvedAssignee };
  }

  async create(actor: AppointmentActor, input: AppointmentInput) {
    const startsAt = parseDate(input.startsAt, "o início");
    const endsAt = input.endsAt === undefined ? new Date(startsAt.getTime() + 60 * 60_000) : parseDate(input.endsAt, "o término");
    if (endsAt <= startsAt) throw new BadRequestException("O término deve ser depois do início.");
    const status = input.status === undefined ? "SCHEDULED" : normalizeStatus(input.status);
    if (!status || !ACTIVE_STATUSES.includes(status)) {
      throw new BadRequestException("Compromisso novo nasce agendado ou confirmado.");
    }
    const links = await this.resolveLinks(actor.tenantId, input);
    const reminderMinutesBefore = normalizeReminderMinutes(input.reminderMinutesBefore);
    const title = text(input.title, 200) || "Compromisso";
    const source = (text(input.source, 40) || "MANUAL").toUpperCase().replace(/[^A-Z0-9_]/g, "_");

    return this.prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.create({
        data: {
          tenantId: actor.tenantId,
          ...links,
          createdById: actor.userId,
          title,
          description: text(input.description, 4000),
          location: text(input.location, 500) || null,
          status,
          source,
          startsAt,
          endsAt,
          reminderMinutesBefore,
          reminderAt: reminderAtFor(startsAt, reminderMinutesBefore),
          followUpEnabled: input.followUpEnabled === undefined ? true : Boolean(input.followUpEnabled),
        },
        include: INCLUDE,
      });
      await tx.auditLog.create({
        data: {
          tenantId: actor.tenantId,
          userId: actor.userId,
          action: "appointment.created",
          entityType: "appointment",
          entityId: appointment.id,
          details: { title, status, source, startsAt: startsAt.toISOString(), contactId: links.contactId, conversationId: links.conversationId, assigneeId: links.assigneeId },
        },
      });
      return appointment;
    });
  }

  async list(
    actor: AppointmentActor,
    filters: { from?: unknown; to?: unknown; status?: unknown; contactId?: unknown; assigneeId?: unknown; limit?: unknown } = {},
  ) {
    const status = filters.status === undefined || filters.status === "" ? null : normalizeStatus(filters.status);
    if (filters.status && !status) throw new BadRequestException("Status de compromisso inválido.");
    const from = filters.from ? parseDate(filters.from, "o início do período") : null;
    const to = filters.to ? parseDate(filters.to, "o fim do período") : null;
    if (from && to && to <= from) throw new BadRequestException("Período inválido.");
    const limit = Math.min(Math.max(Math.floor(Number(filters.limit)) || 100, 1), 200);
    const rows = await this.prisma.appointment.findMany({
      where: {
        tenantId: actor.tenantId,
        ...(status ? { status } : {}),
        ...(filters.contactId ? { contactId: String(filters.contactId) } : {}),
        ...(filters.assigneeId ? { assigneeId: String(filters.assigneeId) } : {}),
        ...(from || to ? { startsAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}),
      },
      orderBy: { startsAt: "asc" },
      take: limit,
      include: INCLUDE,
    });
    return { appointments: rows };
  }

  async get(actor: AppointmentActor, id: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, tenantId: actor.tenantId },
      include: INCLUDE,
    });
    if (!appointment) throw new NotFoundException("Compromisso não encontrado nesta empresa.");
    return appointment;
  }

  async update(actor: AppointmentActor, id: string, input: AppointmentInput) {
    const existing = await this.prisma.appointment.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!existing) throw new NotFoundException("Compromisso não encontrado nesta empresa.");
    if (TERMINAL_STATUSES.includes(existing.status as AppointmentStatus)) {
      throw new BadRequestException("Compromisso encerrado não pode ser editado; crie um novo.");
    }
    if (input.status !== undefined) {
      const target = normalizeStatus(input.status);
      if (!target) throw new BadRequestException("Status de compromisso inválido.");
      if (target !== existing.status) return this.transition(actor, id, target);
    }
    const startsAt = input.startsAt === undefined ? existing.startsAt : parseDate(input.startsAt, "o início");
    const endsAt = input.endsAt === undefined ? existing.endsAt : parseDate(input.endsAt, "o término");
    if (endsAt <= startsAt) throw new BadRequestException("O término deve ser depois do início.");
    const links = await this.resolveLinks(actor.tenantId, input, existing);
    const reminderMinutesBefore =
      input.reminderMinutesBefore === undefined ? existing.reminderMinutesBefore : normalizeReminderMinutes(input.reminderMinutesBefore);
    const reminderAt = reminderAtFor(startsAt, reminderMinutesBefore);
    // Remarcar depois do lembrete gerado: fecha a tarefa antiga e rearma o lembrete,
    // para o scheduler gerar um novo no horário certo (sem duplicar o antigo).
    const rearmed =
      Boolean(existing.reminderSentAt) &&
      (startsAt.getTime() !== existing.startsAt.getTime() || reminderMinutesBefore !== existing.reminderMinutesBefore);

    return this.prisma.$transaction(async (tx) => {
      if (rearmed && existing.reminderTaskId) {
        await tx.workTask.updateMany({
          where: { id: existing.reminderTaskId, tenantId: actor.tenantId, status: { not: "DONE" } },
          data: { status: "DONE", completedAt: new Date() },
        });
      }
      const appointment = await tx.appointment.update({
        where: { id: existing.id },
        data: {
          ...links,
          title: input.title === undefined ? existing.title : text(input.title, 200) || existing.title,
          description: input.description === undefined ? existing.description : text(input.description, 4000),
          location: input.location === undefined ? existing.location : text(input.location, 500) || null,
          startsAt,
          endsAt,
          reminderMinutesBefore,
          reminderAt,
          ...(rearmed ? { reminderSentAt: null, reminderTaskId: null } : {}),
          followUpEnabled: input.followUpEnabled === undefined ? existing.followUpEnabled : Boolean(input.followUpEnabled),
        },
        include: INCLUDE,
      });
      await tx.auditLog.create({
        data: {
          tenantId: actor.tenantId,
          userId: actor.userId,
          action: "appointment.updated",
          entityType: "appointment",
          entityId: existing.id,
          details: { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), reminderRearmed: rearmed },
        },
      });
      return appointment;
    });
  }

  /**
   * Muda o status com efeitos colaterais idempotentes:
   * - terminal fecha a tarefa de lembrete aberta (o lembrete para);
   * - COMPLETED/NO_SHOW gera uma única tarefa de follow-up com dono e prazo.
   * Repetir a mesma transição devolve o compromisso sem duplicar nada.
   */
  async transition(actor: AppointmentActor, id: string, target: AppointmentStatus) {
    const existing = await this.prisma.appointment.findFirst({
      where: { id, tenantId: actor.tenantId },
      include: { contact: { select: { name: true } } },
    });
    if (!existing) throw new NotFoundException("Compromisso não encontrado nesta empresa.");
    if (existing.status === target) return this.get(actor, id);
    const allowed = STATUS_TRANSITIONS[existing.status as AppointmentStatus] ?? [];
    if (!allowed.includes(target)) {
      throw new BadRequestException(`Não é possível mudar de ${existing.status} para ${target}.`);
    }
    const now = new Date();
    const terminal = TERMINAL_STATUSES.includes(target);

    return this.prisma.$transaction(async (tx) => {
      // Reivindicação condicional: só quem muda o status a partir do estado lido
      // executa os efeitos; uma corrida perde e relê o estado final.
      const claimed = await tx.appointment.updateMany({
        where: { id: existing.id, tenantId: actor.tenantId, status: existing.status },
        data: {
          status: target,
          ...(target === "COMPLETED" ? { completedAt: now } : {}),
          ...(target === "CANCELLED" ? { cancelledAt: now } : {}),
          ...(target === "NO_SHOW" ? { noShowAt: now } : {}),
        },
      });
      if (!claimed.count) {
        const current = await tx.appointment.findFirst({ where: { id: existing.id, tenantId: actor.tenantId }, include: INCLUDE });
        if (current?.status === target) return current;
        throw new BadRequestException("O compromisso mudou de status ao mesmo tempo; atualize e tente de novo.");
      }
      if (terminal && existing.reminderTaskId) {
        await tx.workTask.updateMany({
          where: { id: existing.reminderTaskId, tenantId: actor.tenantId, status: { not: "DONE" } },
          data: { status: "DONE", completedAt: now },
        });
      }
      let followUpTaskId = existing.followUpTaskId;
      if ((target === "COMPLETED" || target === "NO_SHOW") && existing.followUpEnabled && !followUpTaskId) {
        const ownerId = existing.assigneeId ?? existing.createdById;
        const dueAt = new Date(now.getTime() + (FOLLOW_UP_DUE_HOURS[target] ?? 24) * 3600_000);
        const task = await tx.workTask.create({
          data: {
            tenantId: actor.tenantId,
            title: (target === "NO_SHOW"
              ? `Follow-up: ${existing.contact?.name ?? "cliente"} faltou — remarcar`
              : `Follow-up pós-compromisso: ${existing.title}`).slice(0, 180),
            description:
              `Compromisso "${existing.title}" (${existing.startsAt.toISOString()}) ` +
              (target === "NO_SHOW" ? "registrado como falta. Contatar para remarcar." : "concluído. Confirmar próximos passos com o cliente."),
            priority: target === "NO_SHOW" ? "HIGH" : "NORMAL",
            assigneeId: ownerId,
            createdById: actor.userId,
            contactId: existing.contactId,
            conversationId: existing.conversationId,
            dueAt,
          },
        });
        followUpTaskId = task.id;
        await tx.appointment.update({ where: { id: existing.id }, data: { followUpTaskId } });
      }
      await tx.auditLog.create({
        data: {
          tenantId: actor.tenantId,
          userId: actor.userId,
          action: "appointment.status_changed",
          entityType: "appointment",
          entityId: existing.id,
          details: { from: existing.status, to: target, followUpTaskId },
        },
      });
      return tx.appointment.findFirst({ where: { id: existing.id, tenantId: actor.tenantId }, include: INCLUDE });
    });
  }

  /** DELETE é cancelamento (preserva histórico, lembrete e follow-up auditáveis). */
  async remove(actor: AppointmentActor, id: string) {
    const appointment = await this.transition(actor, id, "CANCELLED");
    return { ok: true, cancelled: true, appointment };
  }

  /**
   * Varredura do scheduler: gera a tarefa de lembrete dos compromissos ativos cujo
   * `reminderAt` venceu. Idempotente por reivindicação condicional em `reminderSentAt`.
   * Lembrete de compromisso que já começou expira sem tarefa (não vira ruído atrasado
   * nem trava a fila). Status terminal nunca gera lembrete.
   */
  async processDueReminders(now = new Date(), limit = 100) {
    const take = Math.min(Math.max(Math.floor(limit) || 100, 1), 500);
    const expired = await this.prisma.appointment.updateMany({
      where: {
        status: { in: ACTIVE_STATUSES },
        reminderAt: { not: null, lte: now },
        reminderSentAt: null,
        startsAt: { lte: now },
      },
      data: { reminderSentAt: now },
    });
    const candidates = await this.prisma.appointment.findMany({
      where: {
        status: { in: ACTIVE_STATUSES },
        reminderAt: { not: null, lte: now },
        reminderSentAt: null,
        startsAt: { gt: now },
      },
      orderBy: { reminderAt: "asc" },
      take,
      include: { contact: { select: { name: true } } },
    });
    let created = 0;
    let skipped = 0;
    for (const candidate of candidates) {
      const done = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.appointment.updateMany({
          where: {
            id: candidate.id,
            tenantId: candidate.tenantId,
            status: { in: ACTIVE_STATUSES },
            reminderSentAt: null,
          },
          data: { reminderSentAt: now },
        });
        if (!claimed.count) return false;
        const task = await tx.workTask.create({
          data: {
            tenantId: candidate.tenantId,
            title: `Lembrete: ${candidate.title}`.slice(0, 180),
            description:
              `Compromisso às ${candidate.startsAt.toISOString()}` +
              (candidate.contact?.name ? ` com ${candidate.contact.name}` : "") +
              (candidate.location ? ` · ${candidate.location}` : "") +
              ". Confirmar presença com o cliente.",
            priority: "HIGH",
            assigneeId: candidate.assigneeId ?? candidate.createdById,
            createdById: candidate.createdById,
            contactId: candidate.contactId,
            conversationId: candidate.conversationId,
            dueAt: candidate.startsAt,
          },
        });
        await tx.appointment.update({ where: { id: candidate.id }, data: { reminderTaskId: task.id } });
        await tx.auditLog.create({
          data: {
            tenantId: candidate.tenantId,
            action: "appointment.reminder_task_created",
            entityType: "appointment",
            entityId: candidate.id,
            details: { reminderTaskId: task.id, startsAt: candidate.startsAt.toISOString() },
          },
        });
        return true;
      });
      if (done) created += 1;
      else skipped += 1;
    }
    return { candidates: candidates.length, created, skipped, expired: expired.count };
  }
}
