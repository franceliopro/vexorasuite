/**
 * Identidade visual por perfil de empresa: entrar em cada empresa deve
 * estilo global Véxora; só dados, módulos, vocabulário funcional e cor
 * controlada da paleta oficial mudam por empresa. A marca personalizada da empresa (logo/cores salvas)
 * continua vencendo estes padrões.
 */
export type ProfileIdentity = {
  id: string;
  primary: string;
  accent: string;
  soft: string;
  symbol: "flame-book" | "music" | "radar" | "agency";
  tagline: string;
};

const IDENTITIES: Record<string, ProfileIdentity> = {
  // Faculdade teológica/EJA/cursos soltos: azul institucional + laranja da chama.
  school: {
    id: "school",
    primary: "#123B7A",
    accent: "#E86A17",
    soft: "#EAF0FA",
    symbol: "flame-book",
    tagline: "Secretaria acadêmica · cursos, matrículas, agenda e mensalidades",
  },
  // Escola de música: identidade musical quente, aula individual.
  "music-school": {
    id: "music-school",
    primary: "#111827",
    accent: "#111827",
    soft: "#F4F4F5",
    symbol: "music",
    tagline: "Aulas, presença e mensalidades",
  },
  // Rastreamento veicular: atendimento e localização.
  "vehicle-tracking": {
    id: "vehicle-tracking",
    primary: "#1D4ED8",
    accent: "#EA580C",
    soft: "#EFF6FF",
    symbol: "radar",
    tagline: "Atendimento, veículos e financeiro",
  },
  // Agência/matriz: Studio, Traffic e sites.
  platform: {
    id: "platform",
    primary: "#2563EB",
    accent: "#2563EB",
    soft: "#EFF6FF",
    symbol: "agency",
    tagline: "Agência · sites, social media e tráfego",
  },
};

export function profileIdentity(segmentId?: string | null, tenantKind?: string | null): ProfileIdentity {
  const fallback = IDENTITIES.platform as ProfileIdentity;
  if (tenantKind === "PLATFORM") return fallback;
  return IDENTITIES[segmentId || ""] ?? fallback;
}
