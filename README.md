# FARM MANAGER

ERP de gestion d’exploitation d’élevage — Web (Angular), Android (React Native) et API Django multi-fermes.

**Marché initial :** Mali · **Langue :** Français · **Devise :** FCFA (XOF)

## Structure

```text
gestionferme/
  backend/     API Django REST Framework
  web/         Application Angular
  mobile/      Application React Native / Expo
  docs/        Documentation technique et décisions
  docker-compose.yml
```

## Prérequis

- Python 3.12+
- Docker (PostgreSQL recommandé)
- Node.js 20+
- Git

## Essai local en un clic (Windows)

Double-cliquer sur `demarrer-local.bat` : base de test séparée, site sur http://localhost:4260,
comptes dans `docs/comptes-demo.md`. Pour repartir de zéro, supprimer `backend/essai-local.sqlite3`.

## Application web Angular

```powershell
# Terminal 1 — API (0.0.0.0 requis pour Expo Go / téléphone)
.\.venv\Scripts\Activate.ps1
cd backend
python manage.py runserver 0.0.0.0:8000

# Terminal 2 — Web (proxy /api → :8000)
cd web
npm start
```

Ouvrir http://localhost:4200 — comptes d’essai : `docs/comptes-demo.md`

## Application mobile (Expo SDK 58)

```powershell
# API doit tourner sur 0.0.0.0:8000
cd mobile
# Vérifier l’IP Wi‑Fi dans src/config.ts (ou EXPO_PUBLIC_API_HOST)
npm start
```

- SQLite local + file `PENDING → SYNCING → SYNCED|FAILED|CONFLICT`
- API : `/api/sync/pull/` et `/api/sync/push/`
- Pas d’approbation financière hors ligne
- **fetch failed** = mauvaise IP ou `runserver` sans `0.0.0.0`

## Démarrage rapide (backend)

```powershell
# 1. Environnement
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements\dev.txt
Copy-Item .env.example .env

# 2. Base de données
# Option A — SQLite (smoke test) : USE_SQLITE=True dans .env
# Option B — PostgreSQL :
docker compose up -d db
# puis USE_SQLITE=False dans .env

# 3. Migrations
cd backend
python manage.py migrate
python manage.py createsuperuser

# 4. Serveur (0.0.0.0 pour mobile / Expo Go)
python manage.py runserver 0.0.0.0:8000
```

- API docs : http://127.0.0.1:8000/api/docs/
- Admin : http://127.0.0.1:8000/admin/

## Tests

```powershell
cd backend
$env:USE_SQLITE="True"
..\..\.venv\Scripts\python.exe -m pytest
```

Depuis la racine avec le venv activé :

```powershell
$env:USE_SQLITE="True"
pytest backend
```

## Auth API (phase 0)

| Méthode | Endpoint | Description |
|---------|----------|-------------|
| POST | `/api/auth/register/` | Inscription |
| POST | `/api/auth/login/` | JWT (access + refresh) |
| POST | `/api/auth/refresh/` | Rafraîchir le token |
| GET | `/api/auth/me/` | Profil courant |
| GET | `/api/farms/mine/` | Fermes de l’utilisateur |
| POST | `/api/farms/` | Créer une ferme (administrateur de la plateforme) |
| GET | `/api/farms/active/` | Ferme active (`X-Farm-Id` optionnel) |
| GET | `/api/farms/{id}/` | Détail (membres uniquement) |

Header multi-ferme : `X-Farm-Id: <uuid>` — ignoré si l’utilisateur n’est pas membre.

## SaaS (phase 2)

```powershell
cd backend
python manage.py bootstrap_saas --owner gerant_familial --password ChangeMe123! --platform-admin gerant_familial
```

| Méthode | Endpoint | Accès |
|---------|----------|--------|
| GET/POST | `/api/saas/admin/plans/` | Admin plateforme |
| POST | `/api/saas/admin/plans/seed/` | Admin plateforme |
| GET | `/api/saas/admin/farms/` | Admin plateforme |
| POST | `/api/saas/admin/licenses/lifetime/` | Admin plateforme |
| POST | `/api/saas/admin/subscriptions/create/` | Admin plateforme |
| POST | `/api/saas/admin/subscriptions/suspend/` | Admin plateforme |
| POST | `/api/saas/admin/payments/record/` | Admin plateforme |
| GET | `/api/saas/access/` | Membre ferme |

La ferme familiale reçoit une licence `LIFETIME` (sans expiration). Les abonnements expirés ne la suspendent pas.

## Élevage (phase 3)

Header requis : `X-Farm-Id`.

| Méthode | Endpoint | Description |
|---------|----------|-------------|
| GET | `/api/species/` | Espèces (bovins, ovins, caprins, volailles) |
| POST | `/api/species/seed/` | Initialiser espèces + races système |
| GET/POST | `/api/species/breeds/` | Races |
| GET/POST | `/api/animals/` | Animaux individuels |
| GET/PATCH | `/api/animals/{id}/` | Fiche détail / mise à jour |
| POST | `/api/animals/{id}/archive/` | Archivage (pas de suppression dure) |
| GET/POST | `/api/animals/weights/?animal=` | Historique / saisie de poids |
| GET/POST | `/api/batches/` | Lots + effectifs |
| POST | `/api/batches/{id}/close/` | Clôture du lot |
| GET | `/api/batches/events/?batch=` | Historique d’événements |
| POST | `/api/batches/events/create/` | Entrées / sorties / mortalités / ventes |
| GET/POST | `/api/movements/` | Mouvements |
| GET/POST | `/api/health/` | Sanitaire |
| GET | `/api/health/reminders/` | Rappels (retard + à venir) |

