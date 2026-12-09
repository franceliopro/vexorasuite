/**
 * Política pura do agente de navegador somente-leitura.
 *
 * Invariantes desta fundação (não relaxar sem nova fatia aprovada):
 * - só navega em HTTPS público (o guarda SSRF/DNS roda no serviço e no worker);
 * - nunca submete formulário, faz login, resolve CAPTCHA, publica ou compra;
 * - formulário/login/CAPTCHA => parada obrigatória em WAITING_APPROVAL;
 * - aprovação registrada autoriza apenas CONTINUAR a leitura do que já está
 *   visível sem interação — não autoriza a ação externa barrada.
 */
export type BrowserTaskStatus =
  | "QUEUED"
  | "RUNNING"
  | "WAITING_APPROVAL"
  | "DONE"
  | "FAILED"
  | "CANCELLED";

export const BROWSER_TASK_LIMITS = {
  objectiveMax: 500,
  urlMax: 2048,
  approvalNoteMax: 500,
  textMax: 8000,
  linksMax: 50,
  /** Screenshot JPEG em base64 dentro de evidence JSON; acima disso é descartado. */
  screenshotBase64Max: 400_000,
  navigationTimeoutMs: 30_000,
  staleRunningMs: 10 * 60_000,
} as const;

const TRANSITIONS: Record<BrowserTaskStatus, readonly BrowserTaskStatus[]> = {
  QUEUED: ["RUNNING", "CANCELLED"],
  RUNNING: ["WAITING_APPROVAL", "DONE", "FAILED", "CANCELLED", "QUEUED"],
  WAITING_APPROVAL: ["QUEUED", "CANCELLED"],
  DONE: [],
  FAILED: [],
  CANCELLED: [],
};

export function canTransition(from: BrowserTaskStatus, to: BrowserTaskStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function cleanObjective(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("Informe o objetivo da navegação.");
  const objective = value.trim();
  if (objective.length > BROWSER_TASK_LIMITS.objectiveMax)
    throw new Error(`O objetivo excede ${BROWSER_TASK_LIMITS.objectiveMax} caracteres.`);
  return objective;
}

/** Validação sintática; a resolução DNS/IP público é do guarda SSRF compartilhado. */
export function cleanBrowserUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("Informe a URL para navegar.");
  const raw = value.trim();
  if (raw.length > BROWSER_TASK_LIMITS.urlMax) throw new Error("A URL é longa demais.");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("URL inválida. Use https://…");
  }
  if (url.protocol !== "https:") throw new Error("A navegação do agente aceita somente https://");
  if (url.username || url.password) throw new Error("A URL não pode conter usuário ou senha.");
  if (!url.hostname.includes(".")) throw new Error("Host inválido.");
  return url.toString();
}

export type PageSignals = {
  hasPasswordField: boolean;
  formCount: number;
  hasSubmitControl: boolean;
  captchaMarkers: string[];
};

export type BrowserGate = "LOGIN" | "CAPTCHA" | "FORM";

export function detectGate(signals: PageSignals): BrowserGate | null {
  if (signals.captchaMarkers.length > 0) return "CAPTCHA";
  if (signals.hasPasswordField) return "LOGIN";
  if (signals.formCount > 0 && signals.hasSubmitControl) return "FORM";
  return null;
}

export const GATE_REASONS: Record<BrowserGate, string> = {
  LOGIN: "A página pede login. O agente parou sem digitar credenciais.",
  CAPTCHA: "A página exibe CAPTCHA/verificação humana. O agente parou sem tentar resolver.",
  FORM: "A página tem formulário com envio. O agente parou sem submeter nada.",
};

export function truncateText(value: string, max: number = BROWSER_TASK_LIMITS.textMax): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Mantém o screenshot só se couber no orçamento da evidência JSON. */
export function boundedScreenshot(base64: string | null | undefined): string | null {
  if (!base64 || base64.length > BROWSER_TASK_LIMITS.screenshotBase64Max) return null;
  return base64;
}
