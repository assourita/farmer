# Cahier des charges — FARM MANAGER

**ERP de gestion d'exploitation d'élevage (SaaS multi-fermes)**

| | |
|---|---|
| Version | 1.0 |
| Date | 17 décembre 2026 |
| Statut | Document de référence (rédigé à partir de l'existant du dépôt `gestionferme`) |
| Marché initial | Mali |
| Langue | Français |
| Devise | Franc CFA (XOF / FCFA) |

---

## Sommaire

1. Contexte et objectifs
2. Périmètre du projet
3. Utilisateurs, rôles et espaces
4. Règles de gestion transverses
5. Exigences fonctionnelles par module
6. Application mobile et mode hors ligne
7. Offre SaaS, licences et administration plateforme
8. Exigences non fonctionnelles
9. Architecture technique
10. Données et référentiels
11. Interfaces utilisateur
12. Tests et recette
13. Déploiement et exploitation
14. Planning et état d'avancement
15. Évolutions prévues et points ouverts
16. Glossaire

---

## 1. Contexte et objectifs

### 1.1 Contexte

Les exploitations d'élevage au Mali (bovins, ovins, caprins, volailles) sont le plus souvent gérées sur papier ou tableur. Les informations sur les animaux, la santé, les stocks d'aliments, le personnel, les ventes et la trésorerie sont dispersées, ce qui rend difficile le suivi des coûts, la traçabilité et le contrôle des dépenses.

FARM MANAGER répond à ce besoin avec une solution unique, en français et en FCFA, utilisable au bureau (application web) et sur le terrain (application mobile Android fonctionnant hors connexion).

Le projet démarre avec une **ferme familiale pilote** (Ferme Familiale Assourita), qui dispose d'une licence permanente, puis s'ouvre à d'autres fermes sous forme d'abonnements (modèle SaaS).

### 1.2 Objectifs

1. **Centraliser** toutes les données de l'exploitation : animaux, lots, santé, production d'œufs, stocks, personnel, tâches, achats, ventes, facturation, trésorerie.
2. **Contrôler les dépenses** : aucun engagement financier sans l'approbation du gérant.
3. **Travailler sur le terrain** : saisie mobile hors ligne avec synchronisation fiable.
4. **Tracer** chaque action sensible (journal d'audit) et chaque animal ou lot (certificats de traçabilité).
5. **Piloter** l'exploitation par des tableaux de bord et des rapports (effectifs, stocks, chiffre d'affaires, créances, dettes, trésorerie).
6. **Commercialiser** la solution auprès d'autres fermes avec une isolation stricte des données.

### 1.3 Indicateurs de réussite

- Toutes les opérations quotidiennes de la ferme pilote sont saisies dans l'application (plus de cahier papier).
- Aucune opération saisie hors ligne n'est perdue lors de la synchronisation.
- 100 % des achats et dépenses passent par l'approbation du gérant.
- Le propriétaire consulte la situation de la ferme (KPIs, trésorerie, factures) sans intervenir dans les opérations.

---

## 2. Périmètre du projet

### 2.1 Livrables

| Livrable | Description | Technologie |
|---|---|---|
| API back-end | Cœur métier, règles, sécurité, rapports, PDF | Django 5 + Django REST Framework |
| Application web | Gestion complète au bureau, par espace de rôle | Angular 19 |
| Application mobile | Saisie terrain, hors ligne, notifications | React Native / Expo SDK 58 (Android en priorité) |
| Documentation | Installation, déploiement, règles, décisions | Markdown (`docs/`) |
| Maquettes mobiles | Écrans par rôle | HTML (`docs/maquettes-mobile/`) |

### 2.2 Dans le périmètre

- Gestion multi-fermes avec isolation des données.
- Neuf rôles métier et un rôle d'administrateur plateforme.
- Élevage : espèces, races, animaux individuels, lots, mouvements, pesées, santé, vaccinations, collecte d'œufs, consommation d'aliment.
- Exploitation : installations (zones, bâtiments, enclos), stocks, personnel, présences, paie, tâches.
- Commercial : partenaires, catalogue, achats, ventes, livraisons, factures.
- Finance : paiements, créances, dettes, caisses, banques, Mobile Money.
- Rapports, tableau de bord, export PDF.
- Traçabilité, audit, notifications, support, sauvegarde/restauration.
- Gestion SaaS : formules, abonnements, licences, paiements d'abonnement.

### 2.3 Hors périmètre (version actuelle)

- Comptabilité générale complète (plan comptable SYSCOHADA, bilan, grand livre).
- Paiement en ligne intégré (le Mobile Money est enregistré, pas déclenché depuis l'application).
- Application iOS publiée sur l'App Store (le code Expo le permet, mais ce n'est pas une priorité).
- Modules Reproduction, Alimentation (rations) et Production laitière/viande détaillés (voir § 15).
- Langues autres que le français.

---

## 3. Utilisateurs, rôles et espaces

### 3.1 Principes

- Un utilisateur peut appartenir à **plusieurs fermes** ; il choisit la ferme active (en-tête `X-Farm-Id`).
- Dans une ferme, un utilisateur peut cumuler **plusieurs rôles** ; ses droits sont l'union des permissions de ses rôles.
- Les droits sont **vérifiés côté serveur**, pas seulement masqués dans l'interface.
- Chaque rôle dispose d'un **espace dédié** (menu et écran d'accueil propres). Les pages hors périmètre redirigent vers l'espace du rôle.

