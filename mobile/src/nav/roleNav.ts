/** Menus mobile des trois espaces : gérant, propriétaire et coursier. */

import type { IconName } from '../components/Icon';

export type RoleCode = 'OWNER' | 'FARM_MANAGER' | string;

/** Rôles qui ouvrent l’application, dans l’ordre de l’espace par défaut. */
const ACTIVE_ROLES = ['FARM_MANAGER', 'OWNER', 'COURIER'];

/** Garde les rôles en vigueur, sans doublon, dans l’ordre reçu. */
export function activeRoleCodes(codes: (string | null | undefined)[]): string[] {
  return [...new Set(codes)].filter((c): c is string => !!c && ACTIVE_ROLES.includes(c));
}

export type TabKey =
  | 'Home'
  | 'Tasks'
  | 'Eggs'
  | 'Milk'
  | 'Health'
  | 'Animals'
  | 'Batches'
  | 'Stocks'
  | 'Receive'
  | 'Issue'
  | 'Approve'
  | 'Purchase'
  | 'Purchasing'
  | 'Customers'
  | 'Sales'
  | 'Invoices'
  | 'Collect'
  | 'Treasury'
  | 'Farms'
  | 'Results'
  | 'OwnerReports'
  | 'Team'
  | 'Settings'
  | 'Employees'
  | 'Journal'
  | 'Deliveries'
  | 'Subscription'
  | 'MissionHistory'
  | 'More';

export type NavTarget =
  | { kind: 'tab'; name: TabKey; params?: object }
  | { kind: 'stack'; name: string };

export type TabDef = {
  key: TabKey;
  label: string;
  icon: IconName;
};

export type DrawerDef = {
  key: string;
  label: string;
  hint?: string;
  /** Groupe dans le sidebar (Pilotage, Terrain…). */
  section?: string;
  target: NavTarget;
};

export type MoreLink = {
  key: string;
  title: string;
  sub: string;
  target: NavTarget;
  danger?: boolean;
};

export type RoleNav = {
  homeMode: 'manager' | 'owner' | 'courier';
  tabs: TabDef[];
  /** Rappel de droits affiché en bas du menu latéral. */
  note?: string;
  drawer: DrawerDef[];
  more: MoreLink[];
};

const STACK = {
  animals: { kind: 'stack' as const, name: 'Animals' },
  batches: { kind: 'stack' as const, name: 'Batches' },
  feed: { kind: 'stack' as const, name: 'Feed' },
  weight: { kind: 'stack' as const, name: 'Weight' },
  voice: { kind: 'stack' as const, name: 'Voice' },
  purchase: { kind: 'stack' as const, name: 'PurchaseDraft' },
  purchasing: { kind: 'stack' as const, name: 'Purchasing' },
  outbox: { kind: 'stack' as const, name: 'Outbox' },
  reports: { kind: 'stack' as const, name: 'Reports' },
  ownerReportWrite: { kind: 'stack' as const, name: 'ManagerOwnerReport' },
  notif: { kind: 'stack' as const, name: 'Notifications' },
  profile: { kind: 'stack' as const, name: 'Profile' },
  roleMode: { kind: 'stack' as const, name: 'RoleMode' },
  support: { kind: 'stack' as const, name: 'Support' },
  traceability: { kind: 'stack' as const, name: 'Traceability' },
  partners: { kind: 'stack' as const, name: 'Partners' },
  employees: { kind: 'tab' as const, name: 'Employees' as TabKey },
  audit: { kind: 'stack' as const, name: 'Audit' },
  backups: { kind: 'stack' as const, name: 'Backups' },
  alerts: { kind: 'stack' as const, name: 'Alerts' },
  protocols: { kind: 'stack' as const, name: 'Protocols' },
  movements: { kind: 'stack' as const, name: 'StockMovements' },
  inventory: { kind: 'stack' as const, name: 'InventoryCount' },
  facilities: { kind: 'stack' as const, name: 'Facilities' },
  breeds: { kind: 'stack' as const, name: 'Breeds' },
};

/** Libellés FR pour le sélecteur de mode. */
export const ROLE_LABELS: Record<string, string> = {
  OWNER: 'Propriétaire',
  FARM_MANAGER: 'Gérant',
  COURIER: 'Coursier',
};

