#!/usr/bin/env bash
# Build / migrate Render (API Django).
set -o errexit
set -o pipefail

pip install --upgrade pip
pip install -r requirements/base.txt

python manage.py collectstatic --no-input
python manage.py migrate --noinput

if [ "${SEED_DEMO:-}" = "1" ] || [ "${SEED_DEMO:-}" = "true" ]; then
  python manage.py seed_demo_platform || true
fi
