// Bug du 28/11/2026 : fourchette 5-10, 17 répétitions à 4+ en réserve -> l'app disait « Garde la même charge ».
// Règle : knowledge/load-calibration.md « Série nettement trop légère » (coach 28/11/2026, PROVISOIRE).
import { describe, expect, it } from 'vitest';
import { completeSet, markPain, NEUTRAL_CONTEXT, startSession, type EngineContext } from '../../src/session/engine';
import { proposeProgression } from '../../src/session/history';
import { day, ex } from './session-helpers';
import { sets } from './progression-helpers';

const T0 = 0;
const cal: EngineContext = { ...NEUTRAL_CONTEXT, isCalibration: () => true, availableLoadsKg: () => [4, 6, 8, 10, 12, 14] };
const d = day([ex({ variantId: 'a', sets: 4, repsMin: 5, repsMax: 10, rirTarget: 2, startLoadKg: 8 })]);
const first = (reps: number, rir: number, c: EngineContext = cal, dd = d) => completeSet(dd, startSession(dd, T0), { reps, loadKg: 8, rir }, c, T0 + 1000);

describe('entre séries (étalonnage) : série nettement trop légère', () => {
  it('cas signalé : 17 répétitions à 4+ sur 5-10 -> hausse dès la série suivante', () => {
    const r = first(17, 4);
    expect(r.suggestion).toMatchObject({ action: 'hausse', loadKg: 10 });
    expect(r.waitClean).toBeUndefined();
  });

  it('encore nettement trop léger : 2e hausse permise, puis plus aucune', () => {
    const r1 = first(17, 4);
    const r2 = completeSet(d, r1.state, { reps: 15, loadKg: 10, rir: 4 }, cal, T0 + 2000);
    expect(r2.suggestion).toMatchObject({ action: 'hausse', loadKg: 12 });
    const r3 = completeSet(d, r2.state, { reps: 15, loadKg: 12, rir: 4 }, cal, T0 + 3000);
    expect(r3.suggestion).toMatchObject({ action: 'garder', loadKg: 12 });
  });

  it('technique lourd : une seule hausse par séance', () => {
    const dt = day([ex({ variantId: 'squat-barre', movementId: 'developpe-couche-barre', sets: 4, repsMin: 5, repsMax: 10, rirTarget: 2, startLoadKg: 8 })]);
    // 10 -> 12 kg = +20 % : dans le plafond des techniques lourds (8 -> 10 kg = +25 % serait refusé).
    const r1 = completeSet(dt, startSession(dt, T0), { reps: 17, loadKg: 10, rir: 4 }, cal, T0 + 1000);
    expect(r1.suggestion).toMatchObject({ action: 'hausse', loadKg: 12 });
    const r2 = completeSet(dt, r1.state, { reps: 15, loadKg: r1.suggestion!.loadKg, rir: 4 }, cal, T0 + 2000);
    expect(r2.suggestion?.action).toBe('garder');
  });

  it('au haut de la fourchette sans le dépasser de 3 : on attend la 2e série propre, avec le texte « on montera »', () => {
    const r = first(11, 4);
    expect(r.suggestion).toMatchObject({ action: 'garder', loadKg: 8 });
    expect(r.waitClean).toBe(true);
  });

  it('dans la fourchette : on garde, sans promettre de monter', () => {
    const r = first(8, 2);
    expect(r.suggestion).toMatchObject({ action: 'garder', loadKg: 8 });
    expect(r.waitClean).toBeUndefined();
  });

  it('17 répétitions mais réserve 3 : pas de hausse rapide', () => {
    expect(first(17, 3).suggestion?.action).toBe('garder');
  });

  it('en dessous de la fourchette : baisse', () => {
    expect(first(4, 1).suggestion).toMatchObject({ action: 'baisse', loadKg: 6 });
  });

  it('douleur : arrêt, aucune hausse', () => {
    const r = markPain(d, startSession(d, T0), { zone: 'genou', reps: 17, loadKg: 8 }, cal, T0 + 1000);
    expect(r.suggestion).toBeNull();
    expect(r.state.skipped).toContain(0);
  });

  it('plafond, grossesse, gel douleur, superset : jamais de hausse', () => {
    const capped = day([ex({ variantId: 'a', sets: 4, repsMin: 5, repsMax: 10, startLoadKg: 8, capped: true })]);
    expect(first(17, 4, cal, capped).suggestion?.action).toBe('garder');
    expect(first(17, 4, { ...cal, pregnant: true }).suggestion?.action).toBe('garder');
    expect(first(17, 4, { ...cal, raiseFrozen: () => true }).suggestion?.action).toBe('garder');
    expect(first(17, 4, { ...cal, raiseFrozen: () => true }).waitClean).toBeUndefined();
    const sup = day([
      ex({ variantId: 'a', supersetGroup: 'g', sets: 2, repsMin: 5, repsMax: 10, startLoadKg: 8 }),
      ex({ variantId: 'b', supersetGroup: 'g', sets: 2 }),
    ]);
    expect(first(17, 4, cal, sup).suggestion?.action).toBe('garder');
  });
});

describe('séance suivante après un étalonnage', () => {
  const load = ex({ variantId: 'v', sets: 3, repsMin: 5, repsMax: 10, rirTarget: 2 });
  const eq = { dumbbellWeightsKg: [8, 10, 12], kettlebellWeightsKg: [], platesKg: [] };
  const base = { exercise: load, pregnant: false, variantTags: ['halteres'], equipment: eq, level: 'intermediaire' as const, now: Date.parse('2026-09-03T10:00:00.000Z') };
  const mk = (rows: { loadKg: number; reps: number; rir: number; pain?: boolean }[]) =>
    rows.map((o, i) => ({
      ...sets('c', 1, { count: 1, variantId: 'v', movementId: 'v', targetRir: 2, targetRepsMin: 5, targetRepsMax: 10, echelon: null, setIndex: i, isCalibration: true, ...o })[0],
      id: `c${i}`,
    }));

  it('dernière charge encore nettement trop légère (17 à 4+) -> un cran au-dessus', () => {
    const p = proposeProgression({ ...base, sets: mk([{ loadKg: 8, reps: 17, rir: 4 }, { loadKg: 10, reps: 16, rir: 4 }, { loadKg: 10, reps: 15, rir: 4 }]) });
    expect(p).toMatchObject({ action: 'hausse', loadKg: 12 });
  });

  it('dernière charge dans la fourchette : on garde', () => {
    const p = proposeProgression({ ...base, sets: mk([{ loadKg: 8, reps: 17, rir: 4 }, { loadKg: 10, reps: 9, rir: 2 }, { loadKg: 10, reps: 8, rir: 2 }]) });
    expect(p.action).toBe('garder');
  });

  it('débutant : règle des 2 séances au sommet, « encore une séance »', () => {
    const p = proposeProgression({ ...base, level: 'debutant', sets: mk([{ loadKg: 10, reps: 17, rir: 4 }, { loadKg: 10, reps: 16, rir: 4 }, { loadKg: 10, reps: 15, rir: 4 }]) });
    expect(p).toMatchObject({ action: 'garder', reason: 'attente' });
  });

  it('douleur à la dernière séance : pas de hausse', () => {
    const p = proposeProgression({ ...base, sets: mk([{ loadKg: 10, reps: 17, rir: 4 }, { loadKg: 10, reps: 16, rir: 4 }, { loadKg: 10, reps: 15, rir: 4, pain: true }]) });
    expect(p.action).not.toBe('hausse');
  });
});
