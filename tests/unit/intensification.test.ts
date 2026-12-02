// knowledge/intensification-au-sommet.md (PROVISOIRE) : au sommet et nettement trop facile, techniques au choix au lieu de « garder » seul.
import { describe, expect, it } from 'vitest';
import type { Level, SetLog, WorkoutSession } from '../../src/data/model';
import { proposeProgression, type ProgressionInput } from '../../src/session/history';
import { INTENS_TEXT, intensifyOptions, intensSignal, type IntensInput } from '../../src/session/intensification';
import { PROGRESSION_TEXT } from '../../src/session/messages';
import { completeSet, NEUTRAL_CONTEXT, startSession, type EngineContext } from '../../src/session/engine';
import { day as dayOf, ex } from './session-helpers';

let n = 0;
function log(o: Partial<SetLog> & { sessionId: string; completedAt: string }): SetLog {
  n++;
  return {
    id: `i${n}`, ownerId: 'u', createdAt: o.completedAt, updatedAt: o.completedAt, rev: 1, deletedAt: null, syncedAt: null,
    movementId: 'm', variantId: 'v', exerciseIndex: 0, setIndex: n, targetRepsMin: 5, targetRepsMax: 10, targetRir: 2,
    reps: 17, loadKg: 15, rir: 4, pain: false, comment: '', isWarmup: false, ...o,
  } as SetLog;
}
const day = (d: number) => `2026-11-${String(d).padStart(2, '0')}T10:00:00.000Z`;
const sess = (id: string, d: number, over: Partial<SetLog> = {}) =>
  Array.from({ length: 3 }, (_, i) => log({ ...over, sessionId: id, completedAt: new Date(Date.parse(day(d)) + i * 60_000).toISOString() }));
const row = (id: string, d: number): WorkoutSession =>
  ({ id, status: 'faite', startedAt: day(d), endedAt: day(d), plannedDate: day(d).slice(0, 10), deletedAt: null, endReason: null }) as unknown as WorkoutSession;

const exo = ex({ variantId: 'v', movementId: 'm', sets: 3, repsMin: 5, repsMax: 10, rirTarget: 2 });
const eq = { dumbbellWeightsKg: [5, 10, 12.5, 15], kettlebellWeightsKg: [], platesKg: [] };
const base = (sets: SetLog[], o: Partial<ProgressionInput> = {}): ProgressionInput => ({
  exercise: exo, sets, sessions: [row('a', 1)], pregnant: false, variantTags: ['halteres'], equipment: eq, level: 'intermediaire' as Level, ficheSchema: 'poussee_h', now: Date.parse('2026-11-03T10:00:00.000Z'), ...o,
});
const opt = (o: Partial<IntensInput> = {}): IntensInput => ({
  level: 'intermediaire', movementId: 'm', schema: 'poussee_h', technical: false, adapted: false, superset: false, jump: false, tags: ['halteres'], perSide: false,
  loadKg: 15, loads: [5, 10, 12.5, 15], easierVersion: false, inSession: false, ...o,
});
const kinds = (o: Partial<IntensInput> = {}) => intensifyOptions(opt(o)).map((x) => x.kind);

