/**
 * Tabela única de rotas, menus e permissões da Véxora (Fatia 0).
 *
 * Fonte consumida pelo menu lateral, pela guarda de rota da página inicial e
 * pelos testes de contrato. Antes, o menu, o mapa rótulo→módulo e a lista de
 * rotas válidas viviam separados em page.tsx e divergiam: rótulo sem entrada
 * no mapa era visível para qualquer empresa e rota desconhecida caía num
 * placeholder "em preparação".
 *
 * Regras preservadas:
 * - Empresa legada sem entitlements materializados (allowedModules vazio ou
 *   ausente) mantém acesso total aos módulos comuns; SCHOOL e PLANS são
 *   capacidades explícitas e nunca aparecem sem liberação.
 * - SCHOOL/PLANS não aparecem para a empresa PLATFORM.
 * - Admin da plataforma enxerga os módulos comuns, mas não faz SCHOOL/PLANS
 *   reaparecerem num cliente que não os contratou.
 * - Provedor financeiro: só o contratado aparece (Asaas/InfinitePay/Stripe).
 */

export type RouteAccess = {
  /** Módulo contratado exigido (entitlement), ou null para rota sempre aberta. */
  module: string | null;
  /** Alternativas: basta um destes módulos contratados (ex.: Documentos via CRM ou SCHOOL). */
  anyModule?: string[];
  /** Provedor de pagamento exigido, quando a rota é de um provedor específico. */
  provider?: string;
  /** Só a empresa PLATFORM (Véxora agência); nunca cliente. */
  platformOnly?: boolean;
  /** false para item de menu que só agrupa filhos e não abre tela própria. */
  renderable: boolean;
};

export const ROUTE_ACCESS: Record<string, RouteAccess> = {
  "Visão geral": { module: null, renderable: true },
  "Atendimento": { module: "INBOX", renderable: true },
  "CRM": { module: "CRM", renderable: true },
  "Calendários": { module: "CALENDAR", renderable: true },
  "Agenda": { module: "CALENDAR", renderable: true },
  "Cadastros": { module: "SCHOOL", renderable: true },
  "Alunos": { module: "SCHOOL", renderable: true },
  "Cursos": { module: "SCHOOL", renderable: true },
  "Professores": { module: "SCHOOL", renderable: true },
  "Painel do professor": { module: "SCHOOL", renderable: true },
  "Prova da matéria": { module: "SCHOOL", renderable: true },
  "Área do aluno": { module: "SCHOOL", renderable: true },
  "Matrículas": { module: "SCHOOL", renderable: true },
  "Tarefas": { module: "TASKS", renderable: true },
  "Relatórios": { module: "REPORTS", renderable: true },
  "Automação": { module: "AUTOMATION", renderable: false },
  "Chatbots": { module: "AUTOMATION", renderable: true },
  "Workflows": { module: "AUTOMATION", renderable: true },
  "Agentes de IA": { module: "AUTOMATION", renderable: true },
  "Financeiro": { module: "FINANCE", renderable: true },
  "Gestão": { module: "FINANCE", renderable: true },
  "Asaas": { module: "FINANCE", provider: "ASAAS", renderable: true },
  "InfinitePay": { module: "FINANCE", provider: "INFINITEPAY", renderable: true },
  "Stripe": { module: "FINANCE", provider: "STRIPE", renderable: true },
  "Documentos": { module: "CRM", anyModule: ["CRM", "SCHOOL"], renderable: true },
  "Atendentes": { module: "SETTINGS", renderable: true },
  "Clientes": { module: "SETTINGS", renderable: true },
  "Conexões": { module: "CHANNELS", renderable: true },
  "Canais e integrações": { module: "CHANNELS", renderable: true },
  "Catálogo": { module: "CATALOG", renderable: true },
  "Curso": { module: "CATALOG", renderable: true },
  "Planos e preços": { module: "PLANS", renderable: true },
  "Configurações": { module: "SETTINGS", renderable: true },
  "Véxora Studio": { module: "MARKETING", renderable: false, platformOnly: true },
  "E-mails": { module: "EMAIL", renderable: true },
  "Biblioteca de referências": { module: "SETTINGS", renderable: true },
  "Referências criativas": { module: "SETTINGS", renderable: true },
  "Google Drive": { module: "SETTINGS", renderable: true },
};

export type NavigationChildDef = { label: string; target?: string; icon: string };
export type NavigationItemDef = {
  label: string;
  target?: string;
  icon: string;
  children?: NavigationChildDef[];
  external?: boolean;
  url?: string;
};

