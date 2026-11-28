import type { ClubTheme } from './club-types';

const HEX = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

export function normalizeHex(color: string | null | undefined, fallback: string): string {
  if (!color) return fallback;
  const c = color.trim();
  return HEX.test(c) ? c : fallback;
}

export function clubThemeFromOrg(org: {
  theme_primary?: string | null;
  theme_secondary?: string | null;
  theme_accent?: string | null;
}): ClubTheme {
  return {
    primary: normalizeHex(org.theme_primary, '#0047B3'),
    secondary: normalizeHex(org.theme_secondary, '#001533'),
    accent: normalizeHex(org.theme_accent, '#0055CC'),
  };
}

/** CSS variables for a club-scoped wrapper */
export function clubThemeStyle(theme: ClubTheme): React.CSSProperties {
  return {
    ['--club-primary' as string]: theme.primary,
    ['--club-secondary' as string]: theme.secondary,
    ['--club-accent' as string]: theme.accent,
  };
}