### 3.2 Rôles

| Code | Rôle | Mission | Espace — flux du jour |
|---|---|---|---|
| `OWNER` | Propriétaire | Orienter, superviser, contrôler. Nomme et révoque le gérant. | KPIs, résultats, trésorerie, factures PDF, rapports (lecture) |
| `ADMIN` | Administrateur de ferme | Configuration, comptes, référentiels. Aucun accès finance. | Comptes, rôles, fiches RH, réglages |
| `FARM_MANAGER` | Gérant | Dirige les opérations, **seul à approuver** les engagements financiers | Alertes, approbations, commandes, autorisation des paiements |
| `LIVESTOCK_MANAGER` | Responsable d'élevage | Suivi des animaux et lots, encadre les ouvriers | Tâches de l'équipe, pesées, lots, événements, demandes |
| `VET` | Vétérinaire | Actes de santé, validation des signalements | Actes, validations, rappels, besoins médicaux |
| `STOREKEEPER` | Magasinier | Stocks et réceptions | Articles, mouvements, réceptions, réapprovisionnement |
| `ACCOUNTANT` | Comptable | Enregistre les paiements autorisés, suit les soldes | Encaissements, décaissements autorisés, trésorerie |
| `SALES` | Commercial | Clients et cycle de vente | Clients, devis, commandes, livraisons, factures |
| `EMPLOYEE` | Employé / ouvrier | Exécution sur le terrain | Ses tâches, observations, collecte d'œufs, besoins en matériel |
| *(hors ferme)* | Administrateur plateforme | Gère l'offre SaaS | Formules, licences, abonnements, paiements, support |

### 3.3 Catalogue de permissions

Les permissions sont regroupées par domaine (pilotage, élevage, stocks, personnel, commercial, finance, analyse, administration). Exemples : `animals.create`, `health.validate`, `inventory.receive`, `purchases.approve`, `payments.record`, `finance.approve`, `treasury.manage`, `reports.view`, `users.manage`, `audit.view`.

La matrice par défaut (rôle → permissions) est définie dans `backend/apps/permissions/catalog.py`. Points clés :

- `purchases.approve` et `finance.approve` : **gérant uniquement**.
- Le propriétaire a `users.manage` (pour nommer le gérant) mais pas l'approbation financière.
- L'administrateur de ferme n'a aucune permission financière.
- L'employé a `health.report` (signaler) et `tasks.self` (ses propres tâches).

---

## 4. Règles de gestion transverses

