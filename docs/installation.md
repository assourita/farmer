# Installation — FARM MANAGER

## Backend

1. Cloner / ouvrir le dépôt `gestionferme`.
2. Créer le virtualenv et installer les dépendances (`backend/requirements/dev.txt`).
3. Copier `.env.example` vers `.env`.
4. Démarrer PostgreSQL via `docker compose up -d db` (ou `USE_SQLITE=True` pour un essai rapide).
5. Exécuter `python manage.py migrate` depuis `backend/`.
6. (Optionnel) `python manage.py bootstrap_saas --owner gerant_familial --password ChangeMe123! --platform-admin gerant_familial`.
7. Lancer `python manage.py runserver 0.0.0.0:8000` (nécessaire pour Expo Go / téléphone).

Documentation interactive OpenAPI : `/api/docs/`.

## Web Angular

```powershell
cd web
npm install
npm start
```

Ouvrir http://localhost:4200 — compte seed : `gerant_familial` / `ChangeMe123!`

## Mobile Expo SDK 58

```powershell
cd mobile
npm install
npx expo start
```

- SDK : `expo ~58.1.3`
- IP Wi‑Fi du PC dans `mobile/src/config.ts` (ou `EXPO_PUBLIC_API_HOST`) — pas `127.0.0.1`
- **fetch failed** : API pas sur `0.0.0.0:8000`, mauvaise IP, ou téléphone pas sur le même Wi‑Fi

## Tests

```powershell
cd backend
$env:USE_SQLITE="True"
..\.venv\Scripts\python.exe -m pytest -q
```

## Production

Voir [deployment.md](deployment.md) et [phase-10-checklist.md](phase-10-checklist.md).
