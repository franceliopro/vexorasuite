import { PrismaClient } from "./generated/prisma/client";
import { createPrismaAdapter } from "./prisma/adapter";
import { touchWorkerHeartbeat } from "./worker-heartbeat";
import {
  claimNextBrowserTask,
  finishBrowserTask,
  type BrowserQueueDb,
} from "./modules/browser-agent/browser-queue";
import { runBrowserTask } from "./modules/browser-agent/browser-runner";
import { createPlaywrightDriver } from "./modules/browser-agent/playwright-driver";

/**
 * Browser-worker: processo separado, sem porta exposta, env mínima
 * (DATABASE_URL + intervalo). Consome a fila Postgres de browser_tasks,
 * uma tarefa por vez por réplica, somente leitura.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const db = prisma as unknown as BrowserQueueDb;
const intervalMs = Math.max(1000, Number(process.env.BROWSER_WORKER_INTERVAL_MS || 3000));
const workerId = process.env.WORKER_ID || process.env.HOSTNAME || "browser-worker";

async function processOne(): Promise<boolean> {
  const task = await claimNextBrowserTask(db, workerId);
  if (!task) return false;
  const id = String(task.id);
  try {
    const driver = await createPlaywrightDriver();
    const outcome = await runBrowserTask(
      {
        url: String(task.url),
        objective: String(task.objective),
        approvedAt: (task.approvedAt as Date | null) ?? null,
      },
      driver,
    );
    await finishBrowserTask(db, id, workerId, outcome.status, {
      result: outcome.result,
      evidence: outcome.evidence,
      error: null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha na navegação.";
    await finishBrowserTask(db, id, workerId, "FAILED", { error: message.slice(0, 500) }).catch(
      () => undefined,
    );
  }
  return true;
}

async function shutdown(signal: string): Promise<void> {
  console.log("Browser worker encerrando (" + signal + ").");
  await prisma.$disconnect();
  process.exit(0);
}
process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

async function main(): Promise<void> {
  await prisma.$connect();
  console.log("Browser worker ativo (intervalo " + intervalMs + "ms, somente leitura).");
  while (true) {
    await touchWorkerHeartbeat().catch(() => undefined);
    let worked = false;
    try {
      worked = await processOne();
    } catch (error) {
      console.error("Falha no ciclo do browser worker:", error);
    }
    if (!worked) await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

if (typeof require !== "undefined" && require.main === module) {
  void main().catch(async (error) => {
    console.error("Browser worker não pôde iniciar:", error);
    await prisma.$disconnect();
    process.exit(1);
  });
}
