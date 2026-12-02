// Bug « Bascule du bassin 30 s » (02/12/2026) : une fiche de schéma `gainage` dont le geste est dynamique (monter / descendre,
// relever, enrouler, alterner) recevait le maintien chronométré de TEMPS.gainage. Garde-fou : seul un vrai isométrique
// (GAINAGE_HOLD_IDS) peut avoir un maintien en secondes ; tout le reste de schéma `gainage` est en répétitions.
// @ts-ignore -- types Node absents du tsconfig de l'app ; ce fichier ne tourne que sous Vitest (Node)
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIXED_DOSE, GAINAGE_HOLD_IDS, TEMPS } from '../../src/generator/config';

const ROOT = 'knowledge/exercices';
const walk = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e: { isDirectory(): boolean; name: string }) =>
    e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith('.md') ? [`${d}/${e.name}`] : []);

interface Raw { id: string; consignes: string; reperes: string }
const GAINAGE: Raw[] = walk(ROOT).flatMap((f) => {
  const t = readFileSync(f, 'utf8');
  if (!/^schema: gainage$/m.test(t)) return [];
  const section = (h: string) => (t.split(new RegExp(`^## ${h}.*$`, 'm'))[1] ?? '').split(/^## /m)[0];
  return [{ id: /^id: (.+)$/m.exec(t)![1].trim(), consignes: section('Consignes'), reperes: section('Repères de dosage') }];
});
const HOLD_WORDS = /tiens|tenir|maintiens|maintenir|garde la position|reste immobile|immobile/i;

describe('cohérence type de dose / texte des fiches de schéma gainage', () => {
  it('trouve les fiches de gainage', () => expect(GAINAGE.length).toBeGreaterThan(50));

  it('GAINAGE_HOLD_IDS et FIXED_DOSE désignent des fiches existantes, sans recouvrement', () => {
    const ids = new Set(GAINAGE.map((g) => g.id));
    for (const id of GAINAGE_HOLD_IDS) expect(ids.has(id), `${id} absent de knowledge/exercices`).toBe(true);
    for (const id of GAINAGE_HOLD_IDS) expect(FIXED_DOSE[id], `${id} : maintien ET dose fixe`).toBeUndefined();
  });

  it('une fiche au maintien chronométré a des consignes de tenue, pas de répétitions', () => {
    for (const g of GAINAGE.filter((x) => GAINAGE_HOLD_IDS.includes(x.id))) {
      expect(HOLD_WORDS.test(g.consignes), `${g.id} : consignes sans tenue`).toBe(true);
      expect(/répétitions? /i.test(g.reperes) && !/maintien/i.test(g.reperes) && !/secondes/i.test(g.reperes), `${g.id} : repères en répétitions`).toBe(false);
    }
  });

  it('une fiche au maintien chronométré n’est pas un mouvement dynamique (consignes monter / descendre)', () => {
    for (const g of GAINAGE.filter((x) => GAINAGE_HOLD_IDS.includes(x.id))) {
      expect(/enroule|répétitions? /i.test(g.consignes), `${g.id} : maintien prescrit pour un mouvement dynamique`).toBe(false);
    }
  });

  it('toute autre fiche de gainage est dosée en répétitions, et ses repères ne parlent pas de secondes de maintien', () => {
    expect(TEMPS.gainage_reps.unit).toBe('reps');
    for (const g of GAINAGE.filter((x) => !GAINAGE_HOLD_IDS.includes(x.id) && !FIXED_DOSE[x.id])) {
      expect(/\d+ à \d+ secondes|\d+ secondes de maintien|maintiens? de \d+/i.test(g.reperes), `${g.id} : repères en secondes pour une dose en répétitions`).toBe(false);
    }
  });

  it('bascule du bassin : répétitions (jamais 30 s)', () => {
    expect(GAINAGE_HOLD_IDS).not.toContain('bascule-du-bassin');
    expect(GAINAGE.find((g) => g.id === 'bascule-du-bassin')!.reperes).toMatch(/répétitions/);
  });
});
