#!/usr/bin/env bash
# Build Angular pour Render Static Site.
set -o errexit
set -o pipefail

API_HOST="${API_HOST:-}"
if [ -z "$API_HOST" ] && [ -n "${API_SERVICE_HOST:-}" ]; then
  API_HOST="$API_SERVICE_HOST"
fi
# fromService property=host → hostname sans schéma
API_HOST="${API_HOST:-farmer-api-556r.onrender.com}"
API_HOST="${API_HOST#https://}"
API_HOST="${API_HOST#http://}"
API_HOST="${API_HOST%%/*}"

API_URL="https://${API_HOST}/api"

cat > src/environments/environment.prod.ts <<EOF
export const environment = {
  production: true,
  apiUrl: '${API_URL}',
};
EOF

echo "Building web with apiUrl=${API_URL}"
npm ci
npx ng build --configuration=production
