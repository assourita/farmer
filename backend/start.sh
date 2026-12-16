#!/usr/bin/env bash
# Démarrage Render : migrate (+ seed) puis gunicorn.
set -o errexit
set -o pipefail

echo "==> migrate"
python -c "import django,os; os.environ.setdefault('DJANGO_SETTINGS_MODULE','config.settings'); django.setup(); from django.conf import settings; print('==> db host:', settings.DATABASES['default'].get('HOST'))"
python manage.py migrate --noinput

if [ "${SEED_DEMO:-}" = "1" ] || [ "${SEED_DEMO:-}" = "true" ]; then
  echo "==> Seeding demo platform…"
  if ! python manage.py seed_demo_platform; then
    echo "==> WARNING: seed_demo_platform failed" >&2
  fi
fi

python -c "import django,os; os.environ.setdefault('DJANGO_SETTINGS_MODULE','config.settings'); django.setup(); from django.contrib.auth import get_user_model; from django.db import connection; connection.ensure_connection(); print('==> db ok, users:', get_user_model().objects.count())"

exec gunicorn config.wsgi:application --bind "0.0.0.0:${PORT:-8000}" --workers 2 --timeout 120
