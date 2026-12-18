import { expect, test } from '@playwright/test';
import { login, pickFirst } from './helpers';

test('l’ouvrier saisit une collecte d’œufs en plateaux', async ({ page }) => {
  await login(page, 'ouvrier.ferme');
  await page.goto('/app/eggs');
  await page.getByRole('button', { name: 'Nouvelle collecte' }).click();

  const form = page.locator('form.drawer-form').filter({ hasText: 'Enregistrer la collecte' });
  await pickFirst(page, form.locator('select[formcontrolname="batch"]'));
  await form.getByRole('button', { name: 'Plateaux' }).click();
  await form.locator('input[formcontrolname="trays_count"]').fill('7');
  await form.locator('input[formcontrolname="broken"]').fill('3');
  await form.getByRole('button', { name: 'Enregistrer la collecte' }).click();

  await expect(page.getByText(/collecte|enregistr/i).first()).toBeVisible();
  await expect(form).toBeHidden();
});
