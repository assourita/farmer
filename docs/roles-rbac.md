# Rôles et permissions — FARM MANAGER

## Principe

- **Gérant (`FARM_MANAGER`)** : seul rôle pouvant **approuver** un engagement financier (`purchases.approve`, `finance.approve`).
- Les permissions sont **vérifiées côté Django** (pas seulement masquées dans l’UI).
- **Cumul multi-rôles** : un membership peut avoir plusieurs rôles (`roles` M2M) ; permissions = union.
- Voir aussi `docs/regles-fonctionnement.md` (propriétaire ≠ gérant, équipes, paiements, observations, audit).

## Neuf rôles système

| Code | Libellé | Finance approve |
|------|---------|-----------------|
| OWNER | Propriétaire | Non (consultation) |
| ADMIN | Administrateur | Non |
| FARM_MANAGER | Gérant de ferme | **Oui** |
| LIVESTOCK_MANAGER | Responsable d’élevage | Non |
| VET | Vétérinaire | Non |
| STOREKEEPER | Magasinier | Non |
| ACCOUNTANT | Comptable | Non (enregistre) |
| SALES | Commercial | Non |
| EMPLOYEE | Employé / Ouvrier | Non |

Créateur de ferme → **FARM_MANAGER** (autorité opérationnelle + financière).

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
