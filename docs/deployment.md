# Déploiement — FARM MANAGER

Checklist de mise en production (phase 10).

## Prérequis

- PostgreSQL 16+
- Python 3.12+
- Node 20+ (build Angular)
- Expo SDK **58** pour le mobile (`mobile/package.json` → `expo: ~58.1.3`)

## Variables d’environnement (prod)

Copier `.env.example` → `.env` puis **obligatoire** :

| Variable | Valeur prod |
|----------|-------------|
| `DJANGO_SECRET_KEY` | Clé longue aléatoire |
| `DJANGO_DEBUG` | `False` |
| `DJANGO_ALLOWED_HOSTS` | domaines API |
| `DJANGO_CORS_ALLOWED_ORIGINS` | URL(s) du front Angular |
| `USE_SQLITE` | `False` |
| `POSTGRES_*` | credentials Postgres |

## API (Docker)

```powershell
# 1. Base
docker compose up -d db

# 2. Migrations (venv local ou conteneur)
cd backend
..\.venv\Scripts\Activate.ps1
$env:USE_SQLITE="False"
python manage.py migrate
python manage.py bootstrap_saas --owner gerant_familial --password ChangeMe123! --platform-admin gerant_familial

# 3. Image API (optionnel)
docker build -t farm-manager-api ./backend
docker run --env-file ../.env -p 8000:8000 --add-host=host.docker.internal:host-gateway farm-manager-api
```


`docker compose` fournit déjà Postgres. L’API peut tourner en `runserver` (dev) ou **gunicorn** (prod, voir `backend/Dockerfile`).

## Web Angular

```powershell
cd web
npm ci
# Adapter src/environments/environment.prod.ts (apiUrl)
npm run build
# Servir dist/farm-web/browser (nginx, IIS, Caddy…)
```

## Mobile Expo 58

```powershell
cd mobile
npm ci
# IP LAN de l’API dans src/config.ts
npx expo start
```

Règles terrain déjà encodées : outbox `PENDING→SYNCED|CONFLICT`, **pas d’approbation financière hors ligne**.

## Vérifications post-déploiement

1. `/api/docs/` accessible (ou désactivé en prod selon politique)
2. Login JWT + header `X-Farm-Id`
3. Isolation : utilisateur ferme A ne voit pas ferme B
4. Achats : seul le gérant approuve
5. Paiement fournisseur : 403 pour employé
6. PDF facture : `GET /api/reports/invoices/{id}/pdf/`
7. Sync mobile : push/pull sans perte d’opérations

## Suite de tests automatisés

```powershell
cd backend
$env:USE_SQLITE="True"
..\ .venv\Scripts\python.exe -m pytest -q
```

Couverture actuelle : isolation fermes, rôles/approbation, SaaS LIFETIME, élevage, stocks, tâches, commercial/finance, sync, rapports/PDF.
