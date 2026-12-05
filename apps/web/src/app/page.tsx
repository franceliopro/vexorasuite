"use client";
import {ChangePasswordScreen} from "./change-password-screen";
import {CompanySwitcher} from "./company-switcher";
import { SettingsCatalog } from "./settings-catalog";
import { MentionNotifications } from "./mention-notifications";
import { PwaControls, disableDeviceNotifications } from "./pwa-controls";
import { ReminderCenter } from "./reminder-center";
import { AlarmCenter } from "./alarm-center";
import { DashboardWidgets } from "./dashboard-widgets";
import { OnboardingChecklist } from "./onboarding-checklist";
const DocumentsWorkspace=dynamic(()=>import("./documents-workspace").then(module=>module.DocumentsWorkspace),{loading:()=> <p role="status">Carregando módulo.</p>});
const CourseWorkspace=dynamic(()=>import("./course-workspace").then(module=>module.CourseWorkspace),{loading:()=> <p role="status">Carregando curso.</p>});
const WorkflowsWorkspace=dynamic(()=>import("./workflows-workspace").then(m=>m.WorkflowsWorkspace));
import { applyBrandAll, sanitizeHex, wcagRatio, HYBRID_SIDEBAR_DEFAULTS } from "../lib/brand-theme";
import { applyThemeColor } from "../lib/theme-color";
const CreativeLibraryWorkspace=dynamic(()=>import("./creative-library-workspace").then(module=>module.CreativeLibraryWorkspace),{loading:()=> <p role="status">Carregando módulo…</p>});
const ClientPlansWorkspace=dynamic(()=>import("./client-plans-workspace").then(module=>module.ClientPlansWorkspace),{loading:()=> <p role="status">Carregando módulo…</p>});
const ReportsWorkspace=dynamic(()=>import("./reports-workspace").then(module=>module.ReportsWorkspace),{loading:()=> <p role="status">Carregando módulo…</p>});
const PlatformAdminWorkspace=dynamic(()=>import("./platform-admin-workspace").then(module=>module.PlatformAdminWorkspace),{loading:()=> <p role="status">Carregando painel…</p>});

import { WorkspaceAlerts } from "./workspace-alerts";
import { OverviewIntelligence, type OverviewSnapshot } from "./overview-intelligence";
import { SidebarProfile } from "./sidebar-profile";
import { useGlobalPhoneMask } from "../hooks/useGlobalPhoneMask";
const TeamWorkspace=dynamic(()=>import("./team-workspace").then(m=>m.TeamWorkspace));
import { Suspense, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AuthScreen, type AuthSession } from "./auth-screen";
const InboxWorkspace=dynamic(()=>import("./inbox-workspace").then(module=>module.InboxWorkspace),{loading:()=> <p role="status">Carregando módulo…</p>});
const OperationsSettings=dynamic(()=>import("./operations-settings").then(module=>module.OperationsSettings),{loading:()=> <p role="status">Carregando módulo…</p>});
const CrmWorkspace=dynamic(()=>import("./crm-workspace").then(module=>module.CrmWorkspace),{loading:()=> <p role="status">Carregando módulo…</p>});
const FinanceWorkspace=dynamic(()=>import("./finance-workspace").then(module=>module.FinanceWorkspace),{loading:()=> <p role="status">Carregando módulo…</p>});
const ChannelsIntegrations=dynamic(()=>import("./channels-integrations").then(module=>module.ChannelsIntegrations),{loading:()=> <p role="status">Carregando módulo…</p>});
const CalendarWorkspace=dynamic(()=>import("./calendar-workspace").then(module=>module.CalendarWorkspace),{loading:()=> <p role="status">Carregando módulo…</p>});
const TasksWorkspace=dynamic(()=>import("./tasks-workspace").then(module=>module.TasksWorkspace),{loading:()=> <p role="status">Carregando módulo…</p>});
const ChatbotWorkspace=dynamic(()=>import("./chatbot-workspace").then(module=>module.ChatbotWorkspace),{loading:()=> <p role="status">Carregando módulo…</p>});
const AiAgentsWorkspace=dynamic(()=>import("./ai-agents-workspace").then(module=>module.AiAgentsWorkspace));
const PersonalAssistantPanel=dynamic(()=>import("./ai-agents-workspace").then(module=>module.PersonalAssistantPanel));
const SitesWorkspace=dynamic(()=>import("./sites-workspace").then(module=>module.SitesWorkspace),{loading:()=> <p role="status">Carregando sites…</p>});

const workspacePreloaders:Partial<Record<string,()=>Promise<unknown>>>={
  "Atendimento":()=>import("./inbox-workspace"),
  "Sites":()=>import("./sites-workspace"),
  "CRM":()=>import("./crm-workspace"),
  "Calendários":()=>import("./calendar-workspace"),
  "Agenda":()=>import("./calendar-workspace"),
  "Tarefas":()=>import("./tasks-workspace"),
  "Chatbots":()=>import("./chatbot-workspace"),
  "Workflows":()=>import("./workflows-workspace"),
  "Agentes de IA":()=>import("./ai-agents-workspace"),
  "Criações":()=>import("./creative-library-workspace"),
  "Postagens":()=>import("./creative-library-workspace"),
  "Marketing":()=>import("./creative-library-workspace"),
  "Referências criativas":()=>import("./creative-library-workspace"),
  "Google Drive":()=>import("./creative-library-workspace"),
  "Relatórios":()=>import("./reports-workspace"),
  "Planos e preços":()=>import("./client-plans-workspace"),
  "Financeiro":()=>import("./finance-workspace"),
  "Gestão":()=>import("./finance-workspace"),
  "Conexões":()=>import("./channels-integrations"),
  "Configurações":()=>import("./operations-settings"),
  "Atendentes":()=>import("./team-workspace"),
};
function preloadWorkspace(label:string){
  const targets=label==="Automação"?["Chatbots","Workflows","Agentes de IA"]:[label];
  for(const target of targets){const load=workspacePreloaders[target];if(load)void load().catch(()=>{});}
}
import {
  CalendarDays,
  Activity,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sun,
  Moon,
  SunMoon,
  LayoutDashboard,
  Megaphone,
  MessagesSquare,
  Settings2,
  Sparkles,
  Wallet,
  Workflow,
  ListTodo,
  UsersRound,
  Share2,
  Download,
  MoreHorizontal,
  Image,
  Globe,
  Menu,
  Search,
  Plus,
  ArrowRight,
  ArrowUpRight,
  ArrowRightLeft,
  UserRoundPlus,
  CheckCircle2,
  FileText,
  GraduationCap,
  X,
  Zap,
  ExternalLink,
} from "lucide-react";

