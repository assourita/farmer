import { expect, test } from '@playwright/test';
import { login, quickSale } from './helpers';

// Chaque test crée sa facture client (vente rapide du gérant), puis le comptable encaisse.
test.beforeEach(async ({ page }) => {
  await login(page, 'gerant.ferme');
  await quickSale(page, '5000');
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
});

test('le comptable encaisse une facture client', async ({ page }) => {
  await login(page, 'compta.ferme');
  await page.goto('/app/invoices');
  await page.getByLabel('Type').selectOption('CUSTOMER');

  const pay = page.getByRole('button', { name: 'Encaisser', exact: true }).first();
  await expect(pay).toBeVisible();
  await pay.click();

  const form = page.locator('form.drawer-form').filter({ hasText: 'Mode de paiement' });
  await form.locator('input[formcontrolname="amount_xof"]').fill('1000');
  await form.locator('select[formcontrolname="method"]').selectOption('CASH');
  await form.getByRole('button', { name: 'Confirmer' }).click();

  await expect(page.getByText(/Paiement enregistré sur/)).toBeVisible();
});

test('lien de paiement Mobile Money en mode test', async ({ page, context }) => {
  await login(page, 'compta.ferme');
  await page.goto('/app/invoices');
  await page.getByLabel('Type').selectOption('CUSTOMER');

  await page.getByRole('button', { name: 'Lien de paiement' }).first().click();
  const form = page.locator('form.drawer-form').filter({ hasText: 'Créer le lien de paiement' });
  await form.getByLabel('Wave').check();
  await form.locator('input[formcontrolname="amount_xof"]').fill('500');
  await form.getByRole('button', { name: 'Créer le lien de paiement' }).click();

  await expect(page.getByText(/Mode test/)).toBeVisible();
  const href = await page.getByRole('link', { name: 'Ouvrir le lien' }).getAttribute('href');
  expect(href).toBeTruthy();

  // Le client paie sur la page simulée ; la facture passe au statut payé côté serveur.
  const checkout = await context.newPage();
  await checkout.goto(href!);
  await checkout.getByRole('button', { name: 'Payer' }).click();
  await expect(checkout.getByText('Payé', { exact: true })).toBeVisible();
  await checkout.close();

  await expect(page.getByRole('dialog').getByText('Payé', { exact: true })).toBeVisible({ timeout: 20_000 });
});
