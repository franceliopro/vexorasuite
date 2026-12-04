/** Posições fixas da marca no File Manager. A IA lê estes caminhos e não precisa adivinhar onde fica o logo. */
export const BRAND_FOLDER = "Marca";

export const BRAND_IMAGE_TYPES = ["image/png", "image/svg+xml", "image/webp", "image/jpeg"] as const;

export const BRAND_SLOTS = {
  logoLight: { path: "Marca/logo-claro", label: "Logo para fundo claro", multiple: false },
  logoDark: { path: "Marca/logo-escuro", label: "Logo para fundo escuro", multiple: false },
  visualElements: { path: "Marca/elementos", label: "Elementos visuais (texturas, padrões e fotos autorizadas)", multiple: true },
} as const;

export type BrandSlot = keyof typeof BRAND_SLOTS;

/** Identifica a posição de um arquivo pelo caminho dentro do File Manager. */
export function brandSlotForPath(filePath: string): BrandSlot | null {
  const normalized = filePath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (normalized.startsWith(BRAND_SLOTS.visualElements.path + "/")) return "visualElements";
  const logoMatch = (["logoLight", "logoDark"] as const).find((slot) => {
    const base = BRAND_SLOTS[slot].path;
    return normalized === base || normalized.startsWith(base + ".");
  });
  return logoMatch ?? null;
}

export type SectionBackground = "light" | "dark";

/**
 * Escolhe o logo para a seção. Sem a versão do fundo correto, devolve null:
 * a IA deve usar o nome da marca em texto, nunca o logo claro sobre fundo escuro.
 */
export function logoForSection(background: SectionBackground, available: { logoLight?: string | null; logoDark?: string | null }): string | null {
  const chosen = background === "dark" ? available.logoDark : available.logoLight;
  return chosen ? chosen : null;
}
