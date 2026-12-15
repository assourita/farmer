/** Menus mobile filtrés par rôle — même shell, onglets / drawer différents. */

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

export type DrawerDef = {
  key: string;
  label: string;
  hint?: string;
  /** Groupe dans le sidebar (Pilotage, Terrain…). */
  section?: string;
  /** Marqueur court affiché dans la pastille du menu. */
  mark?: string;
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
  tabs: { key: TabKey; label: string }[];
  drawer: DrawerDef[];
  more: MoreLink[];
};

const STACK = {
  animals: { kind: 'stack' as const, name: 'Animals' },
  batches: { kind: 'stack' as const, name: 'Batches' },
  feed: { kind: 'stack' as const, name: 'Feed' },
  weight: { kind: 'stack' as const, name: 'Weight' },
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
    { key: 'Home', label: 'Accueil' },
    { key: 'Tasks', label: 'Tâches' },
    { key: 'Eggs', label: 'Œufs' },
    { key: 'Health', label: 'Santé' },
    { key: 'More', label: 'Plus' },
  ],
  drawer: [
    {
      key: 'home',
      label: 'Accueil',
      section: 'Journée',
      mark: '01',
      target: { kind: 'tab', name: 'Home' },
    },
    {
      key: 'tasks',
      label: 'Mes tâches',
      section: 'Journée',
      mark: '02',
      target: { kind: 'tab', name: 'Tasks' },
    },
    {
      key: 'eggs',
      label: 'Collecte œufs',
      section: 'Terrain',
      mark: 'Œ',
      target: { kind: 'tab', name: 'Eggs' },
    },
    {
      key: 'health',
      label: 'Signalements / santé',
      section: 'Terrain',
      mark: '+',
      target: { kind: 'tab', name: 'Health' },
    },
    {
      key: 'animals',
      label: 'Animaux',
      hint: 'Consultation',
      section: 'Terrain',
      mark: 'A',
      target: STACK.animals,
    },
    {
      key: 'purchase',
      label: 'Besoin matériel',
      section: 'Besoins',
      mark: 'B',
      target: STACK.purchase,
    },
    {
      key: 'outbox',
      label: 'Modifs hors ligne',
      section: 'Compte',
      mark: '↻',
      target: STACK.outbox,
    },
    {
      key: 'notif',
      label: 'Notifications',
      section: 'Compte',
      mark: '!',
      target: STACK.notif,
    },
    {
      key: 'profile',
      label: 'Profil',
      section: 'Compte',
      mark: 'P',
      target: STACK.profile,
    },
    {
      key: 'more',
      label: 'Plus / sync',
      section: 'Compte',
      mark: '⋯',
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
    { key: 'Home', label: 'Accueil' },
    { key: 'Animals', label: 'Animaux' },
    { key: 'Batches', label: 'Lots' },
    { key: 'Eggs', label: 'Œufs' },
    { key: 'More', label: 'Plus' },
  ],
  drawer: [
    { key: 'home', section: 'Vue', mark: '01', label: 'Espace élevage', target: { kind: 'tab', name: 'Home' } },
    { key: 'animals', section: 'Exploitation', mark: 'A', label: 'Animaux', target: { kind: 'tab', name: 'Animals' } },
    { key: 'batches', section: 'Exploitation', mark: 'L', label: 'Lots', target: { kind: 'tab', name: 'Batches' } },
    { key: 'eggs', section: 'Exploitation', mark: 'Œ', label: 'Œufs / ponte', target: { kind: 'tab', name: 'Eggs' } },
    { key: 'weight', section: 'Exploitation', mark: 'P', label: 'Pesée', target: STACK.weight },
    { key: 'feed', section: 'Exploitation', mark: 'Al', label: 'Aliment', target: STACK.feed },
    { key: 'health', section: 'Exploitation', mark: '+', label: 'Santé', target: { kind: 'tab', name: 'Health' } },
    { key: 'tasks', section: 'Exploitation', mark: 'T', label: 'Tâches équipe', target: { kind: 'tab', name: 'Tasks' } },
    {
      key: 'trace',
      section: 'Exploitation',
      mark: 'Tr',
      label: 'Traçabilité',
      target: STACK.traceability,
    },
    {
      key: 'employees',
      section: 'Exploitation',
      mark: 'Pe',
      label: 'Équipe / personnel',
      target: STACK.employees,
    },
    { key: 'purchase', section: 'Magasin', mark: 'D', label: 'Demandes d’achat', target: STACK.purchase },
    { key: 'reports', section: 'Pilotage', mark: '03', label: 'Rapports élevage', target: STACK.reports },
    { key: 'outbox', section: 'Compte', mark: '↻', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', mark: '!', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', mark: 'P', label: 'Profil', target: STACK.profile },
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
    { key: 'Home', label: 'Accueil' },
    { key: 'Health', label: 'Santé' },
    { key: 'Animals', label: 'Animaux' },
    { key: 'Tasks', label: 'Tâches' },
    { key: 'More', label: 'Plus' },
  ],
  drawer: [
    {
      key: 'home',
      section: 'Vue',
      mark: '01',
      label: 'Espace sanitaire',
      target: { kind: 'tab', name: 'Home' },
    },
    {
      key: 'health',
      section: 'Sanitaire',
      mark: '+',
      label: 'Santé / calendrier',
      target: { kind: 'tab', name: 'Health' },
    },
    { key: 'animals', section: 'Exploitation', mark: 'A', label: 'Fiches animaux', target: { kind: 'tab', name: 'Animals' } },
    { key: 'tasks', section: 'Exploitation', mark: 'T', label: 'Tâches sanitaires', target: { kind: 'tab', name: 'Tasks' } },
    {
      key: 'trace',
      section: 'Sanitaire',
      mark: 'Tr',
      label: 'Traçabilité',
      target: STACK.traceability,
    },
    { key: 'purchase', section: 'Magasin', mark: 'D', label: 'Besoin matériel médical', target: STACK.purchase },
    { key: 'outbox', section: 'Compte', mark: '↻', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', mark: '!', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', mark: 'P', label: 'Profil', target: STACK.profile },
  ],
  more: [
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
    { key: 'Home', label: 'Accueil' },
    { key: 'Stocks', label: 'Stocks' },
    { key: 'Receive', label: 'Réception' },
    { key: 'Issue', label: 'Sortie' },
    { key: 'More', label: 'Plus' },
  ],
  drawer: [
    { key: 'home', section: 'Vue', mark: '01', label: 'Magasin', target: { kind: 'tab', name: 'Home' } },
    { key: 'stocks', section: 'Magasin', mark: 'S', label: 'Stocks', target: { kind: 'tab', name: 'Stocks' } },
    {
      key: 'receive',
      section: 'Magasin',
      mark: '↓',
      label: 'Réception',
      target: { kind: 'tab', name: 'Receive' },
    },
    { key: 'issue', section: 'Magasin', mark: '↑', label: 'Sortie', target: { kind: 'tab', name: 'Issue' } },
    { key: 'feed', section: 'Exploitation', mark: 'Al', label: 'Aliment → lot', target: STACK.feed },
    {
      key: 'purchasing',
      section: 'Magasin',
      mark: 'Ac',
      label: 'Achats / réceptions',
      hint: 'Demandes · commandes · réception',
      target: STACK.purchasing,
    },
    { key: 'purchase', section: 'Magasin', mark: 'D', label: 'Besoin hors ligne', target: STACK.purchase },
    { key: 'tasks', section: 'Exploitation', mark: 'T', label: 'Tâches magasin', target: { kind: 'tab', name: 'Tasks' } },
    { key: 'outbox', section: 'Compte', mark: '↻', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', mark: '!', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', mark: 'P', label: 'Profil', target: STACK.profile },
  ],
  more: [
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
    { key: 'Home', label: 'Accueil' },
    { key: 'Approve', label: 'Approuver' },
    { key: 'Employees', label: 'Personnel' },
    { key: 'Sales', label: 'Ventes' },
    { key: 'More', label: 'Plus' },
  ],
  drawer: [
    {
      key: 'home',
      label: 'Vue gérant',
      section: 'Pilotage',
      mark: '01',
      hint: 'KPI & alertes',
      target: { kind: 'tab', name: 'Home' },
    },
    {
      key: 'approve',
      label: 'Approbations',
      section: 'Pilotage',
      mark: '02',
      hint: 'Demandes d’achat & factures fournisseur',
      target: { kind: 'tab', name: 'Approve' },
    },
    {
      key: 'employees',
      label: 'Personnel',
      section: 'Pilotage',
      mark: 'Pe',
      hint: 'Fiches · présences · paie',
      target: { kind: 'tab', name: 'Employees' },
    },
    {
      key: 'reports',
      label: 'Rapports / CSV',
      section: 'Pilotage',
      mark: '03',
      target: STACK.reports,
    },
    {
      key: 'tasks',
      label: 'Tâches / terrain',
      section: 'Travail du jour',
      mark: 'T',
      target: { kind: 'tab', name: 'Tasks' },
    },
    {
      key: 'animals',
      label: 'Animaux',
      section: 'Travail du jour',
      mark: 'A',
      target: { kind: 'tab', name: 'Animals' },
    },
    {
      key: 'batches',
      label: 'Lots',
      section: 'Travail du jour',
      mark: 'L',
      target: STACK.batches,
    },
    {
      key: 'health',
      label: 'Santé',
      section: 'Travail du jour',
      mark: '+',
      target: { kind: 'tab', name: 'Health' },
    },
    {
      key: 'eggs',
      label: 'Œufs',
      section: 'Travail du jour',
      mark: 'Œ',
      target: { kind: 'tab', name: 'Eggs' },
    },
    {
      key: 'trace',
      label: 'Traçabilité',
      section: 'Travail du jour',
      mark: 'Tr',
      target: STACK.traceability,
    },
    {
      key: 'stocks',
      label: 'Stocks',
      section: 'Travail du jour',
      mark: 'S',
      target: { kind: 'tab', name: 'Stocks' },
    },
    {
      key: 'purchasing',
      label: 'Achats',
      section: 'Achats & ventes',
      mark: 'Ac',
      hint: 'Demandes · commandes · réception',
      target: STACK.purchasing,
    },
    {
      key: 'sales',
      label: 'Ventes',
      section: 'Achats & ventes',
      mark: 'V',
      hint: 'Devis · commandes',
      target: { kind: 'tab', name: 'Sales' },
    },
    {
      key: 'partners',
      label: 'Clients / fournis.',
      section: 'Achats & ventes',
      mark: 'Pa',
      target: STACK.partners,
    },
    {
      key: 'invoices',
      label: 'Factures',
      section: 'Achats & ventes',
      mark: 'Fa',
      hint: 'Clients & fournisseurs',
      target: { kind: 'tab', name: 'Invoices' },
    },
    {
      key: 'collect',
      label: 'Paiements',
      section: 'Achats & ventes',
      mark: '€',
      hint: 'Encaisser / décaisser',
      target: { kind: 'tab', name: 'Collect' },
    },
    {
      key: 'treasury',
      label: 'Trésorerie',
      section: 'Achats & ventes',
      mark: 'Tr',
      target: { kind: 'tab', name: 'Treasury' },
    },
    {
      key: 'purchase',
      label: 'Besoin hors ligne',
      section: 'Achats & ventes',
      mark: 'D',
      hint: 'Brouillon sync',
      target: { kind: 'tab', name: 'Purchase' },
    },
    {
      key: 'ownerReport',
      label: 'Rapport propriétaire',
      section: 'Administration',
      mark: 'Rp',
      target: STACK.ownerReportWrite,
    },
    {
      key: 'settings',
      label: 'Paramètres régionaux',
      section: 'Administration',
      mark: '⚙',
      target: { kind: 'tab', name: 'Settings' },
    },
    {
      key: 'audit',
      label: 'Journal d’audit',
      section: 'Administration',
      mark: 'Au',
      target: STACK.audit,
    },
    {
      key: 'backups',
      label: 'Sauvegardes',
      section: 'Administration',
      mark: 'Bk',
      hint: 'JSON · restaurer',
      target: STACK.backups,
    },
    {
      key: 'support',
      label: 'Support',
      section: 'Administration',
      mark: '!',
      target: STACK.support,
    },
    {
      key: 'outbox',
      label: 'Modifs hors ligne',
      section: 'Compte',
      mark: '↻',
      target: STACK.outbox,
    },
    {
      key: 'notif',
      label: 'Notifications',
      section: 'Compte',
      mark: '!',
      target: STACK.notif,
    },
    {
      key: 'profile',
      label: 'Profil',
      section: 'Compte',
      mark: 'P',
      target: STACK.profile,
    },
    {
      key: 'more',
      label: 'Plus',
      section: 'Compte',
      mark: '⋯',
      target: { kind: 'tab', name: 'More' },
    },
  ],
  more: [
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
      target: STACK.purchasing,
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
  tabs: [
    { key: 'Home', label: 'Accueil' },
    { key: 'Customers', label: 'Clients' },
    { key: 'Sales', label: 'Ventes' },
    { key: 'Invoices', label: 'Factures' },
    { key: 'More', label: 'Plus' },
  ],
  drawer: [
    { key: 'home', section: 'Vue', mark: '01', label: 'Commercial', target: { kind: 'tab', name: 'Home' } },
    {
      key: 'customers',
      section: 'Commercial',
      mark: 'C',
      label: 'Clients',
      target: { kind: 'tab', name: 'Customers' },
    },
    { key: 'sales', section: 'Commercial', mark: 'V', label: 'Ventes', target: { kind: 'tab', name: 'Sales' } },
    {
      key: 'invoices',
      section: 'Commercial',
      mark: 'Fa',
      label: 'Factures',
      target: { kind: 'tab', name: 'Invoices' },
    },
    {
      key: 'trace',
      section: 'Commercial',
      mark: 'Tr',
      label: 'Traçabilité',
      target: STACK.traceability,
    },
    { key: 'stocks', section: 'Magasin', mark: 'S', label: 'Dispo stock', target: { kind: 'tab', name: 'Stocks' } },
    { key: 'tasks', section: 'Exploitation', mark: 'T', label: 'Tâches', target: { kind: 'tab', name: 'Tasks' } },
    { key: 'outbox', section: 'Compte', mark: '↻', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', mark: '!', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', mark: 'P', label: 'Profil', target: STACK.profile },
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
  tabs: [
    { key: 'Home', label: 'Accueil' },
    { key: 'Invoices', label: 'Factures' },
    { key: 'Collect', label: 'Paiements' },
    { key: 'Treasury', label: 'Trésorerie' },
    { key: 'More', label: 'Plus' },
  ],
  drawer: [
    {
      key: 'home',
      section: 'Vue',
      mark: '01',
      label: 'Comptabilité',
      target: { kind: 'tab', name: 'Home' },
    },
    {
      key: 'invoices',
      section: 'Commercial',
      mark: 'Fa',
      label: 'Factures',
      target: { kind: 'tab', name: 'Invoices' },
    },
    {
      key: 'collect',
      section: 'Finance',
      mark: '€',
      label: 'Paiements',
      hint: 'Encaisser / décaisser',
      target: { kind: 'tab', name: 'Collect' },
    },
    {
      key: 'treasury',
      section: 'Finance',
      mark: 'Tr',
      label: 'Trésorerie',
      target: { kind: 'tab', name: 'Treasury' },
    },
    {
      key: 'partners',
      section: 'Commercial',
      mark: 'Pa',
      label: 'Partenaires',
      hint: 'Clients & fournisseurs',
      target: STACK.partners,
    },
    {
      key: 'purchasing',
      section: 'Commercial',
      mark: 'Ac',
      label: 'Achats (suivi)',
      target: STACK.purchasing,
    },
    {
      key: 'sales',
      section: 'Commercial',
      mark: 'V',
      label: 'Ventes (suivi)',
      target: { kind: 'tab', name: 'Sales' },
    },
    { key: 'reports', section: 'Pilotage', mark: '03', label: 'Rapports / CSV', target: STACK.reports },
    { key: 'outbox', section: 'Compte', mark: '↻', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', mark: '!', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', mark: 'P', label: 'Profil', target: STACK.profile },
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
  tabs: [
    { key: 'Home', label: 'Accueil' },
    { key: 'Farms', label: 'Sites' },
    { key: 'Results', label: 'Résultats' },
    { key: 'OwnerReports', label: 'Rapports' },
    { key: 'More', label: 'Plus' },
  ],
  drawer: [
    {
      key: 'home',
      section: 'Vue',
      mark: '01',
      label: 'Pilotage',
      target: { kind: 'tab', name: 'Home' },
    },
    { key: 'farms', section: 'Pilotage', mark: 'F', label: 'Multi-sites', target: { kind: 'tab', name: 'Farms' } },
    {
      key: 'results',
      section: 'Pilotage',
      mark: 'R',
      label: 'Résultats période',
      target: { kind: 'tab', name: 'Results' },
    },
    {
      key: 'ownerReports',
      section: 'Pilotage',
      mark: '03',
      label: 'Rapports gérant',
      target: { kind: 'tab', name: 'OwnerReports' },
    },
    { key: 'animals', section: 'Exploitation', mark: 'A', label: 'Animaux', target: { kind: 'tab', name: 'Animals' } },
    { key: 'eggs', section: 'Exploitation', mark: 'Œ', label: 'Œufs', target: { kind: 'tab', name: 'Eggs' } },
    { key: 'health', section: 'Exploitation', mark: '+', label: 'Santé', target: { kind: 'tab', name: 'Health' } },
    {
      key: 'trace',
      section: 'Exploitation',
      mark: 'Tr',
      label: 'Traçabilité',
      target: STACK.traceability,
    },
    { key: 'stocks', section: 'Magasin', mark: 'S', label: 'Stocks', target: { kind: 'tab', name: 'Stocks' } },
    {
      key: 'purchasing',
      section: 'Commercial',
      mark: 'Ac',
      label: 'Achats',
      target: STACK.purchasing,
    },
    { key: 'sales', section: 'Commercial', mark: 'V', label: 'Ventes', target: { kind: 'tab', name: 'Sales' } },
    { key: 'invoices', section: 'Commercial', mark: 'Fa', label: 'Factures', target: { kind: 'tab', name: 'Invoices' } },
    {
      key: 'treasury',
      section: 'Commercial',
      mark: 'Tr',
      label: 'Trésorerie',
      target: { kind: 'tab', name: 'Treasury' },
    },
    {
      key: 'partners',
      section: 'Commercial',
      mark: 'Pa',
      label: 'Partenaires',
      target: STACK.partners,
    },
    {
      key: 'team',
      section: 'Gouvernance',
      mark: 'Eq',
      label: 'Nommer le gérant',
      target: { kind: 'tab', name: 'Team' },
    },
    {
      key: 'employees',
      section: 'Gouvernance',
      mark: 'Pe',
      label: 'Personnel',
      hint: 'Consultation fiches',
      target: STACK.employees,
    },
    {
      key: 'settings',
      section: 'Gouvernance',
      mark: '⚙',
      label: 'Paramètres régionaux',
      target: { kind: 'tab', name: 'Settings' },
    },
    {
      key: 'audit',
      section: 'Gouvernance',
      mark: 'Au',
      label: 'Historique',
      target: STACK.audit,
    },
    {
      key: 'backups',
      section: 'Gouvernance',
      mark: 'Bk',
      label: 'Sauvegardes',
      target: STACK.backups,
    },
    { key: 'reports', section: 'Pilotage', mark: '03', label: 'Dashboard / CSV', target: STACK.reports },
    { key: 'outbox', section: 'Compte', mark: '↻', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', mark: '!', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', mark: 'P', label: 'Profil', target: STACK.profile },
  ],
  more: [
    {
      key: 'team',
      title: 'Nommer le gérant',
      sub: 'Comptes & rôles',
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
  tabs: [
    { key: 'Home', label: 'Accueil' },
    { key: 'Team', label: 'Comptes' },
    { key: 'Employees', label: 'Personnel' },
    { key: 'Settings', label: 'Réglages' },
    { key: 'More', label: 'Plus' },
  ],
  drawer: [
    { key: 'home', section: 'Vue', mark: '01', label: 'Configuration', target: { kind: 'tab', name: 'Home' } },
    { key: 'team', section: 'Admin', mark: 'Eq', label: 'Utilisateurs & rôles', target: { kind: 'tab', name: 'Team' } },
    {
      key: 'employees',
      section: 'Admin',
      mark: 'Pe',
      label: 'Fiches personnel',
      target: { kind: 'tab', name: 'Employees' },
    },
    {
      key: 'settings',
      section: 'Admin',
      mark: '⚙',
      label: 'Paramètres régionaux',
      target: { kind: 'tab', name: 'Settings' },
    },
    {
      key: 'audit',
      section: 'Sécurité',
      mark: 'Au',
      label: 'Journal d’audit',
      target: STACK.audit,
    },
    {
      key: 'backups',
      section: 'Sécurité',
      mark: 'Bk',
      label: 'Sauvegardes',
      target: STACK.backups,
    },
    { key: 'tasks', section: 'Exploitation', mark: 'T', label: 'Tâches', target: { kind: 'tab', name: 'Tasks' } },
    { key: 'animals', section: 'Exploitation', mark: 'A', label: 'Animaux', target: { kind: 'tab', name: 'Animals' } },
    { key: 'stocks', section: 'Magasin', mark: 'S', label: 'Stocks', target: { kind: 'tab', name: 'Stocks' } },
    { key: 'purchase', section: 'Magasin', mark: 'D', label: 'Achats / besoins', target: STACK.purchase },
    {
      key: 'partners',
      section: 'Référentiels',
      mark: 'Pa',
      label: 'Partenaires',
      target: STACK.partners,
    },
    { key: 'reports', section: 'Pilotage', mark: '03', label: 'Dashboard', target: STACK.reports },
    { key: 'outbox', section: 'Compte', mark: '↻', label: 'Modifs hors ligne', target: STACK.outbox },
    { key: 'notif', section: 'Compte', mark: '!', label: 'Notifications', target: STACK.notif },
    { key: 'profile', section: 'Compte', mark: 'P', label: 'Profil', target: STACK.profile },
  ],
  more: [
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
