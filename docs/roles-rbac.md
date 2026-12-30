# Rôles et permissions — FARM MANAGER

## Principe

- **Propriétaire (`OWNER`)** : seul rôle pouvant **approuver** un engagement financier (`purchases.approve`, `finance.approve`).
- Les permissions sont **vérifiées côté Django** (pas seulement masquées dans l’UI).
- **Cumul multi-rôles** : un membership peut avoir plusieurs rôles (`roles` M2M) ; permissions = union.
- Voir aussi `docs/regles-fonctionnement.md` (propriétaire ≠ gérant, équipes, paiements, observations, audit).

## Trois rôles

| Code | Libellé | Engage la dépense |
|------|---------|-------------------|
| OWNER | Propriétaire | **Oui**, lui seul ; gère aussi comptes, paramètres et abonnement |
| FARM_MANAGER | Gérant de ferme | Non : ses dépenses partent en demande (`/api/spending/`, réponse 202) |
| COURIER | Coursier | Non : ses missions seulement (`missions.self`) |

Les anciens rôles (ADMIN, LIVESTOCK_MANAGER, VET, STOREKEEPER, ACCOUNTANT, SALES, EMPLOYEE)
restent en base avec leurs comptes et leur historique, mais n’ouvrent plus l’application :
la connexion est refusée (403). Voir `ACTIVE_ROLE_CODES`.

## Catalogue

Voir `backend/apps/permissions/catalog.py` (`PERMISSION_CATALOG`, `ROLE_PERMISSION_MAP`).

## Seed

```powershell
cd backend
$env:USE_SQLITE="True"
..\.venv\Scripts\python.exe manage.py seed_rbac
```

## API

- `GET /api/farms/mine/` → membership + `permissions[]`
- `GET /api/farms/roles/` → rôles (users.manage / employees.manage)
- `GET|POST /api/farms/members/` → membres (users.manage)
- `PATCH /api/farms/members/:id/` → changer rôle / activer
