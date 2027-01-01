import { expect, test } from '@playwright/test';
import { login, logout } from './helpers';

test('la livraison passe du gérant au coursier puis revient au gérant', async ({ page }) => {
  await login(page, 'gerant.ferme');
  await page.goto('/app/deliveries');
  await page.getByRole('button', { name: 'Nouvelle livraison' }).click();
  const create = page.locator('form.drawer-form').filter({ hasText: 'Confier la livraison' });
  await create.locator('select[formcontrolname="customer"]').selectOption({ index: 1 });
  const product = create.getByLabel('Produit');
  const eggs = await product.locator('option', { hasText: /œuf|oeuf/i }).first().getAttribute('value');
  await product.selectOption(eggs!);
  await create.getByLabel('Quantité, plateaux').fill('2');
  await create.locator('.price input').fill('100');
  await expect(create.getByText('6 000 FCFA')).toBeVisible();
  await create.getByRole('button', { name: 'Confier la livraison' }).click();
  const done = page.getByText(/Livraison LV\S+ confiée à/);
  await expect(done).toBeVisible();
  const number = (await done.textContent())!.match(/LV\S+/)![0];

  await logout(page);
  await login(page, 'coursier.ferme');
  await expect(page).toHaveURL(/\/app\/courier$/);
  const mission = page.locator('article').filter({ hasText: number });
  await mission.getByRole('button', { name: 'J’enlève les produits' }).click();
  await page.getByRole('button', { name: 'Je pars avec ces produits' }).click();
  await expect(page.getByText('Produits enlevés. Bonne route.')).toBeVisible();
  await mission.getByRole('button', { name: 'Livraison faite' }).click();
  await page.getByLabel('Remis, plateaux').fill('1');
  await page.getByLabel('Remis, œufs').fill('20');
  await page.getByLabel('Perdu, œufs').fill('4');
  await page.getByLabel('Cause de la perte').fill('Casse sur la route');
  await expect(page.getByText('À rapporter à la ferme : 6 œufs')).toBeVisible();
  await page.getByLabel('Argent encaissé (FCFA)').fill('5000');
  await page.getByRole('button', { name: 'Confirmer la livraison' }).click();
  await expect(page.getByText('Livraison confirmée. Le gérant va vérifier.')).toBeVisible();

  await logout(page);
  await login(page, 'gerant.ferme');
  await page.goto('/app/deliveries');
  await page.getByRole('row').filter({ hasText: number }).click();
  await page.getByRole('button', { name: 'Vérifier et clôturer' }).click();
  await page.getByRole('button', { name: 'Clôturer la livraison' }).click();
  await expect(page.getByText(/clôturée : retours en stock/)).toBeVisible();

  await logout(page);
  await login(page, 'prop.ferme');
  await page.goto('/app/deliveries');
  const row = page.getByRole('row').filter({ hasText: number });
  await expect(row).toContainText('5 000');
  await expect(page.getByRole('button', { name: 'Nouvelle livraison' })).toHaveCount(0);
});

test('un message WhatsApp collé devient un rapport, puis une collecte', async ({ page }) => {
  await login(page, 'gerant.ferme');
  await page.goto('/app/journal');
  await page.getByRole('button', { name: 'Nouveau rapport' }).click();
  await page.getByLabel('Message de l’employé').fill('Œufs collectés : 145\nŒufs cassés : 4\nPoules malades : 2');
  await expect(page.getByText('Chiffres reconnus')).toBeVisible();
  await page.getByLabel('Nom', { exact: true }).fill('Moussa Test');
  await page.getByRole('button', { name: 'Enregistrer le rapport' }).click();

  await page.getByRole('button', { name: 'Valider', exact: true }).click();
  await expect(page.getByText('Rapport validé.')).toBeVisible();
  await page.getByRole('link', { name: 'Saisir la collecte' }).first().click();
  const form = page.locator('form.drawer-form').filter({ hasText: 'Enregistrer la collecte' });
  await expect(form.locator('input[formcontrolname="quantity"]')).toHaveValue('145');
  await expect(form.locator('input[formcontrolname="broken"]')).toHaveValue('4');
  await form.locator('select[formcontrolname="batch"]').selectOption({ index: 1 });
  await form.getByRole('button', { name: 'Enregistrer la collecte' }).click();
  await expect(page.getByText(/Collecte enregistrée/)).toBeVisible();

  await page.goto('/app/journal');
  await page.getByRole('button', { name: /Moussa Test/ }).click();
  await expect(page.getByText('Reporté')).toHaveCount(2);
});

