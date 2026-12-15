/** Design system terrain — vert sahel, surfaces douces, typo nette. */

export const colors = {
  greenDeep: '#0F3D2E',
  greenPrimary: '#1B6B4A',
  greenSecondary: '#2D9F6F',
  greenSoft: '#E8F6EF',
  greenMist: '#F0FAF5',
  bg: '#F3F7F4',
  bgWarm: '#EEF4F0',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  ink: '#12241C',
  inkSoft: '#2A3F35',
  muted: '#6B7C73',
  line: '#DCE6DF',
  lineSoft: '#EAF0EC',
  warn: '#D97706',
  warnSoft: '#FFF7ED',
  danger: '#DC2626',
  dangerSoft: '#FEF2F2',
  info: '#0E7490',
  infoSoft: '#ECFEFF',
  overlay: 'rgba(15, 61, 46, 0.45)',
  white: '#FFFFFF',
};

/** Accents par rôle — sidebar + hubs. */
export const roleThemes: Record<
  string,
  { accent: string; soft: string; label: string; tagline: string }
> = {
  FARM_MANAGER: {
    accent: '#1B6B4A',
    soft: '#E8F6EF',
    label: 'Pilotage',
    tagline: 'Décider · approuver · diriger',
  },
  EMPLOYEE: {
    accent: '#0F766E',
    soft: '#ECFDF5',
    label: 'Terrain',
    tagline: 'Exécuter · collecter · signaler',
  },
  LIVESTOCK_MANAGER: {
    accent: '#B45309',
    soft: '#FFF7ED',
    label: 'Élevage',
    tagline: 'Lots · effectifs · performances',
  },
  VET: {
    accent: '#BE123C',
    soft: '#FFF1F2',
    label: 'Sanitaire',
    tagline: 'Soigner · prévenir · rappeler',
  },
  STOREKEEPER: {
    accent: '#1D4ED8',
    soft: '#EFF6FF',
    label: 'Magasin',
    tagline: 'Réception · sortie · seuils',
  },
  ACCOUNTANT: {
    accent: '#6D28D9',
    soft: '#F5F3FF',
    label: 'Finance',
    tagline: 'Trésorerie · créances · paiements',
  },
  SALES: {
    accent: '#C2410C',
    soft: '#FFF7ED',
    label: 'Commercial',
    tagline: 'Clients · ventes · factures',
  },
  OWNER: {
    accent: '#0F3D2E',
    soft: '#F0FAF5',
    label: 'Propriétaire',
    tagline: 'Consolider · superviser · lire',
  },
  ADMIN: {
    accent: '#334155',
    soft: '#F1F5F9',
    label: 'Administration',
    tagline: 'Comptes · rôles · réglages',
  },
};

export function themeForRole(code?: string | null) {
  return roleThemes[code || ''] || roleThemes.EMPLOYEE;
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
    shadowColor: '#0F3D2E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  soft: {
    shadowColor: '#0F3D2E',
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
