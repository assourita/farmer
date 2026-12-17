#!/usr/bin/env bash
# Démarrage Render : préparation de la base puis gunicorn.
set -o errexit
set -o pipefail

python manage.py prepare_database
# Les processus gunicorn n'ont plus à refaire cette étape.
export DATABASE_PREPARED=1

exec gunicorn config.wsgi:application --bind "0.0.0.0:${PORT:-8000}" --workers 2 --timeout 120