## Exploitation (phase 4)

| Méthode | Endpoint | Description |
|---------|----------|-------------|
| GET/POST | `/api/facilities/zones/` | Zones |
| GET/POST | `/api/facilities/buildings/` | Bâtiments |
| GET/POST | `/api/facilities/enclosures/` | Enclos |
| GET/POST | `/api/inventory/items/` | Articles (qté initiale 0) |
| POST | `/api/inventory/movements/create/` | Entrée/sortie/inventaire/ajustement |
| GET | `/api/inventory/movements/?item=` | Historique des mouvements |
| GET | `/api/inventory/low-stock/` | Alertes stock faible |
| GET/POST | `/api/employees/` | Personnel |
| GET/POST | `/api/tasks/` | Tâches (`?status=` / `?animal=`) |
| POST | `/api/tasks/{id}/status/` | Changement de statut + historique |

## Commercial & finance (phases 5–6)

| Méthode | Endpoint | Description |
|---------|----------|-------------|
| GET/POST | `/api/partners/` | Partenaires (client/fournisseur unique) |
| GET/POST | `/api/catalog/products/` | Catalogue |
| POST | `/api/purchasing/requests/` | Demande d'achat |
| POST | `/api/purchasing/requests/{id}/submit/` | Soumettre au propriétaire |
| POST | `/api/purchasing/requests/{id}/approve/` | **Gérant uniquement** |
| POST | `/api/purchasing/requests/{id}/reject/` | **Gérant uniquement** |
| POST | `/api/purchasing/requests/{id}/create-order/` | Commande après approbation |
| GET | `/api/purchasing/orders/` | Commandes (`?purchase_request=`) |
| POST | `/api/purchasing/orders/{id}/receive/` | Réception du reste (+ validation stock) |
| POST | `/api/purchasing/orders/{id}/create-invoice/` | Facture fournisseur liée (doc distinct) |
| GET/POST | `/api/purchasing/receipts/` | Bons de réception |
| POST | `/api/purchasing/receipts/{id}/validate/` | Valide + met à jour stock |
| GET/POST | `/api/sales/quotes/` | Devis |
| GET/POST | `/api/sales/orders/` | Commandes clients |
| POST | `/api/sales/orders/{id}/deliver/` | Livraison du reste (+ confirmation) |
| POST | `/api/sales/orders/{id}/create-invoice/` | Facture client liée (doc distinct) |
| GET/POST | `/api/deliveries/` | Bons de livraison |
| POST | `/api/deliveries/{id}/confirm/` | Confirme (stock/animaux) |
| GET/POST | `/api/invoices/` | Factures client/fournisseur |
| POST | `/api/payments/create/` | Paiements + affectations multi-factures |
| POST | `/api/payments/invoices/{id}/pay/` | Paiement (partiel/total) d’une facture |
| GET | `/api/payments/partners/{id}/balance/` | Dettes / créances dérivées |
| GET/POST | `/api/treasury/accounts/` | Caisses / banques / Mobile Money |
| GET | `/api/treasury/transactions/?account=` | Journal de trésorerie |
| POST | `/api/treasury/movements/` | Entrée / sortie manuelle |
| POST | `/api/treasury/transfer/` | Transfert entre comptes |

## Lait

| Méthode | URL | Description |
|---------|-----|-------------|
| GET/POST | `/api/milk/collections/` | Traites (matin / soir) : litres, part gardée, pertes |
| GET | `/api/milk/kpi/?from=&to=` | Litres, part vendue, meilleures laitières |

Le lait net entre en stock (article `LAIT`) et se vend au litre. Hors ligne : opération
`CREATE_MILK_COLLECTION` de `/api/sync/push/`.

## Rapports & PDF (phase 9)

| Méthode | Endpoint | Description |
|---------|----------|-------------|
| GET | `/api/reports/dashboard/` | Bundle élevage + stocks + commercial + finance |
| GET | `/api/reports/livestock/` | Effectifs par espèce / statut |
| GET | `/api/reports/inventory/` | Stocks bas + valeur estimée |
| GET | `/api/reports/commercial/` | CA, créances, dettes |
| GET | `/api/reports/finance/` | Trésorerie + encaissements / décaissements |
| GET | `/api/reports/invoices/{id}/pdf/` | Export PDF facture (FCFA) |

Guide d’enrichissement UI : [docs/ui-enrichment.md](docs/ui-enrichment.md)

## Règles déjà encodées

1. Isolation logique par ferme (`farm_id` + appartenance vérifiée côté serveur).
2. Seuls le propriétaire, le gérant et le coursier se connectent ; seul `OWNER` engage la dépense.
3. L’admin SaaS (`is_platform_admin`) n’accède pas automatiquement aux données des fermes.
4. Journal d’audit de base (`apps.audit`).
5. Licence permanente distincte des abonnements SaaS (tarifs en base, pas en dur).

## Documentation

- [Installation](docs/installation.md)
- [Déploiement](docs/deployment.md)
- [Phase 10 — checklist tests](docs/phase-10-checklist.md)
- [Enrichissement UI](docs/ui-enrichment.md)
- [Décisions techniques](docs/decisions/0001-architecture-initiale.md)
