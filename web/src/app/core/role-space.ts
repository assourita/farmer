/** Espaces métier + navigation stricte / fusionnée par rôles cumulés. */

export type RoleSpaceId =
  | 'owner'
  | 'admin'
  | 'manager'
  | 'livestock'
  | 'vet'
  | 'store'
  | 'accountant'
  | 'sales'
  | 'employee';

export type NavItem = {
  path: string;
  label: string;
  icon: string;
};

export type NavGroup = {
  title: string;
  items: NavItem[];
};

export const ROLE_SPACE_META: Record<
  RoleSpaceId,
  { code: string; label: string; path: string }
> = {
  owner: { code: 'OWNER', label: 'Propriétaire', path: '/app/spaces/owner' },
  admin: {
    code: 'ADMIN',
    label: 'Admin de ferme',
    path: '/app/spaces/admin',
  },
  manager: { code: 'FARM_MANAGER', label: 'Gérant', path: '/app/spaces/manager' },
  livestock: {
    code: 'LIVESTOCK_MANAGER',
    label: 'Responsable d’élevage',
    path: '/app/spaces/livestock',
  },
  vet: { code: 'VET', label: 'Vétérinaire', path: '/app/spaces/vet' },
  store: { code: 'STOREKEEPER', label: 'Magasinier', path: '/app/spaces/store' },
  accountant: {
    code: 'ACCOUNTANT',
    label: 'Comptable',
    path: '/app/spaces/accountant',
  },
  sales: { code: 'SALES', label: 'Commercial', path: '/app/spaces/sales' },
  employee: { code: 'EMPLOYEE', label: 'Employé', path: '/app/spaces/employee' },
};

/** Menu latéral plat (rôles sans groupes dédiés). */
export const ROLE_NAV: Record<string, NavItem[]> = {
  OWNER: [], // voir ROLE_NAV_GROUPS.OWNER
  ADMIN: [], // voir ROLE_NAV_GROUPS.ADMIN
  LIVESTOCK_MANAGER: [
    { path: '/app/spaces/livestock', label: 'Élevage', icon: 'layout-dashboard' },
    { path: '/app/animals', label: 'Animaux', icon: 'paw-print' },
    { path: '/app/batches', label: 'Lots', icon: 'layers' },
    { path: '/app/eggs', label: 'Œufs / pondeuses', icon: 'package' },
    { path: '/app/health', label: 'Santé', icon: 'heart-pulse' },
    { path: '/app/traceability', label: 'Traçabilité', icon: 'file-text' },
    { path: '/app/tasks', label: 'Tâches équipe', icon: 'clipboard-list' },
    { path: '/app/employees', label: 'Équipe', icon: 'users' },
    { path: '/app/purchasing', label: 'Demandes d’achat', icon: 'shopping-cart' },
    { path: '/app/reports', label: 'Rapports élevage', icon: 'bar-chart-3' },
    { path: '/app/support', label: 'Support', icon: 'bell' },
  ],
  VET: [
    { path: '/app/spaces/vet', label: 'Sanitaire', icon: 'layout-dashboard' },
    { path: '/app/health', label: 'Actes & suivis', icon: 'heart-pulse' },
    { path: '/app/animals', label: 'Fiches animaux', icon: 'paw-print' },
    { path: '/app/traceability', label: 'Traçabilité', icon: 'file-text' },
    { path: '/app/tasks', label: 'Tâches sanitaires', icon: 'clipboard-list' },
    { path: '/app/purchasing', label: 'Besoins matériels', icon: 'shopping-cart' },
    { path: '/app/support', label: 'Support', icon: 'bell' },
  ],
  STOREKEEPER: [
    { path: '/app/spaces/store', label: 'Magasin', icon: 'layout-dashboard' },
    { path: '/app/inventory', label: 'Stocks', icon: 'package' },
    { path: '/app/purchasing', label: 'Réceptions', icon: 'shopping-cart' },
    { path: '/app/tasks', label: 'Tâches magasin', icon: 'clipboard-list' },
    { path: '/app/support', label: 'Support', icon: 'bell' },
  ],
  ACCOUNTANT: [
    { path: '/app/spaces/accountant', label: 'Comptabilité', icon: 'layout-dashboard' },
    { path: '/app/invoices', label: 'Factures', icon: 'file-text' },
    { path: '/app/treasury', label: 'Paiements / trésorerie', icon: 'wallet' },
    { path: '/app/partners', label: 'Partenaires', icon: 'users' },
    { path: '/app/purchasing', label: 'Achats (suivi)', icon: 'shopping-cart' },
    { path: '/app/sales', label: 'Ventes (suivi)', icon: 'trending-up' },
    { path: '/app/reports', label: 'Rapports / export CSV', icon: 'bar-chart-3' },
    { path: '/app/support', label: 'Support', icon: 'bell' },
  ],
  SALES: [
    { path: '/app/spaces/sales', label: 'Commercial', icon: 'layout-dashboard' },
    { path: '/app/partners', label: 'Clients', icon: 'users' },
    { path: '/app/sales', label: 'Devis / commandes', icon: 'trending-up' },
    { path: '/app/traceability', label: 'Traçabilité', icon: 'file-text' },
    { path: '/app/inventory', label: 'Dispo vente', icon: 'package' },
    { path: '/app/invoices', label: 'Factures', icon: 'file-text' },
    { path: '/app/tasks', label: 'Tâches', icon: 'clipboard-list' },
    { path: '/app/support', label: 'Support', icon: 'bell' },
  ],
  EMPLOYEE: [
    { path: '/app/spaces/employee', label: 'Mes tâches', icon: 'layout-dashboard' },
    { path: '/app/tasks', label: 'Planning', icon: 'clipboard-list' },
    { path: '/app/health', label: 'Signalements', icon: 'heart-pulse' },
    { path: '/app/eggs', label: 'Collecte œufs', icon: 'package' },
    { path: '/app/animals', label: 'Animaux (consult.)', icon: 'paw-print' },
    { path: '/app/purchasing', label: 'Besoin matériel', icon: 'shopping-cart' },
    { path: '/app/support', label: 'Support', icon: 'bell' },
  ],
};

