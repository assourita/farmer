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
