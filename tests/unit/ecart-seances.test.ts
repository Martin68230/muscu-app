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
