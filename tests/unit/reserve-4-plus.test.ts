// knowledge/reserve-4-plus.md (PROVISOIRE) : réserve 4+ = trop facile, jamais seulement « garde la même charge ».
import { describe, expect, it } from 'vitest';
import { completeSet, NEUTRAL_CONTEXT, startSession, type EngineContext } from '../../src/session/engine';
import { day as dayOf, ex } from './session-helpers';

const exo = (o = {}) => dayOf([ex({ variantId: 'a', sets: 4, repsMin: 8, repsMax: 12, rirTarget: 2, startLoadKg: 15, ...o })]);
const withCran: EngineContext = { ...NEUTRAL_CONTEXT, isCalibration: () => false, availableLoadsKg: () => [10, 12.5, 15, 17.5] };
const noCran: EngineContext = { ...NEUTRAL_CONTEXT, isCalibration: () => false, availableLoadsKg: () => [10, 12.5, 15] };
const set = (d: ReturnType<typeof exo>, ctx: EngineContext, reps: number, rir: number, state = startSession(d, 0)) => completeSet(d, state, { reps, loadKg: 15, rir }, ctx, 1000);

describe('réserve 4+ : séance habituelle (pas d’étalonnage)', () => {
  it.each([[6, 8], [8, 10], [10, 12]])('%i répétitions sur 8-12 : on vise plus de répétitions (%i), jamais seulement « garde »', (reps, target) => {
    for (const ctx of [withCran, noCran]) {
      const r = set(exo(), ctx, reps, 4);
      expect(r.moreReps).toBe(target);
      expect(r.suggestion).toMatchObject({ action: 'garder' });
    }
  });
  it('12 répétitions : cran au-dessus -> la montée sera proposée à la séance suivante (easyUp)', () => {
    const r = set(exo(), withCran, 12, 4);
    expect(r.easyUp).toBe(true);
    expect(r.moreReps).toBeUndefined();
    expect(r.loadTop).toBeUndefined();
  });
  it('12 répétitions, aucun cran au-dessus : options du sommet (loadTop), à CHAQUE série', () => {
    const d = exo();
    const r1 = set(d, noCran, 12, 4);
    expect(r1.loadTop).toBe(true);
    const r2 = set(d, noCran, 12, 4, r1.state);
    expect(r2.loadTop).toBe(true);
    const r3 = set(d, noCran, 12, 4, r2.state);
    expect(r3.loadTop).toBe(true);
  });
  it('réserve 3 : aucun message « très facile »', () => {
    const r = set(exo(), withCran, 8, 3);
    expect(r.moreReps).toBeUndefined();
    expect(r.easyUp).toBeUndefined();
  });
  it('plusieurs séries consécutives à 8 puis 10 : la cible suit les répétitions', () => {
    const d = exo();
    const r1 = set(d, withCran, 8, 4);
    expect(r1.moreReps).toBe(10);
    expect(set(d, withCran, 10, 4, r1.state).moreReps).toBe(12);
  });
  it('plafond (capped), superset : aucune proposition, jamais d’options du sommet', () => {
    const capped = exo({ capped: true });
    expect(set(capped, noCran, 8, 4).moreReps).toBeUndefined();
    expect(set(capped, noCran, 12, 4).loadTop).toBeUndefined();
    const ss = exo({ supersetGroup: 'g' });
    expect(set(ss, noCran, 12, 4).loadTop).toBeUndefined();
  });
  it('grossesse : aucune proposition', () => {
    expect(set(exo(), { ...withCran, pregnant: true }, 8, 4).moreReps).toBeUndefined();
  });
  it('douleur : l’exercice s’arrête, aucune proposition', () => {
    const r = completeSet(exo(), startSession(exo(), 0), { reps: 8, loadKg: 15, rir: 4, pain: true }, withCran, 1000);
    expect(r.moreReps).toBeUndefined();
    expect(r.easyUp).toBeUndefined();
  });
});

describe('réserve 4+ : étalonnage (première fois)', () => {
  const cal: EngineContext = { ...NEUTRAL_CONTEXT, isCalibration: () => true, availableLoadsKg: () => [10, 12.5, 15] };
  it('8 répétitions sur 8-12 à réserve 4+ : on vise plus de répétitions', () => {
    const r = set(exo(), cal, 8, 4);
    expect(r.moreReps).toBe(10);
  });
});

describe('réserve 4+ : exercice sans charge (élastique), dernier échelon : le message revient à chaque série', () => {
  const info = { echelon: 3, calibration: true, ceiling: null, noRaise: false, up: null, down: { echelon: 2, variantId: 'p2' } };
  const ctx: EngineContext = { ...NEUTRAL_CONTEXT, echelonInfo: () => info };
  const d = dayOf([ex({ variantId: 'p3', sets: 4, repsMin: 8, repsMax: 12, rirTarget: 2, startLoadKg: null })]);
  it('série 1, 2 et 3 à 12 répétitions réserve 4+ : loadTop à chaque fois', () => {
    const r1 = completeSet(d, startSession(d, 0), { reps: 12, rir: 4 }, ctx, 1000);
    const r2 = completeSet(d, r1.state, { reps: 12, rir: 4 }, ctx, 2000);
    const r3 = completeSet(d, r2.state, { reps: 12, rir: 4 }, ctx, 3000);
    expect([r1.loadTop, r2.loadTop, r3.loadTop]).toEqual([true, true, true]);
  });
  it('8 répétitions réserve 4+ : plus de répétitions visées', () => {
    expect(completeSet(d, startSession(d, 0), { reps: 8, rir: 4 }, ctx, 1000).moreReps).toBe(10);
  });
});

describe('réserve 4+ : garde-fous (relecteur)', () => {
  it('plafond, superset, reprise : ni easyUp ni moreReps (texte neutre « garde »)', () => {
    for (const d of [exo({ capped: true }), exo({ supersetGroup: 'g' }), exo({ reprise: { calibration: false, noRaise: true, maxKg: null } })]) {
      const hi = set(d, withCran, 12, 4);
      const lo = set(d, withCran, 8, 4);
      expect(hi.easyUp).toBeUndefined();
      expect(lo.moreReps).toBeUndefined();
    }
    expect(set(exo(), { ...withCran, raiseFrozen: () => true }, 12, 4).easyUp).toBeUndefined();
  });
});