/**
 * Menus courts et lisibles.
 * Propriétaire = consulter / contrôler.
 * Gérant = piloter / exécuter.
 */
export const ROLE_NAV_GROUPS: Record<string, NavGroup[]> = {
  ADMIN: [
    {
      title: '',
      items: [
        {
          path: '/app/spaces/admin',
          label: 'Centre de configuration',
          icon: 'layout-dashboard',
        },
      ],
    },
    {
      title: 'Comptes & accès',
      items: [
        { path: '/app/team', label: 'Utilisateurs & rôles', icon: 'shield' },
        { path: '/app/employees', label: 'Fiches personnel', icon: 'users' },
      ],
    },
    {
      title: 'Référentiels',
      items: [
        { path: '/app/inventory', label: 'Articles / stocks', icon: 'package' },
        { path: '/app/partners', label: 'Partenaires', icon: 'users' },
      ],
    },
    {
      title: 'Sécurité',
      items: [
        {
          path: '/app/settings/regional',
          label: 'Paramètres régionaux',
          icon: 'home',
        },
        { path: '/app/audit', label: 'Journal d’audit', icon: 'clipboard-list' },
        {
          path: '/app/support',
          label: 'Support & sauvegardes',
          icon: 'bell',
        },
      ],
    },
  ],
  OWNER: [
    {
      title: '',
      items: [
        { path: '/app/spaces/owner', label: 'Tableau de bord', icon: 'layout-dashboard' },
        {
          path: '/app/consolidation',
          label: 'Multi-fermes',
          icon: 'bar-chart-3',
        },
      ],
    },
    {
      title: 'Consulter les résultats',
      items: [
        { path: '/app/animals', label: 'Animaux', icon: 'paw-print' },
        { path: '/app/eggs', label: 'Œufs / aviculture', icon: 'package' },
        { path: '/app/health', label: 'Santé', icon: 'heart-pulse' },
        { path: '/app/traceability', label: 'Traçabilité', icon: 'file-text' },
        { path: '/app/sales', label: 'Ventes', icon: 'trending-up' },
        { path: '/app/purchasing', label: 'Achats', icon: 'shopping-cart' },
        { path: '/app/invoices', label: 'Factures', icon: 'file-text' },
        { path: '/app/treasury', label: 'Trésorerie', icon: 'wallet' },
      ],
    },
    {
      title: 'Gouvernance',
      items: [
        { path: '/app/team', label: 'Nommer le gérant', icon: 'shield' },
        { path: '/app/owner-reports', label: 'Rapports du gérant', icon: 'file-text' },
        { path: '/app/reports', label: 'Statistiques', icon: 'bar-chart-3' },
        {
          path: '/app/settings/regional',
          label: 'Paramètres régionaux',
          icon: 'home',
        },
        { path: '/app/audit', label: 'Historique', icon: 'clipboard-list' },
        {
          path: '/app/support',
          label: 'Support & sauvegardes',
          icon: 'bell',
        },
      ],
    },
  ],
  FARM_MANAGER: [
    {
      title: '',
      items: [
        { path: '/app/spaces/manager', label: 'Vue gérant', icon: 'layout-dashboard' },
      ],
    },
    {
      title: 'Travail du jour',
      items: [
        { path: '/app/tasks', label: 'Tâches', icon: 'clipboard-list' },
        { path: '/app/animals', label: 'Animaux', icon: 'paw-print' },
        { path: '/app/batches', label: 'Lots', icon: 'layers' },
        { path: '/app/health', label: 'Santé', icon: 'heart-pulse' },
        { path: '/app/traceability', label: 'Traçabilité', icon: 'file-text' },
        { path: '/app/inventory', label: 'Stocks', icon: 'package' },
      ],
    },
    {
      title: 'Achats & ventes',
      items: [
        { path: '/app/purchasing', label: 'Achats', icon: 'shopping-cart' },
        { path: '/app/sales', label: 'Ventes', icon: 'trending-up' },
        { path: '/app/partners', label: 'Clients / fournis.', icon: 'users' },
        { path: '/app/invoices', label: 'Factures', icon: 'file-text' },
        { path: '/app/treasury', label: 'Trésorerie', icon: 'wallet' },
      ],
    },
    {
      title: 'Administration de la ferme',
      items: [
        { path: '/app/employees', label: 'Personnel', icon: 'users' },
        { path: '/app/inventory', label: 'Articles / stocks', icon: 'package' },
        { path: '/app/partners', label: 'Partenaires', icon: 'users' },
        {
          path: '/app/settings/regional',
          label: 'Paramètres régionaux',
          icon: 'home',
        },
        { path: '/app/audit', label: 'Journal d’audit', icon: 'clipboard-list' },
        {
          path: '/app/support',
          label: 'Support & sauvegardes',
          icon: 'bell',
        },
      ],
    },
    {
      title: 'Comptes rendus',
      items: [
        { path: '/app/owner-reports', label: 'Rapport propriétaire', icon: 'file-text' },
        { path: '/app/reports', label: 'Statistiques', icon: 'bar-chart-3' },
      ],
    },
  ],
};

