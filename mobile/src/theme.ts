/** Couleurs et tailles des maquettes (docs/maquettes). */

export const colors = {
  greenDeep: '#0F3D22',
  greenHeader: '#14532D',
  greenPrimary: '#166534',
  greenSecondary: '#15803D',
  greenSoft: '#DCFCE7',
  greenMist: '#F0FDF4',
  bg: '#F4F6F4',
  bgWarm: '#EEF1EE',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  ink: '#17251C',
  inkSoft: '#2A3A30',
  muted: '#5F6B63',
  line: '#E3E8E3',
  inputLine: '#D9E0DA',
  lineSoft: '#E3E8E3',
  warn: '#D97706',
  /** Ocre des boutons : assez foncé pour un texte blanc lisible. */
  ochreFill: '#B45309',
  warnSoft: '#FEF3C7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  info: '#2563EB',
  infoSoft: '#DBEAFE',
  overlay: 'rgba(8, 20, 12, 0.55)',
  white: '#FFFFFF',
  onHeaderMuted: '#BFE3C9',
  iconMuted: '#6B776F',
  tabIdle: '#6B776F',
};

/** Libellés par rôle. Même vert pour tous : seul l’avatar change de couleur. */
export const roleThemes: Record<
  string,
  { accent: string; soft: string; label: string; tagline: string }
> = {
  FARM_MANAGER: {
    accent: colors.greenPrimary,
    soft: colors.greenSoft,
    label: 'Pilotage',
    tagline: 'Décider · approuver · diriger',
  },
  EMPLOYEE: {
    accent: colors.greenPrimary,
    soft: colors.greenSoft,
    label: 'Terrain',
    tagline: 'Exécuter · collecter · signaler',
  },
  LIVESTOCK_MANAGER: {
    accent: colors.greenPrimary,
    soft: colors.greenSoft,
    label: 'Élevage',
    tagline: 'Lots · effectifs · performances',
  },
  VET: {
    accent: colors.greenPrimary,
    soft: colors.greenSoft,
    label: 'Sanitaire',
    tagline: 'Soigner · prévenir · rappeler',
  },
  STOREKEEPER: {
    accent: colors.greenPrimary,
    soft: colors.greenSoft,
    label: 'Magasin',
    tagline: 'Réception · sortie · seuils',
  },
  ACCOUNTANT: {
    accent: colors.greenPrimary,
    soft: colors.greenSoft,
    label: 'Finance',
    tagline: 'Trésorerie · créances · paiements',
  },
  SALES: {
    accent: colors.greenPrimary,
    soft: colors.greenSoft,
    label: 'Commercial',
    tagline: 'Clients · ventes · factures',
  },
  OWNER: {
    accent: colors.greenPrimary,
    soft: colors.greenSoft,
    label: 'Propriétaire',
    tagline: 'Consolider · superviser · lire',
  },
  ADMIN: {
    accent: colors.greenPrimary,
    soft: colors.greenSoft,
    label: 'Administration',
    tagline: 'Comptes · rôles · réglages',
  },
};

export function themeForRole(code?: string | null) {
  return roleThemes[code || ''] || roleThemes.EMPLOYEE;
}

const roleAvatars: Record<string, { bg: string; fg: string }> = {
  OWNER: { bg: '#DDD6FE', fg: '#5B21B6' },
  ADMIN: { bg: '#BAE6FD', fg: '#075985' },
  FARM_MANAGER: { bg: '#FCD34D', fg: '#78350F' },
  LIVESTOCK_MANAGER: { bg: '#FED7AA', fg: '#9A3412' },
  VET: { bg: '#FECACA', fg: '#991B1B' },
  STOREKEEPER: { bg: '#E2E8F0', fg: '#334155' },
  ACCOUNTANT: { bg: '#BBF7D0', fg: '#166534' },
  SALES: { bg: '#FBCFE8', fg: '#9D174D' },
  EMPLOYEE: { bg: '#FCD34D', fg: '#78350F' },
};

export function avatarForRole(code?: string | null) {
  return roleAvatars[code || ''] || roleAvatars.EMPLOYEE;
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
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
};

export const shadow = {
  card: {
    shadowColor: '#0F3D22',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  soft: {
    shadowColor: '#0F3D22',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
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
