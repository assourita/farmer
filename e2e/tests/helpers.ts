import { expect, type Page } from '@playwright/test';

/** Mot de passe des comptes de la ferme démo (backend/apps/farms/demo_seed.py). */
export const DEMO_PASSWORD = 'Ferme2026!';

export async function login(page: Page, username: string, password = DEMO_PASSWORD) {
  await page.goto('/login');
  await page.locator('input[formcontrolname="username"]').fill(username);
  await page.locator('input[formcontrolname="password"]').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/(app|platform)(\/|$)/, { timeout: 30_000 });
}

/** Ferme la session en cours pour passer à un autre compte. */
export async function logout(page: Page) {
  await page.evaluate(() => localStorage.clear());
}

/** Choisit la première option non vide et active d'un <select>. */
export async function pickFirst(page: Page, select: ReturnType<Page['locator']>) {
  await expect(select.locator('option:not([value=""]):not([disabled])').first()).toBeAttached();
  const value = await select
    .locator('option:not([value=""]):not([disabled])')
    .first()
    .getAttribute('value');
  await select.selectOption(value!);
}

/** Vente rapide comptant d'un article : laisse une facture client à encaisser. */
export async function quickSale(page: Page, price = '2500') {
  await page.goto('/app/sales');
  await page.getByRole('button', { name: 'Vente rapide' }).click();
  const drawer = page.locator('form.drawer-form').filter({ hasText: 'Valider la vente' });
  await pickFirst(page, drawer.locator('label', { hasText: 'Client' }).locator('select'));
  await pickFirst(page, drawer.locator('.line select').first());
  await drawer.locator('.line-nums input').nth(0).fill('1');
  await drawer.locator('.line-nums input').nth(1).fill(price);
  await drawer.getByRole('button', { name: 'Valider la vente' }).click();
  await expect(page.getByText('Vente enregistrée', { exact: true })).toBeVisible();
}
