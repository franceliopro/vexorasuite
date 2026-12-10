/**
 * Resolução de entitlements (módulos e limites) por empresa.
 *
 * Consumidores: criação de empresa (snapshot do plano), navegação do cliente,
 * catálogo de planos (slug do plano -> snapshot) e enforcement leve no backend.
 *
 * Regra fundamental: empresa SEM entitlements materializados (legado, pré-planos)
 * tem acesso total — a migração nunca tranca ninguém para fora do que já usava.
 */
import { canonicalPaymentProvider, type PaymentProvider } from "../operations/payment-providers";
import { modulesForSegment } from "../operations/business-templates";

export type { PaymentProvider } from "../operations/payment-providers";
export type Entitlements = {
  modules: string[];
  attendants: number;
  bots: number;
  iaLimit: number;
  iaTier: "eco" | "standard" | "basic";
  sites: number;
  socialAccounts: number;
  marketingPublishing: boolean;
  followups: boolean;
  finance: boolean;
  crm: boolean;
  dynamicSites: boolean;
  forms: boolean;
  paymentProvider: PaymentProvider;
};
export const FULL_ENTITLEMENTS: Entitlements = {
  modules: ["INBOX","CRM","AUTOMATION","CHANNELS","CALENDAR","TASKS","FINANCE","MARKETING","SITES","SETTINGS"],
  attendants: 999, bots: 99, iaLimit: 999999, iaTier: "standard", sites: 0, socialAccounts: 999,
  marketingPublishing: true, followups: true, finance: true, crm: true, dynamicSites: true, forms: true,
  paymentProvider: "ASAAS",
};
/** SCHOOL é opcional e nunca entra no snapshot padrão: apenas a administração Véxora o oferece. */
/** Catálogo de módulos ligáveis/desligáveis por empresa (cada menu é independente). */
export const MODULE_CATALOG = ["INBOX","CRM","AUTOMATION","CHANNELS","CALENDAR","TASKS","FINANCE","MARKETING","SITES","EMAIL","REPORTS","CATALOG","SCHOOL","PLANS","SETTINGS"] as const;
const ALL_MODULE_IDS = [...MODULE_CATALOG];
export function sanitizeModules(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.filter((m): m is string => typeof m === "string" && (MODULE_CATALOG as readonly string[]).includes(m)))];
}
/** Snapshot com exatamente os módulos escolhidos no wizard/edição (+ SETTINGS). */
export function entitlementsForModules(modules: string[], segmentId?: string, previous?: unknown, aiEnabled?: boolean): Record<string, unknown> {
  const chosen = [...new Set([...sanitizeModules(modules), "SETTINGS"])];
  const prev = previous && typeof previous === "object" && !Array.isArray(previous) ? previous as Record<string, unknown> : {};
  return {
    ...FULL_ENTITLEMENTS,
    ...prev,
    modules: chosen,
    finance: chosen.includes("FINANCE"),
    crm: chosen.includes("CRM"),
    marketingPublishing: chosen.includes("MARKETING"),
    dynamicSites: chosen.includes("SITES"),
    sites: chosen.includes("SITES") ? FULL_ENTITLEMENTS.sites : 0,
    // IA desligada até ser contratada: chatbot/automação não ligam IA sozinhos.
    iaLimit: aiEnabled === true ? (typeof prev.iaLimit === "number" && prev.iaLimit > 0 ? prev.iaLimit : FULL_ENTITLEMENTS.iaLimit) : aiEnabled === false ? 0 : (typeof prev.iaLimit === "number" ? prev.iaLimit : segmentId === "vehicle-tracking" ? 0 : FULL_ENTITLEMENTS.iaLimit),
    paymentProvider: canonicalPaymentProvider(prev.paymentProvider) || (segmentId === "school" ? "INFINITEPAY" : "ASAAS"),
  };
}
const bool = (value: unknown): boolean => value === true;
const num = (value: unknown, fallback: number): number => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback);
export function resolveEntitlements(raw: unknown): Entitlements {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return FULL_ENTITLEMENTS;
  const source = raw as Record<string, unknown>;
  const modules = Array.isArray(source.modules) ? source.modules.filter((m): m is string => typeof m === "string") : [];
  if (!modules.length) return FULL_ENTITLEMENTS;
  return {
    modules: [...new Set([...modules, "SETTINGS"])], // SETTINGS é sempre necessário para a própria empresa
    attendants: num(source.attendants, 0),
    bots: num(source.bots, 0),
    iaLimit: num(source.iaLimit ?? source.ia, 0),
    iaTier: ["eco", "basic", "standard"].includes(String(source.iaTier)) ? (source.iaTier as Entitlements["iaTier"]) : "standard",
    sites: num(source.sites, 0),
    socialAccounts: num(source.socialAccounts, 0),
    marketingPublishing: bool(source.marketingPublishing),
    followups: bool(source.followups),
    finance: bool(source.finance),
    crm: bool(source.crm),
    dynamicSites: bool(source.dynamic) || bool(source.dynamicSites),
    forms: bool(source.forms),
    paymentProvider: canonicalPaymentProvider(source.paymentProvider) || "ASAAS",
  };
}
/** Snapshot a partir do plans.limits jsonb + módulos derivados quando ausente. */
export function entitlementsFromPlanLimits(limits: Record<string, unknown> | null | undefined): Entitlements {
  const merged = limits && typeof limits === "object" ? { ...limits } : {};
  if (!Array.isArray(merged.modules)) merged.modules = FULL_ENTITLEMENTS.modules;
  return resolveEntitlements(merged);
}
/**
 * Módulos contratados por segmento entram no snapshot da empresa no ato do provisionamento.
 * Sem plano e sem módulos extras, a empresa permanece no modo legado (sem restrição materializada).
 * Segmento com módulos próprios (escolas) sem plano materializa SOMENTE os
 * módulos contratados do segmento — nada de CRM/Marketing/Sites herdados do
 * pacote genérico. Com plano, os módulos do plano são preservados e os do
 * segmento entram por cima, pois ambos foram contratados.
 */
