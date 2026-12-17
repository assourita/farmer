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
| `farmer-api` | https://farmer-api-556r.onrender.com | API Django + WhiteNoise |
| `farmer-web` | https://farmer-web.onrender.com | Angular (static) |
| `farmer-db` | (interne) | PostgreSQL |

À chaque démarrage, `manage.py prepare_database` (appelé par `start.sh`, ou par WSGI
si Render lance `gunicorn` directement) :

1. applique les migrations ;
2. désactive les comptes démo qui ont encore le mot de passe public ;
3. crée l'administrateur plateforme décrit par `PLATFORM_ADMIN_*`, s'il n'existe pas.

Si l’API et Postgres ne sont pas dans la **même région**, l’URL interne `dpg-…` ne se résout pas. Django réécrit alors l’hôte vers `dpg-….oregon-postgres.render.com` (SSL). On peut aussi coller l’**External Database URL** de `farmer-db` dans `DATABASE_URL`.

## 3. Après le premier deploy

- Web : https://farmer-web.onrender.com  
- API docs : https://farmer-api-556r.onrender.com/api/docs/  
- Santé (liveness) : https://farmer-api-556r.onrender.com/healthz/  
- Base : https://farmer-api-556r.onrender.com/readyz/ (`"db": "ok"`)

Si le CORS bloque le web, vérifier que `DJANGO_CORS_ALLOWED_ORIGINS` pointe vers l’hôte `farmer-web`.

## 4. Avant de mettre cette version en ligne

Les variables `sync: false` ne sont pas créées sur un service existant : il faut les
ajouter dans **Render → farmer-api → Environment**.

1. **Créer votre accès.** `PLATFORM_ADMIN_USERNAME`, `PLATFORM_ADMIN_EMAIL` et
   `PLATFORM_ADMIN_PASSWORD` (long et unique). Il faudra le changer à la première
   connexion. Supprimez ensuite `PLATFORM_ADMIN_PASSWORD` de Render.
2. **Vérifier `SEED_DEMO`** : `0`, ou variable supprimée.
3. Déployer, puis contrôler `/readyz/` et la connexion.

Les comptes démo sont alors désactivés, leurs données restent. Pour reprendre un
compte démo à votre nom, changez son mot de passe **avant** le déploiement, ou
réactivez-le ensuite depuis `/admin/` avec l'administrateur plateforme.

Toutes les sessions ouvertes devront se reconnecter une fois.

## 5. Passage en production

L'offre gratuite ne convient pas à de vraies données
(<https://render.com/docs/free>) :

| Limite gratuite | Conséquence | À faire |
|---|---|---|
| Base expirée 30 jours après création, supprimée 14 jours plus tard | **Perte des données** | Offre payante pour la base |
| Aucune sauvegarde | Pas de retour en arrière | Offre payante, puis **tester une restauration** |
| API en veille après 15 minutes | Démarrage d'une minute ou plus | Offre payante pour l'API |
| Ports 25, 465 et 587 bloqués | Pas de courriel sur ces ports | Offre payante, ou fournisseur acceptant le port 2525 (`EMAIL_PORT=2525`) |

**Région.** L'API est à Francfort et la base en Oregon : chaque requête traverse
l'Atlantique. Une région ne se change pas après création. Créez la nouvelle base à
Francfort, transférez les données (`pg_dump` puis `pg_restore`), mettez à jour
`DATABASE_URL`, vérifiez, et seulement ensuite supprimez l'ancienne.

**Courriels.** Sans `EMAIL_HOST`, « Mot de passe oublié » invite à demander un mot de
passe provisoire au propriétaire ou à l'administrateur de la ferme.

**Alertes.** `SENTRY_DSN` active le suivi des erreurs, sans mots de passe ni contenu
des requêtes.

**Fichiers.** Le disque de Render est effacé à chaque déploiement. L'application
n'envoie pas encore de photo ; prévoir un stockage externe avant d'ajouter cette
fonction.
