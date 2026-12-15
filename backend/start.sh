#!/usr/bin/env bash
# Démarrage Render : migrate (+ seed démo optionnel) puis gunicorn.
set -o errexit
set -o pipefail

python manage.py migrate --noinput

if [ "${SEED_DEMO:-}" = "1" ] || [ "${SEED_DEMO:-}" = "true" ]; then
  python manage.py seed_demo_platform || true
fi

exec gunicorn config.wsgi:application --bind "0.0.0.0:${PORT:-8000}" --workers 2 --timeout 120