export function entitlementsForSegment(
  limits: Record<string, unknown> | null | undefined,
  segmentId: string,
): Record<string, unknown> | null {
  const extras = modulesForSegment(segmentId);
  const hasPlanSnapshot = !!limits && typeof limits === "object" && Array.isArray((limits as Record<string, unknown>).modules);
  if (!extras.length && !hasPlanSnapshot) return null;
  if (!hasPlanSnapshot) {
    const modules = [...new Set([...extras, "SETTINGS"])];
    return {
      ...FULL_ENTITLEMENTS,
      modules,
      finance: modules.includes("FINANCE"),
      crm: modules.includes("CRM"),
      marketingPublishing: false,
      dynamicSites: false,
      sites: 0,
      iaLimit: segmentId === "vehicle-tracking" ? 0 : FULL_ENTITLEMENTS.iaLimit,
      paymentProvider: segmentId === "school" ? "INFINITEPAY" : "ASAAS",
    };
  }
  const base = { ...(limits as Record<string, unknown>) };
  const current = (base.modules as unknown[]).filter((m): m is string => typeof m === "string");
  return { ...base, modules: [...new Set([...current, "SETTINGS", ...extras])] };
}
/** Converte o snapshot salvo na empresa de volta para exibição/admin. */
export function entitlementsView(raw: unknown): Entitlements {
  return resolveEntitlements(raw);
}
/** true quando a empresa não tem restrição materializada (legado). */
export function hasNoEntitlementRestrictions(raw: unknown): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return true;
  const modules = (raw as Record<string, unknown>).modules;
  return !Array.isArray(modules) || modules.length === 0;
}
/** Quais módulos da Véxora a empresa pode ver/usar. PLATFORM é sempre total. */
export function allowedModulesOf(kind: string, raw: unknown, segmentId?: string): string[] {
  // A Véxora oferece SCHOOL aos clientes, mas não usa o módulo na própria empresa.
  if (kind === "PLATFORM") return ALL_MODULE_IDS.filter((module) => module !== "SCHOOL" && module !== "PLANS");
  // Marketing/Studio/Traffic/Browser são operação da agência: nem snapshot
  // antigo nem legado sem snapshot concede MARKETING a empresa cliente.
  const withoutAgency = (modules: string[]) => modules.filter((module) => module !== "MARKETING");
  // Legado sem snapshot de segmento conhecido não herda o pacote genérico:
  // vale o teto contratado do segmento (Rastreabem/Fermata/Faeter), sem
  // precisar materializar entitlements nem trancar os módulos reais.
  if (hasNoEntitlementRestrictions(raw) && segmentId) {
    const segmentModules = modulesForSegment(segmentId);
    if (segmentModules.length) return withoutAgency([...new Set([...segmentModules, "SETTINGS"])]);
  }
  return withoutAgency(resolveEntitlements(raw).modules);
}
/**
 * PLANOS é um módulo de plataforma, desligado por padrão para clientes.
 * Só entra na lista quando a administração Véxora libera explicitamente para o tenant.
 */
