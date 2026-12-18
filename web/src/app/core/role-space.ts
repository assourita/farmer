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

export type NavBadge =
  | 'approvals'
  | 'reminders'
  | 'overdue'
  | 'lowstock'
  | 'payments';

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

/** @deprecated Conservé pour compatibilité : tous les rôles ont des groupes. */
export const ROLE_NAV: Record<string, NavItem[]> = {};

/**
 * Menus par rôle, alignés sur les maquettes web (docs/maquettes/web).
 * Chaque menu reprend les sections des maquettes, puis un groupe « Plus »
 * pour les pages existantes qui ne figurent pas dans la maquette.
 */
export const ROLE_NAV_GROUPS: Record<string, NavGroup[]> = {
  OWNER: [
    {
      title: 'Supervision',
      items: [
        { path: '/app/spaces/owner', label: 'Accueil', icon: 'home' },
        { path: '/app/farm-map', label: 'Carte de la ferme', icon: 'map' },
        { path: '/app/compare', label: 'Comparateur de fermes', icon: 'bar-chart' },
        { path: '/app/help', label: 'Centre d’aide', icon: 'help-circle' },
        { path: '/app/consolidation', label: 'Sites / fermes', icon: 'building' },
        { path: '/app/reports', label: 'Résultats', icon: 'bar-chart-3' },
        { path: '/app/performance', label: 'Performance élevage', icon: 'trending-up' },
        { path: '/app/costs', label: 'Prix de revient', icon: 'scale' },
        { path: '/app/plan', label: 'Plan d’élevage', icon: 'calendar' },
        { path: '/app/market', label: 'Marché', icon: 'tag' },
        { path: '/app/tabaski', label: 'Mode Tabaski', icon: 'paw-print' },
        { path: '/app/treasury', label: 'Trésorerie', icon: 'wallet' },
        { path: '/app/invoices', label: 'Factures PDF', icon: 'file-text' },
        { path: '/app/owner-reports', label: 'Rapports du gérant', icon: 'list' },
      ],
    },
    {
      title: 'Administration',
      items: [
        { path: '/app/team', label: 'Utilisateurs & rôles', icon: 'users' },
        { path: '/app/employees', label: 'Fiches RH', icon: 'file-text' },
        { path: '/app/referentials', label: 'Installations', icon: 'building', query: { tab: 'buildings' } },
        { path: '/app/referentials', label: 'Espèces & races', icon: 'leaf', query: { tab: 'species' } },
        { path: '/app/settings/regional', label: 'Paramètres de la ferme', icon: 'settings' },
        { path: '/app/support', label: 'Sauvegarde', icon: 'refresh-cw', query: { tab: 'backups' } },
        { path: '/app/audit', label: 'Journal d’audit', icon: 'shield-check' },
      ],
    },
    {
      title: 'Plus',
      items: [
        { path: '/app/animals', label: 'Animaux', icon: 'leaf' },
        { path: '/app/eggs', label: 'Œufs / aviculture', icon: 'egg' },
        { path: '/app/health', label: 'Santé', icon: 'heart-pulse' },
        { path: '/app/traceability', label: 'Traçabilité', icon: 'file-text' },
        { path: '/app/sales', label: 'Ventes', icon: 'truck' },
        { path: '/app/purchasing', label: 'Achats', icon: 'shopping-cart' },
        { path: '/app/settings/regional', label: 'Paramètres régionaux', icon: 'settings' },
        { path: '/app/support', label: 'Support & sauvegardes', icon: 'life-buoy' },
      ],
    },
  ],
  FARM_MANAGER: [
    {
      title: 'Pilotage',
      items: [
        { path: '/app/spaces/manager', label: 'Accueil', icon: 'home' },
        { path: '/app/farm-map', label: 'Carte de la ferme', icon: 'map' },
        { path: '/app/help', label: 'Centre d’aide', icon: 'help-circle' },
        { path: '/app/approvals', label: 'Approbations', icon: 'check', badge: 'approvals' },
        { path: '/app/alerts', label: 'Alertes', icon: 'alert-triangle', badge: 'reminders' },
      ],
    },
    {
      title: 'Opérations',
      items: [
        { path: '/app/animals', label: 'Élevage & santé', icon: 'leaf' },
        { path: '/app/inventory', label: 'Stocks', icon: 'package', badge: 'lowstock' },
        { path: '/app/tasks', label: 'Équipe & tâches', icon: 'users', badge: 'overdue' },
        { path: '/app/purchasing', label: 'Achats', icon: 'shopping-cart' },
        { path: '/app/sales', label: 'Ventes', icon: 'truck' },
        { path: '/app/market', label: 'Marché', icon: 'tag' },
        { path: '/app/tabaski', label: 'Mode Tabaski', icon: 'paw-print' },
      ],
    },
    {
      title: 'Finance',
      items: [
        { path: '/app/invoices', label: 'Autoriser paiements', icon: 'shield-check', badge: 'payments' },
        { path: '/app/treasury', label: 'Trésorerie', icon: 'wallet' },
        { path: '/app/receipts', label: 'Lecteur de reçus', icon: 'receipt' },
        { path: '/app/costs', label: 'Prix de revient', icon: 'scale' },
        { path: '/app/payroll', label: 'Paie', icon: 'users' },
        { path: '/app/owner-reports', label: 'Rapport au propriétaire', icon: 'file-text' },
      ],
    },
    {
      title: 'Plus',
      items: [
        { path: '/app/batches', label: 'Lots', icon: 'layers' },
        { path: '/app/plan', label: 'Plan d’élevage', icon: 'calendar' },
        { path: '/app/health', label: 'Santé', icon: 'heart-pulse' },
        { path: '/app/eggs', label: 'Œufs', icon: 'egg' },
        { path: '/app/traceability', label: 'Traçabilité', icon: 'file-text' },
        { path: '/app/partners', label: 'Clients et fournisseurs', icon: 'users' },
        { path: '/app/employees', label: 'Personnel', icon: 'users' },
        { path: '/app/performance', label: 'Performance élevage', icon: 'trending-up' },
        { path: '/app/reports', label: 'Statistiques', icon: 'bar-chart-3' },
        { path: '/app/settings/regional', label: 'Paramètres régionaux', icon: 'settings' },
        { path: '/app/audit', label: 'Journal d’audit', icon: 'shield-check' },
      ],
    },
  ],
  ADMIN: [
    {
      title: 'Configuration',
      items: [
        { path: '/app/spaces/admin', label: 'Accueil', icon: 'home' },
        { path: '/app/farm-map', label: 'Carte de la ferme', icon: 'map' },
        { path: '/app/help', label: 'Centre d’aide', icon: 'help-circle' },
        { path: '/app/team', label: 'Utilisateurs & rôles', icon: 'users' },
        { path: '/app/employees', label: 'Fiches RH', icon: 'file-text' },
        { path: '/app/referentials', label: 'Installations', icon: 'building', query: { tab: 'buildings' } },
        { path: '/app/referentials', label: 'Espèces & races', icon: 'leaf', query: { tab: 'species' } },
        { path: '/app/settings/regional', label: 'Paramètres de la ferme', icon: 'settings' },
      ],
    },
    {
      title: 'Système',
      items: [
        { path: '/app/support', label: 'Sauvegarde', icon: 'refresh-cw', query: { tab: 'backups' } },
        { path: '/app/audit', label: 'Journal d’audit', icon: 'shield-check' },
      ],
    },
    {
      title: 'Plus',
      items: [
        { path: '/app/inventory', label: 'Articles / stocks', icon: 'package' },
        { path: '/app/partners', label: 'Partenaires', icon: 'users' },
      ],
    },
  ],
  LIVESTOCK_MANAGER: [
    {
      title: 'Élevage',
      items: [
        { path: '/app/spaces/livestock', label: 'Accueil', icon: 'home' },
        { path: '/app/farm-map', label: 'Carte de la ferme', icon: 'map' },
        { path: '/app/help', label: 'Centre d’aide', icon: 'help-circle' },
        { path: '/app/animals', label: 'Animaux', icon: 'leaf' },
        { path: '/app/batches', label: 'Lots', icon: 'layers' },
        { path: '/app/plan', label: 'Plan d’élevage', icon: 'calendar' },
        { path: '/app/tabaski', label: 'Mode Tabaski', icon: 'paw-print' },
        { path: '/app/eggs', label: 'Œufs / ponte', icon: 'egg' },
        { path: '/app/traceability', label: 'Pesées', icon: 'scale', query: { tab: 'pesees' } },
        { path: '/app/traceability', label: 'Mouvements', icon: 'truck', query: { tab: 'mouvements' } },
      ],
    },
    {
      title: 'Équipe',
      items: [
        { path: '/app/tasks', label: 'Tâches de l’équipe', icon: 'users', badge: 'overdue' },
        { path: '/app/health', label: 'Signalements santé', icon: 'heart-pulse', badge: 'reminders' },
        { path: '/app/purchasing', label: 'Demandes d’achat', icon: 'shopping-cart' },
      ],
    },
    {
      title: 'Plus',
      items: [
        { path: '/app/employees', label: 'Équipe', icon: 'users' },
        { path: '/app/performance', label: 'Performance élevage', icon: 'trending-up' },
        { path: '/app/reports', label: 'Rapports élevage', icon: 'bar-chart-3' },
      ],
    },
  ],
  VET: [
    {
      title: 'Sanitaire',
      items: [
        { path: '/app/spaces/vet', label: 'Accueil', icon: 'home' },
        { path: '/app/help', label: 'Centre d’aide', icon: 'help-circle' },
        { path: '/app/health', label: 'Actes à valider', icon: 'check', query: { tab: 'valider' } },
        { path: '/app/health', label: 'Actes de santé', icon: 'heart-pulse', query: { tab: 'actes' } },
        { path: '/app/health', label: 'Rappels vaccins', icon: 'calendar', query: { tab: 'rappels' }, badge: 'reminders' },
        { path: '/app/plan', label: 'Plan d’élevage', icon: 'syringe' },
        { path: '/app/health', label: 'Protocoles', icon: 'file-text', query: { tab: 'calendrier' } },
        { path: '/app/animals', label: 'Fiches animaux', icon: 'leaf' },
      ],
    },
    {
      title: 'Organisation',
      items: [
        { path: '/app/tasks', label: 'Tâches sanitaires', icon: 'list' },
        { path: '/app/purchasing', label: 'Besoin médical', icon: 'package' },
        { path: '/app/traceability', label: 'Traçabilité', icon: 'file-text' },
        { path: '/app/health', label: 'Messages WhatsApp / SMS', icon: 'message-circle', query: { tab: 'messages' } },
      ],
    },
  ],
  STOREKEEPER: [
    {
      title: 'Magasin',
      items: [
        { path: '/app/spaces/store', label: 'Accueil', icon: 'home' },
        { path: '/app/help', label: 'Centre d’aide', icon: 'help-circle' },
        { path: '/app/inventory', label: 'Articles & mouvements', icon: 'package' },
        { path: '/app/purchasing', label: 'Réceptions', icon: 'truck' },
        { path: '/app/tasks', label: 'Tâches magasin', icon: 'list' },
      ],
    },
    {
      title: 'Réapprovisionnement',
      items: [
        { path: '/app/inventory', label: 'Stocks bas', icon: 'alert-triangle', query: { filtre: 'bas' }, badge: 'lowstock' },
      ],
    },
  ],
  ACCOUNTANT: [
    {
      title: 'Finance',
      items: [
        { path: '/app/spaces/accountant', label: 'Accueil', icon: 'home' },
        { path: '/app/help', label: 'Centre d’aide', icon: 'help-circle' },
        { path: '/app/invoices', label: 'Factures', icon: 'file-text' },
        { path: '/app/treasury', label: 'Encaissements & trésorerie', icon: 'wallet' },
        { path: '/app/costs', label: 'Prix de revient', icon: 'scale' },
        { path: '/app/receivables', label: 'Créances & dettes', icon: 'bar-chart-3' },
        { path: '/app/payroll', label: 'Paie', icon: 'users' },
      ],
    },
    {
      title: 'Plus',
      items: [
        { path: '/app/purchasing', label: 'Achats (suivi)', icon: 'shopping-cart' },
        { path: '/app/sales', label: 'Ventes (suivi)', icon: 'trending-up' },
        { path: '/app/reports', label: 'Rapports / export CSV', icon: 'download' },
      ],
    },
  ],
  SALES: [
    {
      title: 'Commercial',
      items: [
        { path: '/app/spaces/sales', label: 'Accueil', icon: 'home' },
        { path: '/app/help', label: 'Centre d’aide', icon: 'help-circle' },
        { path: '/app/partners', label: 'Clients', icon: 'users' },
        { path: '/app/sales', label: 'Devis, commandes & livraisons', icon: 'truck' },
        { path: '/app/market', label: 'Marché des acheteurs', icon: 'tag' },
        { path: '/app/tabaski', label: 'Mode Tabaski', icon: 'paw-print' },
        { path: '/app/invoices', label: 'Factures', icon: 'wallet' },
        { path: '/app/inventory', label: 'Catalogue / dispo vente', icon: 'tag' },
      ],
    },
    {
      title: 'Plus',
      items: [
        { path: '/app/traceability', label: 'Traçabilité', icon: 'file-text' },
        { path: '/app/tasks', label: 'Tâches', icon: 'list' },
      ],
    },
  ],
  EMPLOYEE: [
    {
      title: 'Mon travail',
      items: [
        { path: '/app/spaces/employee', label: 'Accueil', icon: 'home' },
        { path: '/app/help', label: 'Centre d’aide', icon: 'help-circle' },
        { path: '/app/tasks', label: 'Mes tâches', icon: 'list', badge: 'overdue' },
        { path: '/app/eggs', label: 'Collecte d’œufs', icon: 'egg' },
        { path: '/app/health', label: 'Signalements', icon: 'heart-pulse' },
        { path: '/app/animals', label: 'Animaux', icon: 'leaf' },
        { path: '/app/purchasing', label: 'Besoin matériel', icon: 'package' },
      ],
    },
  ],
};

