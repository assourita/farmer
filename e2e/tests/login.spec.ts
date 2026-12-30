import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('mot de passe faux : message clair, pas de session', async ({ page }) => {
  await page.goto('/login');
  await page.locator('input[formcontrolname="username"]').fill('gerant.ferme');
  await page.locator('input[formcontrolname="password"]').fill('mauvais-mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('le gérant se connecte et arrive dans son espace', async ({ page }) => {
  await login(page, 'gerant.ferme');
  await expect(page.locator('h1').first()).toBeVisible();
});

test('les pages internes demandent une connexion', async ({ page }) => {
  await page.goto('/app/invoices');
  await expect(page).toHaveURL(/\/login/);
});

test('l’application s’ouvre directement sur la connexion', async ({ page }) => {
  for (const path of ['/', '/une-page-inconnue']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible();
  }
});

test('déjà connecté, l’adresse du site ouvre l’espace', async ({ page }) => {
  await login(page, 'prop.ferme');
  await page.goto('/');
  await expect(page).toHaveURL(/\/app\/spaces\/owner/);
});
