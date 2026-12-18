import { defineConfig, devices } from '@playwright/test';
import { join } from 'node:path';

/**
 * Parcours de bout en bout : vrai serveur Django (base SQLite jetable,
 * ferme démo) + application Angular servie par `ng serve`.
 *
 *   cd e2e && npm ci && npx playwright install chromium && npm test
 *
 * PYTHON : interpréteur du backend (défaut « python »).
 * E2E_CHANNEL=chrome : utiliser le Chrome installé au lieu de Chromium.
 */
const python = process.env.PYTHON || 'python';
const backend = join(__dirname, '..', 'backend');
const db = join(__dirname, '.tmp', 'e2e.sqlite3');

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4311',
    locale: 'fr-FR',
    trace: 'off',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
    channel: process.env.E2E_CHANNEL || undefined,
  },
  webServer: [
    {
      command: `"${python}" e2e_server.py`,
      cwd: join(__dirname),
      url: 'http://127.0.0.1:8011/healthz/',
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        USE_SQLITE: 'True',
        SQLITE_PATH: db,
        DJANGO_DEBUG: 'True',
        BACKEND_DIR: backend,
        PYTHONUTF8: '1',
        PUBLIC_API_URL: 'http://127.0.0.1:8011',
      },
    },
    {
      command: 'npx ng serve --host 127.0.0.1 --port 4311 --proxy-config ../e2e/proxy.e2e.json',
      cwd: join(__dirname, '..', 'web'),
      url: 'http://127.0.0.1:4311',
      timeout: 300_000,
      reuseExistingServer: false,
    },
  ],
});
