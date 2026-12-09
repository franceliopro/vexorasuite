import {
  BROWSER_TASK_LIMITS,
  GATE_REASONS,
  boundedScreenshot,
  detectGate,
  truncateText,
  type PageSignals,
} from "./browser-task-policy";

/**
 * Driver de página somente-leitura. A interface propositalmente NÃO expõe
 * click/type/submit: nesta fundação o worker só navega (GET), lê e fotografa.
 */
export interface ReadOnlyPageDriver {
  goto(url: string): Promise<{ finalUrl: string; httpStatus: number | null }>;
  signals(): Promise<PageSignals>;
  extract(): Promise<{ title: string; text: string; links: { text: string; href: string }[] }>;
  screenshotBase64(): Promise<string | null>;
  close(): Promise<void>;
}

export type BrowserRunOutcome =
  | { status: "DONE"; result: Record<string, unknown>; evidence: Record<string, unknown> }
  | { status: "WAITING_APPROVAL"; result: Record<string, unknown>; evidence: Record<string, unknown> };

export async function runBrowserTask(
  task: { url: string; objective: string; approvedAt: Date | null },
  driver: ReadOnlyPageDriver,
): Promise<BrowserRunOutcome> {
  try {
    const navigation = await driver.goto(task.url);
    const signals = await driver.signals();
    const gate = detectGate(signals);
    const extracted = await driver.extract();
    const screenshot = boundedScreenshot(await driver.screenshotBase64().catch(() => null));
    const evidence: Record<string, unknown> = {
      finalUrl: navigation.finalUrl,
      httpStatus: navigation.httpStatus,
      title: truncateText(extracted.title, 300),
      gate,
      signals,
      screenshotJpegBase64: screenshot,
      capturedAt: new Date().toISOString(),
    };
    const result: Record<string, unknown> = {
      objective: task.objective,
      finalUrl: navigation.finalUrl,
      title: truncateText(extracted.title, 300),
      text: truncateText(extracted.text),
      links: extracted.links.slice(0, BROWSER_TASK_LIMITS.linksMax),
      gate,
    };
    // Parada obrigatória: sem aprovação registrada, barreira encerra a rodada.
    // Com aprovação, conclui apenas a leitura do visível — sem interagir.
    if (gate && !task.approvedAt) {
      return {
        status: "WAITING_APPROVAL",
        result: { ...result, waitingReason: GATE_REASONS[gate] },
        evidence,
      };
    }
    if (gate) result.gateAcknowledgedByApproval = true;
    return { status: "DONE", result, evidence };
  } finally {
    await driver.close().catch(() => undefined);
  }
}