| N° | Règle |
|---|---|
| RG-01 | **Isolation par ferme** : toute donnée métier porte un identifiant de ferme ; l'API vérifie l'appartenance de l'utilisateur à chaque requête. Un utilisateur de la ferme A ne voit jamais les données de la ferme B. |
| RG-02 | **Approbation financière** : seul le rôle `FARM_MANAGER` approuve achats, dépenses et engagements. |
| RG-03 | **Propriétaire ≠ gérant** : rôles distincts, cumul autorisé sur un même compte. |
| RG-04 | **Paiements** : le gérant autorise une facture fournisseur ou un engagement ; le comptable enregistre ensuite le paiement. Les avances, remboursements et décaissements hors facture relèvent du gérant. |
| RG-05 | **Pas d'approbation financière hors ligne** sur le mobile. |
| RG-06 | **Observations terrain** : une observation simple est validée immédiatement (même hors ligne) ; un acte sensible (maladie, traitement, vaccination, intervention, consultation) reste « en attente » jusqu'à validation par le vétérinaire ou le gérant. |
| RG-07 | **Pas de suppression définitive** des animaux : archivage uniquement. |
| RG-08 | **Documents distincts** : demande d'achat, commande, réception, facture, devis, bon de livraison restent des documents séparés et liés entre eux (jamais fusionnés). |
| RG-09 | **Audit** : toute action sensible est journalisée (utilisateur, date, ancienne et nouvelle valeur, motif). |
| RG-10 | **Admin plateforme** : il n'accède pas automatiquement aux données métier des fermes. |
| RG-11 | **Licence permanente** : une ferme sous licence `LIFETIME` n'est jamais suspendue par les règles d'abonnement. |
| RG-12 | **Tarifs en base** : les prix des formules SaaS sont modifiables par l'admin plateforme, jamais codés en dur. |
| RG-13 | **Montants** en FCFA sans décimales ; libellés et dates au format français. |
| RG-14 | **Gestion d'équipe** : un responsable peut assigner des tâches à ses subordonnés (`team.manage`) ; le gérant assigne à l'échelle de la ferme (`tasks.manage`). |

---

## 5. Exigences fonctionnelles par module

Chaque module est décrit par ses fonctions, ses règles propres et les rôles concernés. Les points d'entrée de l'API sont détaillés dans le `README.md` et la documentation interactive `/api/docs/`.

### 5.1 Authentification et comptes

- Inscription, connexion par identifiant et mot de passe, jetons JWT (accès + rafraîchissement).
- Consultation du profil courant et des fermes de l'utilisateur, avec ses rôles et permissions.
- Choix de la ferme active ; changement de ferme.
- Gestion des membres par le propriétaire ou l'administrateur : inviter, attribuer des rôles, activer/désactiver.
- Mode « changement de rôle » sur mobile pour un utilisateur multi-rôles.

### 5.2 Fermes et paramétrage

- Création d'une ferme : le créateur devient gérant.
- Paramètres de la ferme (`farm.settings`) : nom, coordonnées, préférences.
- Référentiels : espèces (bovins, ovins, caprins, volailles), races système et races propres à la ferme.

### 5.3 Installations

- Zones, bâtiments et enclos, hiérarchisés.
- Affectation des animaux et des lots à un enclos.

### 5.4 Animaux individuels

- Fiche animal : identifiant interne, numéro de boucle, nom, espèce, race, sexe, date de naissance ou âge estimé, origine, date et prix d'acquisition, poids initial et actuel, photo, enclos, observations.
- Statuts : actif, malade, en quarantaine, vendu, mort, transféré, archivé, autre.
- Historique des pesées et courbe de poids.
- Historique santé et mouvements depuis la fiche.
- Archivage (pas de suppression).

### 5.5 Lots

- Création d'un lot (code, nom, espèce, date de constitution, effectif initial, origine, enclos).
- Événements d'effectif : entrée, sortie, naissance, décès, vente, ajustement, avec date et motif. L'effectif courant est recalculé automatiquement.
- Statuts : actif, clos, vendu, archivé. Clôture du lot.

### 5.6 Mouvements d'animaux

- Enregistrement des déplacements, transferts, entrées et sorties d'animaux, avec historique.

### 5.7 Santé et vaccination

- Types d'acte : observation, maladie, consultation, traitement, vaccination, intervention.
- Données : diagnostic, symptômes, médicament, posologie, durée, coût en FCFA, prochaine action prévue.
- Circuit de validation (RG-06) : en attente → validé ou rejeté, avec note de validation.
- Protocoles de vaccination : intervalle, premier rappel, cible (animaux, lots ou les deux).
- Rappels : actes en retard et à venir, notifications.
- Préparation de messages de rappel par **WhatsApp ou SMS** vers un numéro (journal des envois).

