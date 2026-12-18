/** Guides courts par rôle. Les vidéos sont à tourner : chaque guide a sa place prévue. */
export interface HelpGuide {
  id: string;
  title: string;
  minutes: number;
  roles: string[];
  steps: string[];
  link?: string;
  video?: string;
}

const ALL = ['OWNER', 'ADMIN', 'FARM_MANAGER', 'LIVESTOCK_MANAGER', 'VET', 'STOREKEEPER', 'ACCOUNTANT', 'SALES', 'EMPLOYEE'];

export const ROLE_TITLES: Record<string, string> = {
  OWNER: 'Propriétaire',
  ADMIN: 'Administrateur de ferme',
  FARM_MANAGER: 'Gérant',
  LIVESTOCK_MANAGER: 'Responsable élevage',
  VET: 'Vétérinaire',
  STOREKEEPER: 'Magasinier',
  ACCOUNTANT: 'Comptable',
  SALES: 'Commercial',
  EMPLOYEE: 'Employé de terrain',
};

export const HELP_GUIDES: HelpGuide[] = [
  {
    id: 'first-steps', title: 'Bien démarrer : votre ferme en 10 minutes', minutes: 3, roles: ['OWNER', 'ADMIN', 'FARM_MANAGER'],
    steps: [
      'Créez vos bâtiments et enclos dans « Référentiels » : ils apparaissent sur la carte de la ferme.',
      'Créez un premier lot : son plan d’élevage (vaccins, pesées, réforme) se génère tout seul.',
      'Ajoutez vos caisses (espèces, Orange Money, Wave) dans « Trésorerie ».',
      'Invitez l’équipe dans « Utilisateurs & rôles » : chacun ne voit que son travail.',
    ],
    link: '/app/batches',
  },
  {
    id: 'owner-money', title: 'Suivre l’argent de la ferme sans être sur place', minutes: 2, roles: ['OWNER'],
    steps: [
      'L’accueil montre la trésorerie, le résultat du mois et les alertes.',
      'Le « Prix de revient » indique le coût réel de chaque lot et le prix minimum à ne pas descendre.',
      'Le gérant vous envoie un rapport périodique : ouvrez « Rapports au propriétaire ».',
      'Avec plusieurs fermes, le « Comparateur » classe vos sites.',
    ],
    link: '/app/costs',
  },
  {
    id: 'roles', title: 'Donner les bons droits à chacun', minutes: 2, roles: ['OWNER', 'ADMIN', 'FARM_MANAGER'],
    steps: [
      'Les rôles se choisissent dans une liste : impossible de se tromper d’orthographe.',
      'Seul le propriétaire peut nommer ou retirer un gérant, un admin ou un autre propriétaire.',
      'Une personne peut cumuler plusieurs rôles (ex. vétérinaire + responsable élevage).',
    ],
    link: '/app/team',
  },
  {
    id: 'approvals', title: 'Approuver les achats et les paiements', minutes: 2, roles: ['FARM_MANAGER', 'OWNER'],
    steps: [
      'Les demandes d’achat arrivent dans « Approbations ».',
      'Vérifiez le besoin et le montant, puis approuvez ou refusez avec un motif.',
      'Toute sortie d’argent est tracée dans le journal d’audit.',
    ],
    link: '/app/approvals',
  },
  {
    id: 'eggs', title: 'Saisir la collecte d’œufs', minutes: 1, roles: ['EMPLOYEE', 'LIVESTOCK_MANAGER'],
    steps: [
      'Sur le téléphone, touchez « + » puis choisissez le lot.',
      'Indiquez les plateaux et les œufs cassés : le total se calcule seul.',
      'Pas de réseau ? La saisie part toute seule quand le réseau revient.',
      'Plus rapide : « Saisie vocale », dites « 12 plateaux lot B ».',
    ],
    link: '/app/eggs',
  },
  {
    id: 'voice', title: 'Parler au lieu d’écrire (saisie vocale)', minutes: 1, roles: ['EMPLOYEE', 'LIVESTOCK_MANAGER'],
    steps: [
      'Menu « Saisie vocale » sur le téléphone, puis le micro du clavier.',
      'Dites l’action, la quantité et le lot : « 3 morts poulailler 2 ».',
      'Les nombres en bambara sont compris s’ils sont écrits : « tan ni naani » = 14.',
      'Vérifiez ce qui est affiché puis touchez « Enregistrer ».',
    ],
  },
  {
    id: 'health', title: 'Déclarer un soin et le faire valider', minutes: 2, roles: ['VET', 'LIVESTOCK_MANAGER', 'EMPLOYEE'],
    steps: [
      'L’employé signale un animal malade depuis « Santé ».',
      'Le vétérinaire valide l’acte : seuls les actes validés figurent sur le certificat public.',
      'Les rappels de vaccins apparaissent dans le plan d’élevage et sur l’accueil.',
    ],
    link: '/app/health',
  },
  {
    id: 'qr', title: 'Le QR code d’un animal pour rassurer l’acheteur', minutes: 1, roles: ['VET', 'SALES', 'OWNER', 'FARM_MANAGER'],
    steps: [
      'Ouvrez la fiche de l’animal, bouton « QR public ».',
      'Imprimez le QR ou montrez-le : l’acheteur le scanne avec son téléphone.',
      'Il voit l’animal et ses vaccins validés, jamais vos prix ni vos coûts.',
    ],
    link: '/app/animals',
  },
  {
    id: 'stock', title: 'Recevoir et sortir du stock', minutes: 2, roles: ['STOREKEEPER'],
    steps: [
      'À la livraison, « Réception » sur la commande : le stock et le prix moyen se mettent à jour.',
      'Pour l’aliment, « Sortie » vers le lot : le prix de revient du lot en tient compte.',
      'Les articles sous le seuil passent en alerte.',
    ],
    link: '/app/inventory',
  },
  {
    id: 'cash', title: 'Encaisser et suivre les créances', minutes: 2, roles: ['ACCOUNTANT', 'FARM_MANAGER'],
    steps: [
      'Chaque facture peut être payée en espèces, Orange Money, Wave ou Moov.',
      '« Payer en ligne » envoie un lien de paiement au client.',
      '« Créances et dettes » montre les retards ; relancez par WhatsApp en un clic.',
      'Photographiez un reçu d’aliment avec le « Lecteur de reçus » : la dépense se remplit seule.',
    ],
    link: '/app/receivables',
  },
  {
    id: 'sell', title: 'Vendre plus vite : vente rapide, marché, Tabaski', minutes: 3, roles: ['SALES', 'FARM_MANAGER', 'OWNER'],
    steps: [
      'Vente rapide : client, produit, quantité, et la facture est prête.',
      'Publiez un lot sur le « Marché » : les acheteurs vous font des offres.',
      'Pour la Tabaski, suivez chaque bélier, ses réservations et les avances.',
    ],
    link: '/app/market',
  },
  {
    id: 'offline', title: 'Travailler sans réseau', minutes: 1, roles: ALL,
    steps: [
      'Sur le téléphone, toutes les saisies de terrain marchent sans réseau.',
      'Le compteur « Modifs hors ligne » montre ce qui attend d’être envoyé.',
      'Ne désinstallez pas l’application tant que ce compteur n’est pas à zéro.',
    ],
  },
  {
    id: 'security', title: 'Protéger son compte', minutes: 1, roles: ALL,
    steps: [
      'Activez la double authentification dans « Profil » : un code est demandé à la connexion.',
      'Ne prêtez jamais votre compte : chaque action est signée à votre nom.',
    ],
    link: '/app/profile',
  },
];
