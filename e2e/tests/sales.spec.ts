import { expect, test } from '@playwright/test';
import { login, quickSale } from './helpers';

test('vente rapide : commande, livraison et facture en une fois', async ({ page }) => {
  await login(page, 'gerant.ferme');
  await quickSale(page);
  await expect(page.getByText(/facture\s+FC-/i).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Envoyer par WhatsApp' })).toBeVisible();
});