/** Menu padrão; perfis de segmento (ex.: escola) trazem o próprio menu da API,
 *  mas todos os alvos precisam existir em ROUTE_ACCESS. */
export const NAVIGATION_GROUPS: { section: string; items: NavigationItemDef[] }[] = [
  { section: "OPERAÇÃO", items: [
    { label: "Visão geral", icon: "layout-dashboard" },
    { label: "Atendimento", icon: "messages" },
    { label: "CRM", icon: "users" },
    { label: "Calendários", icon: "calendar" },
    { label: "Cadastros", icon: "graduation-cap" },
    { label: "Tarefas", icon: "tasks" },
    { label: "Relatórios", icon: "chart" },
  ] },
  { section: "RESULTADOS", items: [
    { label: "Automação", icon: "workflow", children: [
      { label: "Chatbots", icon: "sparkles" },
      { label: "Workflows", icon: "workflow" },
      { label: "Agentes de IA", icon: "sparkles" },
    ] },
    { label: "Financeiro", icon: "wallet", children: [
      { label: "Asaas", icon: "wallet" },
      { label: "InfinitePay", icon: "sparkles" },
      { label: "Stripe", icon: "globe" },
    ] },
    { label: "Documentos", icon: "file-text" },
  ] },
  { section: "ADMINISTRAÇÃO", items: [
    { label: "Atendentes", icon: "users" },
    { label: "Conexões", icon: "share" },
    { label: "Catálogo", icon: "package" },
    { label: "Curso", icon: "graduation-cap" },
    { label: "Planos e preços", icon: "sparkles" },
    { label: "Configurações", icon: "settings" },
    { label: "Véxora Studio", icon: "layout-dashboard", external: true, url: "https://studio.vexorasuite.com.br" },
  ] },
];

export type AccessContext = {
  allowedModules?: string[] | null;
  isPlatformAdmin?: boolean;
  tenantKind?: string | null;
  paymentProvider?: string | null;
};

const EXPLICIT_CAPABILITIES = new Set(["SCHOOL", "PLANS", "REPORTS", "CATALOG", "EMAIL"]);

export function isKnownRoute(label: string): boolean {
  return Object.prototype.hasOwnProperty.call(ROUTE_ACCESS, label);
}

/** O item pode aparecer no menu para esta empresa/usuário? Rota desconhecida: não. */
export function canSeeRoute(label: string, context: AccessContext): boolean {
  const access = ROUTE_ACCESS[label];
  if (!access) return false;
  if (access.platformOnly) return context.tenantKind === "PLATFORM";
  if (!access.module) return true;
  if (!providerVisible(label, context.paymentProvider)) return false;
  const allowed = context.allowedModules || [];
  if (access.anyModule?.length) {
    if (context.tenantKind !== "PLATFORM" && access.anyModule.some((m) => allowed.includes(m))) return true;
    if (context.isPlatformAdmin === true) return true;
    if (!allowed.length) return true;
    return false;
  }
  if (EXPLICIT_CAPABILITIES.has(access.module)) {
    return context.tenantKind !== "PLATFORM" && allowed.includes(access.module);
  }
  if (context.isPlatformAdmin === true) return true;
  // Legado sem entitlements materializados: acesso total aos módulos comuns.
  if (!allowed.length) return true;
  return allowed.includes(access.module);
}

/** A rota pode ser aberta (existe, é tela de verdade e está contratada)? */
export function canOpenRoute(label: string, context: AccessContext): boolean {
  const access = ROUTE_ACCESS[label];
  if (!access || !access.renderable) return false;
  return canSeeRoute(label, context) && providerVisible(label, context.paymentProvider);
}

/** Só o provedor financeiro contratado aparece; rota sem provedor sempre passa. */
export function providerVisible(label: string, paymentProvider?: string | null): boolean {
  const provider = ROUTE_ACCESS[label]?.provider;
  if (!provider) return true;
  return Boolean(paymentProvider) && provider === paymentProvider;
}

export function providerForRoute(label: string): string | null {
  return ROUTE_ACCESS[label]?.provider ?? null;
}

/** Alvos que o parâmetro ?module= pode pedir: rotas conhecidas e abríveis. */
export function knownRouteTargets(): string[] {
  return Object.keys(ROUTE_ACCESS).filter((label) => ROUTE_ACCESS[label]!.renderable);
}
