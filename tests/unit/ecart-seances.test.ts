import { describe, expect, it } from 'vitest';
import type { Level, ProgramDay } from '../../src/data/model';
import { applyGapToDay, gapTierOf, longGapLoad, veryLongGapLoad } from '../../src/session/gap';
import { proposeProgression } from '../../src/session/history';
import { day0, ex, sets, session } from './progression-helpers';

// ecart-entre-seances.md (PROVISOIRE) : écart normal / moyen / long / très long, débutant, douleur.
const DAY = 86_400_000;
const load = ex(3, { variantId: 'v', movementId: 'v', repsMin: 8, repsMax: 12, rirTarget: 2, unit: 'reps' });
const eq = { dumbbellWeightsKg: [8, 9, 10, 12], kettlebellWeightsKg: [], platesKg: [] };
const mk = (o = {}) => [0, 1, 2].map((i) => sets('a', 1, { count: 1, variantId: 'v', movementId: 'v', loadKg: 10, reps: 12, rir: 2, targetRir: 2, targetRepsMin: 8, targetRepsMax: 12, echelon: null, setIndex: i, ...o })[0]);
const at = (gapDays: number) => Date.parse(mk()[0].completedAt!) + gapDays * DAY + 1000;
const run = (gapDays: number, level: Level = 'intermediaire', o: object = {}, setOver = {}) =>
  proposeProgression({ exercise: load, sets: mk(setOver), sessions: [session('a', 1)], pregnant: false, variantTags: ['halteres'], equipment: eq, level, now: at(gapDays), ...o });

describe('écart entre séances : paliers', () => {
  it('seuils : intermédiaire 15 / 29 / 57, débutant 11 / 22 / 43', () => {
    expect([14, 15, 28, 29, 56, 57].map((d) => gapTierOf(d, 'intermediaire'))).toEqual(['normal', 'moyen', 'moyen', 'long', 'long', 'tres_long']);
    expect([10, 11, 21, 22, 42, 43].map((d) => gapTierOf(d, 'debutant'))).toEqual(['normal', 'moyen', 'moyen', 'long', 'long', 'tres_long']);
  });
  it('écart court : rien ne change (hausse normale au sommet)', () => {
    const p = run(7);
    expect(p.action).toBe('hausse');
    expect(p.gap).toBeUndefined();
  });
  it('écart moyen : on garde la charge, aucune hausse, texte avec le nombre de jours', () => {
    const p = run(20);
    expect(p).toMatchObject({ action: 'garder', loadKg: 10, reason: 'ecart', gap: { days: 20, tier: 'moyen' } });
    expect(p.text).toBe('Ça fait 20 jours depuis ta dernière séance sur cet exercice : on garde la même charge.');
  });
  it('écart long : texte « plus léger », jamais de hausse', () => {
    const p = run(40);
    expect(p.action).not.toBe('hausse');
    expect(p.gap).toMatchObject({ days: 40, tier: 'long' });
    expect(p.text).toContain('on reprend un peu plus léger');
  });
  it('écart très long : reprise en douceur, comme au début', () => {
    const p = run(90);
    expect(p.action).not.toBe('hausse');
    expect(p.gap?.tier).toBe('tres_long');
    expect(p.text).toContain('on reprend en douceur, comme au début');
  });
  it('long sans cran inférieur utilisable (écart > 15 %) : retombe sur « on garde »', () => {
    const p = run(40, 'intermediaire', { equipment: { dumbbellWeightsKg: [8, 12], kettlebellWeightsKg: [], platesKg: [] } }, { loadKg: 12 });
    expect(p.gap?.tier).toBe('moyen');
    expect(p.text).toContain('on garde la même charge');
  });
  it('débutant : plus prudent (22 jours = long) et jamais de hausse', () => {
    const p = run(25, 'debutant');
    expect(p.gap?.tier).toBe('long');
    expect(p.action).not.toBe('hausse');
  });
  it('douleur à la dernière séance : jamais de hausse, le texte de douleur reste', () => {
    const p = run(20, 'intermediaire', {}, { pain: true });
    expect(p.action).not.toBe('hausse');
    expect(p.reason).toBe('douleur');
    expect(p.text).toContain('Douleur');
    expect(p.gap?.tier).toBe('moyen');
  });
  it('grossesse : aucun changement automatique, texte d’écoute', () => {
    const p = run(60, 'intermediaire', { pregnant: true });
    expect(p.action).not.toBe('hausse');
    expect(p.text).toBe('Ça fait 60 jours : écoute ton corps, avance à ton rythme.');
  });
  it('première fois : pas d’écart', () => {
    expect(proposeProgression({ exercise: load, sets: [], pregnant: false, level: 'intermediaire', now: at(90) }).gap).toBeUndefined();
  });
});

