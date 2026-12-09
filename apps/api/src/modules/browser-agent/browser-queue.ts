import { BROWSER_TASK_LIMITS, type BrowserTaskStatus } from "./browser-task-policy";

/** Superfície mínima do Prisma usada pela fila (facilita teste unitário). */
export interface BrowserQueueDb {
  $queryRaw<T>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T>;
  browserTask: {
    findUnique(args: unknown): Promise<Record<string, unknown> | null>;
    updateMany(args: unknown): Promise<{ count: number }>;
  };
}

/**
 * Claim atômico de UMA tarefa (browser é pesado; concorrência = réplicas).
 * Recupera RUNNING órfã (worker morto) após o prazo de stale.
 */
export async function claimNextBrowserTask(
  db: BrowserQueueDb,
  workerId: string,
): Promise<Record<string, unknown> | null> {
  const staleSeconds = Math.floor(BROWSER_TASK_LIMITS.staleRunningMs / 1000);
  const rows = await db.$queryRaw<{ id: string }[]>`
    WITH candidate AS (
      SELECT id FROM browser_tasks
      WHERE status = 'QUEUED'
         OR (status = 'RUNNING' AND locked_at < NOW() - (${staleSeconds} * INTERVAL '1 second'))
      ORDER BY created_at ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    UPDATE browser_tasks AS task
    SET status = 'RUNNING', locked_by = ${workerId}, locked_at = NOW(),
        started_at = COALESCE(task.started_at, NOW()), attempts = task.attempts + 1,
        updated_at = NOW()
    FROM candidate
    WHERE task.id = candidate.id
    RETURNING task.id
  `;
  const id = rows[0]?.id;
  if (!id) return null;
  return db.browserTask.findUnique({ where: { id } });
}

/**
 * Grava o desfecho só se a tarefa continua RUNNING sob este worker —
 * um cancelamento durante a navegação vence o resultado do worker.
 */
export async function finishBrowserTask(
  db: BrowserQueueDb,
  id: string,
  workerId: string,
  status: Extract<BrowserTaskStatus, "DONE" | "FAILED" | "WAITING_APPROVAL">,
  data: Record<string, unknown>,
): Promise<boolean> {
  const updated = await db.browserTask.updateMany({
    where: { id, status: "RUNNING", lockedBy: workerId },
    data: {
      status,
      ...data,
      lockedBy: null,
      lockedAt: null,
      finishedAt: status === "WAITING_APPROVAL" ? null : new Date(),
    },
  });
  return updated.count === 1;
}
