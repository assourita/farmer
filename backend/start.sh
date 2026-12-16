#!/usr/bin/env bash
# Démarrage Render : migrate (+ seed démo) puis gunicorn.
set -o errexit
set -o pipefail

echo "==> migrate"
python -c "import django,os; os.environ.setdefault('DJANGO_SETTINGS_MODULE','config.settings'); django.setup(); from django.conf import settings; print('==> db host:', settings.DATABASES['default'].get('HOST'))"
python manage.py migrate --noinput

python - <<'PY'
import os, django
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()
from django.contrib.auth import get_user_model
from django.core.management import call_command

User = get_user_model()
seed = os.getenv("SEED_DEMO", "").strip().lower() in {"1", "true", "yes", "on"}
missing = not User.objects.filter(username="prop.ferme").exists()
if seed or (os.getenv("RENDER") and missing):
    print("==> Seeding demo platform…")
    call_command("seed_demo_platform")
print("==> db ok, users:", User.objects.count())
print("==> demo prop.ferme:", User.objects.filter(username="prop.ferme").exists())
PY

exec gunicorn config.wsgi:application --bind "0.0.0.0:${PORT:-8000}" --workers 2 --timeout 120