const HOME_PRIORITY: RoleSpaceId[] = [
  'manager',
  'owner',
  'admin',
  'livestock',
  'vet',
  'store',
  'accountant',
  'sales',
  'employee',
];

const CODE_TO_SPACE: Record<string, RoleSpaceId> = {
  FARM_MANAGER: 'manager',
  OWNER: 'owner',
  ADMIN: 'admin',
  LIVESTOCK_MANAGER: 'livestock',
  VET: 'vet',
  STOREKEEPER: 'store',
  ACCOUNTANT: 'accountant',
  SALES: 'sales',
  EMPLOYEE: 'employee',
};

export function roleCodesFromMembership(m: {
  role_code?: string;
  role_codes?: string[];
} | null): string[] {
  if (!m) return [];
  if (m.role_codes?.length) return [...m.role_codes];
  return m.role_code ? [m.role_code] : [];
}

/** Rôles ordonnés (priorité métier) pour un cumul. */
export function orderedRoleCodes(codes: string[]): string[] {
  const unique = [...new Set(codes.filter(Boolean))];
  const ordered = HOME_PRIORITY.map((id) => ROLE_SPACE_META[id].code).filter((c) =>
    unique.includes(c)
  );
  for (const c of unique) {
    if (!ordered.includes(c)) ordered.push(c);
  }
  return ordered.length ? ordered : ['EMPLOYEE'];
}