const iconMap = {
  chart: Activity,
  "layout-dashboard": LayoutDashboard,
  messages: MessagesSquare,
  users: UsersRound,
  calendar: CalendarDays,
  workflow: Workflow,
  tasks: ListTodo,
  megaphone: Megaphone,
  wallet: Wallet,
  settings: Settings2,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  "chart-no-axes-combined": Activity,
  sparkles: Sparkles,
  share: Share2,
  more: MoreHorizontal,
  transfer: ArrowRightLeft,
  image: Image,
  globe: Globe,
  assume: UserRoundPlus,
  finalize: CheckCircle2,
  "file-text": FileText,
  "graduation-cap": GraduationCap,
  zap: Zap,
};

function Icon({ name, size = 18 }: { name: keyof typeof iconMap; size?: number }) {
  const IconComponent = iconMap[name] ?? MessagesSquare;
  return <IconComponent aria-hidden="true" size={size} strokeWidth={1.7} />;
}

type NavigationChild = { label: string; icon?: keyof typeof iconMap };
type NavigationItem = { label: string; icon: keyof typeof iconMap; children?: NavigationChild[] };
const navigation: { section: string; items: NavigationItem[] }[] = [
  { section: "OPERAÇÃO", items: [{ label: "Visão geral", icon: "layout-dashboard" }, { label: "Atendimento", icon: "messages" }, { label: "CRM", icon: "users" }, { label: "Calendários", icon: "calendar" }, { label: "Tarefas", icon: "tasks" }, { label: "Relatórios", icon: "chart" }] },
  { section: "RESULTADOS", items: [
    { label: "Automação", icon: "workflow", children: [{ label: "Chatbots", icon: "sparkles" }, { label: "Workflows", icon: "workflow" }, { label: "Agentes de IA", icon: "sparkles" }] },
    { label: "Marketing", icon: "megaphone", children: [{ label: "Criações", icon: "megaphone" }, { label: "Referências criativas", icon: "image" }, { label: "Google Drive", icon: "share" }] },
    { label: "Sites", icon: "globe" },
    { label: "Financeiro", icon: "wallet" },
    { label: "Documentos", icon: "file-text" },
    { label: "Tráfego Pago", icon: "zap", external: true, url: "https://traffic.vexorasuite.com.br" },
  ] },
  { section: "ADMINISTRAÇÃO", items: [{ label: "Atendentes", icon: "users" }, { label: "Conexões", icon: "share" }, { label: "Curso", icon: "graduation-cap" }, { label: "Planos e preços", icon: "sparkles" }, { label: "Configurações", icon: "settings" }] },
];

const workspaceTabs: Record<string, { label: string; target: string }[]> = {
  automation: [{ label: "Chatbots", target: "Chatbots" }, { label: "Workflows", target: "Workflows" }, { label: "Agentes de IA", target: "Agentes de IA" }],
  marketing: [{ label: "Criações", target: "Criações" }, { label: "Referências criativas", target: "Referências criativas" }, { label: "Google Drive", target: "Google Drive" }],
  connections: [{ label: "Conexões", target: "Conexões" }],
};
const workspaceTabKey = (value: string) => ["Chatbots", "Workflows", "Agentes de IA"].includes(value)
  ? "automation"
  : ["Criações", "Referências criativas", "Google Drive"].includes(value)
    ? "marketing"
    : value === "Conexões" || value === "Canais e integrações" ? "connections" : null;

