/** Menus mobile filtrés par rôle — même shell, onglets / drawer différents. */

import type { IconName } from '../components/Icon';

export type RoleCode =
  | 'OWNER'
  | 'ADMIN'
  | 'FARM_MANAGER'
  | 'LIVESTOCK_MANAGER'
  | 'VET'
  | 'STOREKEEPER'
  | 'ACCOUNTANT'
  | 'SALES'
  | 'EMPLOYEE'
  | string;

export type TabKey =
  | 'Home'
  | 'Tasks'
  | 'Eggs'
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
  | 'More';

export type NavTarget =
  | { kind: 'tab'; name: TabKey }
  | { kind: 'stack'; name: string };

export type TabDef = {
  /** Onglet, ou écran plein ouvert par le bouton central. */
  key: TabKey | 'HealthForm';
  label: string;
  icon: IconName;
  /** Bouton central surélevé (saisie rapide). */
  fab?: boolean;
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
  homeMode:
    | 'employee'
    | 'livestock'
    | 'vet'
    | 'store'
    | 'manager'
    | 'sales'
    | 'accountant'
    | 'owner'
    | 'admin'
    | 'generic';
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
  ADMIN: 'Admin de ferme',
  FARM_MANAGER: 'Gérant',
  LIVESTOCK_MANAGER: 'Responsable d’élevage',
  VET: 'Vétérinaire',
  STOREKEEPER: 'Magasinier',
  ACCOUNTANT: 'Comptable',
  SALES: 'Commercial',
  EMPLOYEE: 'Employé',
};

export const ROLE_HINTS: Record<string, string> = {
  OWNER: 'Contrôler',
  ADMIN: 'Configurer',
  FARM_MANAGER: 'Diriger',
  LIVESTOCK_MANAGER: 'Élever',
  VET: 'Soigner',
  STOREKEEPER: 'Stocker',
  ACCOUNTANT: 'Comptabiliser',
  SALES: 'Vendre',
  EMPLOYEE: 'Exécuter',
};

export function labelForRole(code: string | null | undefined) {
  if (!code) return 'Terrain';
  return ROLE_LABELS[code] || code;
}

export { STACK };

