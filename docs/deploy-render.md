# Déploiement Render (Blueprint)

## 1. Prérequis

- Repo GitHub : https://github.com/assourita/farmer  
- Compte Render : https://dashboard.render.com/

## 2. Lancer le Blueprint

1. Ouvrir **https://dashboard.render.com/blueprint/new**
2. Connecter le dépôt **assourita/farmer** (branche `main`)
3. Fichier Blueprint : `render.yaml` (racine)
4. **Apply**

Render crée :

| Service | URL typique | Rôle |
|---------|-------------|------|
| `farmer-api` | https://farmer-api.onrender.com | API Django + WhiteNoise |
| `farmer-web` | https://farmer-web.onrender.com | Angular (static) |
| `farmer-db` | (interne) | PostgreSQL |

Au premier démarrage de l’API, `SEED_DEMO=1` charge les comptes démo (`prop.ferme` / `Ferme2026!`, etc.). Les migrations tournent au **démarrage WSGI** (et via `start.sh`) : le dashboard Render peut encore lancer `gunicorn` sans `start.sh`.

Si l’API et Postgres ne sont pas dans la **même région**, l’URL interne `dpg-…` ne se résout pas. Django réécrit alors l’hôte vers `dpg-….oregon-postgres.render.com` (SSL). On peut aussi coller l’**External Database URL** de `farmer-db` dans `DATABASE_URL`.

## 3. Après le premier deploy

- Web : https://farmer-web.onrender.com  
- API docs : https://farmer-api.onrender.com/api/docs/  
- Santé (liveness) : https://farmer-api.onrender.com/healthz/  
- Base : https://farmer-api.onrender.com/readyz/ (`"db": "ok"`)

Si le CORS bloque le web, vérifier que `DJANGO_CORS_ALLOWED_ORIGINS` pointe vers l’hôte `farmer-web`.

## 4. Plans

Le Blueprint utilise le plan **free**. Si Postgres free n’est plus disponible sur votre compte, changez dans `render.yaml` :

```yaml
databases:
  - name: farmer-db
    plan: basic-256mb
```

Puis re-Apply le Blueprint.
