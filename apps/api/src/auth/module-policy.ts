/**
 * WORDPRESS permanece apenas como chave histórica de negação: product-scope bloqueia
 * todas as rotas /api/wordpress e os testes/e2e validam que a negação funciona.
 * Remover a chave faria o bloqueio silencioso e quebraria a política de acesso.
 * EMAIL continua ativo como módulo do canal de e-mail; não é escopo retired.
 */
export const MODULES = [
  "INBOX",
  "CRM",
  "CALENDAR",
  "TASKS",
  "AUTOMATION",
  "MARKETING",
  "SITES",
  "WORDPRESS",
  "EMAIL",
  "FINANCE",
  "CHANNELS",
  "SETTINGS",
  "SCHOOL",
  "PLANS",
  "REPORTS",
  "CATALOG",
] as const;
export type ModuleKey = (typeof MODULES)[number];
/**
 * Sentinela de negação para rota autenticada sem mapeamento explícito.
 * Não é um módulo contratável: nenhum entitlement/permissão a contém, então o
 * AuthGuard nega a rota em vez de herdá-la para quem tem SETTINGS. Rotas novas
 * precisam declarar seu módulo em routeModules() antes de ficarem acessíveis.
 */
export const UNKNOWN_ROUTE_MODULE = "__UNKNOWN_ROUTE__";
export const administrative = (role: string) =>
  role === "OWNER" || role === "ADMIN";
