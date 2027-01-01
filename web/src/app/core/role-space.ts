/** Les trois espaces de la ferme (propriétaire, gérant, coursier) et leurs menus. */

export type RoleSpaceId = 'owner' | 'manager' | 'courier';

export type NavBadge =
  | 'approvals'
  | 'reminders'
  | 'overdue'
  | 'lowstock'
  | 'payments'
  | 'journal'
  | 'deliveries';

export type NavItem = {
  path: string;
  label: string;
  icon: string;
  /** Paramètres d’URL (ex. onglet d’une page). */
  query?: Record<string, string>;
  /** Compteur affiché à droite (calculé par le shell). */
  badge?: NavBadge;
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
  manager: { code: 'FARM_MANAGER', label: 'Gérant', path: '/app/spaces/manager' },
  courier: { code: 'COURIER', label: 'Coursier', path: '/app/courier' },
};

export const ROLE_NAV_GROUPS: Record<string, NavGroup[]> = {
  OWNER: [
    {
      title: 'Supervision',
      items: [
        { path: '/app/spaces/owner', label: 'Accueil', icon: 'home' },
        { path: '/app/approvals', label: 'Approbations', icon: 'check', badge: 'approvals' },
        { path: '/app/journal', label: 'Journal de la ferme', icon: 'clipboard-list' },
        { path: '/app/deliveries', label: 'Livraisons', icon: 'truck' },
        { path: '/app/owner-reports', label: 'Rapports du gérant', icon: 'list' },
        { path: '/app/reports', label: 'Résultats', icon: 'bar-chart-3' },
        { path: '/app/consolidation', label: 'Sites / fermes', icon: 'building' },
        { path: '/app/compare', label: 'Comparateur de fermes', icon: 'bar-chart' },
      ],
    },
    {
      title: 'Élevage et production',
      items: [
        { path: '/app/eggs', label: 'Poules et œufs', icon: 'egg' },
        { path: '/app/animals', label: 'Animaux', icon: 'leaf' },
        { path: '/app/milk', label: 'Lait', icon: 'milk' },
        { path: '/app/health', label: 'Santé', icon: 'heart-pulse' },
        { path: '/app/plan', label: 'Plan d’élevage', icon: 'calendar' },
        { path: '/app/performance', label: 'Performance élevage', icon: 'trending-up' },
        { path: '/app/traceability', label: 'Traçabilité', icon: 'file-text' },
        { path: '/app/farm-map', label: 'Carte de la ferme', icon: 'map' },
      ],
    },
    {
      title: 'Argent',
      items: [
        { path: '/app/treasury', label: 'Trésorerie', icon: 'wallet' },
        { path: '/app/invoices', label: 'Factures & paiements', icon: 'file-text' },
        { path: '/app/costs', label: 'Prix de revient', icon: 'scale' },
        { path: '/app/sales', label: 'Ventes', icon: 'tag' },
        { path: '/app/purchasing', label: 'Achats', icon: 'shopping-cart' },
        { path: '/app/inventory', label: 'Stocks', icon: 'package' },
        { path: '/app/market', label: 'Marché', icon: 'tag' },
        { path: '/app/tabaski', label: 'Mode Tabaski', icon: 'paw-print' },
      ],
    },
    {
      title: 'Administration',
      items: [
        { path: '/app/subscription', label: 'Abonnement', icon: 'shield-check' },
        { path: '/app/settings/regional', label: 'Paramètres de la ferme', icon: 'settings' },
        { path: '/app/team', label: 'Comptes d’accès', icon: 'users' },
        { path: '/app/employees', label: 'Personnel', icon: 'file-text' },
        { path: '/app/referentials', label: 'Installations', icon: 'building', query: { tab: 'buildings' } },
        { path: '/app/referentials', label: 'Espèces & races', icon: 'leaf', query: { tab: 'species' } },
        { path: '/app/support', label: 'Support & sauvegardes', icon: 'life-buoy' },
        { path: '/app/audit', label: 'Journal d’audit', icon: 'shield-check' },
        { path: '/app/help', label: 'Centre d’aide', icon: 'help-circle' },
      ],
    },
  ],
  FARM_MANAGER: [
    {
      title: 'Pilotage',
      items: [
        { path: '/app/spaces/manager', label: 'Accueil', icon: 'home' },
        { path: '/app/journal', label: 'Journal de la ferme', icon: 'clipboard-list', badge: 'journal' },
        { path: '/app/deliveries', label: 'Livraisons', icon: 'truck', badge: 'deliveries' },
        { path: '/app/approvals', label: 'Demandes d’accord', icon: 'check' },
        { path: '/app/alerts', label: 'Alertes', icon: 'alert-triangle', badge: 'reminders' },
        { path: '/app/tasks', label: 'Équipe & tâches', icon: 'users', badge: 'overdue' },
        { path: '/app/farm-map', label: 'Carte de la ferme', icon: 'map' },
      ],
    },
    {
      title: 'Élevage et production',
      items: [
        { path: '/app/eggs', label: 'Poules et œufs', icon: 'egg' },
        { path: '/app/animals', label: 'Animaux', icon: 'leaf' },
        { path: '/app/batches', label: 'Lots d’animaux', icon: 'layers' },
        { path: '/app/milk', label: 'Lait', icon: 'milk' },
        { path: '/app/health', label: 'Santé', icon: 'heart-pulse' },
        { path: '/app/plan', label: 'Plan d’élevage', icon: 'calendar' },
        { path: '/app/traceability', label: 'Pesées & mouvements', icon: 'scale' },
        { path: '/app/performance', label: 'Performance élevage', icon: 'trending-up' },
      ],
    },
    {
      title: 'Stocks et commerce',
      items: [
        { path: '/app/inventory', label: 'Stocks', icon: 'package', badge: 'lowstock' },
        { path: '/app/purchasing', label: 'Achats', icon: 'shopping-cart' },
        { path: '/app/sales', label: 'Ventes', icon: 'tag' },
        { path: '/app/partners', label: 'Clients et fournisseurs', icon: 'users' },
        { path: '/app/market', label: 'Marché', icon: 'tag' },
        { path: '/app/tabaski', label: 'Mode Tabaski', icon: 'paw-print' },
      ],
    },
    {
      title: 'Finance',
      items: [
        { path: '/app/invoices', label: 'Factures & paiements', icon: 'file-text' },
        { path: '/app/treasury', label: 'Trésorerie', icon: 'wallet' },
        { path: '/app/receivables', label: 'Créances & dettes', icon: 'bar-chart-3' },
        { path: '/app/receipts', label: 'Lecteur de reçus', icon: 'receipt' },
        { path: '/app/costs', label: 'Prix de revient', icon: 'scale' },
        { path: '/app/payroll', label: 'Paie', icon: 'users' },
      ],
    },
    {
      title: 'Plus',
      items: [
        { path: '/app/owner-reports', label: 'Rapport au propriétaire', icon: 'file-text' },
        { path: '/app/reports', label: 'Statistiques', icon: 'bar-chart-3' },
        { path: '/app/employees', label: 'Personnel', icon: 'users' },
        { path: '/app/referentials', label: 'Bâtiments et enclos', icon: 'building', query: { tab: 'buildings' } },
        { path: '/app/audit', label: 'Journal d’audit', icon: 'shield-check' },
        { path: '/app/help', label: 'Centre d’aide', icon: 'help-circle' },
      ],
    },
  ],
  COURIER: [
    {
      title: 'Livraisons',
      items: [
        { path: '/app/courier', label: 'Mes missions', icon: 'truck' },
        { path: '/app/courier/history', label: 'Historique', icon: 'clock' },
        { path: '/app/help', label: 'Aide', icon: 'help-circle' },
      ],
    },
  ],
};

