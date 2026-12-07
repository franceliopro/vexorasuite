// Aparência por empresa do Véxora Studio/Tráfego Pago.
// Claro é o padrão; o modo escuro e a cor da sidebar são salvos na empresa.

export type StudioAppearance = {
  primaryColor?: string;
  sidebarBackground?: string;
  sidebarForeground?: string;
  sidebarHover?: string;
  themeMode?: 'light' | 'dark';
  sidebarBackgroundInDark?: boolean;
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export function sanitizeHex(value: unknown): string {
  const clean = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return HEX.test(clean) ? clean : '';
}

/** Texto legível (claro ou escuro) para um fundo hexadecimal. */
export function readableTextOn(hex: string): string {
  const channels = [1, 3, 5]
    .map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4)));
  const luminance = 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
  return luminance > 0.55 ? '#0F172A' : '#FFFFFF';
}

export function resolveThemeMode(settings?: StudioAppearance | null): 'light' | 'dark' {
  return settings?.themeMode === 'dark' ? 'dark' : 'light';
}

/**
 * Aplica a identidade da empresa no documento.
 * A cor de fundo da sidebar vale no claro por padrão; no escuro só quando
 * `sidebarBackgroundInDark` for verdadeiro. Sem personalização, os tokens
 * inline são removidos e o tema volta ao padrão.
 */
export function applyStudioAppearance(
  settings: StudioAppearance | null | undefined,
  theme?: string,
): void {
  if (!settings) return;
  const root = document.documentElement;
  const primary = sanitizeHex(settings.primaryColor);
  if (primary) {
    root.style.setProperty('--primary', primary);
    root.style.setProperty('--blue', primary);
    root.style.setProperty('--primary-contrast', readableTextOn(primary));
  }

  const mode = theme === 'dark' || theme === 'light'
    ? theme
    : resolveThemeMode(settings);
  const background = sanitizeHex(settings.sidebarBackground);
  const foreground = sanitizeHex(settings.sidebarForeground);
  const hover = sanitizeHex(settings.sidebarHover);
  const enabled = Boolean(background) && (mode !== 'dark' || settings.sidebarBackgroundInDark === true);

  if (!enabled) {
    for (const prop of ['--sidebar-bg', '--sidebar-text', '--sidebar-muted', '--sidebar-hover', '--sidebar-line']) {
      root.style.removeProperty(prop);
    }
    root.removeAttribute('data-sidebar-custom');
    return;
  }

  const text = foreground || readableTextOn(background);
  root.style.setProperty('--sidebar-bg', background);
  root.style.setProperty('--sidebar-text', text);
  root.style.setProperty('--sidebar-muted', `color-mix(in srgb, ${text} 78%, ${background})`);
  root.style.setProperty('--sidebar-hover', hover || `color-mix(in srgb, ${text} 12%, ${background})`);
  root.style.setProperty('--sidebar-line', `color-mix(in srgb, ${text} 18%, ${background})`);
  root.setAttribute('data-sidebar-custom', 'true');
}