export function moduleSelection(value: unknown): ModuleKey[] {
  if (
    !Array.isArray(value) ||
    value.length > MODULES.length ||
    value.some((v) => !MODULES.includes(v as ModuleKey))
  )
    throw Error("Seleção de módulos inválida.");
  return [...new Set(value)] as ModuleKey[];
}
export function effectiveModules(
  role: string,
  individual: readonly string[],
  departments: { modules: string[]; isActive?: boolean }[],
  inherited: readonly string[] = [],
  denied: readonly string[] = [],
): string[] {
  if (administrative(role)) return MODULES.filter(m=>!denied.includes(m));
  const permitted = new Set(
    departments.filter((d) => d.isActive !== false).flatMap((d) => d.modules),
  );
  return [...new Set([...individual,...inherited])].filter(
    (m) => MODULES.includes(m as ModuleKey) && permitted.has(m) && !denied.includes(m),
  );
}
export function routeModules(path: string, method: string): string[] {
  const p = path
    .replace(/^\/api\//, "")
    .replace(/^\//, "")
    .split("?")[0]!;
  // Submissão pública de formulário de site publicado: o visitante não tem sessão.
  // O service valida publicação, bloco, honeypot e limite de taxa antes de gravar.
  if (/^public\/(?:flows|sites|design-approvals|site-assets)(?:\/|$)/.test(p)) return [];
  if (/^api\/public\/reviews(?:\/|$)/.test(p)) return [];
  if (/^health(?:\/|$)/.test(p)) return [];
  // Matrícula escolar pública: o token do link é a única credencial do visitante e
  // a assinatura usa token por signatário e o webhook legado é autenticado por segredo. Nenhuma sessão é necessária.
  if (/^school-enrollments\/(?:public(?:\/|$)|webhook(?:\/|$))/.test(p)) return [];
  if (/^school-teacher\/presentation-public(?:\/|$)/.test(p)) return [];
  // Vitrine pública: o token substitui a sessão e limita o escopo ao catálogo do tenant.
  if (/^public\/storefront(?:\/|$)/.test(p)) return [];
  if (/^(auth\/|profile(?:\/|$))/.test(p)) return [];
  if (/^wordpress(?:\/|$)/.test(p)) return ["WORDPRESS"];
  if (/^department-resources\/context$/.test(p) && method === "GET") return ["INBOX","CRM","CALENDAR","MARKETING","TASKS"];
  // Leitura da marca é necessária em qualquer módulo que exiba o cabeçalho/sidebar;
  // a rota continua autenticada e limitada ao tenant da sessão.
  // A gravação fica restrita a quem administra a empresa (SETTINGS/MARKETING/CRM),
  // sem transformar o módulo INBOX em porta de edição da identidade visual.
  if (/^contacts\/brand-settings/.test(p))
    return method === "GET"
      ? []
      : ["SETTINGS", "MARKETING", "CRM"];
  if (/^contacts\/profile-config/.test(p))
    return ["INBOX", "CRM", "SETTINGS", "MARKETING"];
  if(/^contacts\/[^/]+\/(profile|history|timeline)$/.test(p))return ['INBOX','CRM'];
  if (/^reports(?:\/|$)/.test(p)) return ["REPORTS"];
  if (/^catalog(?:\/|$)|^catalog-images(?:\/|$)/.test(p)) return ["CATALOG", "CRM", "SCHOOL"];
  if (/^contacts(?:\/|$)|^crm(?:\/|$)/.test(p)) return ["CRM"];
  // Fichas e contratos também são capacidade da escola, sem conceder o módulo CRM.
  if (/^documents(?:\/|$)/.test(p)) return ["CRM", "SCHOOL"];
  if (/^track(?:\/|$)/.test(p)) return ["INBOX"];
  if (/^conversations(?:\/|$)|^events$|^overview$|^service-protocols/.test(p))
    return ["INBOX"];
  if (/^departments(?:\/|$)/.test(p) && method === "GET")
    return ["INBOX", "CRM", "SETTINGS", "AUTOMATION"];
  // Planos e preços é capacidade da plataforma: cliente só acessa quando liberado por entitlements.
  if (/^billing(?:\/|$)/.test(p)) return ["PLANS"];
  if (/^plans(?:\/|$)/.test(p)) return ["PLANS"];
  if (/^departments(?:\/|$)|^team(?:\/|$)/.test(p)) return ["SETTINGS"];
  // O atalho escolar de WhatsApp usa apenas criação, QR Code e status desta conexão.
  if (/^channels\/waha(?:\/|$)/.test(p) && method === "POST") return ["SCHOOL", "CHANNELS"];
  if (/^channels\/[^/]+\/(?:qr|status)(?:\/|$)/.test(p) && method === "GET") return ["SCHOOL", "CHANNELS"];
  if (/^channels(?:\/|$)/.test(p) && method === "GET")
    return ["INBOX", "AUTOMATION", "MARKETING", "CHANNELS"];
  if (/^channels(?:\/|$)/.test(p)) return ["CHANNELS"];
  if (/^integrations\/google\/calendar(?:\/|$)/.test(p)) return ["CALENDAR"];
  // Rotas escolares legadas exigem o módulo opcional SCHOOL; não herdam CALENDAR.
  if (/^music-school(?:\/|$)/.test(p)) return ["SCHOOL"];
  // Gestão escolar é módulo à parte: empresas sem SCHOOL não veem nem chamam estas rotas.
  if (/^school(?:\/|$)/.test(p)) return ["SCHOOL"];
  // Cadastro escolar dedicado: alunos e cursos próprios do tenant, sem contatos genéricos.
  if (/^school-registry(?:\/|$)/.test(p)) return ["SCHOOL"];
  // Painel do professor/provas (acadêmica): sem mapeamento caía em UNKNOWN e
  // negava até a Faeter; o segmento é travado no segment-policy.
  if (/^school-teacher(?:\/|$)/.test(p)) return ["SCHOOL"];
  // Configuração de links/modelos de matrícula também exige SCHOOL e é tenant-scoped.
  if (/^school-enrollments(?:\/|$)/.test(p)) return ["SCHOOL"];
  // Painel do professor e prova do aluno: mesmo módulo SCHOOL. Só o controle
  // público da apresentação (pareamento por código) fica anônimo, acima.
  if (/^school-(?:teacher|library)(?:\/|$)/.test(p)) return ["SCHOOL"];
  if (/^calendar|^google-calendar/.test(p)) return ["CALENDAR"];
  // Agenda local (Appointment) usa o mesmo módulo da agenda Google.
  if (/^appointments(?:\/|$)/.test(p)) return ["CALENDAR"];
  if (/^tasks(?:\/|$)/.test(p)) return ["TASKS"];
  // Geração de imagem por bloco já existia sob MARKETING antes do módulo SITES; manter a
  // alternativa evita quebrar empresas que já usam esse endpoint.
  if (/^sites\/[^/]+\/blocks\/[^/]+\/ai-image$/.test(p)) return ["SITES", "MARKETING"];
  // O Drive/file manager é usado pelo segmento escolar, por sites e por configurações.
  if (/^sites\/assets(?:\/|$)/.test(p)) return ["SCHOOL", "SITES", "SETTINGS"];
  // Criador, editor, domínio e publicação exigem o módulo SITES (igual ao menu da UI).
  if (/^sites(?:\/|$)/.test(p)) return ["SITES"];
  if (/^mail(?:\/|$)/.test(p)) return ["EMAIL"];
  // Compartilhamento da vitrine é leitura permitida a atendentes (INBOX) e administradores.
  if (/^storefront\/share$/.test(p)) return ["INBOX", "SETTINGS"];
  if (/^finance|^asaas|^integrations\/(?:asaas|stripe|infinitepay)(?:\/|$)/.test(p)) return ["FINANCE"];
  if (/^studio(?:\/|$)/.test(p)) return ["MARKETING"];
  if (/^assistant\/reports(?:\/|$)/.test(p)) return ["REPORTS"];
  if (/^assistant\/automations|^marketing/.test(p)) return ["MARKETING"];
  // Referências e Drive foram realocados para Configurações; MARKETING fica apenas
  // como compatibilidade com sessões antigas.
  if (/^creative-references|^drive-manager/.test(p)) return ["SETTINGS", "MARKETING"];
  if (/^chatbot|^workflows|^assistant/.test(p)) return ["AUTOMATION"];
  if (/^integrations|^communications/.test(p)) return ["CHANNELS"];
  if (/^push/.test(p)) return ["INBOX"];
  // Prefixos legados conhecidos que historicamente caíam no catch-all SETTINGS.
  // Listados explicitamente para preservar o acesso atual sem reabrir o catch-all:
  // rota nova fora desta lista é negada até declarar o módulo correto.
  if (/^(?:admin|business-templates|department-resources|inbound|mailboxes|notification-preferences|notification-settings|notifications|operations\/demo|presence|public-api\/tokens|reminders|storefront|supervision|telephony|webhooks)(?:\/|$)/.test(p)) return ["SETTINGS"];
  if (/^api\/(?:creatives|instagram|traffic)(?:\/|$)/.test(p)) return ["MARKETING"];
  if (/^api\/reviews(?:\/|$)/.test(p)) return ["SETTINGS"];
  return [UNKNOWN_ROUTE_MODULE];
}

/** Pattern grants follow current memberships; dropping a department revokes its inherited grants. */
export function patternModules(root:unknown,userId:string,departmentIds:string[]):string[]{
 const data=root&&typeof root==='object'&&!Array.isArray(root)?root as Record<string,unknown>:{};
 const patterns=data.businessPresets&&typeof data.businessPresets==='object'&&!Array.isArray(data.businessPresets)?data.businessPresets as Record<string,unknown>:{};
 const ids=new Set(departmentIds);
 return [...new Set(Object.values(patterns).flatMap(value=>{
   const p=value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
   if(p.userId?p.userId!==userId:typeof p.departmentId!=='string'||!ids.has(p.departmentId))return [];
   return Array.isArray(p.modules)?p.modules.filter((m):m is string=>typeof m==='string'&&MODULES.includes(m as ModuleKey)):[];
 }))];
}
