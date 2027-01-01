/** Guides courts, pour le propriétaire, le gérant et le coursier. Les vidéos sont à tourner : chaque guide a sa place prévue. */
export interface HelpGuide {
  id: string;
  title: string;
  minutes: number;
  roles: string[];
  steps: string[];
  link?: string;
  video?: string;
}

const ALL = ['OWNER', 'FARM_MANAGER'];
const EVERYONE = [...ALL, 'COURIER'];

export const ROLE_TITLES: Record<string, string> = {
  OWNER: 'Propriétaire',
  FARM_MANAGER: 'Gérant',
  COURIER: 'Coursier',
};

export const HELP_GUIDES: HelpGuide[] = [
  {
    id: 'first-steps', title: 'Bien démarrer : votre ferme en 10 minutes', minutes: 3, roles: ['OWNER', 'FARM_MANAGER'],
    steps: [
      'Créez vos bâtiments et enclos dans « Référentiels » : ils apparaissent sur la carte de la ferme.',
      'Créez vos lots de poules dans « Poules et œufs », chacun dans son enclos (jeunes, pondeuses, chair, ou un type que vous ajoutez) : leur plan d’élevage (vaccins, pesées, réforme) se génère tout seul.',
      'Ajoutez vos caisses (espèces, Orange Money, Moov Money) dans « Trésorerie ».',
      'Ajoutez bergers, trayeuses et ouvriers dans « Personnel ».',
    ],
    link: '/app/eggs',
  },
  {
    id: 'owner-money', title: 'Suivre l’argent de la ferme sans être sur place', minutes: 2, roles: ['OWNER'],
    steps: [
      'L’accueil montre la trésorerie, le résultat du mois et les alertes.',
      'Le « Prix de revient » indique le coût réel de chaque lot et le prix minimum à ne pas descendre.',
      'Le gérant vous envoie un rapport périodique : ouvrez « Rapports du gérant ».',
      'Avec plusieurs fermes, le « Comparateur » classe vos sites.',
    ],
    link: '/app/costs',
  },
  {
    id: 'roles', title: 'Qui a accès à l’application', minutes: 1, roles: ALL,
    steps: [
      'Trois comptes : le propriétaire, le gérant et le coursier.',
      'Le propriétaire crée ou retire les comptes dans « Comptes d’accès ». Un mot de passe provisoire s’affiche une seule fois.',
      'Les autres employés n’ont pas de compte : ils envoient leur rapport dans le groupe WhatsApp, et le gérant le saisit.',
    ],
    link: '/app/employees',
  },
  {
    id: 'approvals', title: 'Approuver les achats et les paiements', minutes: 2, roles: ['FARM_MANAGER', 'OWNER'],
    steps: [
      'Le gérant prépare les achats, les dépenses, les avances et les salaires.',
      'Le propriétaire les retrouve dans « Approbations » : il approuve, ou refuse avec un motif.',
      'L’argent sort de la caisse seulement après son accord.',
      'Toute sortie d’argent est tracée dans le journal d’audit.',
    ],
    link: '/app/approvals',
  },
  {
    id: 'journal', title: 'Enregistrer les rapports du groupe WhatsApp', minutes: 2, roles: ['FARM_MANAGER'],
    steps: [
      'Copiez le message de l’employé dans WhatsApp, puis « Journal de la ferme » et « Nouveau rapport ».',
      'Collez-le : les œufs, le lait, les morts et l’aliment sont reconnus.',
      'Vérifiez le rapport, corrigez-le si besoin, puis validez. L’ancien texte est gardé.',
      '« Saisir la collecte » ou « Saisir la traite » reprend les chiffres dans le bon écran.',
    ],
    link: '/app/journal',
  },
  {
    id: 'deliveries', title: 'Confier et clôturer une livraison', minutes: 2, roles: ['FARM_MANAGER', 'OWNER'],
    steps: [
      'Dans « Livraisons », choisissez le coursier, le client et les produits.',
      'Le stock diminue quand le coursier enlève les produits.',
      'Après la livraison, comptez les retours et l’argent remis, puis clôturez.',
      'La facture, le paiement et les retours en stock se font tout seuls.',
    ],
    link: '/app/deliveries',
  },
  {
    id: 'courier', title: 'Faire une livraison', minutes: 1, roles: ['COURIER'],
    steps: [
      'Ouvrez « Mes missions » : client, adresse, téléphone et produits.',
      'Avant de partir, touchez « J’enlève les produits » et vérifiez les quantités.',
      'Chez le client, touchez « Livraison faite » : quantité remise, casse, argent reçu, photo.',
      'Un problème sur la route ? « Signaler un incident » prévient le gérant.',
    ],
    link: '/app/courier',
  },
  {
    id: 'subscription', title: 'Payer l’abonnement de la ferme', minutes: 1, roles: ['OWNER'],
    steps: [
      '« Abonnement » montre la formule et la date de fin.',
      'Choisissez une formule, payez par Orange Money, Moov Money ou virement, puis indiquez la référence.',
      'L’abonnement est prolongé dès que le paiement est confirmé.',
    ],
    link: '/app/subscription',
  },
  {
    id: 'eggs', title: 'Suivre les poules et les œufs', minutes: 1, roles: ['FARM_MANAGER'],
    steps: [
      'Les poules se comptent par lot et par enclos : aucune fiche par poule.',
      'Ouvrez « Poules et œufs », puis « Collecte » sur la carte du lot.',
      'Indiquez les plateaux et les œufs cassés : le total se calcule seul.',
      'Pas de réseau ? La saisie part toute seule quand le réseau revient.',
      'Plus rapide : « Saisie vocale », dites « 12 plateaux lot B ».',
    ],
    link: '/app/eggs',
  },
  {
    id: 'milk', title: 'Saisir la traite du lait', minutes: 1, roles: ['FARM_MANAGER'],
    steps: [
      'Ouvrez « Lait », puis « Nouvelle traite » : matin ou soir, vaches, chèvres ou brebis.',
      'Indiquez les litres traits, puis la part gardée pour la famille, le berger et les petits.',
      'Le reste entre en stock et peut être vendu au litre dans « Ventes ».',
      'Lait d’un animal en traitement : comptez-le en pertes, il ne se vend pas.',
    ],
    link: '/app/milk',
  },
  {
    id: 'transhumance', title: 'Suivre la transhumance', minutes: 1, roles: ALL,
    steps: [
      'Dans « Pesées & mouvements », enregistrez le départ en transhumance de l’animal ou du lot, avec la destination.',
      'Au retour, enregistrez « Retour de transhumance » : l’historique reste sur la fiche de l’animal.',
    ],
    link: '/app/traceability',
  },
  {
    id: 'voice', title: 'Parler au lieu d’écrire (saisie vocale)', minutes: 1, roles: ['FARM_MANAGER'],
    steps: [
      'Menu « Saisie vocale » sur le téléphone, puis le micro du clavier.',
      'Dites l’action, la quantité et le lot : « 3 morts poulailler 2 ».',
      'Les nombres en bambara sont compris s’ils sont écrits : « tan ni naani » = 14.',
      'Vérifiez ce qui est affiché puis touchez « Enregistrer ».',
    ],
  },
  {
    id: 'health', title: 'Déclarer un soin et le faire valider', minutes: 2, roles: ['FARM_MANAGER'],
    steps: [
      'Notez l’animal malade ou le soin donné depuis « Santé ».',
      'Validez l’acte après le passage du vétérinaire : seuls les actes validés figurent sur le certificat public.',
      'Les rappels de vaccins apparaissent dans le plan d’élevage et sur l’accueil.',
    ],
    link: '/app/health',
  },
  {
    id: 'qr', title: 'Le QR code d’un animal pour rassurer l’acheteur', minutes: 1, roles: ['FARM_MANAGER', 'OWNER'],
    steps: [
      'Ouvrez la fiche de l’animal, bouton « QR public ».',
      'Imprimez le QR ou montrez-le : l’acheteur le scanne avec son téléphone.',
      'Il voit l’animal et ses vaccins validés, jamais vos prix ni vos coûts.',
    ],
    link: '/app/animals',
  },
  {
    id: 'stock', title: 'Recevoir et sortir du stock', minutes: 2, roles: ['FARM_MANAGER'],
    steps: [
      'À la livraison, « Réception » sur la commande : le stock et le prix moyen se mettent à jour.',
      'Pour l’aliment, « Sortie » vers le lot : le prix de revient du lot en tient compte.',
      'Les articles sous le seuil passent en alerte.',
    ],
    link: '/app/inventory',
  },
  {
    id: 'cash', title: 'Encaisser et suivre les créances', minutes: 2, roles: ['FARM_MANAGER'],
    steps: [
      'Chaque facture peut être payée en espèces, Orange Money, Wave ou Moov.',
      '« Payer en ligne » envoie un lien de paiement au client.',
      '« Créances et dettes » montre les retards ; relancez par WhatsApp en un clic.',
      'Photographiez un reçu d’aliment avec le « Lecteur de reçus » : la dépense se remplit seule.',
    ],
    link: '/app/receivables',
  },
  {
    id: 'sell', title: 'Vendre plus vite : vente rapide, marché, Tabaski', minutes: 3, roles: ['FARM_MANAGER', 'OWNER'],
    steps: [
      'Vente rapide : client, produit, quantité, et la facture est prête.',
      'Publiez un lot sur le « Marché » : les acheteurs vous font des offres.',
      'Pour la Tabaski, suivez chaque bélier, ses réservations et les avances.',
    ],
    link: '/app/market',
  },
  {
    id: 'offline', title: 'Travailler sans réseau', minutes: 1, roles: EVERYONE,
    steps: [
      'Sur le téléphone, toutes les saisies de terrain marchent sans réseau.',
      'Le compteur « Modifs hors ligne » montre ce qui attend d’être envoyé.',
      'Ne désinstallez pas l’application tant que ce compteur n’est pas à zéro.',
    ],
  },
  {
    id: 'security', title: 'Protéger son compte', minutes: 1, roles: EVERYONE,
    steps: [
      'Activez la double authentification dans « Profil » : un code est demandé à la connexion.',
      'Ne prêtez jamais votre compte : chaque action est signée à votre nom.',
    ],
    link: '/app/profile',
  },
];
