import { expect, test, type Page } from '@playwright/test';

// Mes lieux (préréglages de lieu, 28/11/2026) : création de « Chez Paul » avec une poulie, choix du samedi dans la liste déroulante.
// Captures WebKit 375x667 et 430x932 ; contrôles des règles 25 à 31 (pas de défilement horizontal, zones >= 44 px, saisie >= 16 px).

async function checkPhoneRules(page: Page) {
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push('défilement horizontal');
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=file]), select, label.check')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'checkbox') continue;
      if (r.width < 44 || r.height < 44) out.push(`zone tactile trop petite (${Math.round(r.width)}x${Math.round(r.height)}) : ${el.textContent?.trim().slice(0, 30) || el.getAttribute('aria-label') || el.tagName}`);
    }
    for (const el of document.querySelectorAll<HTMLElement>('input, select, textarea')) {
      if (parseFloat(getComputedStyle(el).fontSize) < 16) out.push(`texte de saisie < 16 px : ${el.id || el.tagName}`);
    }
    return out;
  });
  expect(problems).toEqual([]);
}

test('Mes lieux : créer un lieu et le choisir un jour', async ({ page }, info) => {
  test.setTimeout(120_000);
  const project = info.project.name;
  const theme = project.endsWith('clair') ? 'light' : 'dark';
  await page.addInitScript((t) => { try { localStorage.setItem('muscu.theme', t); } catch { /* ignoré */ } }, theme);
  await page.goto('./');
  await page.getByText("J'ai 18 ans ou plus.").click();
  await page.getByText("J'ai compris que ce n'est pas un avis médical.").click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Profil', exact: true }).click();
  await page.getByRole('button', { name: 'Choisir un lieu par jour' }).click();
  await page.getByRole('button', { name: 'Ajouter un lieu' }).click();
  await page.getByLabel('Nom du lieu').fill('Chez Paul');
  await page.getByRole('group', { name: 'Ajouter un lieu' }).getByLabel('Poulie', { exact: true }).check();
  await checkPhoneRules(page);
  await page.getByRole('group', { name: 'Ajouter un lieu' }).screenshot({ path: `screenshots/${project}/mes-lieux-editeur.png` });
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('combobox', { name: 'Lieu du samedi' }).selectOption({ label: 'Chez Paul' });
  await expect(page.getByText(/matériel commun à : Maison, Chez Paul/)).toBeVisible();
  await page.getByRole('group', { name: 'Lieu de chaque jour' }).scrollIntoViewIfNeeded();
  await checkPhoneRules(page);
  await page.getByRole('group', { name: 'Lieu de chaque jour' }).screenshot({ path: `screenshots/${project}/mes-lieux-jours.png` });
  await page.getByRole('group', { name: 'Mes lieux' }).screenshot({ path: `screenshots/${project}/mes-lieux-liste.png` });
});