describe('intensifyOptions (INT-9, INT-10, INT-15, INT-16)', () => {
  it('haltères au dernier cran, intermédiaire : descente lente, pause, dégressive (dans cet ordre)', () => {
    expect(kinds()).toEqual(['tempo', 'pause', 'degressive']);
  });
  it('débutant ou pendant l’étalonnage : jamais de dégressive (INT-8)', () => {
    expect(kinds({ level: 'debutant' })).toEqual(['tempo', 'pause']);
    expect(kinds({ inSession: true })).toEqual(['tempo', 'pause']);
  });
  it('technique, case de sécurité, superset, sauts : rien (INT-15)', () => {
    for (const o of [{ technical: true }, { adapted: true }, { superset: true }, { jump: true }]) expect(kinds(o)).toEqual([]);
  });
  it('barre : ni pause ni dégressive ; traction : pas de dégressive (INT-2, INT-9)', () => {
    expect(kinds({ tags: ['barre', 'disques'] })).toEqual(['tempo']);
    expect(kinds({ tags: ['barre_traction'], loadKg: null, easierVersion: true })).toEqual(['tempo', 'pause']);
  });
  it('[kine] poids libres : pas de dégressive au-dessus de la tête, charnière, squat, fente, rowing, schéma inconnu ; charnière sans pause', () => {
    for (const schema of ['poussee_v', 'squat', 'fente', 'tirage_h']) expect(kinds({ schema })).toEqual(['tempo', 'pause']);
    expect(kinds({ schema: undefined })).toEqual(['tempo']);
    expect(kinds({ schema: 'charniere' })).toEqual(['tempo']);
    expect(kinds({ schema: 'poussee_v', tags: ['machine'] })).toEqual(['tempo', 'pause', 'degressive']);
  });
  it('swing kettlebell et anneaux : rien / pas de dégressive', () => {
    expect(kinds({ movementId: 'swing-a-la-kettlebell', tags: ['kettlebell'] })).toEqual([]);
    expect(kinds({ tags: ['anneaux'], loadKg: null, loads: [], easierVersion: true })).toEqual(['tempo', 'pause']);
  });
  it('INT-20 : phase lente et position de pause selon le schéma', () => {
    const labels = (schema: string | undefined, tags: string[] = ['machine']) => intensifyOptions(opt({ schema, tags })).filter((o) => o.kind !== 'degressive').map((o) => o.label);
    expect(labels('poussee_h')).toEqual(['Descente lente', 'Pause en bas']);
    expect(labels('tirage_h')).toEqual(['Retour lent', 'Pause en haut']);
    expect(labels('tirage_v')).toEqual(['Descente lente', 'Pause en haut']);
    expect(labels('anti_rotation')).toEqual(['Montée lente', 'Pause en haut']);
    expect(labels('cheville_mollet')).toEqual(['Descente lente', 'Pause en haut']);
    expect(labels('rotation')).toEqual(['Effort lent']);
    expect(labels('charniere')).toEqual(['Descente lente']);
    expect(labels('squat', ['barre', 'disques'])).toEqual(['Descente lente']);
    expect(labels(undefined)).toEqual(['Effort lent']);
    for (const schema of ['gainage', 'porte', 'mobilite', 'cardio', 'saut']) expect(kinds({ schema })).toEqual([]);
    for (const o of intensifyOptions(opt({ schema: 'squat' }))) if (o.kind === 'pause') expect(o.text).toMatch(/respirer/);
  });
  it('unilatéral chargé : pas de dégressive (INT-9)', () => {
    expect(kinds({ perSide: true })).toEqual(['tempo', 'pause']);
  });
  it('cran inférieur trop proche (< 10 %) ou trop loin (> 40 %) : pas de dégressive (INT-10)', () => {
    expect(kinds({ loads: [14, 15] })).toEqual(['tempo', 'pause']);
    expect(kinds({ loads: [5, 15] })).toEqual(['tempo', 'pause']);
  });
  it('poids du corps : dégressive vers la version plus facile seulement si elle existe (INT-16b)', () => {
    expect(kinds({ tags: [], loadKg: null, loads: [], easierVersion: true })).toEqual(['tempo', 'pause', 'degressive']);
    expect(kinds({ tags: [], loadKg: null, loads: [], easierVersion: false })).toEqual(['tempo', 'pause']);
  });
  it('signal : réserve 4+ et haut de la fourchette sur toutes les séries, sans douleur (INT-14)', () => {
    expect(intensSignal([{ reps: 17, rir: 4, pain: false }], 10)).toBe(true);
    expect(intensSignal([{ reps: 17, rir: 3, pain: false }], 10)).toBe(false);
    expect(intensSignal([{ reps: 17, rir: 4, pain: true }], 10)).toBe(false);
    expect(intensSignal([], 10)).toBe(false);
  });
});

