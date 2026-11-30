import { expect, test, type Page } from '@playwright/test';

// « Remplacer cet exercice » dans le lecteur : lien, feuille de propositions, exercice remplacé (« Remplace … »). Captures 375x667 sombre et 430x932 clair.

async function checkPhoneRules(page: Page) {
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push('défilement horizontal');
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=file])')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.width < 44 || r.height < 44) out.push(`zone tactile trop petite (${Math.round(r.width)}x${Math.round(r.height)}) : ${el.textContent?.trim() || el.getAttribute('aria-label')}`);
    }
    for (const el of document.querySelectorAll<HTMLElement>('input, select, textarea')) {
      if (parseFloat(getComputedStyle(el).fontSize) < 16) out.push(`texte de saisie < 16 px : ${el.id || el.tagName}`);
    }
    return out;
  });
  expect(problems).toEqual([]);
}

/** Tout ce qui sert à valider la série doit se voir sans défiler : de l'en-tête au bouton du bas. */
async function expectFits(page: Page, sels: string[]) {
  const miss = await page.evaluate((list) => {
    const head = document.querySelector('.player-head')!.getBoundingClientRect();
    const foot = document.querySelector('.player-foot')!.getBoundingClientRect();
    const out: string[] = [];
    for (const q of list) {
      const el = document.querySelector(q);
      if (!el) { out.push('absent ' + q); continue; }
      const r = el.getBoundingClientRect();
      const inFoot = q.startsWith('.player-foot');
      if (r.top < head.bottom - 1 || (!inFoot && r.bottom > foot.top + 1) || r.bottom > window.innerHeight) out.push(q + ' hors écran');
    }
    return out;
  }, sels);
  expect(miss).toEqual([]);
}

async function shot(page: Page, name: string, project: string) {
  await checkPhoneRules(page);
  await page.screenshot({ path: `screenshots/${project}/remplacer-${name}.png` });
}

test('Lecteur : remplacer un exercice', async ({ page }, info) => {
  test.skip(!['se-sombre', 'max-clair'].includes(info.project.name), 'quota : captures iPhone SE sombre et grand iPhone clair seulement');
  test.setTimeout(240_000);
  const project = info.project.name;
  const theme = project.endsWith('clair') ? 'light' : 'dark';
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`erreur : ${e.message}`));
  await page.addInitScript((t) => {
    try { localStorage.setItem('muscu.theme', t); } catch { /* ignoré */ }
  }, theme);

  // ----- Profil créé par l'interface, puis jour de séance fabriqué -----
  await page.goto('./');
  await page.getByText("J'ai 18 ans ou plus.").click();
  await page.getByText("J'ai compris que ce n'est pas un avis médical.").click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Créer mon programme' }).click();
  await page.getByRole('button', { name: '2', exact: true }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'dimanche' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: '45 min' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: /À la maison/ }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('group', { name: 'Maison' }).getByLabel('Banc plat').check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: /Intermédiaire/ }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: /Prise de muscle/ }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await page.getByRole('button', { name: "Aller à l'accueil" }).click();
  await expect(page.getByRole('button', { name: 'Voir la séance' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Voir la séance' }).click({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Commencer la séance' }).click();
  const warm = page.getByRole('button', { name: 'Échauffement fait' });
  await warm.waitFor({ timeout: 10_000 });
  await warm.click();
  // Premier exercice remplaçable de la séance (sinon on passe au suivant).
  const link = page.getByRole('button', { name: 'Remplacer cet exercice' });
  for (let k = 0; k < 6 && !(await link.isVisible().catch(() => false)); k++) {
    await page.getByRole('button', { name: 'Passer cet exercice' }).click();
    await page.getByRole('button', { name: 'Passer l’exercice' }).click();
  }
  await expect(link).toBeVisible();
  await shot(page, 'lien', project);
  await link.click();
  const sheet = page.getByRole('dialog', { name: 'Remplacer cet exercice' });
  await expect(sheet).toBeVisible();
  const before = ((await sheet.getByText(/^À la place de /).textContent()) ?? '').replace(/^À la place de /, '').replace(/. Même muscle.*$/, '').trim();
  await expect(sheet.getByText('Recherche…')).toBeHidden({ timeout: 10_000 });
  await shot(page, 'propositions', project);
  const opt = sheet.locator('.replace-opt').first();
  if (await opt.count()) {
    const name = (await opt.locator('strong').textContent())?.trim() ?? '';
    await opt.click();
    await expect(page.locator('.ex-info h1')).toHaveText(name);
    await expect(page.getByText('Remplace ' + before)).toBeVisible();
    await shot(page, 'remplace', project);
    // Rechargement : le remplacement est gardé dans la séance (hors-ligne, IndexedDB).
    await page.reload();
    await page.getByRole('button', { name: /Reprendre/ }).first().click({ timeout: 10_000 }).catch(() => undefined);
    await expect(page.locator('.ex-info h1')).toHaveText(name, { timeout: 10_000 });
  }
  expect(problems).toEqual([]);
});