/** Raccourcis du bas d'écran sur téléphone ; « Menu » ouvre le reste. */
const ROLE_TABS: Record<string, Array<[path: string, label: string]>> = {
  OWNER: [
    ['/app/spaces/owner', 'Accueil'],
    ['/app/approvals', 'Approuver'],
    ['/app/journal', 'Journal'],
    ['/app/deliveries', 'Livraisons'],
  ],
  FARM_MANAGER: [
    ['/app/spaces/manager', 'Accueil'],
    ['/app/journal', 'Journal'],
    ['/app/deliveries', 'Livraisons'],
    ['/app/eggs', 'Poules'],
  ],
  COURIER: [
    ['/app/courier', 'Missions'],
    ['/app/courier/history', 'Historique'],
  ],
};

export function tabsForRole(code: string): NavItem[] {
  const items = groupsForSingleRole(code).flatMap((g) => g.items);
  return (ROLE_TABS[code] || []).flatMap(([path, label]) => {
    const item = items.find((i) => i.path === path);
    return item ? [{ ...item, label }] : [];
  });
}

const HOME_PRIORITY: RoleSpaceId[] = ['manager', 'owner', 'courier'];

const CODE_TO_SPACE: Record<string, RoleSpaceId> = {
  FARM_MANAGER: 'manager',
  OWNER: 'owner',
  COURIER: 'courier',
};

export function roleCodesFromMembership(m: {
  role_code?: string;
  role_codes?: string[];
} | null): string[] {
  if (!m) return [];
  if (m.role_codes?.length) return [...m.role_codes];
  return m.role_code ? [m.role_code] : [];
}

/** Rôles ordonnés (gérant d’abord) ; les anciens rôles sont ignorés. */
export function orderedRoleCodes(codes: string[]): string[] {
  const ordered = HOME_PRIORITY.map((id) => ROLE_SPACE_META[id].code).filter((c) =>
    codes.includes(c)
  );
  return ordered.length ? ordered : ['OWNER'];
}

/** Rôle qui pilote l’accueil (priorité métier si cumul). */
export function primaryRoleCode(codes: string[]): string {
  return orderedRoleCodes(codes)[0];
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
        items: g.items.map((i) => ({ ...i, query: i.query ? { ...i.query } : undefined })),
      }))
      .filter((g) => g.items.length > 0);
  }
  return groupsForSingleRole('OWNER');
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
      OWNER: 'Approuver et contrôler',
      FARM_MANAGER: 'Gérer au quotidien',
      COURIER: 'Livrer',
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
  const space = CODE_TO_SPACE[primary] || 'owner';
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
