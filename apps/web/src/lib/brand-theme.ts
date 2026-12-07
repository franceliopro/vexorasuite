import { brandTextColor } from "./tenant-cache";

export type BrandAssets = {
  primaryColor: string;
  logoLight?: string;
  logoDark?: string;
  favicon?: string;
  logoShape?: "square" | "round" | "rectangular";
  logoMaxWidth?: number;
  logoMaxHeight?: number;
  showCompanyName?: boolean;
  fontScalePercent?: number;
  displayName?: string;
  sidebarBackground?: string;
  sidebarForeground?: string;
  sidebarHover?: string;
  /** Aparência da empresa — claro por padrão, escuro só quando ativado. */
  themeMode?: "light" | "dark";
  /** Aplicar a cor de fundo da sidebar também no modo escuro. */
  sidebarBackgroundInDark?: boolean;
};

/** WCAG contrast ratio between two #RRGGBB colors. */
export function wcagRatio(hexA: string, hexB: string): number {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  };
  const a = lum(hexA), b = lum(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Applies the tenant brand color to the document. Single source of truth for --primary* tokens. */
export function applyBrandTheme(color: string, root: HTMLElement = document.documentElement): void {
  const contrast = brandTextColor(color);
  root.style.setProperty("--primary", color);
  root.style.setProperty("--primary-contrast", contrast);
  root.style.setProperty("--primary-soft", `color-mix(in srgb, ${color} 13%, var(--card))`);
  // Sidebar, highlights and focus rings follow the brand color automatically.
  root.style.setProperty("--sb-active", color);
  root.style.setProperty("--sb-active-tx", contrast);
  root.style.setProperty("--ring", `0 0 0 4px color-mix(in srgb, ${color} 18%, transparent)`);
}

/** Normalizes a picked color: returns the uppercase hex when valid, otherwise "". */
export function sanitizeHex(value: unknown): string {
  const clean = typeof value === "string" ? value.trim().toUpperCase() : "";
  return HEX.test(clean) ? clean : "";
}

/** A cor da marca sempre recebe texto automático com contraste AA. */
export function brandIsReadable(hex: string): boolean {
  const clean = sanitizeHex(hex);
  if (!clean) return false;
  return wcagRatio(clean, brandTextColor(clean)) >= 4.5;
}

export const HYBRID_SIDEBAR_DEFAULTS = {
  background: "#1D4ED8",
  foreground: "#F8FAFC",
  hover: "#1E40AF",
} as const;

const SIDEBAR_PROPS = ["--sb-bg", "--sb-tx", "--sb-on", "--sb-ln", "--sb-mut", "--sb-thumb"] as const;

/**
 * Pinta a sidebar com as cores da empresa.
 * - Claro e híbrido: a personalização vale sempre que houver cor escolhida.
 * - Escuro: só vale quando a empresa marca `sidebarBackgroundInDark`.
 * Sem personalização, os tokens são limpos e o tema volta ao padrão.
 */
export function applySidebarTheme(
  custom: Pick<BrandAssets, "sidebarBackground" | "sidebarForeground" | "sidebarHover" | "sidebarBackgroundInDark"> | null | undefined,
  theme: string | undefined,
  root: HTMLElement = document.documentElement,
): void {
  const bg = sanitizeHex(custom?.sidebarBackground || "");
  const fg = sanitizeHex(custom?.sidebarForeground || "");
  const hover = sanitizeHex(custom?.sidebarHover || "");
  const hasCustom = Boolean(bg || fg || hover);
  const enabledInDark = custom?.sidebarBackgroundInDark === true;
  const clear = () => {
    for (const prop of SIDEBAR_PROPS) root.style.removeProperty(prop);
    root.removeAttribute("data-sidebar-custom");
  };
  if (!hasCustom || (theme === "dark" && !enabledInDark)) { clear(); return; }
  const background = bg || (theme === "dark" ? "#0F172A" : "#FFFFFF");
  const foreground = fg || brandTextColor(background);
  const hoverColor = hover || `color-mix(in srgb, ${foreground} 12%, ${background})`;
  root.style.setProperty("--sb-bg", background);
  root.style.setProperty("--sb-tx", foreground);
  root.style.setProperty("--sb-on", hoverColor);
  root.style.setProperty("--sb-ln", `color-mix(in srgb, ${foreground} 20%, ${background})`);
  root.style.setProperty("--sb-mut", `color-mix(in srgb, ${foreground} 84%, ${background})`);
  root.style.setProperty("--sb-thumb", `color-mix(in srgb, ${foreground} 52%, ${background})`);
  root.setAttribute("data-sidebar-custom", "true");
}

/** Applies brand tokens that depend on the active theme (primary always; sidebar per theme). */
export function applyBrandAll(
  assets: BrandAssets | null | undefined,
  theme: string | undefined,
  root: HTMLElement = document.documentElement,
): void {
  if (!assets) return;
  const primary = sanitizeHex(assets.primaryColor);
  if (primary) applyBrandTheme(primary, root);
  applySidebarTheme(assets, theme, root);
}