### 5.8 Production d'œufs et alimentation

- Collecte d'œufs par lot et par jour, en œufs ou en plateaux, avec œufs cassés et calibres.
- Consommation d'aliment par lot : quantité, coût unitaire, coût total (sortie de stock associée).
- Indicateurs : production journalière, taux de casse, coût d'alimentation.

### 5.9 Stocks

- Articles par catégorie : aliments, médicaments, vaccins, matériel vétérinaire, équipements, matériel d'élevage, produits de nettoyage, produits agricoles, autres.
- Données : code, unité, quantité en stock, seuil d'alerte, prix d'achat indicatif, emplacement, fournisseur habituel.
- Mouvements : entrée, sortie, inventaire, ajustement, transfert, retour. Chaque mouvement enregistre la quantité après opération et le coût unitaire.
- Valorisation au **prix moyen pondéré (PMP)** et calcul des coûts.
- Alertes de stock bas et suggestion de réapprovisionnement.

### 5.10 Personnel

- Fiche employé : identité, téléphone, adresse, poste, date d'embauche, statut (actif, en congé, suspendu, départ), rémunération, rôles, supérieur hiérarchique, documents, observations.
- Présences : présent, absent, demi-journée, congé/permission.
- Paie : avances et salaires, déduction automatique des avances, montant net, période, statut (payé, annulé).

### 5.11 Tâches

