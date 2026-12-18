# Cahier des charges technique — FARM MANAGER

> Document de référence technique, rédigé à partir du code de la branche
> `premium-suite` (décembre 2026). Il **complète** le cahier des charges
> fonctionnel ([CAHIER_DES_CHARGES.md](CAHIER_DES_CHARGES.md)) : celui-ci décrit
> le besoin, le présent document décrit ce qui est construit, comment, et ce
> qui reste à faire.

## Sommaire

1. [Vision et périmètre](#1-vision-et-périmètre)
2. [Architecture d'ensemble](#2-architecture-densemble)
3. [Backend (API Django)](#3-backend-api-django)
4. [Application web (Angular)](#4-application-web-angular)
5. [Application mobile (Expo / React Native)](#5-application-mobile-expo--react-native)
6. [Rôles, permissions et fonctionnalités](#6-rôles-permissions-et-fonctionnalités)
7. [Comptes de démonstration](#7-comptes-de-démonstration)
8. [Processus métier principaux](#8-processus-métier-principaux)
9. [Intégrations externes](#9-intégrations-externes)
10. [Sécurité](#10-sécurité)
11. [Modèle de données (résumé)](#11-modèle-de-données-résumé)
12. [Exigences non fonctionnelles](#12-exigences-non-fonctionnelles)
13. [Intégration continue et déploiement](#13-intégration-continue-et-déploiement)
14. [Ajouts « premium » de cette branche](#14-ajouts--premium--de-cette-branche)
15. [Feuille de route et prérequis externes](#15-feuille-de-route-et-prérequis-externes)

---

## 1. Vision et périmètre

FARM MANAGER est un ERP d'exploitation d'élevage **multi-fermes, proposé en
SaaS**. Il est pensé d'abord pour le Mali : interface en français, montants en
FCFA (XOF), fuseau `Africa/Bamako`, numéros à 8 chiffres complétés par +223,
réseau mobile instable et usage majoritaire du téléphone sur le terrain.

| Élément | Contenu |
|---|---|
| Espèces | Bovins, ovins, caprins, volailles (pondeuses et chair) |
| Canaux | Application web (bureau), application Android (terrain, hors ligne), API REST |
| Clients | Fermes familiales et exploitations moyennes ; un propriétaire peut suivre plusieurs fermes |
| Principe directeur | Chaque saisie est faite par la bonne personne, au bon moment ; chaque dépense passe par le gérant ; le propriétaire voit la situation sans téléphoner |

**Dans le périmètre** : élevage (animaux, lots, pesées, mouvements), santé et
vaccination, œufs et aliment, stocks, personnel et paie, tâches, partenaires,
achats, ventes, livraisons, facturation, paiements, trésorerie, rapports,
traçabilité, audit, support, abonnements SaaS, hors ligne mobile.

**Hors périmètre actuel** : comptabilité générale complète (seul un export CSV
est fourni), application iOS publiée, multi-devise réelle (la devise est
paramétrable mais les montants sont stockés en XOF).

---

## 2. Architecture d'ensemble

```text
                ┌──────────────────────┐        ┌───────────────────────┐
 Navigateur ───►│ farmer-web (Angular) │──────► │                       │
                └──────────────────────┘  HTTPS │  farmer-api (Django)  │──► PostgreSQL (farmer-db)
                ┌──────────────────────┐  JWT   │  DRF + WhiteNoise     │
 Téléphone  ───►│ mobile (Expo, SQLite)│──────► │  /api/...             │──► SMS / WhatsApp (optionnel)
                └──────────────────────┘ X-Farm │                       │──► Orange / Wave / Moov (optionnel)
                     file hors ligne       -Id  └───────────────────────┘──► Sentry (optionnel)
```

| Couche | Technologie | Dossier |
|---|---|---|
| API | Python 3.12, Django 5.1–5.2, Django REST Framework, SimpleJWT, drf-spectacular, django-filter | `backend/` |
| Base | PostgreSQL 16 (production), SQLite (tests et développement) | — |
| Web | Angular 19 (composants autonomes, signaux), SCSS, police Manrope | `web/` |
| Mobile | Expo SDK 58, React Native 0.88, React 19, expo-sqlite, expo-notifications | `mobile/` |
| PDF | ReportLab | `backend/apps/reports/pdf.py`, `monthly.py` |
| Hébergement | Render (Blueprint `render.yaml`) : `farmer-api`, `farmer-web`, `farmer-db` | racine |
| CI | GitHub Actions `.github/workflows/ci.yml` | racine |

**Multi-fermes** : chaque requête métier porte l'en-tête `X-Farm-Id`. Le
middleware `ActiveFarmMiddleware` et `get_request_farm()` vérifient que
l'utilisateur est membre actif de la ferme. Toutes les requêtes sont filtrées
par ferme : une ferme ne voit jamais les données d'une autre.

---

## 3. Backend (API Django)

### 3.1 Modules (applications Django)

| Application | Rôle | Préfixe d'URL |
|---|---|---|
| `accounts` | Utilisateurs, connexion JWT, mots de passe, double authentification, sauvegarde | `/api/auth/` |
| `permissions` | Rôles, catalogue de permissions, contrôle par rôle (`HasFarmPermission`) | — |
| `farms` | Fermes, adhésions, paramètres régionaux, création guidée, données de démo | `/api/farms/` |
| `subscriptions` | Formules SaaS, licences, administration plateforme | `/api/saas/` |
| `species` | Espèces et races | `/api/species/` |
| `livestock` | Animaux individuels, pesées | `/api/animals/` |
| `batches` | Lots et événements de lot (entrée, décès, vente…) | `/api/batches/` |
| `eggs` | Collectes d'œufs, consommations d'aliment | `/api/eggs/` |
| `movements` | Mouvements d'animaux | `/api/movements/` |
| `health` | Actes sanitaires, validation, protocoles, calendrier vaccinal, rappels | `/api/health/` |
| `facilities` | Bâtiments et installations | `/api/facilities/` |
| `inventory` | Articles, mouvements de stock, prix moyen pondéré | `/api/inventory/` |
| `employees` | Personnel, présences, avances, paie | `/api/employees/` |
| `tasks` | Tâches assignées | `/api/tasks/` |
| `partners` | Clients et fournisseurs | `/api/partners/` |
| `catalog` | Catalogue de produits vendus | `/api/catalog/` |
| `purchasing` | Demandes, approbation, commandes, réceptions | `/api/purchasing/` |
| `sales` | Devis, commandes, vente rapide | `/api/sales/` |
| `deliveries` | Bons de livraison | `/api/deliveries/` |
| `invoicing` | Factures clients et fournisseurs | `/api/invoices/` |
| `payments` | Paiements, affectations, autorisation, **paiement Mobile Money en ligne** | `/api/payments/` |
| `treasury` | Comptes (caisse, banque, Mobile Money) et transactions | `/api/treasury/` |
| `synchronization` | Envoi et réception des opérations hors ligne | `/api/sync/` |
| `reports` | Tableaux de bord, **indicateurs d'élevage**, **prévisions**, PDF, export comptable, rapports au propriétaire | `/api/reports/` |
| `audit` | Journal des actions sensibles | `/api/audit/` |
| `traceability` | Dossiers et certificats de traçabilité | `/api/traceability/` |
| `support` | Tickets, notifications dans l'application | `/api/support/` |
| `notifications` | **Envoi SMS / WhatsApp**, relances, alertes vaccins | `/api/messaging/` |
| `breeding` | **Plan d'élevage automatique**, **prix de revient** par lot, **mode Tabaski** (béliers, réservations, avances) | `/api/breeding/` |
| `marketplace` | **Marché des acheteurs** : annonces publiques, offres, acceptation | `/api/market/` |
| `assist` | **Lecteur de reçus** (OCR) et **saisie vocale** (français + nombres bambara) | `/api/assist/` |

Documentation interactive : `/api/docs/` (Swagger) et `/api/schema/` (OpenAPI).
Santé : `/healthz/` (le service répond), `/readyz/` (la base répond).

### 3.2 Authentification

- Jetons JWT (SimpleJWT) : accès 60 min, rafraîchissement 7 jours (variables
  `ACCESS_TOKEN_LIFETIME_MINUTES`, `REFRESH_TOKEN_LIFETIME_DAYS`).
- Changer son mot de passe invalide les sessions ouvertes ailleurs
  (`CHECK_REVOKE_TOKEN`).
- Mot de passe provisoire (`must_change_password`) remis par le propriétaire ou
  l'administrateur ; mot de passe oublié par courriel si `EMAIL_HOST` est défini.
- **Limitation des tentatives** (`accounts/security.py`) : 8 échecs par
  (compte, adresse), 50 par compte, 100 par adresse sur 15 minutes. L'adresse
  vient d'un en-tête de confiance (`TRUSTED_CLIENT_IP_HEADER`, Cloudflare sur
  Render), jamais de `X-Forwarded-For`.
- **Double authentification** (`accounts/twofactor.py`), optionnelle et
  recommandée au propriétaire et à l'administrateur :
  1. `POST /api/auth/login/` : si la 2FA est active, la réponse contient un défi
     signé et aucun jeton ; un code à 6 chiffres part par SMS ou WhatsApp ;
  2. `POST /api/auth/login/verify/` échange défi + code contre les jetons ;
  3. `POST /api/auth/login/resend/` renvoie un code (30 s minimum entre deux).
  Le code n'est jamais stocké en clair (HMAC salé), expire en 5 minutes,
  5 essais au plus, usage unique. Activation : `/api/auth/2fa/setup/` puis
  `/api/auth/2fa/confirm/` ; désactivation avec le mot de passe :
  `/api/auth/2fa/disable/`.

### 3.3 Permissions

- Contrôle à deux niveaux : authentification JWT, puis `HasFarmPermission` qui
  lit `required_permissions` (toutes), `required_any_permissions` (au moins une)
  ou `permission_map` (par méthode HTTP) sur chaque vue.
- Un membre peut cumuler plusieurs rôles : ses permissions sont l'union.
- Règle non contournable : seul le rôle **Gérant** a `can_approve_financial`.
- Un test automatique (`permissions/tests/test_endpoint_roles.py`) échoue si une
  vue métier est ajoutée sans contrôle de rôle.

### 3.4 Sauvegarde et restauration

- `python manage.py backup_database [--keep 14]` : export JSON compressé de la
  base, empreinte SHA-256 dans un fichier `.meta.json`, rotation des archives
  (dossier `BACKUP_DIR`, par défaut `backend/backups/`, exclu de Git).
- `python manage.py restore_database <archive> --yes` : vérifie l'empreinte puis
  remplace tout le contenu de la base.
- Un test automatique sauvegarde, vide puis restaure la base de démo et vérifie
  qu'on retrouve les mêmes données.

### 3.5 Tâches planifiées

| Commande | Fréquence conseillée | Effet |
|---|---|---|
| `backup_database` | chaque nuit | Sauvegarde et rotation |
| `send_reminders` | chaque matin | Relances de créances échues (au plus une tous les 3 jours par facture) et alertes de vaccins à 2 jours (une par jour et par destinataire) |
| `send_monthly_reports` | le 1er du mois | Rapport mensuel PDF par courriel au propriétaire et avis WhatsApp / SMS |
| `prepare_database` | à chaque démarrage | Migrations, désactivation des comptes de démo en production, création de l'administrateur plateforme |

### 3.6 Observabilité

- Sentry si `SENTRY_DSN` est défini, sans données personnelles ni corps de
  requête (mots de passe, données de ferme).
- Journaux Django sur la sortie standard (Render).
- Journal d'audit métier (`audit`) pour les actions sensibles : paiements,
  approbations, changements de rôle, préparation de messages…

### 3.7 Tests

- `pytest` + `pytest-django`, base SQLite, hachage rapide, cache vidé à chaque
  test (`backend/conftest.py`).
- **222 tests** sur cette branche : droits par rôle et par vue, synchronisation,
  ventes, factures, paiements, trésorerie, rapports, 2FA, sauvegarde,
  indicateurs, WhatsApp, Mobile Money, rapport mensuel.
- Commande : `cd backend && USE_SQLITE=True pytest`.

---

## 4. Application web (Angular)

### 4.1 Organisation

```text
web/src/app/
  core/       services API (farm-api, auth, platform-api), intercepteur, gardes,
              menus par rôle (role-space.ts), modèles, formats régionaux, WhatsApp
  layout/     coquille de l'application (menu latéral, barre, sélecteur de ferme)
  shared/     composants communs : KPI, tiroirs (encaissement, vente rapide,
              fiche client), états vides, pagination, badges, histogrammes
  features/   un dossier par écran (voir 4.3)
```

- Intercepteur : ajoute `Authorization: Bearer` et `X-Farm-Id`, rafraîchit le
  jeton, renvoie vers la connexion si la session est expirée.
- `permissionGuard(module)` : une page n'est accessible qu'avec l'une des
  permissions requises ; sinon retour à l'espace d'accueil du rôle.
- Les menus sont définis par rôle (`ROLE_NAV_GROUPS`) d'après les maquettes de
  `docs/maquettes/web/`, avec une barre d'onglets courte sur téléphone.

### 4.2 Pages publiques

Accueil (présentation, fonctionnalités, mode hors ligne, rôles, tarifs, FAQ),
connexion (avec étape de code 2FA), inscription d'une ferme, mot de passe
oublié et réinitialisation, **marché des éleveurs** (`/marche` : annonces des
fermes et formulaire d'offre, sans compte), **vérification d'un animal**
(`/verifier/:jeton` : l'acheteur scanne le QR et voit l'animal et ses actes
sanitaires validés ; jeton signé, jamais de prix, de coûts ni de noms du
personnel) et retour de paiement Mobile Money (`/paiement-en-ligne/:id`).

### 4.3 Écrans de l'application

| Écran | Route | Usage principal |
|---|---|---|
| Espaces d'accueil par rôle | `/app/spaces/<rôle>` | Tableau de bord adapté (propriétaire, admin, gérant, élevage, vétérinaire, magasin, comptable, commercial, employé) |
| Sites / consolidation | `/app/consolidation` | Indicateurs de toutes les fermes du propriétaire |
| Approbations | `/app/approvals` | Demandes d'achat et paiements à approuver (gérant) |
| Alertes | `/app/alerts` | Stocks bas, rappels sanitaires, tâches en retard |
| Animaux, fiche animal | `/app/animals`, `/app/animals/:id` | Registre, pesées, historique |
| Lots | `/app/batches` | Effectifs, événements |
| Œufs | `/app/eggs` | Collectes, casse, aliment |
| Santé | `/app/health` | Actes, validation, protocoles, calendrier, rappels WhatsApp |
| Traçabilité | `/app/traceability` | Dossiers et certificats |
| Stocks | `/app/inventory` | Articles, entrées, sorties, inventaire |
| Partenaires | `/app/partners` | Clients et fournisseurs |
| Achats | `/app/purchasing` | Demande → approbation → commande → réception |
| Ventes | `/app/sales` | Devis, commandes, livraisons, vente rapide |
| Factures | `/app/invoices` | PDF, autorisation de paiement, envoi WhatsApp |
| Créances et dettes | `/app/receivables` | Soldes, retards, encaissement |
| Trésorerie | `/app/treasury` | Comptes, mouvements, transferts |
| Paie | `/app/payroll` | Salaires, avances, versements |
| Personnel, équipe | `/app/employees`, `/app/team` | Fiches, présences, comptes et rôles |
| Tâches | `/app/tasks` | Attribution et suivi |
| Rapports | `/app/reports` | Synthèse, export comptable CSV |
| Rapports au propriétaire | `/app/owner-reports` | Rapport périodique du gérant, PDF |
| Paramètres, référentiels | `/app/settings/regional`, `/app/referentials` | Devise, formats, moyens de paiement, espèces, catalogue |
| Journal d'audit, support | `/app/audit`, `/app/support` | Historique, tickets |
| Performance élevage | `/app/performance` | Taux de ponte, mortalité, indice de consommation, prévisions, rapport mensuel PDF |
| Plan d'élevage | `/app/plan` | Vaccins, pesées et réforme générés à la création du lot ; « Fait » / « Annuler » |
| Prix de revient | `/app/costs` | Coût par lot (achat, aliment, soins, divers), coût par tête et par œuf, prix minimum conseillé |
| Mode Tabaski | `/app/tabaski` | Béliers suivis, poids visé, réservations, avances, rappel WhatsApp |
| Marché | `/app/market` | Publier un lot, voir et accepter les offres des acheteurs |
| Carte de la ferme | `/app/farm-map` | Zones, bâtiments et enclos ; chaque lot en vert / orange / rouge (plan en retard, mortalité, surcharge) |
| Comparateur de fermes | `/app/compare` | Classement des sites par indicateur, meilleur site par ligne (propriétaire multi-sites) |
| Centre d'aide | `/app/help` | Guides courts filtrés par rôle, emplacement vidéo, recherche |
| Lecteur de reçus | `/app/receipts` | Photo d'une facture → dépense préremplie → sortie de caisse (gérant) |
| Profil | `/app/profile` | Coordonnées, mot de passe, **double authentification** |
| Administration plateforme | `/platform` | Fermes clientes, licences (administrateur SaaS) |

---

## 5. Application mobile (Expo / React Native)

### 5.1 Principe

Application Android pour le terrain, qui fonctionne **sans réseau** :

- base locale SQLite (`mobile/src/db.ts`) : caches des données utiles (lots,
  animaux, articles, tâches…) récupérés par `GET /api/sync/pull/` ;
- toute saisie va d'abord dans une **file d'envoi** avec les états
  `PENDING → SYNCING → SYNCED | FAILED | CONFLICT`, puis part par
  `POST /api/sync/push/` dès que le réseau revient ;
- chaque opération porte un identifiant client unique : le serveur l'applique
  une seule fois, même si elle est renvoyée (idempotence) ;
- l'écran « Modifs hors ligne » montre la file et permet de relancer ;
- les approbations financières se font **uniquement en ligne**.

### 5.2 Opérations hors ligne prises en charge

| Opération | Permission requise (au moins une) |
|---|---|
| Collecte d'œufs | `eggs.record`, `batches.manage` |
| Consommation d'aliment | `eggs.record`, `inventory.issue`, `batches.manage` |
| Événement de lot (décès…) | `batches.manage` |
| Pesée | `animals.update` |
| Mouvement de stock | `inventory.*` |
| Signalement / observation | `health.report`, `health.manage`, `animals.update` |
| Acte sanitaire | `health.manage`, `health.report` |
| Tâche (création, statut) | `tasks.manage`, `team.manage`, `tasks.self` |
| Brouillon de demande d'achat | `purchases.request` |

### 5.3 Écrans

Accueil par rôle (propriétaire, admin, gérant, élevage, vétérinaire, magasin,
comptable, commercial, employé), connexion et création de ferme, animaux et fiche
animal, lots, œufs, aliment, pesée, santé et calendrier, installations, stocks
(réception, sortie, mouvements, inventaire), achats et brouillons, approbations,
ventes et clients, factures, trésorerie, rapports et résultats, rapports au
propriétaire, équipe et personnel, tâches, traçabilité, alertes, notifications,
support, sauvegardes, journal, paramètres, profil, file hors ligne,
**saisie vocale** (l'employé dicte « 12 plateaux lot B » avec le micro du clavier ;
la collecte ou la mortalité est créée et passe par la file hors ligne).

Accueil du propriétaire en une page : alertes (plan d'élevage en retard,
animaux malades, indicateurs hors référence, stock bas, tâches en retard),
argent du mois (encaissé, dépensé, créances, dettes), production sur 30 jours
(taux de ponte, mortalité, coût d'un plateau), rapports du gérant et sites.

Ergonomie terrain : barre d'actions rapides en bas des accueils (+ Collecte,
+ Vente, + Soin, selon le rôle) et réglage « Grande écriture » dans le profil
(textes, boutons et pictogrammes agrandis).

Limites de la saisie vocale : la dictée du clavier reconnaît le français ; le
bambara parlé n'est pas reconnu par les claviers actuels, mais les nombres et
mots bambara écrits ou dictés phonétiquement (« kelen », « tan ni naani »,
« mugan ») sont compris par l'analyseur. Un service de reconnaissance vocale
(`STT_BACKEND`) peut être branché pour envoyer directement l'enregistrement.

Configuration : `EXPO_PUBLIC_API_HOST` ou `src/config.ts` pour l'adresse de
l'API. Compte Expo du projet utilisé pour les builds EAS.

---

## 6. Rôles, permissions et fonctionnalités

### 6.1 Catalogue des permissions

| Domaine | Permissions |
|---|---|
| Pilotage | `dashboard.view` |
| Élevage | `animals.view`, `animals.create`, `animals.update`, `batches.view`, `batches.manage`, `eggs.view`, `eggs.record`, `health.view`, `health.manage`, `health.report`, `health.validate` |
| Stocks | `inventory.view`, `inventory.receive`, `inventory.issue`, `inventory.manage` |
| Personnel | `employees.view`, `employees.manage`, `team.manage`, `tasks.view`, `tasks.manage`, `tasks.self` |
| Commercial | `partners.view`, `partners.manage`, `purchases.view`, `purchases.request`, `purchases.approve`, `purchases.receive`, `sales.view`, `sales.manage` |
| Finance | `invoices.view`, `invoices.manage`, `payments.view`, `payments.record`, `finance.view`, `finance.approve`, `treasury.manage` |
| Analyse | `reports.view`, `reports.owner_submit` |
| Administration | `users.manage`, `farm.settings`, `species.manage`, `catalog.manage`, `audit.view` |

### 6.2 Rôles et fonctionnalités

| Rôle | Mission | Ce qu'il peut faire | Ce qu'il ne peut pas faire |
|---|---|---|---|
| **Propriétaire** (`OWNER`) | Orienter, superviser, contrôler | Voir tout (élevage, stocks, ventes, factures, paiements, trésorerie, rapports), consolider plusieurs fermes, nommer ou révoquer le gérant et les comptes, toutes les fonctions d'administration de sa ferme (utilisateurs et rôles, fiches RH, paramètres, installations, espèces et races, catalogue, sauvegardes, journal d'audit), recevoir le rapport mensuel | Approuver une dépense, saisir des opérations |
| **Administrateur de ferme** (`ADMIN`) | Configurer | Comptes et rôles, personnel, paramètres, espèces, catalogue, lecture des stocks et partenaires, audit | Voir la finance |
| **Gérant** (`FARM_MANAGER`) | Piloter au quotidien | Toutes les opérations : élevage, santé (y compris validation), stocks, personnel et tâches, partenaires, achats (seul à approuver), ventes, factures, paiements, trésorerie, rapports, rapport au propriétaire, paramètres, audit | Gérer les comptes (réservé au propriétaire et à l'administrateur) |
| **Responsable d'élevage** (`LIVESTOCK_MANAGER`) | Suivre le cheptel | Animaux, lots, œufs, signalements et validation sanitaire, équipe et tâches, demandes d'achat, rapports élevage | Finance, ventes |
| **Vétérinaire** (`VET`) | Soigner, prévenir | Actes sanitaires, validation, protocoles et calendrier vaccinal, animaux, tâches sanitaires, besoin en matériel médical | Finance, stocks |
| **Magasinier** (`STOREKEEPER`) | Tenir le magasin | Articles, réceptions, sorties, inventaires, réception des commandes, demandes d'achat, tâches magasin | Approuver, finance |
| **Comptable** (`ACCOUNTANT`) | Tenir les comptes | Factures, paiements (décaissement seulement sur facture autorisée par le gérant), trésorerie, créances et dettes, paie, rapports et export CSV | Approuver un engagement |
| **Commercial** (`SALES`) | Vendre | Clients, devis, commandes, livraisons, vente rapide, factures (lecture), stocks et œufs (lecture), envoi WhatsApp | Finance, achats |
| **Employé / ouvrier** (`EMPLOYEE`) | Saisir sur le terrain | Collecte d'œufs, signalements, ses tâches, demandes de matériel, consultation des animaux — en priorité sur mobile, hors ligne | Tout le reste |
| **Administrateur plateforme** (`is_platform_admin`) | Exploiter le SaaS | Fermes clientes, formules, licences, support | Données métier d'une ferme dont il n'est pas membre |

---

### 6.3 Règles d'attribution des rôles

- Seul le propriétaire attribue ou retire les rôles **Propriétaire**, **Gérant** et **Administrateur de ferme**. Le gérant ne peut jamais donner le rôle Propriétaire, ni par les comptes (`/api/farms/members/`) ni par les fiches du personnel (`/api/employees/`) : le serveur refuse avec un message clair (tests : `apps/permissions/tests/test_owner_role_governance.py`).
- `GET /api/farms/roles/` renvoie pour chaque rôle un champ `assignable` ; le web et le mobile ne proposent que les rôles que l'utilisateur connecté peut donner.
- Les rôles et les postes se choisissent toujours dans une liste fixe (liste déroulante, cases ou pastilles), jamais en saisie libre.

## 7. Comptes de démonstration

Les comptes ci-dessous sont **créés par le code du dépôt** (`farms/demo_seed.py`,
commande `seed_role_users`, commande `bootstrap_saas`) pour le développement et
les démonstrations, sur la ferme **Ferme Familiale Diallo**.

> **Mots de passe volontairement absents de ce fichier** : le dépôt GitHub est
> public. Les mots de passe de démonstration se trouvent dans les scripts de
> création ci-dessus et ne doivent servir qu'en local. **En production, l'API
> désactive à chaque démarrage tout compte de démo qui a encore son mot de
> passe d'origine** (`prepare_database` → `lock_demo_accounts`). Aucun mot de
> passe réel, aucune variable `.env`, aucune clé n'est reproduit ici.

| # | Identifiant | Rôle | Espace web | Fonctionnalités principales |
|---|---|---|---|---|
| 1 | `prop.ferme` | Propriétaire | `/app/spaces/owner` | Supervision, consolidation multi-fermes, résultats, trésorerie, factures PDF, rapports du gérant, administration complète (utilisateurs et rôles, fiches RH, paramètres, installations, espèces, sauvegardes, journal d'audit) |
| 2 | `admin.ferme` | Administrateur de ferme | `/app/spaces/admin` | Comptes et rôles, personnel, paramètres, espèces, catalogue, audit |
| 3 | `gerant.ferme` | Gérant | `/app/spaces/manager` | Approbations, élevage, stocks, achats, ventes, autorisation des paiements, trésorerie, paie, rapport au propriétaire |
| 4 | `elevage.ferme` | Responsable d'élevage | `/app/spaces/livestock` | Animaux, lots, œufs, pesées, aliment, signalements, tâches de l'équipe, rapports élevage |
| 5 | `vet.ferme` | Vétérinaire | `/app/spaces/vet` | Actes et validation, protocoles, calendrier vaccinal, rappels, traçabilité |
| 6 | `magasin.ferme` | Magasinier | `/app/spaces/store` | Stocks, réceptions, sorties, inventaire, aliment vers lot, demandes d'achat |
| 7 | `compta.ferme` | Comptable | `/app/spaces/accountant` | Factures, encaissements, paiements autorisés, trésorerie, créances et dettes, paie, export CSV |
| 8 | `commercial.ferme` | Commercial | `/app/spaces/sales` | Clients, catalogue, devis, commandes, livraisons, vente rapide, factures, relances WhatsApp |
| 9 | `ouvrier.ferme` | Employé / ouvrier | `/app/spaces/employee` | Collecte d'œufs, mes tâches, signalements, besoin matériel (mobile hors ligne) |
| 10 | `platform.admin` | Administrateur plateforme | `/platform` | Fermes clientes, formules, licences (créé par `seed_role_users`, et par la démo en mode développement) |
| 11 | `gerant_familial` | Gérant (ferme initiale SaaS) | `/app` | Compte créé par `bootstrap_saas` si absent ; mot de passe à changer immédiatement |

Recréer les comptes en local :

```powershell
cd backend
$env:USE_SQLITE="True"
..\.venv\Scripts\python.exe manage.py seed_role_users
```

L'administrateur plateforme **de production** est créé uniquement à partir des
variables `PLATFORM_ADMIN_USERNAME` / `PLATFORM_ADMIN_PASSWORD` /
`PLATFORM_ADMIN_EMAIL` définies dans l'hébergeur, avec changement de mot de
passe obligatoire à la première connexion.

---

## 8. Processus métier principaux

1. **Achat** : demande (tout rôle autorisé, y compris hors ligne) → approbation
   du **gérant uniquement** → commande fournisseur → réception par le magasinier
   (stock mis à jour, prix moyen pondéré) → facture fournisseur → autorisation du
   gérant → décaissement par le comptable.
2. **Vente** : devis → commande → livraison (sortie de stock) → facture →
   encaissement (espèces, Mobile Money, virement, chèque ; paiements partiels) ;
   ou **vente rapide** en un écran. Envoi de la facture par WhatsApp avec un lien
   PDF signé.
3. **Œufs et aliment** : collecte quotidienne en œufs ou plateaux, casse et
   calibres, entrée en stock ; sortie d'aliment rattachée à un lot avec coût.
4. **Santé** : signalement terrain → acte par le vétérinaire → validation →
   prochain rappel calculé depuis le protocole → alertes WhatsApp / SMS.
5. **Personnel** : présences, avances, paie, versements en trésorerie.
6. **Rapport au propriétaire** : le gérant produit un rapport périodique, le
   propriétaire le lit (PDF) ; rapport mensuel automatique en plus.
7. **Hors ligne** : saisie terrain → file locale → synchronisation idempotente.
8. **Paiement en ligne** : facture client → lien Orange Money / Wave / Moov
   envoyé par WhatsApp → paiement confirmé par l'opérateur → paiement enregistré
   et affecté à la facture, reçu envoyé au client.

---

## 9. Intégrations externes

Aucune clé n'est dans le code : tout passe par des variables d'environnement.
Sans configuration, chaque intégration fonctionne en **mode démonstration**.

### 9.1 SMS et WhatsApp (`apps/notifications`)

| Variable | Rôle |
|---|---|
| `MESSAGING_BACKEND` | `console` (défaut : message écrit dans les journaux), `whatsapp_cloud`, `http` |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION` | API WhatsApp Cloud de Meta |
| `SMS_HTTP_URL`, `SMS_HTTP_TOKEN` | Passerelle SMS / WhatsApp générique (POST JSON `{to, message, channel}`) |
| `DEFAULT_PHONE_COUNTRY_CODE` | Indicatif ajouté aux numéros locaux à 8 chiffres (défaut 223) |
| `PUBLIC_API_URL` | Adresse publique de l'API pour les liens PDF envoyés aux clients |

**État actuel** : mode console. Sans fournisseur, l'application prépare un lien
`wa.me` que l'utilisateur ouvre pour envoyer le message depuis son propre
WhatsApp ; l'envoi automatique (relances groupées, codes 2FA, alertes) demande
un fournisseur réel. Tous les messages sont tracés (`OutboundMessage`), sauf le
texte des codes de connexion.

### 9.2 Mobile Money en ligne (`apps/payments/mobile_money.py`)

| Variable | Rôle |
|---|---|
| `MOBILE_MONEY_BACKEND` | `sandbox` (défaut) ou `live` |
| `WAVE_API_KEY`, `WAVE_WEBHOOK_SECRET` | Wave Checkout + webhook signé (`Wave-Signature`) |
| `ORANGE_MONEY_CLIENT_ID`, `ORANGE_MONEY_CLIENT_SECRET`, `ORANGE_MONEY_MERCHANT_KEY`, `ORANGE_MONEY_COUNTRY`, `ORANGE_MONEY_CURRENCY` | Orange Money Web Payment |
| `MOOV_MONEY_API_URL`, `MOOV_MONEY_API_KEY`, `MOOV_MONEY_WEBHOOK_SECRET` | Passerelle Moov Money (format JSON générique, signature HMAC) |

Points d'entrée : `POST /api/payments/online/` (créer un paiement),
`GET /api/payments/online/<id>/` (suivre), `/api/payments/online/webhook/<wave|orange|moov>/`.

**État actuel** : bac à sable. Le lien de paiement ouvre une page de test servie
par l'API (« Payer » / « Refuser »), sans argent réel. Le paiement comptable
n'est créé qu'à la confirmation, une seule fois même si l'opérateur renvoie la
notification ; les paiements non conclus expirent après 30 minutes. Les
intégrations réelles suivent la documentation publique des opérateurs et
**doivent être validées avec les identifiants marchands** avant la mise en ligne.

### 9.3 Autres

| Service | Variables | État |
|---|---|---|
| Courriel | `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`, `DEFAULT_FROM_EMAIL` | Console sans configuration |
| Sentry | `SENTRY_DSN` | Optionnel |
| Expo / EAS | compte Expo du projet (jeton hors dépôt) | Builds Android |
| Lecture de reçus (OCR) | `OCR_BACKEND` (`fake`, `google_vision`, `http`), `OCR_API_KEY`, `OCR_HTTP_URL` | Démo (`fake`) : un reçu d'exemple est lu |
| Reconnaissance vocale | `STT_BACKEND` (`fake`, `openai`, `http`), `STT_API_KEY`, `STT_MODEL`, `STT_HTTP_URL` | Démo : texte uniquement |

---

## 10. Sécurité

- Mots de passe hachés (Django), validateurs de complexité, mot de passe
  provisoire à changer, réinitialisation par lien à usage unique (1 h).
- Limitation des tentatives de connexion, d'inscription et de réinitialisation.
- Double authentification par code SMS / WhatsApp.
- JWT de courte durée, sessions révoquées au changement de mot de passe.
- Cloisonnement strict par ferme (`X-Farm-Id` vérifié côté serveur).
- Contrôle de rôle obligatoire sur chaque vue, vérifié par un test.
- Séparation des pouvoirs : seul le gérant approuve, le comptable exécute, le
  propriétaire contrôle.
- Liens publics (facture PDF, paiement test) signés et limités dans le temps.
- Webhooks de paiement vérifiés par signature HMAC et horodatage.
- HTTPS, HSTS, cookies sécurisés en production ; en-têtes `X-Frame-Options`,
  `X-Content-Type-Options`, `Referrer-Policy` sur le web.
- Comptes de démo désactivés automatiquement en production.
- Secrets uniquement dans les variables d'environnement (`.env` exclu de Git).
- Journal d'audit des actions sensibles ; Sentry sans données personnelles.

---

## 11. Modèle de données (résumé)

| Domaine | Entités principales |
|---|---|
| Comptes | `User` (téléphone, admin plateforme, mot de passe provisoire, 2FA), `FarmMembership` (rôle principal + rôles), `Role`, `Permission` |
| Ferme | `Farm`, `FarmSettings` (devise, langue, pays, fuseau, moyens de paiement, œufs par plateau), `Building` |
| SaaS | Formules, licences, abonnements |
| Élevage | `Species`, `Breed`, `Animal`, `WeightRecord`, `AnimalBatch`, `BatchEvent`, `AnimalMovement` |
| Production | `EggCollection`, `FeedConsumption` |
| Santé | `HealthRecord`, `VaccinationProtocol`, `HealthNotifyLog` |
| Stocks | `InventoryItem`, `StockMovement` |
| Personnel | `Employee`, `AttendanceRecord`, paie, `Task` |
| Commercial | `BusinessPartner`, contacts, `Product`, demandes et commandes d'achat, réceptions, devis, `SalesOrder`, bons de livraison |
| Finance | `Invoice`, `InvoiceItem`, `Payment`, `PaymentAllocation`, **`PaymentIntent`**, `CashAccount`, `FinancialTransaction` |
| Transverse | `SyncOperation`, journal d'audit, dossiers de traçabilité, tickets, notifications, **`OutboundMessage`**, rapports au propriétaire |

Conventions : identifiants UUID, horodatage de création et de modification,
montants entiers en XOF (`DecimalField`, 0 décimale), quantités à 3 décimales,
numérotation automatique des documents par ferme.

---

## 12. Exigences non fonctionnelles

| Exigence | Réponse |
|---|---|
| Réseau instable | Mobile hors ligne, synchronisation idempotente, écrans légers |
| Démarrage lent de l'hébergement gratuit | Message « le serveur se réveille » à la connexion ; `/healthz/` toujours disponible |
| Langue et formats | Français, FCFA, dates JJ/MM/AAAA, numéros maliens |
| Fiabilité financière | Affectations contrôlées, statut de facture recalculé, opérations atomiques, paiement en ligne idempotent |
| Sauvegarde | Archive quotidienne vérifiée par empreinte, restauration testée automatiquement |
| Maintenabilité | Une application Django par domaine, tests par module, schéma OpenAPI, CI |
| Accessibilité | Contrastes, libellés de formulaires, navigation clavier, onglets mobiles |

---

## 13. Intégration continue et déploiement

**CI** (`.github/workflows/ci.yml`), à chaque push sur `main` et chaque pull request :

1. backend : migrations à jour (`makemigrations --check`) et `pytest` ;
2. démarrage comme en production (PostgreSQL 16, `DEBUG=False`), deux fois ;
3. web : `ng build --configuration=production` ;
4. mobile : `tsc --noEmit`.

**Déploiement** (Render, `render.yaml`, voir [deploy-render.md](deploy-render.md)) :
`farmer-api` (Django + gunicorn + WhiteNoise, Francfort), `farmer-web` (site
statique Angular), `farmer-db` (PostgreSQL). `prepare_database` s'exécute à
chaque démarrage. Variables obligatoires en production : `DJANGO_SECRET_KEY`,
`DJANGO_DEBUG=False`, `DATABASE_URL`, `DJANGO_ALLOWED_HOSTS`,
`DJANGO_CORS_ALLOWED_ORIGINS`, `FRONTEND_URL`, `PLATFORM_ADMIN_*`.

---

## 14. Ajouts « premium » de cette branche

| Ajout | Côté serveur | Côté web | État |
|---|---|---|---|
| Double authentification | Fait (défi signé, code HMAC, 5 essais, renvoi) | Fait (étape de code à la connexion, activation dans le profil) | Envoi réel des codes : fournisseur SMS / WhatsApp à brancher |
| Sauvegarde et restauration | Fait (`backup_database`, `restore_database`, test de restauration) | — | À planifier chez l'hébergeur, avec stockage externe |
| Indicateurs d'élevage | Fait : taux de ponte, mortalité sur 30 j, indice de consommation, aliment par sujet, casse, coût par œuf et par plateau, gain moyen quotidien, alertes par rapport aux références (`/api/reports/kpis/`) | Fait (page « Performance ») | — |
| Prévisions | Fait : jours d'aliment restants et quantité à commander, trésorerie projetée à 30 jours et point bas (`/api/reports/forecasts/`) | Fait (page « Performance ») | — |
| WhatsApp | Fait : facture ou reçu en un clic avec lien PDF signé, relances de créances, alertes de vaccins, historique (`/api/messaging/`) | Fait : factures, créances (relances groupées), santé (alerte équipe) | Mode lien `wa.me` sans fournisseur |
| Mobile Money en ligne | Fait : Orange Money, Wave, Moov, bac à sable, webhooks signés, reçu automatique | Fait : « Payer en ligne » sur les factures, page de retour | Bac à sable |
| Rapport mensuel PDF | Fait : PDF de synthèse (`/api/reports/monthly/pdf/`), envoi automatique au propriétaire | Fait (page « Performance ») | Courriel : `EMAIL_HOST` à configurer |
| Page d'accueil | — | Section « Ferme pilote » retirée | Fait |
| Gouvernance des rôles | Le gérant ne peut jamais attribuer ni retirer Propriétaire, Gérant ou Admin | Rôles et postes en listes fixes | Fait |
| Plan d'élevage automatique | Modèles par espèce (pondeuses, chair, ovins, caprins, bovins) + protocoles de la ferme | Page « Plan d'élevage » | Fait |
| Prix de revient en temps réel | Achat + aliment (sorties de stock) + soins + divers, marge visée | Page « Prix de revient » | Fait |
| Mode Tabaski | Béliers, poids visé, réservations, avances, soldes | Page « Mode Tabaski » | Fait |
| Marché des acheteurs | Annonces publiques, offres limitées à 10 / heure, alerte SMS/WhatsApp au vendeur | Pages `/app/market` et `/marche` | Fait |
| Lecteur de reçus | OCR interchangeable (démo par défaut) + analyse du reçu | Page « Lecteur de reçus » | Clé OCR à fournir |
| Saisie vocale | Analyse FR + bambara (`/api/assist/voice/`) | Écran mobile « Saisie vocale » | Fait (dictée du clavier) |
| Vérification publique par QR | Jeton signé, actes validés seulement, QR SVG (`/api/traceability/…`) | Bouton « QR public » sur la fiche animal, page `/verifier/:jeton` | Fait |
| Carte de la ferme | État des lots par bâtiment / enclos (`/api/facilities/map/`) | Page « Carte de la ferme » | Fait |
| Comparateur, centre d'aide | — | Pages « Comparateur de fermes » et « Centre d'aide » | Fait (vidéos à tourner) |
| Accueil propriétaire mobile | — | Une page : alertes, argent, production | Fait |
| Design | — | Modes clair / sombre / « plein soleil », grande écriture, illustrations, barres animées, barre d'actions rapides mobile | Fait |
| Tests | 258 tests serveur, file hors ligne mobile (8), parcours Playwright (7) | — | Fait |

---

## 15. Feuille de route et prérequis externes

### 15.1 Reste à faire (développement)

1. Mobile : scan de QR code pour ouvrir un animal ou un lot, photos jointes aux
   actes sanitaires. Ces fonctions demandent des modules natifs
   (`expo-camera`, `expo-image-picker`) et donc une nouvelle version de
   l'application à installer.
2. Centre d'aide : tourner les courtes vidéos par rôle (les emplacements sont
   prêts dans `features/help/help-content.ts`).
3. Planification des tâches (`backup_database`, `send_reminders`,
   `send_monthly_reports`, `generate_breeding_plans`) chez l'hébergeur, et
   stockage des sauvegardes hors du serveur.
4. Publication Android (Play Store) et mise à jour sans passer par la boutique
   (EAS Update).

### 15.2 Comptes et clés à fournir

| Besoin | À obtenir | Variables |
|---|---|---|
| WhatsApp automatique | Compte Meta Business vérifié, numéro WhatsApp Business, modèles de messages approuvés | `MESSAGING_BACKEND=whatsapp_cloud`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` |
| SMS (codes 2FA, alertes) | Contrat avec un agrégateur SMS au Mali (Orange, Moov ou passerelle) | `SMS_HTTP_URL`, `SMS_HTTP_TOKEN` |
| Wave | Compte marchand Wave Business, clé API, secret de webhook | `WAVE_API_KEY`, `WAVE_WEBHOOK_SECRET` |
| Orange Money | Accès Orange Developer « Orange Money Web Payment » pour le Mali, clé marchand | `ORANGE_MONEY_*` |
| Moov Money | Contrat marchand ou agrégateur (ex. passerelle de paiement locale) | `MOOV_MONEY_*` |
| Courriel | Serveur SMTP (rapport mensuel, mot de passe oublié) | `EMAIL_*` |
| Sauvegardes externes | Stockage objet (S3 compatible) ou disque persistant | `BACKUP_DIR` |
| Play Store | Compte Google Play Console (frais unique), fiche de l'application, politique de confidentialité | — |
| Suivi des erreurs | Projet Sentry | `SENTRY_DSN` |
| Lecture de reçus | Google Cloud Vision (clé API) ou service OCR HTTP | `OCR_BACKEND`, `OCR_API_KEY`, `OCR_HTTP_URL` |
| Reconnaissance vocale | Clé d'un service de transcription (ex. Whisper) | `STT_BACKEND`, `STT_API_KEY`, `STT_MODEL` |