export default function HomePage() {
  useGlobalPhoneMask();
  const [authStatus, setAuthStatus] = useState<"checking" | "anonymous" | "authenticated">("checking");
  const [session, setSession] = useState<AuthSession | null>(null);
  useEffect(() => {
    let mounted = true;
    fetch("/api/backend/auth/me", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("not authenticated");
        return response.json();
      })
      .then((value) => { if (mounted) { setSession(value); setAuthStatus("authenticated"); void refreshProfile(); } })
      .catch(() => { if (mounted) setAuthStatus("anonymous"); });
    return () => { mounted = false; };
  }, []);

  const refreshProfile=async()=>{const r=await fetch('/api/backend/auth/me',{cache:'no-store'});if(r.ok)setSession(await r.json());};
  useEffect(()=>{const refresh=()=>{void refreshProfile();};window.addEventListener("vexora:team-updated",refresh);return()=>window.removeEventListener("vexora:team-updated",refresh);},[]);
  useEffect(()=>{if(!session||session.user.mustChangePassword)return;const sync=()=>{if(document.visibilityState!=='visible')return;if(session.user.avatarSource==='GOOGLE')void fetch('/api/backend/profile/google-photo',{method:'POST'}).then(()=>refreshProfile());else void refreshProfile();};const timer=setInterval(sync,300000);window.addEventListener('focus',sync);return()=>{clearInterval(timer);window.removeEventListener('focus',sync)}},[session?.user.id,session?.user.avatarSource]);
  const [active, setActive] = useState("Visão geral");
  const [expandedModules, setExpandedModules] = useState<string[]>([]);
  const [workflowTab, setWorkflowTab] = useState("Campanhas de mensagens");
  const [navigationReady, setNavigationReady] = useState(false);
  useEffect(() => {
    const validModules = new Set(["Atendentes","Conexões","Canais e integrações","Relatórios","Planos e pacotes","Clientes","Planos e preços",...navigation.flatMap((group) => group.items.flatMap((item) => [item.label, ...(item.children || []).map((child) => child.label)]))]);
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("module");
    if (requested === "Gestão") setActive("Financeiro");
    else if (requested === "Integrações (API)") setActive("Configurações");
    else if (requested === "Origem dos Leads") setActive("CRM");
    else if (requested === "Inteligência Operacional") { setActive("CRM"); params.set("crmTab", "reports"); }
    else if (requested && validModules.has(requested)) {
      preloadWorkspace(requested);
      setActive(requested);
    }
    setNavigationReady(true);
  }, []);
  useEffect(() => {
    if (!navigationReady) return;
    const url = new URL(window.location.href);
    if (active === "Visão geral") url.searchParams.delete("module");
    else url.searchParams.set("module", active);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [active, navigationReady]);
  useEffect(()=>{try{localStorage.removeItem("vexora:quick-replies");localStorage.removeItem("vexora-chatbot-rastreabem-draft-v2")}catch{}},[]);
  const [overview,setOverview]=useState<OverviewSnapshot|null>(null);
  const [overviewError,setOverviewError]=useState("");
  useEffect(()=>{if(!session||session.user.mustChangePassword||active!=="Visão geral")return;let live=true;setOverview(null);const load=()=>fetch("/api/backend/overview",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error();return r.json()}).then(data=>{if(live){setOverview(data);setOverviewError("")}}).catch(()=>{if(live)setOverviewError("Não foi possível carregar os indicadores. O painel tenta de novo em 60 segundos; se o problema continuar, verifique a conexão do WhatsApp em Conexões.")});void load();const timer=setInterval(()=>void load(),60000);return()=>{live=false;clearInterval(timer)}},[active,session?.tenant.id]);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => typeof window !== "undefined" && window.innerWidth < 981);
  useEffect(() => { const handler=(event:KeyboardEvent)=>{if(event.altKey&&!event.ctrlKey&&!event.shiftKey&&event.code==="KeyM"){event.preventDefault();setSidebarCollapsed(v=>!v);}};window.addEventListener("keydown",handler);return()=>window.removeEventListener("keydown",handler);},[]);
  useEffect(() => { const handler=(event: Event) => { const name = (event as CustomEvent<string>).detail; if (typeof name === "string" && name.trim()) { preloadWorkspace(name); setActive(name); } }; window.addEventListener("vexora:open-module", handler); return () => window.removeEventListener("vexora:open-module", handler); }, []);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 980px)");
    const update = () => setSidebarCollapsed(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  const [workspaceInfoOpen, setWorkspaceInfoOpen] = useState(false);
  const [settingsAdvanced, setSettingsAdvanced] = useState(false);
  useEffect(() => {
    if (!menuOpen && !workspaceInfoOpen) return;
    const closeOutside = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      if (menuOpen && !event.target.closest(".sidebar") && !event.target.closest(".mobile-menu")) setMenuOpen(false);
      if (workspaceInfoOpen && !event.target.closest(".workspace-info-wrap")) setWorkspaceInfoOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setWorkspaceInfoOpen(false);
      }
    };
    document.addEventListener("click", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("click", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen, workspaceInfoOpen]);
    type ThemeMode = "hybrid" | "light" | "dark";
  type BrandAssets = {primaryColor:string;logoLight:string;logoDark:string;favicon:string;logoShape:"square"|"round"|"rectangular";showCompanyName:boolean;fontScalePercent?:number;sidebarBackground?:string;sidebarForeground?:string;sidebarHover?:string};
  const defaultBrandAssets:BrandAssets={primaryColor:"#2E7CF6",logoLight:"",logoDark:"",favicon:"",logoShape:"rectangular",showCompanyName:true,fontScalePercent:100,sidebarBackground:"",sidebarForeground:"",sidebarHover:""};
  const brandApplyRef = useRef<((themeName: string) => void) | null>(null);
  const [theme, setTheme] = useState<ThemeMode>("hybrid");
  const [themeReady,setThemeReady]=useState(false);
  const [sidebarColorMenu,setSidebarColorMenu]=useState<{x:number;y:number}|null>(null);
  const [sidebarColorSaving,setSidebarColorSaving]=useState(false);
  const [sidebarColorError,setSidebarColorError]=useState("");
  const [sidebarDraft,setSidebarDraft]=useState<{sidebarBackground:string;sidebarForeground:string;sidebarHover:string}|null>(null);
  const [brandAssets,setBrandAssets] = useState<BrandAssets>(defaultBrandAssets);
  const [greeting,setGreeting] = useState("Bom dia");
  const currentTheme = () => (typeof document !== "undefined" ? document.documentElement.dataset.theme || "hybrid" : "hybrid");
  const validOrEmpty = (v: string) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v);
  const setSidebarField = (key: "sidebarBackground" | "sidebarForeground" | "sidebarHover", rawValue: string) => {
    setSidebarDraft(prev => {
      const base = prev || { sidebarBackground: brandAssets.sidebarBackground || "", sidebarForeground: brandAssets.sidebarForeground || "", sidebarHover: brandAssets.sidebarHover || "" };
      const next = { ...base, [key]: rawValue.trim().toUpperCase() };
      if (validOrEmpty(next.sidebarBackground) && validOrEmpty(next.sidebarForeground) && validOrEmpty(next.sidebarHover)) {
        applyBrandAll({ ...brandAssets, ...next }, currentTheme());
      }
      return next;
    });
  };
  const openSidebarColorMenu = (x: number, y: number) => {
    setSidebarColorError("");
    setSidebarDraft({ sidebarBackground: brandAssets.sidebarBackground || "", sidebarForeground: brandAssets.sidebarForeground || "", sidebarHover: brandAssets.sidebarHover || "" });
    setSidebarColorMenu({ x, y });
  };
  const closeSidebarColorMenu = (revert: boolean) => {
    setSidebarColorMenu(null);
    setSidebarDraft(null);
    if (revert) applyBrandAll(brandAssets, currentTheme());
  };
  const saveSidebarColors = async () => {
    if (!sidebarDraft) return;
    setSidebarColorSaving(true);
    setSidebarColorError("");
    try {
      const clean = {
        sidebarBackground: sanitizeHex(sidebarDraft.sidebarBackground),
        sidebarForeground: sanitizeHex(sidebarDraft.sidebarForeground),
        sidebarHover: sanitizeHex(sidebarDraft.sidebarHover),
      };
      const payload = { ...brandAssets, ...clean };
      const response = await fetch("/api/backend/contacts/brand-settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result && typeof result.message === "string" ? result.message : "Não foi possível salvar as cores.");
      const saved = { ...defaultBrandAssets, ...result };
      setBrandAssets(saved);
      applyBrandAll(saved, currentTheme());
      brandApplyRef.current = (themeName: string) => applyBrandAll(saved, themeName);
      window.dispatchEvent(new CustomEvent("vexora:brand-updated", { detail: saved }));
      setSidebarColorMenu(null);
      setSidebarDraft(null);
    } catch (caught) {
      setSidebarColorError(caught instanceof Error ? caught.message : "Não foi possível salvar as cores.");
    } finally {
      setSidebarColorSaving(false);
    }
  };
  useEffect(() => {
    if (!sidebarColorMenu) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeSidebarColorMenu(true); };
    const onDown = (event: MouseEvent) => { const target = event.target as Element | null; if (target?.closest(".sidebar-color-popover")) return; closeSidebarColorMenu(true); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidebarColorMenu, brandAssets]);
  useEffect(() => { try { const saved = localStorage.getItem("vexora:theme"); if(saved==="dark"||saved==="hybrid"||saved==="light")setTheme(saved); } catch {} finally{setThemeReady(true)} }, []);
  useEffect(() => { if(!themeReady)return; document.documentElement.dataset.theme = theme; applyThemeColor(theme); try { localStorage.setItem("vexora:theme", theme); } catch {} brandApplyRef.current?.(theme); }, [theme,themeReady]);
  useEffect(() => { const updateGreeting=()=>{const hour=new Date().getHours();setGreeting(hour>=5&&hour<12?"Bom dia":hour>=12&&hour<18?"Boa tarde":hour>=18?"Boa noite":"Boa madrugada");};updateGreeting();const timer=window.setInterval(updateGreeting,60000);return()=>window.clearInterval(timer); }, []);
  useEffect(() => { if (!session||session.user.mustChangePassword) return; let live=true; const apply=(v:any)=>{if(!live||!v)return;const next={...defaultBrandAssets,...v};if(!/^#[0-9a-fA-F]{6}$/.test(next.primaryColor))next.primaryColor=defaultBrandAssets.primaryColor;const fontScales=new Set([100,110,120,130,140,150]);const fontScale=fontScales.has(Number(next.fontScalePercent))?Number(next.fontScalePercent):100;if(document.documentElement)document.documentElement.style.setProperty("--type-scale",String(fontScale/100));setBrandAssets(next);applyBrandAll(next,document.documentElement.dataset.theme);brandApplyRef.current=(themeName:string)=>applyBrandAll(next,themeName);if(next.favicon){let link=document.querySelector<HTMLLinkElement>('link[rel~="icon"]');if(!link){link=document.createElement("link");link.rel="icon";document.head.appendChild(link);}link.href=next.favicon;}};void fetch("/api/backend/contacts/brand-settings",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(apply).catch(()=>{});const onBrandUpdate=(event:Event)=>apply((event as CustomEvent).detail);window.addEventListener("vexora:brand-updated",onBrandUpdate);return()=>{live=false;window.removeEventListener("vexora:brand-updated",onBrandUpdate);}; }, [session?.tenant.slug]);
  useEffect(()=>{if(!assistantOpen)return;const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")setAssistantOpen(false)};const outside=(e:MouseEvent)=>{if(e.target instanceof Element&&!e.target.closest(".ai-assistant-panel,.ai-assistant-trigger"))setAssistantOpen(false)};document.addEventListener("keydown",onKey);document.addEventListener("mousedown",outside);return()=>{document.removeEventListener("keydown",onKey);document.removeEventListener("mousedown",outside)}},[assistantOpen]);
  const [globalSearch,setGlobalSearch]=useState("");
  const [crmSearch,setCrmSearch]=useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
      if (event.key === "Escape" && document.activeElement === searchInputRef.current) {
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);
  const moduleForLabel:Record<string,string>={'Visão geral':'INBOX','Atendentes':'SETTINGS','Atendimento':'INBOX','CRM':'CRM','Calendários':'CALENDAR','Agenda':'CALENDAR','Tarefas':'TASKS','Automação':'AUTOMATION','Chatbots':'AUTOMATION','Workflows':'AUTOMATION','Agentes de IA':'AUTOMATION','Marketing':'MARKETING','Sites':'SITES','Relatórios':'INBOX','Planos e pacotes':'SETTINGS','Clientes':'SETTINGS','Canais e integrações':'CHANNELS','Postagens':'MARKETING','Criações':'MARKETING','E-mails':'EMAIL','Referências criativas':'MARKETING','Google Drive':'MARKETING',  'Financeiro':'FINANCE','Documentos':'CRM','Conexões':'CHANNELS','Configurações':'SETTINGS'};
  const moduleVisible=(label:string)=>label==="Visão geral"||session?.user.isPlatformAdmin===true||!moduleForLabel[label]||(session?.allowedModules||[]).includes(moduleForLabel[label]!);
  const platformPanel=session?.tenant.kind==="PLATFORM"&&session?.user.isPlatformAdmin===true;
  const isOverview = active === "Visão geral";
  useEffect(() => { if (active !== "Configurações") setSettingsAdvanced(false); }, [active]);
  const currentWorkspaceTab = workspaceTabKey(active);
  const canManage = ["OWNER", "ADMIN"].includes((session?.role || "").toUpperCase());
  const canConfigure = ["OWNER", "ADMIN", "MANAGER"].includes((session?.role || "").toUpperCase());

  if (authStatus === "checking") {
    return <div className="auth-screen"><div className="auth-panel"><span className="brand-mark">V</span><h1>Véxora Suite</h1><p>Conectando ao seu ambiente...</p></div></div>;
  }
  if (authStatus === "anonymous") {
    return <AuthScreen onAuthenticated={(value) => { setSession(value); setAuthStatus("authenticated");void refreshProfile(); }} />;
  }

  if(session?.user.mustChangePassword)return <ChangePasswordScreen/>;
  return (
    <div className="suite-app">
      <aside id="mobile-navigation-menu" className={`sidebar ${menuOpen ? "sidebar-open" : ""} ${sidebarCollapsed ? "sidebar-compact" : ""}`} onContextMenu={(event) => { const target = event.target as Element; if (target.closest("button,a,summary,input,select,textarea,img,details,[role=\"menuitem\"]")) return; event.preventDefault(); const padding = 300; openSidebarColorMenu(Math.max(8, Math.min(event.clientX, window.innerWidth - padding)), Math.max(8, Math.min(event.clientY, window.innerHeight - 340))); }}>
        <div className="sidebar-brand-row"><a className="brand" href="/" aria-label="Página inicial" onClick={(event) => { event.preventDefault(); setActive("Visão geral");setMenuOpen(false); }}>
          {(theme==="light"?brandAssets.logoLight:brandAssets.logoDark)&&brandAssets.logoShape==="rectangular"?<img className="brand-full-logo" src={theme==="light"?brandAssets.logoLight:brandAssets.logoDark} alt={session?.tenant.name||"Logo da empresa"}/>:<><span className={"brand-mark "+((theme==="light"?brandAssets.logoLight:brandAssets.logoDark)?"has-custom-logo ":"")+(brandAssets.logoShape==="round"?"custom-round":brandAssets.logoShape==="square"?"custom-square":"")}>{(theme==="light"?brandAssets.logoLight:brandAssets.logoDark)?<img src={theme==="light"?brandAssets.logoLight:brandAssets.logoDark} alt=""/>:"V"}</span>{(brandAssets.logoShape==="rectangular"||brandAssets.showCompanyName||!(theme==="light"?brandAssets.logoLight:brandAssets.logoDark))?<span className="brand-copy"><strong>{brandAssets.logoShape!=="rectangular"&&(theme==="light"?brandAssets.logoLight:brandAssets.logoDark)?session?.tenant.name||"Véxora":"véxora"}</strong><small>{brandAssets.logoShape==="rectangular"?"SUITE":""}</small></span>:null}</>}
        </a></div>
        <nav className="side-nav" aria-label="Navegação principal">
          {navigation.map((group) => {
            const visibleItems = group.items.filter((item) => (!platformPanel || item.label !== "Planos e preços") && moduleVisible(item.label) && (!["Financeiro","Marketing","Relatórios","Planos e preços"].includes(item.label) || canManage) && (!["Configurações","Conexões"].includes(item.label) || canConfigure));
            if (group.section === "ADMINISTRAÇÃO" && platformPanel) {
              visibleItems.unshift({ label: "Planos e pacotes", icon: "sparkles" });
            }
            if (!visibleItems.length) return null;
            return <div className="nav-group" key={group.section}>
              <p className="nav-section">{group.section}</p>
              {visibleItems.map((item) => {
                const expanded = expandedModules.includes(item.label);
                const childActive = item.children?.some((child) => child.label === active) || false;
                const familyActive = (item.label === "Automação" && workspaceTabKey(active) === "automation") || (item.label === "Marketing" && workspaceTabKey(active) === "marketing") || (item.label === "Conexões" && workspaceTabKey(active) === "connections");
                const isExternal = item.external === true;

                return <div className={"nav-accordion " + (expanded ? "expanded" : "")} key={item.label}>
                  {isExternal ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={sidebarCollapsed ? item.label : undefined}
                      onPointerEnter={()=>{preloadWorkspace(item.label)}}
                      onFocus={()=>{preloadWorkspace(item.label)}}
                      className={"nav-item " + (item.children ? " nav-parent" : "") + " external-link"}
                      onClick={() => { setMenuOpen(false); }}
                    >
                      <span className="nav-glyph"><Icon name={item.icon} size={18} /></span><span>{item.label}</span>
                      <ExternalLink className="nav-external-icon" size={14} aria-hidden="true" />
                    </a>
                  ) : (
                    <button type="button" title={sidebarCollapsed ? item.label : undefined} aria-expanded={item.children ? expanded : undefined} onPointerEnter={()=>{if(!item.children)preloadWorkspace(item.label)}} onFocus={()=>{if(!item.children)preloadWorkspace(item.label)}} className={"nav-item " + ((active === item.label || childActive || familyActive) ? "active" : "") + (item.children ? " nav-parent" : "")}
                      onClick={() => {
                        if (item.children) {
                          setExpandedModules((current) => current.includes(item.label) ? [] : [item.label]);
                        } else {
                          setExpandedModules([]);preloadWorkspace(item.label);setActive(item.label); setMenuOpen(false);
                        }
                      }}>
                      <span className="nav-glyph"><Icon name={item.icon} size={18} /></span><span>{item.label}</span>
                      {item.children ? <ChevronDown className="nav-accordion-chevron" size={14} aria-hidden="true" /> : null}
                    </button>
                  )}
                  {item.children && expanded ? <div className="nav-submenu nav-submenu-panel" role="menu" aria-label={item.label}>{item.children.filter(child=>moduleVisible(child.label)).map((child) => <button key={child.label} type="button" role="menuitem" className={"nav-subitem " + (active === child.label ? "active" : "")} onPointerEnter={()=>preloadWorkspace(child.label)} onFocus={()=>preloadWorkspace(child.label)} onClick={() => { preloadWorkspace(child.label); setActive(child.label); setMenuOpen(false); setExpandedModules([]); }}><span className="nav-subitem-glyph"><Icon name={child.icon || "more"} size={15} /></span><span>{child.label}</span></button>)}</div> : null}
                </div>;
              })}
            </div>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-utilities"><button type="button" className="sidebar-collapse" aria-label={sidebarCollapsed ? "Expansir menu" : "Recolher menu"} onClick={() => setSidebarCollapsed(v => !v)}>{sidebarCollapsed ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronLeft size={16} aria-hidden="true" />}</button><button type="button" className="sidebar-icon" aria-label="Instalar Véxora" title="Instalar Véxora" onClick={()=>window.dispatchEvent(new Event('vexora:install'))}><Download size={18}/></button></div>
          {session&&<SidebarProfile user={session.user} canManage={canManage&&moduleVisible("Atendentes")} onUpdated={refreshProfile} onTeam={()=>{setActive('Atendentes');setMenuOpen(false)}}/>}
        </div>
      </aside>
      {sidebarColorMenu && sidebarDraft ? (
        <div className="sidebar-color-popover" role="dialog" aria-labelledby="sidebar-color-title" style={{ left: sidebarColorMenu.x, top: sidebarColorMenu.y }}>
          <header className="sidebar-color-popover-header">
            <div><h3 id="sidebar-color-title">Cor Modo Híbrido</h3><p>Fundo, texto e ícones e hover da sidebar. Vale no tema Híbrido; o item ativo segue a cor da marca.</p></div>
            <button type="button" className="sidebar-color-close" onClick={() => closeSidebarColorMenu(true)} aria-label="Fechar"><X size={16} aria-hidden="true" /></button>
          </header>
          {theme !== "hybrid" ? <p className="sidebar-color-warning">Você está no tema {theme === "light" ? "Claro" : "Escuro"} — as cores valem para o Modo Híbrido (a prévia só aparece nele).</p> : null}
          {([
            { key: "sidebarBackground", label: "Fundo da sidebar", hint: "Cor da coluna de navegação" },
            { key: "sidebarForeground", label: "Texto e ícones", hint: "Letras, ícones e divisores" },
            { key: "sidebarHover", label: "Hover", hint: "Destaque ao passar o mouse" },
          ] as const).map(item => {
            const value = sidebarDraft[item.key];
            return (
              <label key={item.key} className="settings-field sidebar-color-field">
                <span>{item.label}<small className="settings-hint">{item.hint}</small></span>
                <span className="brand-color-picker sidebar-color-picker">
                  <input type="color" value={value || "#000000"} aria-label={"Escolher " + item.label.toLowerCase()} onChange={event => setSidebarField(item.key, event.target.value)} />
                  <input aria-label={item.label + " (HEX)"} value={value} maxLength={7} placeholder="#HEXADECIMAL" onChange={event => setSidebarField(item.key, event.target.value)} />
                </span>
              </label>
            );
          })}
          {(() => {
            const ratio = wcagRatio(sanitizeHex(sidebarDraft.sidebarBackground) || HYBRID_SIDEBAR_DEFAULTS.background, sanitizeHex(sidebarDraft.sidebarForeground) || HYBRID_SIDEBAR_DEFAULTS.foreground);
            const ok = ratio >= 4.5;
            return <p className={"brand-contrast-badge " + (ok ? "is-ok" : "is-warn")}>Contraste {ratio.toFixed(2)}:1 · {ok ? "excelente para leitura" : "abaixo de 4,5:1 — recomendamos ajustar"}</p>;
          })()}
          <footer className="sidebar-color-popover-footer">
            <button type="button" className="text-button" onClick={() => { setSidebarDraft({ sidebarBackground: "", sidebarForeground: "", sidebarHover: "" }); applyBrandAll({ ...brandAssets, sidebarBackground: "", sidebarForeground: "", sidebarHover: "" }, currentTheme()); }}>Restaurar padrão</button>
            <span className="sidebar-color-actions">
              <button type="button" className="text-button sidebar-color-cancel" onClick={() => closeSidebarColorMenu(true)}>Cancelar</button>
              <button type="button" className="primary-button" onClick={saveSidebarColors} disabled={sidebarColorSaving}>{sidebarColorSaving ? "Salvando…" : "Salvar"}</button>
            </span>
          </footer>
          {sidebarColorError ? <p className="sidebar-color-error" role="alert">{sidebarColorError}</p> : null}
        </div>
      ) : null}
      {menuOpen ? <button type="button" className="mobile-sidebar-backdrop" aria-label="Fechar menu lateral" onClick={() => setMenuOpen(false)} /> : null}

      <main className="main-area">
        <header className="topbar">
          <button type="button" className="mobile-menu" onClick={() => setMenuOpen(value => !value)} aria-expanded={menuOpen} aria-controls="mobile-navigation-menu" aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}><Menu size={20} aria-hidden="true" /></button>
          <div className="breadcrumbs"><span>Véxora Suite</span>{active&&<><span className="crumb-slash">/</span><strong>{active}</strong></>}</div>
          <div className="topbar-actions">
            {moduleVisible("Atendimento")&&session&&<MentionNotifications key={session.tenant.id+":"+session.user.id} tenantId={session.tenant.id} userId={session.user.id}/>}
            <PwaControls tenantId={session?.tenant.id||""} userId={session?.user.id||""}/>
            {/* ReminderCenter and AlarmCenter are rendered at the app root so their fixed overlays escape the topbar stacking context. */}
            <button type="button" className="ai-assistant-trigger" aria-label="Abrir assistente Véxora" title="Assistente pessoal (sob demanda)" onClick={() => setAssistantOpen(v => !v)}><Sparkles size={17}/><span>Assistente</span></button>
            {session?.role==="OWNER"&&<CompanySwitcher current={session.tenant} canCreate={session.user.isPlatformAdmin===true}/>}
            <label className="search-box"><span><Search size={18} aria-hidden="true" /></span><input ref={searchInputRef} aria-label="Buscar contatos" placeholder="Buscar contatos…" value={globalSearch} onChange={e=>setGlobalSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing&&globalSearch.trim()){preloadWorkspace("CRM");setCrmSearch(globalSearch.trim());setActive("CRM");e.currentTarget.blur()}}} /><kbd>⌘ K</kbd></label>
            <button className="icon-button theme-toggle" onClick={() => setTheme(value => value==="hybrid"?"light":value==="light"?"dark":"hybrid")} aria-label={"Tema atual: "+({hybrid:"Híbrido",light:"Claro",dark:"Escuro"}[theme])+". Clique para alternar."} title={"Tema: "+({hybrid:"Híbrido",light:"Claro",dark:"Escuro"}[theme])+" · clique para alternar"}>{theme==="hybrid"?<SunMoon size={17}/>:theme==="light"?<Sun size={17}/>:<Moon size={17}/>}</button>
            
            <button className="logout-button" onClick={async () => { await disableDeviceNotifications().catch(()=>{}); await fetch("/api/backend/auth/logout", { method: "POST" }); setSession(null); setAuthStatus("anonymous"); }} title="Sair da conta">Sair</button>
          </div>
        </header>

        {currentWorkspaceTab && currentWorkspaceTab !== "automation" ? <nav className="persistent-module-tabs" aria-label="Seção atual">{workspaceTabs[currentWorkspaceTab!]!.map((tab) => <button key={tab.target} type="button" className={active === tab.target ? "active" : ""} onClick={() => { preloadWorkspace(tab.target); setActive(tab.target); setExpandedModules([]); }}>{tab.label}</button>)}</nav> : null}
        <div className={"page-content" + (active === "Atendimento" ? " page-content--fixed" : "")}><WorkspaceAlerts admin={session?.role==='OWNER'||session?.role==='ADMIN'}/>
          {isOverview ? <section className="page-heading">
            <div><h1>{greeting+", "+((session?.user?.name||"").trim().split(/\s+/)[0]||"você")+"! 👋"}</h1></div>
            <button className="primary-button" onClick={() => setActive("Atendimento")}><Plus size={16} aria-hidden="true" /> Abrir atendimento</button>
          </section> : null}
          {isOverview ? <DashboardWidgets /> : null}
          {isOverview ? <OnboardingChecklist onNavigate={(target) => { setActive(target); setMenuOpen(false); }} /> : null}

          {!moduleVisible(active)?<section className="content-card"><h2>Acesso não permitido</h2><p>Este módulo não está habilitado para seu usuário.</p><button type="button" className="secondary-button" onClick={() => setActive("Visão geral")}>Ir para Visão geral</button></section>:isOverview ? (
            <>
              {overviewError&&!overview&&<p role="status">{overviewError}</p>}
              <OverviewIntelligence data={overview} onOpenQueue={() => setActive("Atendimento")} shortcuts={
                <article className="content-card vx-access-card">
                  <div className="card-heading"><div><h2>Acesso rápido</h2><p>Vá direto ao que precisa</p></div></div>
                  <div className="vx-access-grid">
                    {[{name:"Central de atendimento",desc:"Conversas e equipes",icon:"messages",tone:"teal",target:"Atendimento"},{name:"CRM",desc:"Contatos e oportunidades",icon:"users",tone:"amber",target:"CRM"},{name:"Calendários",desc:"Atendimentos e reuniões",icon:"calendar",tone:"blue",target:"Calendários"},{name:"Automação",desc:"IA, bots e regras",icon:"workflow",tone:"violet",target:"Automação"},{name:"Marketing",desc:"Conteúdos e referências",icon:"megaphone",tone:"pink",target:"Marketing"}].map((item) => <button className="vx-access-tile" key={item.name} onPointerEnter={()=>preloadWorkspace(item.target)} onFocus={()=>preloadWorkspace(item.target)} onClick={() => {preloadWorkspace(item.target);setActive(item.target)}}><span className={`vx-access-icon tone-${item.tone}`}><Icon name={item.icon as keyof typeof iconMap} size={22} /></span><span className="vx-access-copy"><strong>{item.name}</strong><small>{item.desc}</small></span><ArrowUpRight size={16} aria-hidden="true" className="vx-access-arrow" /></button>)}
                  </div>
                </article>
              } />
            </>
          ) : active === "Sites" ? (
            canConfigure ? <SitesWorkspace canManage={canConfigure} /> : <section className="content-card"><h2>Acesso restrito</h2><p>Somente responsáveis pela empresa podem gerenciar sites.</p></section>
          ) : active === "Tarefas" ? (
            <TasksWorkspace />
          ) : active === "Calendários" || active === "Agenda" ? (
            <CalendarWorkspace />
          ) : active === "CRM" ? (
            <CrmWorkspace key={(session?.tenant.id||"")+":"+crmSearch} initialSearch={crmSearch} />
          ) : active === "Financeiro" || active === "Gestão" ? (
            canManage ? <FinanceWorkspace /> : <section className="module-placeholder content-card"><h2>Acesso restrito</h2><p>Somente a administração pode consultar dados financeiros.</p></section>
          ) : active === "Documentos" ? (
            <DocumentsWorkspace />
          ) : active === "Curso" ? (
            <CourseWorkspace companyName={session?.tenant?.name || "Sua empresa"} />
          ) : active === "Agentes de IA" ? (
            canConfigure ? <AiAgentsWorkspace /> : <section className="content-card"><h2>Acesso restrito</h2></section>
          ) : active === "Chatbots" ? (
            canConfigure ? <ChatbotWorkspace key={session?.tenant.id} tenantId={session?.tenant.id||""} /> : <section className="content-card"><h2>Acesso restrito</h2></section>
          ) : active === "Referências criativas" || active === "Google Drive" || active === "Postagens" || active === "Criações" || active === "Marketing" ? (
            canManage ? <CreativeLibraryWorkspace key={active} initialTab={active==="Google Drive"?"drive":["Postagens","Criações","Marketing"].includes(active)?"creations":"references"} /> : <section className="content-card"><h2>Acesso restrito</h2><p>Somente a administração pode gerenciar criações e referências.</p></section>
          ) : active === "Relatórios" ? (
            canManage ? <ReportsWorkspace /> : <section className="content-card"><h2>Acesso restrito</h2><p>Somente a administração pode visualizar relatórios.</p></section>
          ) : active === "Planos e pacotes" || active === "Clientes" ? (
            platformPanel ? <PlatformAdminWorkspace initialTab="plans" /> : <section className="content-card"><h2>Acesso restrito</h2><p>Este painel pertence à administração da Véxora.</p></section>
          ) : active === "Planos e preços" ? (
            !platformPanel ? <ClientPlansWorkspace currentPlanCode={session?.tenant?.plan?.code||null} currentPlanName={session?.tenant?.plan?.name||null} /> : <section className="content-card"><h2>Este painel é para clientes</h2></section>
          ) : active === "Atendentes" ? (
            canManage ? <TeamWorkspace platformAdmin={session?.user.isPlatformAdmin===true} canManageAdmin={session?.user.isPlatformAdmin===true||session?.role==="OWNER"}/> : <section className="content-card"><h2>Acesso restrito</h2></section>
          ) : active === "E-mails" ? (
            <section className="content-card"><h2>Recurso fora do escopo atual</h2></section>
          ) : active === "Workflows" ? (
            canManage ? <WorkflowsWorkspace/> : <section className="content-card"><h2>Acesso restrito</h2></section>
          ) : active === "Atendimento" ? (
            <InboxWorkspace key={session?.tenant.id} tenantId={session?.tenant.id||""} userId={session?.user.id||""} canManageChannels={canConfigure} />
          ) : active === "Conexões" || active === "Canais e integrações" ? (
            canConfigure ? <ChannelsIntegrations /> : <section className="module-placeholder content-card"><h2>Acesso restrito</h2><p>Somente responsáveis pela configuração da empresa podem acessar este ambiente.</p></section>
          ) : active === "Configurações" ? (
            canConfigure ? (settingsAdvanced ? <><button type="button" className="settings-back-link" onClick={() => setSettingsAdvanced(false)}>← Voltar para Configurações</button><OperationsSettings canConfigureAsaas={["OWNER", "ADMIN"].includes((session?.role || "").toUpperCase())} companyName={session?.tenant.name||"Sua empresa"} isPlatformAdmin={session?.user.isPlatformAdmin===true} /></> : <SettingsCatalog onNavigate={(target) => { preloadWorkspace(target); setActive(target); }} onAdvanced={() => setSettingsAdvanced(true)} onCompanies={() => window.dispatchEvent(new Event("vexora:open-companies"))} />) : <section className="module-placeholder content-card"><h2>Acesso restrito</h2><p>Somente responsáveis pela configuração da empresa podem acessar este ambiente.</p></section>
          ) : (
            <section className="module-placeholder content-card">
              <span className="module-placeholder-icon"><Icon name={navigation.flatMap((group) => group.items).find((item) => item.label === active)?.icon ?? "messages"} size={25} /></span>
              <p className="eyebrow">MÓDULO DA PLATAFORMA</p><h2>{active}</h2>
              <p>O espaço de trabalho de <strong>{active}</strong> será conectado aos serviços operacionais na próxima etapa. Nenhuma ação ou dado da Véxora antiga é alterado por esta versão.</p>
              <div className="placeholder-status"><span /> Interface em preparação</div>
              <button className="secondary-button" onClick={() => setActive("Visão geral")}>← Voltar à visão geral</button>
            </section>
          )}
          {active !== "Atendimento" ? <footer className="page-footer"><span>© 2026 Véxora Suite</span><span>Uma plataforma. Vários módulos.</span></footer> : null}
        </div>
      </main>
      {assistantOpen ? <PersonalAssistantPanel onClose={() => setAssistantOpen(false)} /> : null}
      <ReminderCenter />
      <AlarmCenter />
      <nav className={"mobile-bottom-nav" + (active === "Visão geral" ? " mobile-overview-nav" : active === "Atendimento" ? " mobile-inbox-nav" : "")} aria-label={active === "Atendimento" ? "Ações da conversa" : "Navegação principal no celular"}>
        {active === "Atendimento" ? (
          <>
            <button type="button" className="active" aria-current="page" onClick={() => setMenuOpen(false)}><Icon name="messages" size={20}/><span>Conversa</span></button>
            <button type="button" onClick={() => { setMenuOpen(false); window.dispatchEvent(new CustomEvent("vexora:mobile-assume")); }}><Icon name="assume" size={20}/><span>Assumir</span></button>
            <button type="button" onClick={() => { setMenuOpen(false); window.dispatchEvent(new CustomEvent("vexora:mobile-transfer")); }}><Icon name="transfer" size={20}/><span>Transferir</span></button>
            <button type="button" onClick={() => { setMenuOpen(false); window.dispatchEvent(new CustomEvent("vexora:mobile-finalize")); }}><Icon name="finalize" size={20}/><span>Finalizar</span></button>
          </>
        ) : (
          <>
            <button type="button" className={active === "Atendimento" ? "active" : ""} onPointerEnter={()=>preloadWorkspace("Atendimento")} onFocus={()=>preloadWorkspace("Atendimento")} onClick={() => { preloadWorkspace("Atendimento");setActive("Atendimento"); setMenuOpen(false); }}><Icon name="messages" size={20}/><span>Conversa</span></button>
            {active !== "Visão geral" && <>
            <button type="button" onClick={() => { setActive("Atendimento"); setMenuOpen(false); window.dispatchEvent(new CustomEvent("vexora:mobile-transfer")); }}><Icon name="transfer" size={20}/><span>Transferir</span></button>
            <button type="button" className={menuOpen ? "active" : ""} onClick={() => setMenuOpen(value => !value)} aria-expanded={menuOpen} aria-controls="mobile-navigation-menu" aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}><Icon name="more" size={20}/><span>Mais</span></button>
            </>}
          </>
        )}
      </nav>
    </div>
  );
}