describe('écart entre séances : charges', () => {
  it('long : un cran en dessous (~10 %, jamais plus de 15 %) ; très long : 70 % arrondi au cran', () => {
    expect(longGapLoad(10, [8, 9, 10, 12])).toBe(9);
    expect(longGapLoad(12, [8, 12])).toBeNull();
    expect(longGapLoad(8, [8])).toBeNull();
    expect(veryLongGapLoad(10, [5, 7, 8, 10])).toBe(7);
    expect(veryLongGapLoad(10, [10])).toBe(10);
  });
  it('plan de séance : long -> charge plus basse + aucune montée ; très long -> étalonnage plafonné à la dernière charge', () => {
    const dd: ProgramDay = { dayIndex: 0, label: 'A', exercises: [{ ...load, startLoadKg: 10 }] };
    const input = (gap: number) => ({
      sets: mk(), level: 'intermediaire' as Level, nowMs: at(gap), pregnant: false, loadsFor: () => [5, 7, 8, 9, 10, 12], lastLoad: () => 10,
    });
    expect(applyGapToDay(dd, input(7))).toBe(dd);
    expect(applyGapToDay(dd, input(20)).exercises[0]).toMatchObject({ startLoadKg: 10, reprise: { noRaise: true, calibration: false } });
    expect(applyGapToDay(dd, input(40)).exercises[0]).toMatchObject({ startLoadKg: 9, reprise: { noRaise: true } });
    expect(applyGapToDay(dd, input(90)).exercises[0]).toMatchObject({ startLoadKg: 7, reprise: { calibration: true, maxKg: 10 } });
    expect(applyGapToDay(dd, { ...input(90), pregnant: true })).toBe(dd);
    expect(day0).toBeGreaterThan(0);
  });
});

// ECART-11 (très facile malgré l'écart) et progression-par-muscle.md (MUS-1, MUS-3, MUS-10).
describe('très facile malgré l’écart (réserve 4+ sur le MÊME exercice)', () => {
  const easy = { rir: 4 };
  it('écart 14 j : normal, rien ne change (hausse normale)', () => {
    const p = run(14, 'intermediaire', {}, easy);
    expect(p.action).toBe('hausse');
    expect(p.gap).toBeUndefined();
  });
  it('écart 40 j : la montée n’est PAS annulée, pas de reprise plus légère, texte « on monte les répétitions »', () => {
    const p = run(40, 'intermediaire', {}, easy);
    expect(p.action).toBe('hausse');
    expect(p.gap?.tier).toBe('moyen');
    expect(p.text).not.toContain('plus léger');
    const calm = run(40, 'intermediaire', {}, { rir: 4, reps: 10 }); // pas au sommet : « garder » avec le texte d’écart
    expect(calm.text).toBe('Ça fait 40 jours, mais ta dernière série était très facile : on monte les répétitions.');
  });
  it('écart 70 j (très long) : solution prudente, charge identique, jamais de saut de charge', () => {
    const p = run(70, 'intermediaire', {}, easy);
    expect(p.action).toBe('garder');
    expect(p.loadKg).toBe(10);
    expect(p.text).toBe('Ça fait 70 jours, mais ta dernière série était très facile : on garde la même charge et on monte un peu les répétitions.');
  });
  it('débutant : prudent dès le palier moyen (charge identique)', () => {
    const p = run(25, 'debutant', {}, easy);
    expect(p.action).not.toBe('hausse');
    expect(p.loadKg).toBe(10);
    expect(p.text).toContain('on garde la même charge et on monte un peu les répétitions');
  });
  it('douleur : l’écart ne lève rien, le texte de douleur reste, jamais de hausse (14 / 40 / 70 j)', () => {
    for (const g of [14, 40, 70]) {
      const p = run(g, 'intermediaire', {}, { rir: 4, pain: true });
      expect(p.action).not.toBe('hausse');
      expect(p.text).not.toContain('très facile');
    }
  });
  it('grossesse : texte d’écoute, aucune hausse', () => {
    const p = run(40, 'intermediaire', { pregnant: true }, easy);
    expect(p.action).not.toBe('hausse');
    expect(p.text).toBe('Ça fait 40 jours : écoute ton corps, avance à ton rythme.');
  });
  it('plan : très facile = aucune baisse ni étalonnage (long) ; prudent = charge identique, aucune montée', () => {
    const dd: ProgramDay = { dayIndex: 0, label: 'A', exercises: [{ ...load, startLoadKg: 10 }] };
    const input = (gap: number) => ({ sets: mk(easy), level: 'intermediaire' as Level, nowMs: at(gap), pregnant: false, loadsFor: () => [5, 7, 8, 9, 10, 12], lastLoad: () => 10 });
    expect(applyGapToDay(dd, input(40))).toBe(dd);
    expect(applyGapToDay(dd, input(90)).exercises[0]).toMatchObject({ startLoadKg: 10, reprise: { noRaise: true, calibration: false } });
  });
});