const employee: RoleNav = {
  homeMode: 'employee',
  tabs: [
    { key: 'Home', label: 'Accueil', icon: 'home' },
    { key: 'Tasks', label: 'Tâches', icon: 'list' },
    { key: 'Eggs', label: 'Saisir', icon: 'plus', fab: true },
    { key: 'Health', label: 'Santé', icon: 'heart' },
    { key: 'More', label: 'Plus', icon: 'dots' },
  ],
  drawer: [
    {
      key: 'home',
      label: 'Accueil',
      section: 'Journée',
      target: { kind: 'tab', name: 'Home' },
    },
    {
      key: 'tasks',
      label: 'Mes tâches',
      section: 'Journée',
      target: { kind: 'tab', name: 'Tasks' },
    },
    {
      key: 'eggs',
      label: 'Collecte œufs',
      section: 'Terrain',
      target: { kind: 'tab', name: 'Eggs' },
    },
    {
      key: 'voice',
      label: 'Saisie vocale',
      hint: 'Français ou bambara',
      section: 'Terrain',
      target: STACK.voice,
    },
    {
      key: 'health',
      label: 'Signalements / santé',
      section: 'Terrain',
      target: { kind: 'tab', name: 'Health' },
    },
    {
      key: 'animals',
      label: 'Animaux',
      hint: 'Consultation',
      section: 'Terrain',
      target: STACK.animals,
    },
    {
      key: 'purchase',
      label: 'Besoin matériel',
      section: 'Besoins',
      target: STACK.purchase,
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
      label: 'Plus / sync',
      section: 'Compte',
      target: { kind: 'tab', name: 'More' },
    },
  ],
  more: [
    {
      key: 'animals',
      title: 'Animaux',
      sub: 'Consultation',
      target: STACK.animals,
    },
    {
      key: 'purchase',
      title: 'Besoin matériel',
      sub: 'Demande d’achat',
      target: STACK.purchase,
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

const livestock: RoleNav = {
  homeMode: 'livestock',
  tabs: [
    { key: 'Home', label: 'Accueil', icon: 'home' },
    { key: 'Animals', label: 'Animaux', icon: 'leaf' },
    { key: 'Batches', label: 'Lots', icon: 'list' },
    { key: 'Eggs', label: 'Œufs', icon: 'egg' },
    { key: 'More', label: 'Plus', icon: 'dots' },
  ],
  drawer: [
    { key: 'home', section: 'Vue', label: 'Accueil', target: { kind: 'tab', name: 'Home' } },
    { key: 'animals', section: 'Exploitation', label: 'Animaux', target: { kind: 'tab', name: 'Animals' } },
    { key: 'batches', section: 'Exploitation', label: 'Lots', target: { kind: 'tab', name: 'Batches' } },
    { key: 'eggs', section: 'Exploitation', label: 'Œufs / ponte', target: { kind: 'tab', name: 'Eggs' } },
    { key: 'weight', section: 'Exploitation', label: 'Pesée', target: STACK.weight },
    { key: 'feed', section: 'Exploitation', label: 'Aliment', target: STACK.feed },
    { key: 'health', section: 'Exploitation', label: 'Santé', target: { kind: 'tab', name: 'Health' } },
    { key: 'tasks', section: 'Exploitation', label: 'Tâches équipe', target: { kind: 'tab', name: 'Tasks' } },
    {
      key: 'trace',
      section: 'Exploitation',
      label: 'Traçabilité',
      target: STACK.traceability,
    },
    {
      key: 'employees',
      section: 'Exploitation',
      label: 'Équipe / personnel',
      target: STACK.employees,
    },
    { key: 'purchase', section: 'Magasin', label: 'Demandes d’achat', target: STACK.purchase },
    { key: 'reports', section: 'Pilotage', label: 'Rapports élevage', target: STACK.reports },
    { key: 'outbox', section: 'Compte', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', label: 'Profil', target: STACK.profile },
  ],
  more: [
    {
      key: 'trace',
      title: 'Traçabilité',
      sub: 'Origine · parcours · certificats',
      target: STACK.traceability,
    },
    {
      key: 'employees',
      title: 'Personnel',
      sub: 'Fiches équipe (lecture)',
      target: STACK.employees,
    },
    {
      key: 'weight',
      title: 'Pesée',
      sub: 'Poids animal',
      target: STACK.weight,
    },
    {
      key: 'feed',
      title: 'Aliment par lot',
      sub: 'Sortie stock FEED',
      target: STACK.feed,
    },
    {
      key: 'health',
      title: 'Santé',
      sub: 'Signalements & actes',
      target: { kind: 'tab', name: 'Health' },
    },
    {
      key: 'tasks',
      title: 'Tâches équipe',
      sub: 'Planning',
      target: { kind: 'tab', name: 'Tasks' },
    },
    {
      key: 'purchase',
      title: 'Demandes d’achat',
      sub: 'Approbation gérant',
      target: STACK.purchase,
    },
    {
      key: 'reports',
      title: 'Rapports',
      sub: 'KPI lecture',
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

const vet: RoleNav = {
  homeMode: 'vet',
  tabs: [
    { key: 'Home', label: 'Accueil', icon: 'home' },
    { key: 'Health', label: 'Santé', icon: 'heart' },
    { key: 'HealthForm', label: 'Acte', icon: 'plus', fab: true },
    { key: 'Animals', label: 'Animaux', icon: 'leaf' },
    { key: 'More', label: 'Plus', icon: 'dots' },
  ],
  drawer: [
    {
      key: 'home',
      section: 'Vue',
      label: 'Accueil',
      target: { kind: 'tab', name: 'Home' },
    },
    {
      key: 'health',
      section: 'Sanitaire',
      label: 'Santé / calendrier',
      target: { kind: 'tab', name: 'Health' },
    },
    { key: 'protocols', section: 'Sanitaire', label: 'Protocoles', target: STACK.protocols },
    { key: 'animals', section: 'Exploitation', label: 'Fiches animaux', target: { kind: 'tab', name: 'Animals' } },
    { key: 'tasks', section: 'Exploitation', label: 'Tâches sanitaires', target: { kind: 'tab', name: 'Tasks' } },
    {
      key: 'trace',
      section: 'Sanitaire',
      label: 'Traçabilité',
      target: STACK.traceability,
    },
    { key: 'purchase', section: 'Magasin', label: 'Besoin matériel médical', target: STACK.purchase },
    { key: 'outbox', section: 'Compte', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', label: 'Profil', target: STACK.profile },
  ],
  more: [
    { key: 'protocols', title: 'Protocoles', sub: 'Plans de vaccination', target: STACK.protocols },
    {
      key: 'trace',
      title: 'Traçabilité',
      sub: 'Origine · parcours · certificats',
      target: STACK.traceability,
    },
    {
      key: 'purchase',
      title: 'Besoin matériel',
      sub: 'Demande médicale',
      target: STACK.purchase,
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

const store: RoleNav = {
  homeMode: 'store',
  tabs: [
    { key: 'Home', label: 'Accueil', icon: 'home' },
    { key: 'Stocks', label: 'Stocks', icon: 'box' },
    { key: 'Receive', label: 'Réception', icon: 'plus' },
    { key: 'Issue', label: 'Sortie', icon: 'truck' },
    { key: 'More', label: 'Plus', icon: 'dots' },
  ],
  drawer: [
    { key: 'home', section: 'Vue', label: 'Accueil', target: { kind: 'tab', name: 'Home' } },
    { key: 'stocks', section: 'Magasin', label: 'Stocks', target: { kind: 'tab', name: 'Stocks' } },
    {
      key: 'receive',
      section: 'Magasin',
      label: 'Réception',
      target: { kind: 'tab', name: 'Receive' },
    },
    { key: 'issue', section: 'Magasin', label: 'Sortie', target: { kind: 'tab', name: 'Issue' } },
    { key: 'movements', section: 'Magasin', label: 'Mouvements', target: STACK.movements },
    { key: 'inventory', section: 'Magasin', label: 'Inventaire', target: STACK.inventory },
    { key: 'feed', section: 'Exploitation', label: 'Aliment → lot', target: STACK.feed },
    {
      key: 'purchasing',
      section: 'Magasin',
      label: 'Achats / réceptions',
      hint: 'Demandes · commandes · réception',
      target: STACK.purchasing,
    },
    { key: 'purchase', section: 'Magasin', label: 'Besoin hors ligne', target: STACK.purchase },
    { key: 'tasks', section: 'Exploitation', label: 'Tâches magasin', target: { kind: 'tab', name: 'Tasks' } },
    { key: 'outbox', section: 'Compte', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', label: 'Profil', target: STACK.profile },
  ],
  more: [
    { key: 'movements', title: 'Mouvements', sub: 'Entrées et sorties', target: STACK.movements },
    { key: 'inventory', title: 'Inventaire', sub: 'Comptage physique', target: STACK.inventory },
    {
      key: 'feed',
      title: 'Aliment par lot',
      sub: 'Sortie FEED liée au lot',
      target: STACK.feed,
    },
    {
      key: 'purchasing',
      title: 'Achats / réceptions',
      sub: 'Demande → commande → stock',
      target: STACK.purchasing,
    },
    {
      key: 'purchase',
      title: 'Besoin hors ligne',
      sub: 'Brouillon sync',
      target: STACK.purchase,
    },
    {
      key: 'tasks',
      title: 'Tâches',
      sub: 'Planning magasin',
      target: { kind: 'tab', name: 'Tasks' },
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

const manager: RoleNav = {
  homeMode: 'manager',
  tabs: [
    { key: 'Home', label: 'Accueil', icon: 'home' },
    { key: 'Approve', label: 'Approuver', icon: 'check' },
    { key: 'Tasks', label: 'Terrain', icon: 'leaf' },
    { key: 'Purchasing', label: 'Achats', icon: 'cart' },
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
    {
      key: 'approve',
      label: 'Approbations',
      section: 'Pilotage',
      hint: 'Demandes d’achat & factures fournisseur',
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
      label: 'Lots',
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
      label: 'Œufs',
      section: 'Travail du jour',
      target: { kind: 'tab', name: 'Eggs' },
    },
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
      key: 'settings',
      label: 'Paramètres régionaux',
      section: 'Administration',
      target: { kind: 'tab', name: 'Settings' },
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
      key: 'settings',
      title: 'Paramètres régionaux',
      sub: 'Devise, plateaux…',
      target: { kind: 'tab', name: 'Settings' },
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

const sales: RoleNav = {
  homeMode: 'sales',
  note: 'Pas d’approbation financière hors ligne',
  tabs: [
    { key: 'Home', label: 'Accueil', icon: 'home' },
    { key: 'Customers', label: 'Clients', icon: 'users' },
    { key: 'Sales', label: 'Ventes', icon: 'cart' },
    { key: 'Invoices', label: 'Factures', icon: 'file' },
    { key: 'More', label: 'Plus', icon: 'dots' },
  ],
  drawer: [
    { key: 'home', section: 'Vue', label: 'Accueil', target: { kind: 'tab', name: 'Home' } },
    {
      key: 'customers',
      section: 'Commercial',
      label: 'Clients',
      target: { kind: 'tab', name: 'Customers' },
    },
    { key: 'sales', section: 'Commercial', label: 'Ventes', target: { kind: 'tab', name: 'Sales' } },
    {
      key: 'invoices',
      section: 'Commercial',
      label: 'Factures',
      target: { kind: 'tab', name: 'Invoices' },
    },
    {
      key: 'trace',
      section: 'Commercial',
      label: 'Traçabilité',
      target: STACK.traceability,
    },
    { key: 'stocks', section: 'Magasin', label: 'Dispo stock', target: { kind: 'tab', name: 'Stocks' } },
    { key: 'tasks', section: 'Exploitation', label: 'Tâches', target: { kind: 'tab', name: 'Tasks' } },
    { key: 'outbox', section: 'Compte', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', label: 'Profil', target: STACK.profile },
  ],
  more: [
    {
      key: 'trace',
      title: 'Traçabilité',
      sub: 'Origine · ventes · certificats',
      target: STACK.traceability,
    },
    {
      key: 'stocks',
      title: 'Stock dispo',
      sub: 'Consultation',
      target: { kind: 'tab', name: 'Stocks' },
    },
    {
      key: 'tasks',
      title: 'Tâches',
      sub: 'Planning',
      target: { kind: 'tab', name: 'Tasks' },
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

const accountant: RoleNav = {
  homeMode: 'accountant',
  note: 'Décaissement fournisseur : autorisation du gérant',
  tabs: [
    { key: 'Home', label: 'Accueil', icon: 'home' },
    { key: 'Invoices', label: 'Factures', icon: 'file' },
    { key: 'Collect', label: 'Encaisser', icon: 'plus' },
    { key: 'Treasury', label: 'Trésorerie', icon: 'wallet' },
    { key: 'More', label: 'Plus', icon: 'dots' },
  ],
  drawer: [
    {
      key: 'home',
      section: 'Vue',
      label: 'Accueil',
      target: { kind: 'tab', name: 'Home' },
    },
    {
      key: 'invoices',
      section: 'Commercial',
      label: 'Factures',
      target: { kind: 'tab', name: 'Invoices' },
    },
    {
      key: 'collect',
      section: 'Finance',
      label: 'Paiements',
      hint: 'Encaisser / décaisser',
      target: { kind: 'tab', name: 'Collect' },
    },
    {
      key: 'treasury',
      section: 'Finance',
      label: 'Trésorerie',
      target: { kind: 'tab', name: 'Treasury' },
    },
    {
      key: 'partners',
      section: 'Commercial',
      label: 'Partenaires',
      hint: 'Clients & fournisseurs',
      target: STACK.partners,
    },
    {
      key: 'purchasing',
      section: 'Commercial',
      label: 'Achats (suivi)',
      target: STACK.purchasing,
    },
    {
      key: 'sales',
      section: 'Commercial',
      label: 'Ventes (suivi)',
      target: { kind: 'tab', name: 'Sales' },
    },
    { key: 'reports', section: 'Pilotage', label: 'Rapports / CSV', target: STACK.reports },
    { key: 'outbox', section: 'Compte', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', label: 'Profil', target: STACK.profile },
  ],
  more: [
    {
      key: 'partners',
      title: 'Partenaires',
      sub: 'Clients / fournisseurs · soldes',
      target: STACK.partners,
    },
    {
      key: 'purchasing',
      title: 'Achats (suivi)',
      sub: 'Demandes · commandes · factures fournisseur',
      target: STACK.purchasing,
    },
    {
      key: 'sales',
      title: 'Ventes (suivi)',
      sub: 'Devis · commandes',
      target: { kind: 'tab', name: 'Sales' },
    },
    {
      key: 'reports',
      title: 'Rapports / CSV',
      sub: 'Synthèse + export compta',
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

const owner: RoleNav = {
  homeMode: 'owner',
  note: 'Supervision et administration · aucune approbation',
  tabs: [
    { key: 'Home', label: 'Accueil', icon: 'home' },
    { key: 'Farms', label: 'Sites', icon: 'home' },
    { key: 'Results', label: 'Résultats', icon: 'chart' },
    { key: 'OwnerReports', label: 'Rapports', icon: 'file' },
    { key: 'More', label: 'Plus', icon: 'dots' },
  ],
  drawer: [
    {
      key: 'home',
      section: 'Vue',
      label: 'Accueil',
      target: { kind: 'tab', name: 'Home' },
    },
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
    { key: 'eggs', section: 'Exploitation', label: 'Œufs', target: { kind: 'tab', name: 'Eggs' } },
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
      label: 'Utilisateurs & rôles',
      target: { kind: 'tab', name: 'Team' },
    },
    {
      key: 'employees',
      section: 'Gouvernance',
      label: 'Personnel',
      hint: 'Fiches RH',
      target: STACK.employees,
    },
    {
      key: 'settings',
      section: 'Gouvernance',
      label: 'Paramètres régionaux',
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
    { key: 'facilities', title: 'Installations', sub: 'Zones, bâtiments, enclos', target: STACK.facilities },
    { key: 'breeds', title: 'Espèces et races', sub: 'Référentiel de la ferme', target: STACK.breeds },
    {
      key: 'team',
      title: 'Utilisateurs & rôles',
      sub: 'Nommer le gérant, comptes',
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
      title: 'Œufs',
      sub: 'Consultation',
      target: { kind: 'tab', name: 'Eggs' },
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

/** Admin de ferme : comptes & réglages (pas d’approbation finance). */
const admin: RoleNav = {
  homeMode: 'admin',
  note: 'Aucun accès aux finances',
  tabs: [
    { key: 'Home', label: 'Accueil', icon: 'home' },
    { key: 'Team', label: 'Équipe', icon: 'users' },
    { key: 'Employees', label: 'Personnel', icon: 'file' },
    { key: 'Settings', label: 'Réglages', icon: 'shield' },
    { key: 'More', label: 'Plus', icon: 'dots' },
  ],
  drawer: [
    { key: 'home', section: 'Vue', label: 'Accueil', target: { kind: 'tab', name: 'Home' } },
    { key: 'team', section: 'Admin', label: 'Utilisateurs & rôles', target: { kind: 'tab', name: 'Team' } },
    {
      key: 'employees',
      section: 'Admin',
      label: 'Fiches personnel',
      target: { kind: 'tab', name: 'Employees' },
    },
    {
      key: 'settings',
      section: 'Admin',
      label: 'Paramètres régionaux',
      target: { kind: 'tab', name: 'Settings' },
    },
    { key: 'facilities', section: 'Configuration', label: 'Installations', target: STACK.facilities },
    { key: 'breeds', section: 'Configuration', label: 'Espèces et races', target: STACK.breeds },
    {
      key: 'audit',
      section: 'Sécurité',
      label: 'Journal d’audit',
      target: STACK.audit,
    },
    {
      key: 'backups',
      section: 'Sécurité',
      label: 'Sauvegardes',
      target: STACK.backups,
    },
    { key: 'tasks', section: 'Exploitation', label: 'Tâches', target: { kind: 'tab', name: 'Tasks' } },
    { key: 'animals', section: 'Exploitation', label: 'Animaux', target: { kind: 'tab', name: 'Animals' } },
    { key: 'stocks', section: 'Magasin', label: 'Stocks', target: { kind: 'tab', name: 'Stocks' } },
    { key: 'purchase', section: 'Magasin', label: 'Achats / besoins', target: STACK.purchase },
    {
      key: 'partners',
      section: 'Référentiels',
      label: 'Partenaires',
      target: STACK.partners,
    },
    { key: 'reports', section: 'Pilotage', label: 'Dashboard', target: STACK.reports },
    { key: 'outbox', section: 'Compte', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', label: 'Profil', target: STACK.profile },
  ],
  more: [
    { key: 'facilities', title: 'Installations', sub: 'Zones, bâtiments, enclos', target: STACK.facilities },
    { key: 'breeds', title: 'Espèces et races', sub: 'Référentiel de la ferme', target: STACK.breeds },
    {
      key: 'partners',
      title: 'Partenaires',
      sub: 'Clients / fournisseurs',
      target: STACK.partners,
    },
    {
      key: 'team',
      title: 'Équipe',
      sub: 'Comptes & rôles',
      target: { kind: 'tab', name: 'Team' },
    },
    {
      key: 'employees',
      title: 'Fiches personnel',
      sub: 'RH · présences · paie',
      target: { kind: 'tab', name: 'Employees' },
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
      key: 'settings',
      title: 'Réglages ferme',
      sub: 'Devise, plateaux…',
      target: { kind: 'tab', name: 'Settings' },
    },
    {
      key: 'stocks',
      title: 'Stocks',
      sub: 'Consultation',
      target: { kind: 'tab', name: 'Stocks' },
    },
    {
      key: 'tasks',
      title: 'Tâches',
      sub: 'Planning',
      target: { kind: 'tab', name: 'Tasks' },
    },
    {
      key: 'animals',
      title: 'Animaux',
      sub: 'Consultation',
      target: { kind: 'tab', name: 'Animals' },
    },
    {
      key: 'purchase',
      title: 'Besoin matériel',
      sub: 'Demande d’achat',
      target: STACK.purchase,
    },
    { key: 'reports', title: 'Dashboard', sub: 'Synthèse', target: STACK.reports },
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

/** Icône du menu latéral, par clé d'entrée. */
const DRAWER_ICONS: Record<string, IconName> = {
  alerts: 'alert',
  protocols: 'file',
  movements: 'sync',
  inventory: 'list',
  facilities: 'home',
  breeds: 'leaf',
  home: 'home',
  approve: 'check',
  tasks: 'list',
  eggs: 'egg',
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

/** Entrées affichées en pied de menu, communes à tous les rôles. */
export const DRAWER_FOOTER: DrawerDef[] = [
  { key: 'notif', label: 'Notifications', target: STACK.notif },
  { key: 'outbox', label: 'Synchronisation', target: STACK.outbox },
  { key: 'support', label: 'Support', target: STACK.support },
];

export function getRoleNav(roleCode: RoleCode | null | undefined): RoleNav {
  switch (roleCode) {
    case 'LIVESTOCK_MANAGER':
      return livestock;
    case 'VET':
      return vet;
    case 'EMPLOYEE':
      return employee;
    case 'FARM_MANAGER':
      return manager;
    case 'OWNER':
      return owner;
    case 'ADMIN':
      return admin;
    case 'STOREKEEPER':
      return store;
    case 'SALES':
      return sales;
    case 'ACCOUNTANT':
      return accountant;
    default:
      return employee;
  }
}

export function navigateRoleTarget(navigation: any, target: NavTarget) {
  if (target.kind === 'tab') {
    // Depuis le drawer (stack) ou un onglet : remonte jusqu’à Main.
    navigation.navigate('Main', { screen: target.name });
    return;
  }
  // Écrans stack = navigateur racine (pas le Tab).
  let root = navigation;
  while (root?.getParent?.()) {
    root = root.getParent();
  }
  root.navigate(target.name);
}
