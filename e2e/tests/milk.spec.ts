import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('le gérant saisit la traite du troupeau et voit le lait à vendre', async ({ page }) => {
  await login(page, 'gerant.ferme');
  await page.goto('/app/milk');
  await page.getByRole('button', { name: 'Nouvelle traite' }).click();

  const form = page.locator('form.drawer-form').filter({ hasText: 'Enregistrer la traite' });
  await form.getByRole('button', { name: 'Soir' }).click();
  await form.getByRole('button', { name: 'Chèvres' }).click();
  await form.locator('input[formcontrolname="animals_milked"]').fill('6');
  await form.locator('input[formcontrolname="quantity_l"]').fill('9,5');
  await form.locator('input[formcontrolname="home_use_l"]').fill('2');
  await expect(form.getByText('7,5 L')).toBeVisible();
  await form.getByRole('button', { name: 'Enregistrer la traite' }).click();

  await expect(page.getByText(/Traite enregistrée : 9,5 L, dont 7,5 L à vendre/).first()).toBeVisible();
  await expect(page.getByRole('cell', { name: '6 chèvres' })).toBeVisible();
});

test('le propriétaire consulte le lait sans pouvoir saisir', async ({ page }) => {
  await login(page, 'prop.ferme');
  await page.goto('/app/milk');
  await expect(page.getByRole('heading', { name: 'Production de lait' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nouvelle traite' })).toHaveCount(0);
});