describe('écart par muscle : baisser (MUS-1) ; monter seulement avec le même exercice (MUS-3)', () => {
  const musclesOf = (id: string): string[] => (id === 'v' || id === 'w' ? ['pecs'] : ['dos']);
  const muscles = { main: ['pecs'], musclesOf };
  // Séance d'un AUTRE exercice du même muscle, `daysAgo` jours avant « maintenant ».
  const other = (gap: number, daysAgo: number, o = {}) => [0, 1, 2].map((i) => sets('b', 1 + gap - daysAgo, { count: 1, variantId: 'w', movementId: 'w', loadKg: 20, reps: 17, rir: 4, setIndex: i, echelon: null, ...o })[0]);
  const withOther = (gap: number, daysAgo: number, level: Level = 'intermediaire', o = {}) =>
    proposeProgression({ exercise: load, sets: [...mk(), ...other(gap, daysAgo)], sessions: [session('a', 1)], pregnant: false, variantTags: ['halteres'], equipment: eq, level, now: at(gap), muscles, ...o });
  it('muscle travaillé il y a 5 j avec un autre exercice, celui-ci il y a 40 j : AUCUNE baisse', () => {
    const p = withOther(40, 5);
    expect(p.action).not.toBe('baisse');
    expect(p.action).not.toBe('hausse');
    expect(p.loadKg).toBe(10);
    expect(p.text).toBe('Tu as travaillé ce muscle il y a 5 jours avec un autre exercice : on garde ta charge, mais commence par une série d’essai.');
  });
  it('« 17 répétitions, réserve 4+ » sur un AUTRE exercice du muscle : aucune montée sur celui-ci (rir 2 ici)', () => {
    const own = mk({ reps: 10, rir: 2 }); // pas au sommet : aucune montée à attendre
    const p = proposeProgression({ exercise: load, sets: [...own, ...other(10, 5)], sessions: [session('a', 1)], pregnant: false, variantTags: ['halteres'], equipment: eq, level: 'intermediaire', now: at(10), muscles });
    expect(p.action).toBe('garder');
    expect(p.loadKg).toBe(10);
    expect(withOther(10, 5).action).toBe(run(10).action); // l'autre exercice ne change rien à la décision de celui-ci
  });
  it('exercice nouveau (aucun historique) : étalonnage, jamais plus haut à cause d’un autre exercice', () => {
    const p = proposeProgression({ exercise: ex(3, { variantId: 'n', movementId: 'n' }), sets: other(10, 3), pregnant: false, level: 'intermediaire', now: at(10), muscles: { main: ['pecs'], musclesOf: () => ['pecs'] } });
    expect(p.action).toBe('etalonnage');
    expect(p.gap).toBeUndefined();
  });
  it('même exercice très facile il y a moins de 14 j : montée normale', () => {
    expect(run(7, 'intermediaire', {}, { rir: 4 }).action).toBe('hausse');
  });
  it('muscle longtemps non travaillé (40 j partout) : reprise plus légère ; 70 j : en douceur', () => {
    expect(withOther(40, 40).gap?.tier).toBe('long');
    expect(withOther(70, 70).gap?.tier).toBe('tres_long');
    expect(withOther(40, 35).text).toBe('Ça fait 35 jours que tu n’as pas travaillé ce muscle : on reprend un peu plus léger.');
  });
  it('geste technique / à impact : l’écart exact de l’exercice est gardé (MUS-10)', () => {
    expect(withOther(40, 5, 'intermediaire', { technical: true }).gap?.tier).toBe('long');
  });
  it('plan : muscle récent -> aucune baisse de charge, aucune montée', () => {
    const dd: ProgramDay = { dayIndex: 0, label: 'A', exercises: [{ ...load, startLoadKg: 10 }] };
    const all = [...mk(), ...other(40, 5)];
    const r = applyGapToDay(dd, {
      sets: all, level: 'intermediaire', nowMs: at(40), pregnant: false, loadsFor: () => [5, 7, 8, 9, 10, 12], lastLoad: () => 10, mainOf: () => ['pecs'], musclesOf,
    });
    expect(r.exercises[0]).toMatchObject({ startLoadKg: 10, reprise: { noRaise: true, calibration: false } });
  });
});

describe('ECART-11 : garde-fous du kiné', () => {
  it('une seule série à réserve 4+ ne suffit pas ; au-delà de 90 jours, étalonnage de reprise', () => {
    const one = proposeProgression({ exercise: load, sets: mk({ rir: 4 }).slice(0, 1), sessions: [session('a', 1)], pregnant: false, variantTags: ['halteres'], equipment: eq, level: 'intermediaire', now: at(40) });
    expect(one.text).not.toContain('très facile');
    expect(run(100, 'intermediaire', {}, { rir: 4 }).text).toContain('on reprend en douceur');
  });
  it('geste technique : l’écart exact gagne, pas de « très facile »', () => {
    expect(run(40, 'intermediaire', { technical: true }, { rir: 4 }).text).not.toContain('très facile');
  });
});