test('une dépense du gérant attend l’accord du propriétaire', async ({ page }) => {
  await login(page, 'gerant.ferme');
  await page.goto('/app/treasury');
  await page.getByRole('button', { name: 'Sortie' }).click();
  const form = page.locator('form.drawer-form').filter({ hasText: 'Montant' }).first();
  await form.locator('input[formcontrolname="amount_xof"]').fill('1500');
  await form.locator('input[formcontrolname="notes"]').fill('Réparation abreuvoir');
  await form.locator('button[type="submit"]').click();
  await expect(page.getByText(/envoyée au propriétaire/)).toBeVisible();

  await logout(page);
  await login(page, 'prop.ferme');
  await page.goto('/app/approvals');
  const row = page.locator('.rw').filter({ hasText: '1 500 FCFA' });
  await row.getByRole('button', { name: 'Approuver' }).click();
  await expect(page.getByText(/Accord donné : 1\s500 FCFA/)).toBeVisible();
});

test('le propriétaire déclare un paiement d’abonnement, l’administrateur le confirme', async ({ page }) => {
  await login(page, 'platform.admin');
  await expect(page).toHaveURL(/\/platform$/);
  await page.goto('/platform/farms/new');
  await page.getByLabel('Nom de la ferme *').fill('Ferme Essai');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByLabel('Nom complet *').fill('Awa Essai');
  await page.getByLabel('Téléphone principal *').fill('+22370000011');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.locator('input[formcontrolname="owner_username"]').fill('awa.essai');
  await page.locator('input[formcontrolname="owner_password"]').fill('Provisoire2026!');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Créer la ferme' }).click();
  await expect(page.getByRole('heading', { name: 'Ferme Ferme Essai créée' })).toBeVisible();

  await logout(page);
  await login(page, 'awa.essai', 'Provisoire2026!');
  await expect(page).toHaveURL(/\/app\/profile/);
  await page.locator('input[type="password"]').nth(0).fill('Provisoire2026!');
  await page.locator('input[type="password"]').nth(1).fill('NouveauCode2026!');
  if ((await page.locator('input[type="password"]').count()) > 2) {
    await page.locator('input[type="password"]').nth(2).fill('NouveauCode2026!');
  }
  await page.locator('form').filter({ has: page.locator('input[type="password"]') }).locator('button[type="submit"]').click();
  await expect(page.getByText(/mot de passe/i).first()).toBeVisible();
  await page.waitForTimeout(1000);
  await page.goto('/app/subscription');
  await expect(page.locator('.rw').filter({ hasText: 'Mensuel' })).toContainText(/15\s000 FCFA par mois/);
  await page.locator('.rw').filter({ hasText: 'Annuel' }).getByRole('button', { name: 'Choisir' }).click();
  await expect(page.getByText(/150\s000 FCFA/).last()).toBeVisible();
  await page.getByLabel('Référence du paiement').fill('OM-7788');
  await page.getByRole('button', { name: 'J’ai payé' }).click();
  await expect(page.getByText(/Paiement déclaré/)).toBeVisible();

  await logout(page);
  await login(page, 'platform.admin');
  await page.goto('/platform/payments');
  await page.getByRole('row').filter({ hasText: 'OM-7788' }).getByRole('button', { name: 'Confirmer' }).click();
  await expect(page.getByText('Abonnement de Ferme Essai prolongé.')).toBeVisible();
});

test('le propriétaire crée le compte d’un coursier', async ({ page }) => {
  await login(page, 'prop.ferme');
  await page.goto('/app/team');
  await page.getByRole('button', { name: 'Ajouter un compte' }).click();
  const form = page.locator('form.drawer-form').filter({ hasText: 'Créer le compte' });
  await form.locator('select[formcontrolname="role"]').selectOption('COURIER');
  await form.locator('input[formcontrolname="first_name"]').fill('Seydou');
  await form.locator('input[formcontrolname="last_name"]').fill('Essai');
  await form.getByRole('button', { name: 'Créer le compte' }).click();
  await expect(page.getByText('Mot de passe provisoire :')).toBeVisible();
});

test('le coursier ne voit que ses missions', async ({ page }) => {
  await login(page, 'coursier.ferme');
  for (const path of ['/app/treasury', '/app/animals', '/app/spaces/manager', '/app/approvals']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/app\/courier$/);
  }
});

test('le gérant décide du prix du litre de lait', async ({ page }) => {
  await login(page, 'gerant.ferme');
  await page.goto('/app/milk');
  await page.getByRole('button', { name: 'Prix du litre' }).click();
  await page.getByLabel('Prix du litre (FCFA)').fill('600');
  await page.getByRole('button', { name: 'Enregistrer le prix' }).click();
  await expect(page.getByText('Prix du lait : 600 FCFA le litre.')).toBeVisible();
  await expect(page.locator('.kpi-row').getByText('600 FCFA le litre')).toBeVisible();
});