export const ROLE_HINTS: Record<string, string> = {
  OWNER: 'Superviser et approuver',
  FARM_MANAGER: 'Gérer au quotidien',
  COURIER: 'Livrer',
};

export function labelForRole(code: string | null | undefined) {
  if (!code) return '';
  return ROLE_LABELS[code] || code;
}

export { STACK };

const manager: RoleNav = {
  homeMode: 'manager',
  tabs: [
    { key: 'Home', label: 'Accueil', icon: 'home' },
    { key: 'Journal', label: 'Journal', icon: 'file' },
    { key: 'Deliveries', label: 'Livraisons', icon: 'truck' },
    { key: 'Animals', label: 'Élevage', icon: 'leaf' },
    { key: 'More', label: 'Plus', icon: 'dots' },
  ],
  drawer: [
    {
      key: 'home',
      label: 'Accueil',
      section: 'Pilotage',
      hint: 'KPI & alertes',
      target: { kind: 'tab', name: 'Home' },
    },
    { key: 'journal', section: 'Pilotage', label: 'Journal de la ferme', target: { kind: 'tab', name: 'Journal' } },
    { key: 'deliveries', section: 'Pilotage', label: 'Livraisons du coursier', target: { kind: 'tab', name: 'Deliveries' } },
    {
      key: 'approve',
      label: 'Demandes d’accord',
      section: 'Pilotage',
      hint: 'Ce que le propriétaire doit approuver',
      target: { kind: 'tab', name: 'Approve' },
    },
    { key: 'alerts', section: 'Pilotage', label: 'Alertes', target: STACK.alerts },
    {
      key: 'employees',
      label: 'Personnel',
      section: 'Pilotage',
      hint: 'Fiches · présences · paie',
      target: { kind: 'tab', name: 'Employees' },
    },
    {
      key: 'reports',
      label: 'Rapports / CSV',
      section: 'Pilotage',
      target: STACK.reports,
    },
    {
      key: 'tasks',
      label: 'Tâches / terrain',
      section: 'Travail du jour',
      target: { kind: 'tab', name: 'Tasks' },
    },
    {
      key: 'animals',
      label: 'Animaux',
      section: 'Travail du jour',
      target: { kind: 'tab', name: 'Animals' },
    },
    {
      key: 'batches',
      label: 'Lots d’animaux',
      section: 'Travail du jour',
      target: STACK.batches,
    },
    {
      key: 'health',
      label: 'Santé',
      section: 'Travail du jour',
      target: { kind: 'tab', name: 'Health' },
    },
    {
      key: 'eggs',
      label: 'Poules et œufs',
      section: 'Travail du jour',
      target: { kind: 'tab', name: 'Eggs' },
    },
    {
      key: 'milk',
      label: 'Lait',
      section: 'Travail du jour',
      target: { kind: 'tab', name: 'Milk' },
    },
    {
      key: 'voice',
      label: 'Saisie vocale',
      hint: 'Français ou bambara',
      section: 'Travail du jour',
      target: STACK.voice,
    },
    { key: 'weight', section: 'Travail du jour', label: 'Pesée', target: STACK.weight },
    { key: 'feed', section: 'Travail du jour', label: 'Aliment', target: STACK.feed },
    { key: 'protocols', section: 'Travail du jour', label: 'Protocoles de vaccination', target: STACK.protocols },
    {
      key: 'trace',
      label: 'Traçabilité',
      section: 'Travail du jour',
      target: STACK.traceability,
    },
    {
      key: 'stocks',
      label: 'Stocks',
      section: 'Travail du jour',
      target: { kind: 'tab', name: 'Stocks' },
    },
    {
      key: 'purchasing',
      label: 'Achats',
      section: 'Achats & ventes',
      hint: 'Demandes · commandes · réception',
      target: { kind: 'tab', name: 'Purchasing' },
    },
    {
      key: 'sales',
      label: 'Ventes',
      section: 'Achats & ventes',
      hint: 'Devis · commandes',
      target: { kind: 'tab', name: 'Sales' },
    },
    {
      key: 'partners',
      label: 'Clients / fournis.',
      section: 'Achats & ventes',
      target: STACK.partners,
    },
    {
      key: 'invoices',
      label: 'Factures',
      section: 'Achats & ventes',
      hint: 'Clients & fournisseurs',
      target: { kind: 'tab', name: 'Invoices' },
    },
    {
      key: 'collect',
      label: 'Paiements',
      section: 'Achats & ventes',
      hint: 'Encaisser / décaisser',
      target: { kind: 'tab', name: 'Collect' },
    },
    {
      key: 'treasury',
      label: 'Trésorerie',
      section: 'Achats & ventes',
      target: { kind: 'tab', name: 'Treasury' },
    },
    {
      key: 'purchase',
      label: 'Besoin hors ligne',
      section: 'Achats & ventes',
      hint: 'Brouillon sync',
      target: { kind: 'tab', name: 'Purchase' },
    },
    {
      key: 'ownerReport',
      label: 'Rapport propriétaire',
      section: 'Administration',
      target: STACK.ownerReportWrite,
    },
    {
      key: 'audit',
      label: 'Journal d’audit',
      section: 'Administration',
      target: STACK.audit,
    },
    {
      key: 'backups',
      label: 'Sauvegardes',
      section: 'Administration',
      hint: 'JSON · restaurer',
      target: STACK.backups,
    },
    {
      key: 'support',
      label: 'Support',
      section: 'Administration',
      target: STACK.support,
    },
    {
      key: 'outbox',
      label: 'Modifs hors ligne',
      section: 'Compte',
      target: STACK.outbox,
    },
    {
      key: 'notif',
      label: 'Notifications',
      section: 'Compte',
      target: STACK.notif,
    },
    {
      key: 'profile',
      label: 'Profil',
      section: 'Compte',
      target: STACK.profile,
    },
    {
      key: 'more',
      label: 'Plus',
      section: 'Compte',
      target: { kind: 'tab', name: 'More' },
    },
  ],
  more: [
    { key: 'approve', title: 'Demandes d’accord', sub: 'Ce que le propriétaire doit approuver', target: { kind: 'tab', name: 'Approve' } },
    { key: 'eggs', title: 'Poules et œufs', sub: 'Lots, bâtiments et collectes', target: { kind: 'tab', name: 'Eggs' } },
    { key: 'milk', title: 'Lait', sub: 'Traites du matin et du soir', target: { kind: 'tab', name: 'Milk' } },
    { key: 'alerts', title: 'Alertes', sub: 'Santé, stocks, tâches, dettes', target: STACK.alerts },
    {
      key: 'employees',
      title: 'Personnel',
      sub: 'Fiches · présences · paie',
      target: { kind: 'tab', name: 'Employees' },
    },
    {
      key: 'purchasing',
      title: 'Achats',
      sub: 'Demande → commande → réception',
      target: { kind: 'tab', name: 'Purchasing' },
    },
    {
      key: 'sales',
      title: 'Ventes',
      sub: 'Devis → commande → livraison',
      target: { kind: 'tab', name: 'Sales' },
    },
    {
      key: 'invoices',
      title: 'Factures',
      sub: 'Clients & fournisseurs',
      target: { kind: 'tab', name: 'Invoices' },
    },
    {
      key: 'collect',
      title: 'Paiements',
      sub: 'Encaisser / décaisser',
      target: { kind: 'tab', name: 'Collect' },
    },
    {
      key: 'treasury',
      title: 'Trésorerie',
      sub: 'Comptes & virements',
      target: { kind: 'tab', name: 'Treasury' },
    },
    {
      key: 'partners',
      title: 'Clients / fournis.',
      sub: 'Fiches & soldes FCFA',
      target: STACK.partners,
    },
    {
      key: 'tasks',
      title: 'Terrain / tâches',
      sub: 'Planning ferme',
      target: { kind: 'tab', name: 'Tasks' },
    },
    {
      key: 'animals',
      title: 'Animaux',
      sub: 'Fiches & détail',
      target: { kind: 'tab', name: 'Animals' },
    },
    {
      key: 'trace',
      title: 'Traçabilité',
      sub: 'Origine · parcours · certificats',
      target: STACK.traceability,
    },
    {
      key: 'stocks',
      title: 'Stocks',
      sub: 'Magasin',
      target: { kind: 'tab', name: 'Stocks' },
    },
    {
      key: 'ownerReport',
      title: 'Rapport propriétaire',
      sub: 'Rédiger & soumettre',
      target: STACK.ownerReportWrite,
    },
    {
      key: 'audit',
      title: 'Journal d’audit',
      sub: 'Historique sensible',
      target: STACK.audit,
    },
    {
      key: 'backups',
      title: 'Sauvegardes',
      sub: 'Créer · JSON · restaurer',
      target: STACK.backups,
    },
    {
      key: 'reports',
      title: 'Rapports / CSV',
      sub: 'Synthèse + export',
      target: STACK.reports,
    },
    {
      key: 'purchase',
      title: 'Besoin hors ligne',
      sub: 'Brouillon sync',
      target: { kind: 'tab', name: 'Purchase' },
    },
    {
      key: 'outbox',
      title: 'Modifs hors ligne',
      sub: 'Opérations à envoyer',
      target: STACK.outbox,
    },
    {
      key: 'notif',
      title: 'Notifications',
      sub: 'Aussi via la cloche',
      target: STACK.notif,
    },
    {
      key: 'profile',
      title: 'Profil',
      sub: 'Aussi via l’avatar',
      target: STACK.profile,
    },
  ],
};