/** Rôle qui pilote l’accueil (priorité métier si cumul). */
export function primaryRoleCode(codes: string[]): string {
  return orderedRoleCodes(codes)[0] || 'EMPLOYEE';
}

export function roleLabelsFromCodes(codes: string[]): string[] {
  return orderedRoleCodes(codes).map((code) => {
    const space = CODE_TO_SPACE[code];
    return space ? ROLE_SPACE_META[space].label : code;
  });
}

export function groupsForSingleRole(code: string): NavGroup[] {
  const grouped = ROLE_NAV_GROUPS[code];
  if (grouped?.length) {
    return grouped
      .map((g) => ({
        title: g.title,
        items: g.items.map((i) => ({ ...i })),
      }))
      .filter((g) => g.items.length > 0);
  }
  const items = ROLE_NAV[code] || ROLE_NAV['EMPLOYEE'];
  const space = CODE_TO_SPACE[code];
  const title = space ? ROLE_SPACE_META[space].label : '';
  return [{ title, items: items.map((i) => ({ ...i })) }];
}

/**
 * Un seul menu à la fois.
 * En cumul (ex. propriétaire + gérant), passer `activeRoleCode` pour
 * afficher le mode choisi — pas de fusion illisible.
 */
export function navGroupsForRoles(
  codes: string[],
  activeRoleCode?: string | null
): NavGroup[] {
  const ordered = orderedRoleCodes(codes);
  const active =
    activeRoleCode && ordered.includes(activeRoleCode)
      ? activeRoleCode
      : ordered[0];
  return groupsForSingleRole(active);
}

export function navForRoles(codes: string[], activeRoleCode?: string | null): NavItem[] {
  return navGroupsForRoles(codes, activeRoleCode).flatMap((g) => g.items);
}

/** Modes proposés dans le sélecteur de rôle (sidebar). */
export function navModeOptions(codes: string[]): Array<{
  code: string;
  label: string;
  homePath: string;
  hint: string;
}> {
  return orderedRoleCodes(codes).map((code) => {
    const space = CODE_TO_SPACE[code];
    const meta = space ? ROLE_SPACE_META[space] : null;
    const hints: Record<string, string> = {
      OWNER: 'Contrôler',
      FARM_MANAGER: 'Diriger',
      ADMIN: 'Configurer',
      LIVESTOCK_MANAGER: 'Élever',
      VET: 'Soigner',
      STOREKEEPER: 'Stocker',
      ACCOUNTANT: 'Comptabiliser',
      SALES: 'Vendre',
      EMPLOYEE: 'Exécuter',
    };
    return {
      code,
      label: meta?.label || code,
      homePath: meta?.path || '/app',
      hint: hints[code] || '',
    };
  });
}

export function resolveHomeSpace(codes: string[]): { space: RoleSpaceId; path: string } {
  const primary = primaryRoleCode(codes);
  const space = CODE_TO_SPACE[primary] || 'employee';
  return { space, path: ROLE_SPACE_META[space].path };
}

export function spacesForCodes(codes: string[]): RoleSpaceId[] {
  const set = new Set<RoleSpaceId>();
  for (const c of codes) {
    const id = CODE_TO_SPACE[c];
    if (id) set.add(id);
  }
  return HOME_PRIORITY.filter((id) => set.has(id));
}
