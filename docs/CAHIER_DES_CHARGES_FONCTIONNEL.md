# Cahier des charges fonctionnel FARM MANAGER

30 décembre 2026

## Positionnement et périmètre

**FARM MANAGER, gestion intelligente des fermes maliennes** : un outil simple pour diriger une ferme avec trois utilisateurs seulement, le propriétaire, le gérant et le coursier.

- Les autres employés n’ont pas de compte. Ils envoient leur rapport chaque jour dans le groupe WhatsApp de la ferme et le gérant le reporte.
- Le site web et l’application mobile s’ouvrent directement sur la connexion, sans page d’accueil publique.
- Le coursier est un employé salarié, rattaché à une seule ferme. Il n’y a ni prestataire externe ni place de marché de livreurs.
- Un seul administrateur gère toute la plateforme. Il n’y a pas d’administrateur par ferme.

## Utilisateurs et droits

Le gérant prépare, le propriétaire décide : aucun achat, aucune dépense et aucun salaire ne part sans l’accord du propriétaire.

| Action | Propriétaire | Gérant | Coursier |
| --- | --- | --- | --- |
| Troupeau, œufs, lait, santé, stocks | Consulte | Saisit | Aucun accès |
| Journal de la ferme | Consulte | Saisit, valide, corrige | Aucun accès |
| Demandes d’achat | Approuve ou refuse | Prépare | Aucun accès |
| Dépenses, avances, salaires | Approuve ou refuse | Prépare | Aucun accès |
| Factures fournisseurs | Autorise le paiement | Paie après l’accord | Aucun accès |
| Ventes et encaissements | Consulte | Saisit | Déclare l’argent reçu |
| Livraisons | Consulte | Assigne, vérifie, clôture | Enlève, livre, signale |
| Comptes du gérant et du coursier | Crée, désactive | Aucun accès | Aucun accès |
| Paramètres de la ferme | Modifie | Aucun accès | Aucun accès |
| Abonnement de la ferme | Gère | Aucun accès | Aucun accès |

Chaque règle est contrôlée par le serveur, pas seulement masquée à l’écran. Une personne peut être à la fois propriétaire et gérant. Les anciens comptes gardent leur historique mais ne peuvent plus se connecter.

## Circuits de travail

### Rapport WhatsApp et journal de la ferme

1. L’employé écrit son rapport dans le groupe, par exemple « Œufs collectés : 145, œufs cassés : 4 ».
2. Le gérant colle le message dans le journal, ou écrit ce que l’employé lui dit. Il choisit l’employé et peut joindre une photo.
3. L’application reconnaît les chiffres : œufs, lait, malades, morts, naissances, aliment.
4. Le gérant valide ou corrige. Le premier texte reste dans l’historique.
5. Un appui ouvre la saisie déjà remplie. La ligne est ensuite cochée « Reporté ».

Chaque rapport garde la date et l’heure, l’activité, le contenu, l’employé, le gérant qui l’a saisi, la photo et son statut : à vérifier, validé ou corrigé.

### Dépense, avance ou salaire

1. Le gérant saisit le montant, le motif et le compte.
2. La demande part au propriétaire. L’argent ne bouge pas encore.
3. Le propriétaire approuve ou refuse, avec une note s’il le souhaite.
4. À l’accord, la sortie est enregistrée en trésorerie. Au refus, rien ne sort.

### Livraison par le coursier

1. Le gérant confie une livraison : client, produits, quantités, adresse et consignes.
2. Le coursier compte et enlève les produits. Le stock de la ferme baisse à ce moment.
3. Il livre, puis indique ce qui est remis, cassé ou perdu, l’argent reçu et une photo si besoin.
4. Il peut signaler un incident à tout moment.
5. Le gérant vérifie les quantités et l’argent, puis clôture.
6. Les retours reviennent en stock ; la vente, la facture et l’encaissement sont enregistrés.

Le coursier peut faire toutes ses étapes sans réseau. Elles partent dans l’ordre dès que le réseau revient.