const owner: RoleNav = {
  homeMode: 'owner',
  note: 'Rien ne sort sans votre accord',
  tabs: [
    { key: 'Home', label: 'Accueil', icon: 'home' },
    { key: 'Approve', label: 'Approuver', icon: 'check' },
    { key: 'Journal', label: 'Journal', icon: 'file' },
    { key: 'Deliveries', label: 'Livraisons', icon: 'truck' },
    { key: 'More', label: 'Plus', icon: 'dots' },
  ],
  drawer: [
    {
      key: 'home',
      section: 'Vue',
      label: 'Accueil',
      target: { kind: 'tab', name: 'Home' },
    },
    { key: 'approve', section: 'Pilotage', label: 'Approbations', target: { kind: 'tab', name: 'Approve' } },
    { key: 'journal', section: 'Pilotage', label: 'Journal de la ferme', target: { kind: 'tab', name: 'Journal' } },
    { key: 'deliveries', section: 'Pilotage', label: 'Livraisons du coursier', target: { kind: 'tab', name: 'Deliveries' } },
    { key: 'farms', section: 'Pilotage', label: 'Multi-sites', target: { kind: 'tab', name: 'Farms' } },
    {
      key: 'results',
      section: 'Pilotage',
      label: 'Résultats période',
      target: { kind: 'tab', name: 'Results' },
    },
    {
      key: 'ownerReports',
      section: 'Pilotage',
      label: 'Rapports gérant',
      target: { kind: 'tab', name: 'OwnerReports' },
    },
    { key: 'animals', section: 'Exploitation', label: 'Animaux', target: { kind: 'tab', name: 'Animals' } },
    { key: 'eggs', section: 'Exploitation', label: 'Poules et œufs', target: { kind: 'tab', name: 'Eggs' } },
    { key: 'milk', section: 'Exploitation', label: 'Lait', target: { kind: 'tab', name: 'Milk' } },
    { key: 'health', section: 'Exploitation', label: 'Santé', target: { kind: 'tab', name: 'Health' } },
    {
      key: 'trace',
      section: 'Exploitation',
      label: 'Traçabilité',
      target: STACK.traceability,
    },
    { key: 'stocks', section: 'Magasin', label: 'Stocks', target: { kind: 'tab', name: 'Stocks' } },
    {
      key: 'purchasing',
      section: 'Commercial',
      label: 'Achats',
      target: STACK.purchasing,
    },
    { key: 'sales', section: 'Commercial', label: 'Ventes', target: { kind: 'tab', name: 'Sales' } },
    { key: 'invoices', section: 'Commercial', label: 'Factures', target: { kind: 'tab', name: 'Invoices' } },
    {
      key: 'treasury',
      section: 'Commercial',
      label: 'Trésorerie',
      target: { kind: 'tab', name: 'Treasury' },
    },
    {
      key: 'partners',
      section: 'Commercial',
      label: 'Partenaires',
      target: STACK.partners,
    },
    {
      key: 'team',
      section: 'Gouvernance',
      label: 'Comptes d’accès',
      target: { kind: 'tab', name: 'Team' },
    },
    {
      key: 'employees',
      section: 'Gouvernance',
      label: 'Personnel',
      hint: 'Fiches RH',
      target: STACK.employees,
    },
    { key: 'subscription', section: 'Gouvernance', label: 'Abonnement', target: { kind: 'tab', name: 'Subscription' } },
    {
      key: 'settings',
      section: 'Gouvernance',
      label: 'Paramètres de la ferme',
      target: { kind: 'tab', name: 'Settings' },
    },
    { key: 'facilities', section: 'Gouvernance', label: 'Installations', target: STACK.facilities },
    { key: 'breeds', section: 'Gouvernance', label: 'Espèces et races', target: STACK.breeds },
    {
      key: 'audit',
      section: 'Gouvernance',
      label: 'Historique',
      target: STACK.audit,
    },
    {
      key: 'backups',
      section: 'Gouvernance',
      label: 'Sauvegardes',
      target: STACK.backups,
    },
    { key: 'reports', section: 'Pilotage', label: 'Dashboard / CSV', target: STACK.reports },
    { key: 'outbox', section: 'Compte', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', label: 'Profil', target: STACK.profile },
  ],
  more: [
    { key: 'results', title: 'Résultats', sub: 'Recettes, dépenses, résultat', target: { kind: 'tab', name: 'Results' } },
    { key: 'ownerReports', title: 'Rapports du gérant', sub: 'Bilans envoyés', target: { kind: 'tab', name: 'OwnerReports' } },
    { key: 'farms', title: 'Sites', sub: 'Changer de ferme', target: { kind: 'tab', name: 'Farms' } },
    { key: 'subscription', title: 'Abonnement', sub: 'Formule, échéance, paiement', target: { kind: 'tab', name: 'Subscription' } },
    { key: 'facilities', title: 'Installations', sub: 'Zones, bâtiments, enclos', target: STACK.facilities },
    { key: 'breeds', title: 'Espèces et races', sub: 'Référentiel de la ferme', target: STACK.breeds },
    {
      key: 'team',
      title: 'Comptes d’accès',
      sub: 'Gérant et coursier',
      target: { kind: 'tab', name: 'Team' },
    },
    {
      key: 'animals',
      title: 'Animaux',
      sub: 'Consultation',
      target: { kind: 'tab', name: 'Animals' },
    },
    {
      key: 'eggs',
      title: 'Poules et œufs',
      sub: 'Lots, bâtiments et ponte',
      target: { kind: 'tab', name: 'Eggs' },
    },
    {
      key: 'milk',
      title: 'Lait',
      sub: 'Consultation',
      target: { kind: 'tab', name: 'Milk' },
    },
    {
      key: 'health',
      title: 'Santé',
      sub: 'Consultation',
      target: { kind: 'tab', name: 'Health' },
    },
    {
      key: 'trace',
      title: 'Traçabilité',
      sub: 'Origine · parcours · certificats',
      target: STACK.traceability,
    },
    {
      key: 'sales',
      title: 'Ventes',
      sub: 'Lecture pipeline',
      target: { kind: 'tab', name: 'Sales' },
    },
    {
      key: 'purchasing',
      title: 'Achats',
      sub: 'Lecture circuit',
      target: STACK.purchasing,
    },
    {
      key: 'treasury',
      title: 'Trésorerie',
      sub: 'Consultation',
      target: { kind: 'tab', name: 'Treasury' },
    },
    {
      key: 'partners',
      title: 'Partenaires',
      sub: 'Clients / fournisseurs · soldes',
      target: STACK.partners,
    },
    {
      key: 'employees',
      title: 'Personnel',
      sub: 'Fiches (lecture)',
      target: STACK.employees,
    },
    {
      key: 'settings',
      title: 'Paramètres',
      sub: 'Devise, plateaux…',
      target: { kind: 'tab', name: 'Settings' },
    },
    {
      key: 'audit',
      title: 'Historique',
      sub: 'Journal d’audit',
      target: STACK.audit,
    },
    {
      key: 'backups',
      title: 'Sauvegardes',
      sub: 'Créer · JSON · restaurer',
      target: STACK.backups,
    },
    {
      key: 'stocks',
      title: 'Stocks',
      sub: 'Consultation',
      target: { kind: 'tab', name: 'Stocks' },
    },
    {
      key: 'invoices',
      title: 'Factures',
      sub: 'Lecture',
      target: { kind: 'tab', name: 'Invoices' },
    },
    {
      key: 'reports',
      title: 'Dashboard / CSV',
      sub: 'Synthèse + export',
      target: STACK.reports,
    },
    {
      key: 'outbox',
      title: 'Modifs hors ligne',
      sub: 'Opérations à envoyer',
      target: STACK.outbox,
    },
    {
      key: 'notif',
      title: 'Notifications',
      sub: 'Aussi via la cloche',
      target: STACK.notif,
    },
    {
      key: 'profile',
      title: 'Profil',
      sub: 'Aussi via l’avatar',
      target: STACK.profile,
    },
  ],
};

/** Coursier : ses missions, rien d’autre. */
const courier: RoleNav = {
  homeMode: 'courier',
  tabs: [
    { key: 'Home', label: 'Missions', icon: 'truck' },
    { key: 'MissionHistory', label: 'Historique', icon: 'list' },
    { key: 'More', label: 'Plus', icon: 'dots' },
  ],
  drawer: [
    { key: 'deliveries', section: 'Livraisons', label: 'Mes missions', target: { kind: 'tab', name: 'Home' } },
    { key: 'history', section: 'Livraisons', label: 'Historique', target: { kind: 'tab', name: 'MissionHistory' } },
    { key: 'profile', section: 'Compte', label: 'Profil', target: STACK.profile },
  ],
  more: [
    { key: 'outbox', title: 'Modifs hors ligne', sub: 'Étapes à envoyer', target: STACK.outbox },
    { key: 'notif', title: 'Notifications', sub: 'Aussi via la cloche', target: STACK.notif },
    { key: 'profile', title: 'Profil', sub: 'Aussi via l’avatar', target: STACK.profile },
  ],
};

const DRAWER_ICONS: Record<string, IconName> = {
  alerts: 'alert',
  protocols: 'file',
  movements: 'sync',
  inventory: 'list',
  facilities: 'home',
  breeds: 'leaf',
  home: 'home',
  approve: 'check',
  journal: 'file',
  deliveries: 'truck',
  history: 'list',
  subscription: 'wallet',
  tasks: 'list',
  eggs: 'egg',
  milk: 'milk',
  voice: 'phone',
  health: 'heart',
  animals: 'leaf',
  batches: 'list',
  weight: 'scale',
  feed: 'leaf',
  trace: 'shield',
  employees: 'users',
  team: 'users',
  customers: 'users',
  partners: 'users',
  stocks: 'box',
  receive: 'plus',
  issue: 'truck',
  purchase: 'box',
  purchasing: 'cart',
  sales: 'cart',
  invoices: 'file',
  collect: 'plus',
  treasury: 'wallet',
  farms: 'home',
  results: 'chart',
  ownerReports: 'list',
  ownerReport: 'file',
  reports: 'chart',
  settings: 'dots',
  audit: 'shield',
  backups: 'sync',
  support: 'phone',
  outbox: 'sync',
  notif: 'bell',
  profile: 'users',
  more: 'dots',
};

export function iconForDrawer(key: string): IconName {
  return DRAWER_ICONS[key] || 'dots';
}

/** Pied de menu ; le support est réservé au gérant et au propriétaire. */
export const DRAWER_FOOTER: DrawerDef[] = [
  { key: 'notif', label: 'Notifications', target: STACK.notif },
  { key: 'outbox', label: 'Synchronisation', target: STACK.outbox },
  { key: 'support', label: 'Support', target: STACK.support },
];

export function getRoleNav(roleCode: RoleCode | null | undefined): RoleNav {
  if (roleCode === 'FARM_MANAGER') return manager;
  return roleCode === 'COURIER' ? courier : owner;
}

export function navigateRoleTarget(navigation: any, target: NavTarget) {
  if (target.kind === 'tab') {
    // Depuis le drawer (stack) ou un onglet : remonte jusqu’à Main.
    // `pop` revient à l’onglet déjà ouvert au lieu d’empiler un second menu.
    navigation.navigate('Main', { screen: target.name, params: target.params }, { pop: true });
    return;
  }
  // Écrans stack = navigateur racine (pas le Tab).
  let root = navigation;
  while (root?.getParent?.()) {
    root = root.getParent();
  }
  root.navigate(target.name);
}