- Création, assignation (à soi, à l'équipe, à la ferme selon permissions), lien avec un animal ou un lot.
- Statuts avec historique des changements ; tâches en retard signalées.
- Filtres par statut, personne, animal.
- Côté employé : liste du jour, détail, mise à jour du statut.

### 5.12 Partenaires et catalogue

- Fiche partenaire unique pouvant être client, fournisseur ou les deux.
- Soldes dérivés : créances (ce que le client doit) et dettes (ce que la ferme doit).
- Catalogue des produits vendables : œufs, animaux, lots, autres produits.

### 5.13 Achats

Flux : **demande d'achat → soumission → approbation ou rejet (gérant) → commande → réception → facture fournisseur → autorisation → paiement**.

- Tout rôle autorisé (`purchases.request`) peut créer une demande (ex. un ouvrier qui signale un besoin en matériel).
- Seul le gérant approuve ou rejette.
- Réceptions partielles possibles ; la validation d'une réception met à jour le stock.
- La facture fournisseur est un document distinct lié à la commande.

### 5.14 Ventes et livraisons

Flux : **devis → commande client → livraison → facture client → encaissement**.

- Vente d'œufs, d'animaux individuels ou de lots entiers.
- Livraisons partielles ; la confirmation d'une livraison met à jour le stock et le statut des animaux (vendus).
- La facture client est un document distinct lié à la commande.

### 5.15 Facturation

- Factures client et fournisseur, numérotées.
- Statuts de paiement : non payée, partiellement payée, payée.
- **Export PDF** de la facture en FCFA.

### 5.16 Paiements

- Paiement partiel ou total d'une facture.
- Un paiement peut être affecté à plusieurs factures.
- Modes : espèces, Mobile Money, virement, chèque, autre.
- Respect de RG-02 et RG-04 (autorisation par le gérant, enregistrement par le comptable).

### 5.17 Trésorerie

- Comptes : caisse physique, banque, Mobile Money, autre ; solde en FCFA.
- Journal des transactions (entrée, sortie, transfert) avec solde après opération.
- Entrées et sorties manuelles, transferts entre comptes.

### 5.18 Rapports et tableau de bord

- Tableau de bord : effectifs, alertes santé et stock, tâches, chiffre d'affaires, créances, dettes, trésorerie.
- Rapports : élevage (effectifs par espèce et statut), stocks (stocks bas, valeur estimée), commercial (CA, créances, dettes), finance (encaissements et décaissements).
- Rapport du gérant au propriétaire (`reports.owner_submit`).
- Graphiques (Chart.js côté web).

### 5.19 Traçabilité

- Certificats de traçabilité numérotés pour un animal ou un lot, avec un instantané figé des données (origine, santé, mouvements) à la date d'émission.

### 5.20 Audit

- Journal des actions sensibles consultable par les rôles disposant de `audit.view`.

### 5.21 Notifications et support

- Notifications dans l'application (santé, tâches, achats, système, support, sauvegarde), avec statut lu/non lu et anti-doublon.
- Notifications push sur mobile (enregistrement des appareils).
- Tickets de support (technique, usage, facturation SaaS, autre) avec réponse de l'équipe plateforme.

### 5.22 Sauvegarde et restauration

- Sauvegarde des données d'une ferme (animaux, partenaires, stocks…) avec étiquette et compteurs.
- Restauration avec rapport de restauration.

---

## 6. Application mobile et mode hors ligne

### 6.1 Objectif

Permettre aux équipes de terrain (ouvriers, responsable d'élevage, vétérinaire, magasinier) de saisir les données là où elles se produisent, même sans réseau.

### 6.2 Fonctions mobiles

- Connexion, choix de ferme, changement de rôle.
- Écran d'accueil propre à chaque rôle (voir maquettes `docs/maquettes-mobile/`).
- Animaux, lots, pesées, santé (signalements), collecte d'œufs, consommation d'aliment, tâches, besoins en matériel, stocks (réception, sortie), rapports en lecture.
- Partage de PDF (factures).
- Notifications push.

### 6.3 Synchronisation

- Base locale SQLite et file d'opérations (outbox).
- Cycle de vie d'une opération : `PENDING → SYNCING → SYNCED | FAILED | CONFLICT`.
- Chaque opération porte un identifiant client unique pour éviter les doublons (idempotence).
- Échanges : `/api/sync/push/` (envoi) et `/api/sync/pull/` (mise à jour des caches locaux).
- Synchronisation automatique au retour du réseau.
- Indicateur « Synchronisé » affiché uniquement quand aucune opération n'est en attente.
- **Aucune approbation financière hors ligne** (RG-05).

### 6.4 Convention d'en-tête mobile

Sur tous les écrans connectés : `[ Menu ] [ FARM MANAGER + rôle/ferme ] [ Notifications ] [ Profil ]`.

---

## 7. Offre SaaS, licences et administration plateforme

- **Formules** (`SubscriptionPlan`) : code, nom, périodicité (mensuelle, annuelle, personnalisée), prix en FCFA, délai de grâce, nombre maximal d'utilisateurs et d'animaux, fonctionnalités incluses.
- **Abonnements** : essai, actif, en retard, période de grâce, suspendu, annulé, expiré ; renouvellement automatique.
- **Licences** : permanente (`LIFETIME`, sans date de fin), essai, liée à un abonnement, personnalisée.
- **Paiements d'abonnement** : montant, mode, statut (en attente, confirmé, échoué, remboursé), référence.
- La ferme familiale pilote bénéficie d'une licence `LIFETIME` : elle n'est jamais suspendue (RG-11) et on ne peut pas lui créer d'abonnement commercial.
- L'admin plateforme gère formules, licences, abonnements et paiements, et répond aux tickets de support, sans accès aux données métier des fermes (RG-10).

---

## 8. Exigences non fonctionnelles

### 8.1 Sécurité

- Authentification JWT ; mots de passe hachés (Django).
- Contrôle des permissions côté serveur sur chaque point d'entrée.
- Isolation des données par ferme (RG-01), testée automatiquement.
- Communications chiffrées en production (HTTPS, connexion SSL à la base).
- Secrets (clé Django, accès base) en variables d'environnement, jamais dans le code.
- CORS et CSRF limités aux domaines du front officiel.
- Jetons stockés de façon sécurisée sur mobile (`expo-secure-store`).

### 8.2 Performance et disponibilité

- Temps de réponse cible de l'API : moins de 1 seconde pour les listes et fiches courantes.
- Listes paginées côté API ; pagination à généraliser côté web (voir § 15).
- Point de contrôle de vie (`/healthz/`) et de disponibilité de la base (`/readyz/`).

### 8.3 Contexte d'usage (Mali)

- Connexion réseau intermittente : le mobile doit rester utilisable hors ligne.
- Téléphones Android d'entrée de gamme : interface légère, grands boutons, peu de saisie.
- Interface en français simple ; usage du Mobile Money et des plateaux d'œufs comme unités familières.
- Rappels possibles par WhatsApp et SMS, canaux les plus utilisés localement.

### 8.4 Fiabilité et intégrité

- Aucune perte d'opération lors de la synchronisation.
- Stocks, effectifs de lots et soldes de trésorerie recalculés de façon cohérente à chaque mouvement.
- Pas de suppression des données métier critiques (archivage).
- Sauvegardes régulières de la base en production.

### 8.5 Maintenabilité

- Monolithe modulaire : un module métier = une application Django sous `backend/apps/`.
- Documentation de l'API générée automatiquement (OpenAPI / Swagger).
- Décisions d'architecture tracées (`docs/decisions/`).
- Tests automatisés sur les parcours critiques.

### 8.6 Ergonomie

- Chaque page web suit la même structure : en-tête, 1 à 2 actions principales, filtres, liste, détail, états (chargement, vide, erreur, droits insuffisants).
- Navigation regroupée par intention : Pilotage, Élevage, Exploitation, Commercial, Finance, Système.
- Recherche globale, cloche de notifications, menu latéral repliable.

---

## 9. Architecture technique

### 9.1 Vue d'ensemble

```text
┌──────────────┐   ┌──────────────────┐
│ Web Angular  │   │ Mobile Expo (RN) │──── SQLite local + outbox
└──────┬───────┘   └────────┬─────────┘
       │  HTTPS / JSON + JWT + X-Farm-Id
       └──────────┬─────────┘
          ┌───────▼────────┐
          │ API Django/DRF │── PDF (ReportLab), OpenAPI
          └───────┬────────┘
          ┌───────▼────────┐
          │  PostgreSQL 16 │
          └────────────────┘
```

### 9.2 Pile technique

| Couche | Choix |
|---|---|
| Back-end | Python 3.12+, Django 5.1–5.2, Django REST Framework, SimpleJWT, django-filter, drf-spectacular, django-cors-headers |
| Base de données | PostgreSQL 16 (SQLite uniquement pour les essais locaux) |
| Documents | ReportLab (PDF), Pillow (photos) |
| Serveur | Gunicorn + WhiteNoise |
| Web | Angular 19, Chart.js, SCSS |
| Mobile | Expo SDK 58, React Native 0.88, React Navigation, expo-sqlite, expo-secure-store, expo-notifications, NetInfo |
| Conteneurs | Docker, docker-compose (Postgres) |
| Hébergement | Render (API, site statique, Postgres) |

### 9.3 Organisation du code

```text
gestionferme/
  backend/   API Django (apps : accounts, farms, permissions, subscriptions, species,
             livestock, batches, eggs, movements, health, facilities, inventory,
             employees, tasks, partners, catalog, purchasing, sales, deliveries,
             invoicing, payments, treasury, synchronization, reports, audit,
             traceability, support, common)
  web/       Application Angular
  mobile/    Application Expo / React Native
  docs/      Documentation, décisions, maquettes
```

### 9.4 Multi-fermes

Base partagée, chaque enregistrement métier rattaché à une ferme, vérification d'appartenance à chaque requête via l'en-tête `X-Farm-Id`. Une isolation plus forte (schéma par ferme) reste possible plus tard sans réécrire le métier.

---

## 10. Données et référentiels

### 10.1 Principales entités

| Domaine | Entités |
|---|---|
| Comptes | Utilisateur, Ferme, Membre de ferme, Rôle, Permission |
| SaaS | Formule, Abonnement, Licence, Paiement d'abonnement |
| Élevage | Espèce, Race, Animal, Pesée, Lot, Événement de lot, Mouvement |
| Santé | Acte de santé, Protocole de vaccination, Journal de rappels WhatsApp/SMS |
| Production | Collecte d'œufs, Consommation d'aliment |
| Installations | Zone, Bâtiment, Enclos |
| Stocks | Article, Mouvement de stock |
| Personnel | Employé, Présence, Versement de paie, Tâche |
| Commercial | Partenaire, Produit, Demande d'achat, Commande fournisseur, Réception, Devis, Commande client, Livraison, Facture |
| Finance | Paiement, Affectation de paiement, Compte de trésorerie, Transaction |
| Transverse | Journal d'audit, Certificat de traçabilité, Opération de synchronisation, Notification, Appareil push, Ticket de support, Sauvegarde |

### 10.2 Conventions

- Identifiants UUID ; dates de création et de modification sur chaque entité.
- Montants en FCFA entiers ; quantités de stock avec 3 décimales ; poids en kg avec 2 décimales.
- Données de démonstration chargeables par commandes de « seed » (rôles, comptes de démo, plateforme).

---

## 11. Interfaces utilisateur

### 11.1 Web

- Un espace par rôle (`/app/spaces/<rôle>`), menu latéral piloté par le rôle principal.
- Formulaires et boutons masqués si la permission manque.

### 11.2 Mobile

Maquettes de référence (`docs/maquettes-mobile/`) :

| Préfixe | Rôle | Écrans |
|---|---|---|
| SH | Commun | Connexion, notifications, profil, changement de rôle, support |
| OWN | Propriétaire | Accueil, sites, résultats, rapports |
| ADM | Administrateur | Accueil, équipe, réglages |
| GER | Gérant | Accueil, approbations |
| ELV | Resp. élevage | Accueil, lots, pesée |
| VET | Vétérinaire | Accueil, santé |
| MAG | Magasinier | Accueil, stocks, réception, sortie |
| CPT | Comptable | Accueil, encaisser, trésorerie |
| COM | Commercial | Accueil, clients, ventes, factures |
| EMP | Employé | Accueil, planning, détail tâche, signalement, collecte d'œufs, animaux, besoin matériel, plus |

### 11.3 Critères d'une page « terminée »

- Le parcours métier principal fonctionne avec des données réelles.
- Les rôles sont respectés (surtout l'approbation du gérant).
- Montants en FCFA, libellés en français.
- Documents liés distincts.
- Un test automatisé couvre le parcours nominal côté API.
- États vide et erreur réseau gérés.

---

## 12. Tests et recette

### 12.1 Tests automatisés (back-end, pytest)

Domaines couverts : isolation multi-fermes, rôles et approbation du gérant, SaaS et licence LIFETIME, élevage, stocks, tâches, achats, paiements, trésorerie, synchronisation, rapports et PDF.

### 12.2 Scénarios de recette plateforme

| ID | Domaine | Objectif |
|---|---|---|
| S01 | Auth / ferme | Accès avec ferme active, isolation |
| S02 | Droits | Permissions distinctes par rôle |
| S03 | Élevage | Créer et lister animaux et lots |
| S04 | Santé | Observation directe ; acte sensible à valider |
| S05 | Œufs | Collecte du jour sur un lot |
| S06 | Stocks | Réception, sortie, seuil bas |
| S07 | Achats | Demande → soumission → approbation gérant |
| S08 | Ventes | Client → devis → commande |
| S09 | Trésorerie | Comptes lisibles par gérant et comptable |
| S10 | Personnel | Fiches, multi-rôles, présences |
| S11 | Tâches | Tâches ouvertes assignées |
| S12 | Rapports | Tableau de bord par période |
| S13 | Équipe | Liste des rôles de la ferme |
| S14 | Sync | Envoi et réception de base |

### 12.3 Vérifications avant mise en production

1. Documentation API accessible (ou désactivée selon la politique retenue).
2. Connexion JWT et ferme active.
3. Isolation : la ferme A ne voit pas la ferme B.
4. Achats : seul le gérant approuve.
5. Paiement fournisseur refusé (403) pour un employé.
6. PDF de facture généré.
7. Synchronisation mobile sans perte d'opération.
8. Build web et vérification TypeScript mobile sans erreur.

---

## 13. Déploiement et exploitation

- **Production** : Render (Blueprint `render.yaml`) avec trois services : API Django, site Angular statique, base PostgreSQL. Migrations exécutées au démarrage.
- **Variables obligatoires** : clé secrète Django, mode debug désactivé, hôtes autorisés, origines CORS/CSRF, accès à la base.
- **Alternative** : Docker (image API + Postgres via docker-compose), front servi par nginx, IIS ou Caddy.
- **Mobile** : build Android via EAS (Expo Application Services), mises à jour à distance possibles.
- **Supervision** : `/healthz/` (service vivant) et `/readyz/` (base joignable).
- **Exploitation** : sauvegarde régulière de la base, rotation des secrets, désactivation des comptes de démo en production réelle.

---

## 14. Planning et état d'avancement

| Phase | Contenu | État au 17/12/2026 |
|---|---|---|
| 0 — Socle | Dépôt, Django, Postgres, OpenAPI, authentification | Fait |
| 1 — Fondation | Utilisateurs, fermes, rôles, permissions, audit, isolation | Fait (base) |
| 2 — SaaS | Formules, abonnements, licence LIFETIME | Fait |
| 3 — Élevage | Espèces, animaux, lots, mouvements, santé | Fait |
| 4 — Exploitation | Installations, stocks + PMP, personnel, tâches | Fait |
| 5 — Commercial | Ventes œufs / animaux / lots, encaissement | Fait |
| 6 — Finance | Paiements, dettes, créances, trésorerie | Fait |
| 7 — Web Angular | Interface branchée sur l'API | Fait (MVP) |
| 8 — Mobile | Terrain avicole, synchronisation | Fait |
| 9 — Stabilisation | Rapports, PDF, tests | Fait (base) |
| 10 — Tests et déploiement | Tests sync, Expo 58, déploiement Render | Fait (base) |
| 11 — Compléments | Points du § 15 | À planifier |

---

## 15. Évolutions prévues et points ouverts

### 15.1 Anomalies et manques connus

- Pas de pagination globale sur les listes web.
- Changement de ferme sur le web par rechargement de page.
- Mobile : rafraîchissement automatique du jeton non implémenté ; pas de mise à jour immédiate du cache des tâches après création.
- Installations et catalogue présents côté API mais pas encore branchés dans l'interface web.

### 15.2 Évolutions fonctionnelles

| Priorité | Évolution |
|---|---|
| Haute | Pagination et filtres par période sur toutes les listes |
| Haute | Paiement fournisseur et encaissement client directement depuis la vente ou l'achat |
| Haute | Export CSV / Excel des rapports |
| Moyenne | Module **Reproduction** (saillies, gestations, mises bas) |
| Moyenne | Module **Alimentation** (rations, plans d'alimentation, indice de consommation) |
| Moyenne | Calendrier vaccinal, coût sanitaire cumulé par animal et par lot |
| Moyenne | Composition des lots en animaux individuels, transferts entre lots |
| Moyenne | Transferts de stock entre lieux, valorisation FIFO en option |
| Moyenne | Rapprochement des comptes Mobile Money |
| Basse | Généalogie (pedigree) et photos multiples |
| Basse | Tableaux de bord personnalisables |
| Basse | Paiement en ligne des abonnements SaaS |
| Basse | Langues locales (bambara) et version iOS |

### 15.3 Décisions à confirmer avec le porteur du projet

1. Grille tarifaire des formules SaaS (prix, limites d'utilisateurs et d'animaux).
2. Politique d'accès à la documentation API en production.
3. Fréquence et durée de conservation des sauvegardes.
4. Priorité entre Reproduction, Alimentation et les améliorations commerciales.
5. Publication de l'application Android sur le Play Store (compte, nom, visuels).

---

## 16. Glossaire

| Terme | Définition |
|---|---|
| CDC | Cahier des charges |
| ERP | Progiciel de gestion intégré |
| SaaS | Logiciel proposé en ligne par abonnement |
| Lot | Groupe d'animaux suivis ensemble (ex. bande de poules) |
| PMP | Prix moyen pondéré, méthode de valorisation des stocks |
| Outbox | File locale des opérations saisies hors ligne en attente d'envoi |
| JWT | Jeton d'authentification sécurisé |
| FCFA / XOF | Franc CFA d'Afrique de l'Ouest |
| LIFETIME | Licence permanente, sans date d'expiration |
| Mobile Money | Paiement par téléphone mobile (Orange Money, Moov Money…) |