## Modules

| Module | Ce qu’il permet |
| --- | --- |
| Cheptel | Fiches des animaux, lots, naissances, morts, pesées, mouvements, bâtiments et sites |
| Santé | Actes, vaccins, rappels, animaux malades |
| Œufs | Collecte en plateaux et en œufs, casse, calibre, taux de ponte |
| Lait | Traites du matin et du soir, part gardée à la ferme, pertes, lait à vendre |
| Achats | Demande, accord, commande, réception, facture fournisseur |
| Stocks | Entrées, sorties, inventaire, alerte de stock bas |
| Commercial | Clients, devis, commandes, livraisons, factures, créances |
| Finances | Caisse, Orange Money, Moov Money, banque, dépenses, paie |
| Personnel | Fiches des employés, présences, tâches |
| Rapports | Tableau de bord, résultats, bilans du gérant, impression et export |

## Abonnement et administration de la plateforme

Le propriétaire gère l’abonnement de sa ferme ; l’administrateur unique confirme les paiements et suit toutes les fermes.

**Propriétaire**

- Voir la formule, l’échéance et les paiements passés.
- Renouveler ou changer de formule, puis déclarer le paiement avec sa référence.
- L’abonnement est prolongé dès que l’administrateur confirme. Les jours restants ne sont pas perdus.

**Administrateur de la plateforme**

- Ouvrir une ferme et créer le compte de son propriétaire.
- Suspendre ou réactiver une ferme, modifier ses paramètres, renouveler un mot de passe.
- Confirmer ou rejeter les paiements, accorder un accès permanent.
- Régler les formules et les prix, répondre aux demandes d’aide.

Une ferme suspendue reste consultable, mais plus rien ne peut y être saisi jusqu’au renouvellement.

## Interfaces et réalités maliennes

**Connexion.** L’écran affiche « FARM MANAGER », « Bienvenue », l’adresse e-mail, le mot de passe, « Se connecter » et « Accès réservé aux utilisateurs autorisés ». Chacun arrive ensuite dans son espace.

**Mobile.** Le menu du bas dépend du rôle :

- Propriétaire : accueil, approuver, journal, livraisons, plus.
- Gérant : accueil, journal, livraisons, élevage, plus.
- Coursier : missions, historique, plus.

**Usages du pays**

- Montants en FCFA, dates au format JJ/MM/AAAA.
- Unités : sac, kg, tonne, litre, plateau, carton, tête.
- Paiements : espèces, Orange Money, Moov Money, banque.
- Saisie sans réseau pour les œufs, le lait, le journal et les livraisons, avec envoi automatique ensuite.
- Plusieurs bâtiments et plusieurs sites par propriétaire.
- Grands boutons, textes courts, chiffres importants en premier.

**Sécurité.** Chaque ferme ne voit que ses données. Les actions sensibles sont gardées dans l’historique. Un compte neuf reçoit un mot de passe provisoire, à changer à la première connexion.

## Essai en local et suites

La nouvelle version est d’abord essayée sur le PC du propriétaire du projet. La version en ligne n’est remplacée qu’après son accord.

- [ ] Se connecter avec chacun des trois rôles et avec l’administrateur
- [ ] Coller un message WhatsApp, le valider et reporter les œufs
- [ ] Saisir une dépense en gérant, puis l’approuver en propriétaire
- [ ] Confier une livraison, la faire en coursier, puis la clôturer
- [ ] Déclarer un paiement d’abonnement, puis le confirmer en administrateur
- [ ] Décider du remplacement de la version en ligne

À décider ou à prévoir ensuite :

- Le gérant décide du prix du litre de lait et le change quand il veut. Aucun prix n’est imposé au départ.
- L’abonnement coûte 15 000 FCFA par mois ou 150 000 FCFA par an (deux mois offerts). L’administrateur peut changer ces prix.
- La lecture automatique du groupe avec WhatsApp Business est laissée pour plus tard.
