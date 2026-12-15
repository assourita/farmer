#!/usr/bin/env bash
# Build Render (API Django) — pas de migrate ici : le DNS Postgres
# interne n'est pas résolvable pendant le build.
set -o errexit
set -o pipefail

pip install --upgrade pip
pip install -r requirements/base.txt

python manage.py collectstatic --no-input