export const PLANS_MODULE = "PLANS";
export function hasPlansAccess(raw: unknown): boolean {
  return resolveEntitlements(raw).modules.includes(PLANS_MODULE);
}
/** Preserva os demais entitlements e só altera a permissão explícita de Planos e preços. */
export function withPlansAccess(raw: unknown, enabled: boolean): Record<string, unknown> {
  const source = raw && typeof raw === "object" && !Array.isArray(raw)
    ? { ...(raw as Record<string, unknown>) }
    : {};
  const current = Array.isArray(source.modules)
    ? source.modules.filter((m): m is string => typeof m === "string")
    : [...ALL_MODULE_IDS];
  const modules = enabled
    ? [...new Set([...current, "SETTINGS", PLANS_MODULE])]
    : [...new Set(current.filter((m) => m !== PLANS_MODULE).concat("SETTINGS"))];
  return { ...source, modules };
}
/** Mantém a liberação explícita quando um plano é (re)atribuído. */
export function preservePlansAccess(previousRaw: unknown, nextRaw: unknown): Record<string, unknown> {
  return withPlansAccess(nextRaw, hasPlansAccess(previousRaw));
}
/** Plataforma de pagamento de cada empresa; Asaas é o padrão recomendado até a Véxora escolher outra. */
export function paymentProviderOf(raw: unknown): PaymentProvider {
  const source = raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
  return canonicalPaymentProvider(source.paymentProvider) || "ASAAS";
}
/**
 * Escola acadêmica (Faeter) cobra por InfinitePay: empresa existente criada
 * sem provedor explícito nos entitlements não pode cair no padrão Asaas.
 * Escolha explícita sempre vence; os demais segmentos mantêm o padrão.
 */
export function paymentProviderForSegment(raw: unknown, segmentId?: string | null): PaymentProvider {
  const source = raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
  const explicit = canonicalPaymentProvider(source.paymentProvider);
  // Deny-by-default: escola acadêmica cobra por InfinitePay. Um "ASAAS"
  // materializado por backfill antigo não é escolha da empresa e nunca
  // pode vazar para a superfície da Faeter; Stripe explícito é preservado.
  if (segmentId === "school") return explicit === "STRIPE" ? "STRIPE" : "INFINITEPAY";
  if (explicit) return explicit;
  return "ASAAS";
}
/** Só altera a plataforma de pagamento escolhida, preservando todos os outros entitlements. */
export function withPaymentProvider(raw: unknown, provider: unknown): Record<string, unknown> {
  const canonical = canonicalPaymentProvider(provider);
  if (!canonical) throw Error("Plataforma de pagamento inválida.");
  const source = raw && typeof raw === "object" && !Array.isArray(raw)
    ? { ...(raw as Record<string, unknown>) }
    : {};
  return { ...source, paymentProvider: canonical };
}
/** Reatribuir plano nunca troca a plataforma de pagamento já escolhida pela Véxora. */
export function preservePaymentProvider(previousRaw: unknown, nextRaw: unknown): Record<string, unknown> {
  const source = nextRaw && typeof nextRaw === "object" && !Array.isArray(nextRaw)
    ? { ...(nextRaw as Record<string, unknown>) }
    : {};
  const previous = canonicalPaymentProvider(
    previousRaw && typeof previousRaw === "object" && !Array.isArray(previousRaw)
      ? (previousRaw as Record<string, unknown>).paymentProvider
      : null,
  );
  return { ...source, paymentProvider: previous || paymentProviderOf(source) };
}
