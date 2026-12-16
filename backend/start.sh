#!/usr/bin/env bash
# Démarrage Render : migrate (+ seed démo optionnel) puis gunicorn.
set -o errexit
set -o pipefail

python manage.py migrate --noinput

if [ "${SEED_DEMO:-}" = "1" ] || [ "${SEED_DEMO:-}" = "true" ]; then
  echo "==> Seeding demo platform…"
  if ! python manage.py seed_demo_platform; then
    echo "==> WARNING: seed_demo_platform failed (login démo peut être indisponible)" >&2
  fi
fi

# Align API region with DB when possible; log user count for diagnose
python -c "import django,os; os.environ.setdefault('DJANGO_SETTINGS_MODULE','config.settings'); django.setup(); from django.contrib.auth import get_user_model; print('==> users:', get_user_model().objects.count())" || true

exec gunicorn config.wsgi:application --bind "0.0.0.0:${PORT:-8000}" --workers 2 --timeout 120