describe('proposeProgression au sommet (cas de l’utilisateur : 17 répétitions sur 5-10, réserve 4+, plus d’haltère plus lourd)', () => {
  it('propose des techniques au choix, sans changer la charge', () => {
    const p = proposeProgression(base(sess('a', 1)));
    expect(p).toMatchObject({ action: 'garder', reason: 'sommet', loadKg: 15, text: INTENS_TEXT.title });
    expect(p.intensify?.map((o) => o.kind)).toEqual(['tempo', 'pause', 'degressive']);
  });
  it('réserve 3 seulement : « garder » comme avant, sans options', () => {
    const p = proposeProgression(base(sess('a', 1, { rir: 3 })));
    expect(p).toMatchObject({ reason: 'sommet', text: PROGRESSION_TEXT.sommet });
    expect(p.intensify).toBeUndefined();
  });
  it('douleur à la dernière séance, grossesse, plafond : aucune option (gels)', () => {
    expect(proposeProgression(base(sess('a', 1, { pain: true }))).intensify).toBeUndefined();
    expect(proposeProgression(base(sess('a', 1), { pregnant: true })).intensify).toBeUndefined();
    expect(proposeProgression(base(sess('a', 1), { exercise: { ...exo, capped: true } })).intensify).toBeUndefined();
  });
  it('un cran au-dessus existe : la hausse normale passe avant', () => {
    expect(proposeProgression(base(sess('a', 1, { loadKg: 12.5 })))).toMatchObject({ action: 'hausse', loadKg: 15 });
  });
});

describe('étalonnage pendant la séance : loadTop', () => {
  const cal: EngineContext = { ...NEUTRAL_CONTEXT, isCalibration: () => true, availableLoadsKg: () => [10, 12.5, 15] };
  const d = dayOf([ex({ variantId: 'a', sets: 4, repsMin: 5, repsMax: 10, rirTarget: 2, startLoadKg: 15 })]);
  it('17 répétitions à réserve 4+ au plus lourd : charge gardée et loadTop', () => {
    const r = completeSet(d, startSession(d, 0), { reps: 17, loadKg: 15, rir: 4 }, cal, 1000);
    expect(r.suggestion).toMatchObject({ action: 'garder', loadKg: 15 });
    expect(r.loadTop).toBe(true);
  });
  it('un cran au-dessus existe, ou réserve 3, ou plafond : pas de loadTop', () => {
    expect(completeSet(d, startSession(d, 0), { reps: 17, loadKg: 12.5, rir: 4 }, cal, 1000).loadTop).toBeUndefined();
    expect(completeSet(d, startSession(d, 0), { reps: 17, loadKg: 15, rir: 3 }, cal, 1000).loadTop).toBeUndefined();
    const capped = dayOf([ex({ variantId: 'a', sets: 4, repsMin: 5, repsMax: 10, rirTarget: 2, startLoadKg: 15, capped: true })]);
    expect(completeSet(capped, startSession(capped, 0), { reps: 17, loadKg: 15, rir: 4 }, cal, 1000).loadTop).toBeUndefined();
  });
});

describe('exercice à élastique, 8-12, réserve 4+, dernier échelon (bug iPhone 01/12/2026)', () => {
  const elastic = { schema: 'tirage_h', tags: ['elastique'], loadKg: null, loads: [] as number[], inSession: true };
  it('intermédiaire pendant la séance : descente lente et pause proposées, jamais de dégressive', () => {
    expect(kinds(elastic)).toEqual(['tempo', 'pause']);
  });
  it('débutant : exclu en amont par inSessionOptions (INT-8 / INT-14), donc le message honnête « série facile » remplace « garde-la »', () => {
    expect(intensifyOptions(opt({ ...elastic, level: 'debutant' })).map((x) => x.kind)).toEqual(['tempo', 'pause']); // filtré en amont (inSessionOptions)
    expect(PROGRESSION_TEXT.sommetVersionFacile).not.toMatch(/garde-la/);
    expect(PROGRESSION_TEXT.sommetVersionFacile).toMatch(/facile/);
    expect(INTENS_TEXT.elastiqueAstuce).toMatch(/Mon matériel/);
  });
  it('moteur : 10 répétitions à réserve 4 sur 8-12, sans échelon au-dessus : garder, echelonTop et loadTop', () => {
    const d = dayOf([ex({ variantId: 'e', movementId: 'm', sets: 2, repsMin: 8, repsMax: 12, rirTarget: 2 })]);
    const info = { echelon: 3, calibration: true, ceiling: null, noRaise: false, up: null, down: { echelon: 2, variantId: 'e2' } };
    const ctx: EngineContext = { ...NEUTRAL_CONTEXT, echelonInfo: () => info };
    const r = completeSet(d, startSession(d, 0), { reps: 12, rir: 4 }, ctx, 1000);
    expect(r.suggestion?.action).toBe('garder');
    expect(r.echelonTop).toBe(true);
    expect(r.loadTop).toBe(true);
  });
});
