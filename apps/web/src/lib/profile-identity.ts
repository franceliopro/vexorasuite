/**
 * Identidade visual por perfil de empresa: entrar em cada empresa deve
 * parecer outro sistema — cores, símbolo e vocabulário próprios, sobre o
 * mesmo núcleo. A marca personalizada da empresa (logo/cores salvas)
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
    primary: "#7A2E4D",
    accent: "#D9A441",
    soft: "#FAF0E6",
    symbol: "music",
    tagline: "Aulas, presença e mensalidades",
  },
  // Rastreamento veicular: atendimento e localização.
  "vehicle-tracking": {
    id: "vehicle-tracking",
    primary: "#0F766E",
    accent: "#F59E0B",
    soft: "#E6F4F1",
    symbol: "radar",
    tagline: "Atendimento, veículos e financeiro",
  },
  // Agência/matriz: Studio, Traffic e sites.
  platform: {
    id: "platform",
    primary: "#4F46E5",
    accent: "#E86A17",
    soft: "#EEF0FE",
    symbol: "agency",
    tagline: "Agência · sites, social media e tráfego",
  },
};

export function profileIdentity(segmentId?: string | null, tenantKind?: string | null): ProfileIdentity {
  const fallback = IDENTITIES.platform as ProfileIdentity;
  if (tenantKind === "PLATFORM") return fallback;
  return IDENTITIES[segmentId || ""] ?? fallback;
}
