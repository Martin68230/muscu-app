import { expect, test } from '@playwright/test';

// « Toute la semaine » (Profil > Lieu de chaque jour) : captures 375x667 et 430x932, zone tactile >= 44 px.
test('Lieu : toute la semaine', async ({ page }, info) => {
  test.setTimeout(120_000);
  const project = info.project.name;
  await page.addInitScript((t) => { try { localStorage.setItem('muscu.theme', t); } catch { /* ignoré */ } }, project.endsWith('clair') ? 'light' : 'dark');
  await page.goto('./');
  await page.getByText("J'ai 18 ans ou plus.").click();
  await page.getByText("J'ai compris que ce n'est pas un avis médical.").click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Profil', exact: true }).click();
  const sel = page.getByRole('combobox', { name: 'Toute la semaine' });
  await sel.scrollIntoViewIfNeeded();
  const box = await sel.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await sel.selectOption('salle');
  await expect(page.getByRole('group', { name: 'Lieu du lundi' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.getByRole('group', { name: 'Lieu de chaque jour' }).screenshot({ path: `screenshots/${project}/lieu-semaine.png` });
});
