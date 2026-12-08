/**
 * Fundação de pessoa/lead único (Fatia 0) — funções puras, sem banco.
 *
 * Reaproveita os modelos existentes: Contact (source + metadata),
 * ContactIdentity (provedor + ID externo), Conversation (responsável),
 * WorkTask (próxima ação humana), Payment e AuditLog (linha do tempo).
 * Nenhuma migração destrutiva: origem/UTM/consentimento vivem em
 * metadata.leadOrigin / metadata.attribution / metadata.consent até uma
 * fatia posterior decidir colunas próprias com os dados reais materializados.
 */
import { normalizeAttribution, type AttributionInput } from "./lead-attribution-normalizer";

export function normalizePhoneDigits(phone?: string | null): string | null {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export function normalizeEmail(email?: string | null): string | null {
  const value = String(email || "").trim().toLowerCase();
  return value && value.includes("@") ? value : null;
}

export type LeadIdentityInput = {
  phone?: string | null;
  email?: string | null;
  externalId?: string | null;
};

/** Chaves determinísticas de dedupe, sempre tenant-scoped por quem consulta. */
export function leadIdentityKeys(input: LeadIdentityInput): string[] {
  const keys: string[] = [];
  const externalId = String(input.externalId || "").trim();
  if (externalId) keys.push(`external:${externalId}`);
  const phone = normalizePhoneDigits(input.phone);
  if (phone) keys.push(`phone:${phone}`);
  const email = normalizeEmail(input.email);
  if (email) keys.push(`email:${email}`);
  return keys;
}

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

/**
 * Aplica atribuição/consentimento ao metadata sem apagar o primeiro toque:
 * a primeira atribuição com evidência é preservada; toques seguintes entram
 * como lastTouch. Consentimento só muda com booleano explícito — nunca é
 * inferido de UTM, clique ou origem.
 */
export function applyLeadAttribution(
  metadata: unknown,
  input: { attribution?: AttributionInput | null; consent?: boolean | null; source?: string | null },
  now: Date = new Date(),
): JsonRecord {
  const current = asRecord(metadata);
  const next: JsonRecord = { ...current };
  const normalized = input.attribution ? normalizeAttribution(input.attribution) : null;
  if (normalized?.hasEvidence) {
    const touch = { ...normalized, recordedAt: now.toISOString() };
    const existing = asRecord(current.attribution);
    if (existing.hasEvidence === true) {
      next.attribution = { ...existing, lastTouch: touch };
    } else {
      next.attribution = touch;
    }
    if (!next.leadOrigin && normalized.origin !== "unknown") {
      next.leadOrigin = { source: normalized.origin };
    }
  }
  if (typeof input.consent === "boolean") {
    next.consent = {
      status: input.consent ? "granted" : "denied",
      recordedAt: now.toISOString(),
      ...(input.source ? { source: input.source } : {}),
    };
  }
  return next;
}

export type LeadTimelineEvent = {
  id: string;
  kind: "audit" | "conversation" | "task" | "payment";
  at: string;
  title: string;
  details: JsonRecord;
};

type TimelineInput = {
  audit?: Array<{ id: string; action: string; createdAt: Date; details?: unknown }>;
  conversations?: Array<{
    id: string;
    status: string;
    channel: string;
    createdAt: Date;
    assigneeName?: string | null;
  }>;
  tasks?: Array<{
    id: string;
    title: string;
    status: string;
    dueAt?: Date | null;
    createdAt: Date;
    assigneeId?: string | null;
  }>;
  payments?: Array<{ id: string; status?: string | null; createdAt: Date }>;
};

/**
 * Linha do tempo única do lead a partir dos registros que já existem.
 * Ordenada do mais recente para o mais antigo; nada é inventado — evento sem
 * registro correspondente simplesmente não aparece.
 */
export function buildLeadTimeline(input: TimelineInput): LeadTimelineEvent[] {
  const events: LeadTimelineEvent[] = [];
  for (const row of input.audit || []) {
    events.push({
      id: `audit:${row.id}`,
      kind: "audit",
      at: row.createdAt.toISOString(),
      title: row.action,
      details: asRecord(row.details),
    });
  }
  for (const row of input.conversations || []) {
    events.push({
      id: `conversation:${row.id}`,
      kind: "conversation",
      at: row.createdAt.toISOString(),
      title: "conversation.opened",
      details: {
        status: row.status,
        channel: row.channel,
        ...(row.assigneeName ? { assignee: row.assigneeName } : {}),
      },
    });
  }
  for (const row of input.tasks || []) {
    events.push({
      id: `task:${row.id}`,
      kind: "task",
      at: row.createdAt.toISOString(),
      title: "task.created",
      details: {
        title: row.title,
        status: row.status,
        ...(row.dueAt ? { dueAt: row.dueAt.toISOString() } : {}),
        ...(row.assigneeId ? { assigneeId: row.assigneeId } : {}),
      },
    });
  }
  for (const row of input.payments || []) {
    events.push({
      id: `payment:${row.id}`,
      kind: "payment",
      at: row.createdAt.toISOString(),
      title: "payment.recorded",
      details: { ...(row.status ? { status: row.status } : {}) },
    });
  }
  return events.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}

/**
 * Próxima ação derivada apenas de fato real: tarefa aberta mais próxima do
 * vencimento. Sem tarefa aberta, não há próxima ação inventada.
 */
export function nextLeadAction(
  tasks: Array<{ id: string; title: string; status: string; dueAt?: Date | null; assigneeId?: string | null }>,
): { taskId: string; title: string; dueAt: string | null; assigneeId: string | null } | null {
  const open = tasks
    .filter((task) => !["DONE", "COMPLETED", "CANCELLED"].includes(task.status.toUpperCase()))
    .sort((a, b) => {
      const aTime = a.dueAt ? a.dueAt.getTime() : Number.POSITIVE_INFINITY;
      const bTime = b.dueAt ? b.dueAt.getTime() : Number.POSITIVE_INFINITY;
      return aTime - bTime || a.id.localeCompare(b.id);
    });
  const first = open[0];
  if (!first) return null;
  return {
    taskId: first.id,
    title: first.title,
    dueAt: first.dueAt ? first.dueAt.toISOString() : null,
    assigneeId: first.assigneeId ?? null,
  };
}