/** Raccourcis du bas d'écran sur téléphone ; « Menu » ouvre le reste. */
const ROLE_TABS: Record<string, Array<[path: string, label: string]>> = {
  OWNER: [
    ['/app/spaces/owner', 'Accueil'],
    ['/app/owner-reports', 'Rapports'],
    ['/app/treasury', 'Argent'],
  ],
  ADMIN: [
    ['/app/spaces/admin', 'Accueil'],
    ['/app/team', 'Comptes'],
    ['/app/employees', 'Personnel'],
  ],
  FARM_MANAGER: [
    ['/app/spaces/manager', 'Accueil'],
    ['/app/approvals', 'Approuver'],
    ['/app/tasks', 'Tâches'],
    ['/app/animals', 'Élevage'],
  ],
  LIVESTOCK_MANAGER: [
    ['/app/spaces/livestock', 'Accueil'],
    ['/app/batches', 'Lots'],
    ['/app/health', 'Santé'],
    ['/app/tasks', 'Tâches'],
  ],
  VET: [
    ['/app/spaces/vet', 'Accueil'],
    ['/app/health', 'Soins'],
    ['/app/animals', 'Animaux'],
  ],
  STOREKEEPER: [
    ['/app/spaces/store', 'Accueil'],
    ['/app/inventory', 'Stocks'],
    ['/app/purchasing', 'Réceptions'],
  ],
  ACCOUNTANT: [
    ['/app/spaces/accountant', 'Accueil'],
    ['/app/invoices', 'Factures'],
    ['/app/treasury', 'Argent'],
  ],
  SALES: [
    ['/app/spaces/sales', 'Accueil'],
    ['/app/sales', 'Ventes'],
    ['/app/partners', 'Clients'],
  ],
  EMPLOYEE: [
    ['/app/spaces/employee', 'Accueil'],
    ['/app/tasks', 'Tâches'],
    ['/app/eggs', 'Œufs'],
    ['/app/health', 'Signaler'],
  ],
};

export function tabsForRole(code: string): NavItem[] {
  const items = groupsForSingleRole(code).flatMap((g) => g.items);
  return (ROLE_TABS[code] || []).flatMap(([path, label]) => {
    const item = items.find((i) => i.path === path);
    return item ? [{ ...item, label }] : [];
  });
}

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
        items: g.items.map((i) => ({ ...i, query: i.query ? { ...i.query } : undefined })),
      }))
      .filter((g) => g.items.length > 0);
  }
  return groupsForSingleRole('EMPLOYEE');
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
