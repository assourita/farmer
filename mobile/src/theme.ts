/** Palette « sable et encre » : neutres chauds, noir doux, une touche de bronze. */

export const colors = {
  /** Fond des boutons principaux et des choix actifs. */
  primary: '#211F1B',
  /** Icônes, liens et repères. */
  accent: '#85602F',
  /** Accent lisible sur fond sombre. */
  gold: '#E3C79C',
  /** Aplat bronze, assez foncé pour un texte blanc. */
  bronze: '#85602F',
  charcoal: '#1F1D19',
  night: '#1A1815',
  sand: '#EFE6D8',
  mist: '#F7F2EA',
  bg: '#F5F2EC',
  bgWarm: '#ECE7DE',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  ink: '#211F1B',
  inkSoft: '#3D3932',
  muted: '#6B655B',
  line: '#E8E2D7',
  inputLine: '#DCD4C6',
  lineSoft: '#EEE9DF',
  track: '#EAE4D9',
  success: '#3C7350',
  successSoft: '#E3EEE4',
  successInk: '#285239',
  warn: '#C77A1B',
  warnSoft: '#FAEBD0',
  warnInk: '#82480B',
  danger: '#B8382E',
  dangerSoft: '#F9E3DF',
  dangerInk: '#8C2A22',
  info: '#45617A',
  infoSoft: '#E4EAEF',
  infoInk: '#334B60',
  overlay: 'rgba(20, 18, 15, 0.55)',
  white: '#FFFFFF',
  onHeaderMuted: '#C9BFAF',
  iconMuted: '#7A7469',
  tabIdle: '#7A7469',
};

/** Libellés par rôle. Mêmes couleurs pour tous : seul l’avatar change de couleur. */
export const roleThemes: Record<
  string,
  { accent: string; soft: string; label: string; tagline: string }
> = {
  FARM_MANAGER: {
    accent: colors.charcoal,
    soft: colors.sand,
    label: 'Pilotage',
    tagline: 'Gérer la ferme au quotidien',
  },
  COURIER: {
    accent: colors.charcoal,
    soft: colors.sand,
    label: 'Coursier',
    tagline: 'Enlever · livrer · confirmer',
  },
  OWNER: {
    accent: colors.charcoal,
    soft: colors.sand,
    label: 'Propriétaire',
    tagline: 'Superviser · décider · approuver',
  },
};

export function themeForRole(code?: string | null) {
  return roleThemes[code || ''] || roleThemes.OWNER;
}

const roleAvatars: Record<string, { bg: string; fg: string }> = {
  OWNER: { bg: '#211F1B', fg: '#E3C79C' },
  FARM_MANAGER: { bg: '#E3C79C', fg: '#3A2A12' },
  COURIER: { bg: '#CBD6DF', fg: '#263B4D' },
};

export function avatarForRole(code?: string | null) {
  return roleAvatars[code || ''] || roleAvatars.OWNER;
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const radius = {
  sm: 12,
  md: 16,
  lg: 20,
  xl: 26,
  pill: 999,
};

export const shadow = {
  card: {
    shadowColor: '#3A2F1E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 3,
  },
  soft: {
    shadowColor: '#3A2F1E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },
};

export const typography = {
  brand: {
    fontSize: 12,
    fontWeight: '800' as const,
    letterSpacing: 1.6,
  },
  hero: {
    fontSize: 30,
    fontWeight: '800' as const,
    letterSpacing: -0.6,
  },
  title: {
    fontSize: 22,
    fontWeight: '800' as const,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 15,
    fontWeight: '500' as const,
    lineHeight: 22,
  },
  body: {
    fontSize: 15,
    fontWeight: '500' as const,
  },
  label: {
    fontSize: 13,
    fontWeight: '700' as const,
  },
  caption: {
    fontSize: 12,
    fontWeight: '600' as const,
  },
};
