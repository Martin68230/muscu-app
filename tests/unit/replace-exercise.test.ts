// « Remplacer cet exercice » (src/session/replace.ts) : propositions sûres, blocages, superset défait, reprise du moteur.
import { describe, expect, it } from 'vitest';
import type { PlannedExercise, ProgramDay } from '../../src/data/model';
import { generateProgram, toProgramDays } from '../../src/generator';
import { MAIN_EXERCISE_SLOTS, TECHNICAL_CAP_FICHES } from '../../src/generator/config';
import { buildCtx, levelIdx } from '../../src/generator/context';
import type { GeneratorInput } from '../../src/generator/types';
import { buildSteps, replaceExerciseState, startSession, endWarmup } from '../../src/session/engine';
import { applyReplacement, replaceBlockOf, replacementOptions, REPLACE_MAX_OPTIONS, type ReplaceInput } from '../../src/session/replace';
import { FICHES, mk } from './generator-helpers';

const byId = new Map(FICHES.map((f) => [f.id, f]));

function weekOf(input: GeneratorInput): ProgramDay[] {
  const r = generateProgram(input);
  if (!r.ok) throw new Error('programme');
  return toProgramDays(r.program).filter((d) => d.exercises.some((e) => e.role !== 'cardio'));
}
const base = (input: GeneratorInput, days: ProgramDay[], dayIndex: number, index: number, o: Partial<ReplaceInput> = {}): ReplaceInput => ({
  day: days[dayIndex], index, ctx: buildCtx(input, days[dayIndex].place ? { place: days[dayIndex].place } : {}), pool: FICHES, week: { days, dayIndex },
  workSetsDone: 0, painExercises: [], sessionPainZones: [], painFrozen: () => false, symptomFrozen: false, ...o,
});
/** Exercices remplaçables de la semaine (jour, index) qui ont au moins une proposition. */
function replaceable(input: GeneratorInput, days: ProgramDay[]): { d: number; i: number; n: number }[] {
  const out: { d: number; i: number; n: number }[] = [];
  days.forEach((day, d) => day.exercises.forEach((_e, i) => {
    const n = replacementOptions(base(input, days, d, i)).length;
    if (n) out.push({ d, i, n });
  }));
  return out;
}

const SALLE = mk({ level: 'intermediaire', days: 3, dur: 60, goal: 'muscle', profile: 'F', place: 'salle' });
const DEB_MAISON = mk({ level: 'debutant', days: 3, dur: 45, goal: 'muscle', profile: 'A0', extraTags: ['halteres', 'elastique', 'barre_traction'] });

describe('replacementOptions', () => {
  it('salle : propositions sûres, même muscle principal, jamais plus difficile ni plus technique, pas de doublon dans la séance', () => {
    const days = weekOf(SALLE);
    const found = replaceable(SALLE, days);
    expect(found.length).toBeGreaterThan(0);
    for (const { d, i } of found) {
      const day = days[d];
      const orig = day.exercises[i];
      const of = byId.get(orig.movementId)!;
      const opts = replacementOptions(base(SALLE, days, d, i));
      expect(opts.length).toBeLessThanOrEqual(REPLACE_MAX_OPTIONS);
      for (const o of opts) {
        const f = byId.get(o.ficheId)!;
        expect(day.exercises.some((e) => e.movementId === o.ficheId)).toBe(false);
        expect(f.musclesPrincipaux).toContain(of.musclesPrincipaux[0]);
        expect(levelIdx(f.niveauMin)).toBeLessThanOrEqual(levelIdx(of.niveauMin));
        if (!TECHNICAL_CAP_FICHES.includes(of.id)) expect(TECHNICAL_CAP_FICHES).not.toContain(o.ficheId);
        expect(o.exercise.sets).toBeLessThanOrEqual(orig.sets);
        expect(o.exercise.startLoadKg).toBeNull();
        expect(o.exercise.supersetGroup).toBeNull();
        expect(o.exercise.capped).toBeFalsy();
        expect(o.exercise.adaptation ?? null).toBeNull();
      }
      // Classement : même mouvement d'abord, puis une fiche absente du reste de la semaine avant une fiche déjà ailleurs.
      const rank = opts.map((o) => (o.sameMove ? 0 : 2) + (o.inWeek ? 1 : 0));
      expect(rank).toEqual([...rank].sort((a, b) => a - b));
    }
  });

  it('débutant à la maison : jamais un exercice technique (règle 23), jamais plus difficile', () => {
    const days = weekOf(DEB_MAISON);
    for (const { d, i } of replaceable(DEB_MAISON, days)) {
      for (const o of replacementOptions(base(DEB_MAISON, days, d, i))) {
        expect(TECHNICAL_CAP_FICHES).not.toContain(o.ficheId);
        expect(byId.get(o.ficheId)!.niveauMin).toBe('debutant');
      }
    }
  });

  it('gel douleur, douleur notée dans la séance, zone gênée : candidats retirés', () => {
    const days = weekOf(SALLE);
    const { d, i } = replaceable(SALLE, days)[0];
    expect(replacementOptions(base(SALLE, days, d, i, { painFrozen: () => true }))).toEqual([]);
    const opts = replacementOptions(base(SALLE, days, d, i));
    const zoneOf = Object.keys(byId.get(opts[0].ficheId)!.securite.zones)[0];
    if (zoneOf) {
      for (const o of replacementOptions(base(SALLE, days, d, i, { sessionPainZones: [zoneOf] }))) expect(Object.keys(byId.get(o.ficheId)!.securite.zones)).not.toContain(zoneOf);
    }
  });

  it('re-choix : l\'original et le remplaçant courant ne sont jamais reproposés', () => {
    const days = weekOf(SALLE);
    const { d, i } = replaceable(SALLE, days)[0];
    const orig = days[d].exercises[i];
    const first = replacementOptions(base(SALLE, days, d, i))[0];
    const day2 = applyReplacement(days[d], i, { ...first.exercise, replacedFrom: orig });
    const again = replacementOptions(base(SALLE, days.map((x, j) => (j === d ? day2 : x)), d, i, { original: orig }));
    for (const o of again) expect([orig.movementId, first.ficheId]).not.toContain(o.ficheId);
  });
});

describe('replaceBlockOf', () => {
  const ex = (o: Partial<PlannedExercise> = {}): PlannedExercise => ({ movementId: 'x', variantId: 'v', sets: 3, repsMin: 8, repsMax: 12, restSec: 90, supersetGroup: null, warmupSets: [], slot: 'tirage_1', ...o } as unknown as PlannedExercise);
  const day = (e: PlannedExercise): ProgramDay => ({ label: 'A', exercises: [e] } as unknown as ProgramDay);
  const blk = (e: PlannedExercise, o: Partial<Parameters<typeof replaceBlockOf>[0]> = {}) =>
    replaceBlockOf({ day: day(e), index: 0, workSetsDone: 0, painExercises: [], symptomFrozen: false, known: () => true, ...o });
  it('pas de bouton : cardio, correctif, commencé, douleur, symptôme, adapté / plafonné / reprise', () => {
    expect(blk(ex())).toBeNull();
    expect(blk(ex({ role: 'cardio', slot: 'cardio' } as never))).toBe('cardio');
    expect(blk(ex({ slot: 'correctif' } as never))).toBe('correctif');
    expect(blk(ex(), { workSetsDone: 1 })).toBe('commence');
    expect(blk(ex(), { painExercises: [0] })).toBe('douleur');
    expect(blk(ex(), { symptomFrozen: true })).toBe('symptome');
    expect(blk(ex({ capped: true }))).toBe('adapte');
    expect(blk(ex({ adaptation: 'x' } as never))).toBe('adapte');
    expect(blk(ex({ reprise: { calibration: true, noRaise: true, maxKg: null } }))).toBe('adapte');
    expect(blk(ex(), { known: () => false })).toBe('inconnu');
  });
  it('les exercices principaux restent remplaçables (même emplacement)', () => {
    expect(MAIN_EXERCISE_SLOTS.length).toBeGreaterThan(0);
    expect(blk(ex({ slot: MAIN_EXERCISE_SLOTS[0] } as never))).toBeNull();
  });
});

describe('applyReplacement + moteur', () => {
  const e = (id: string, g: string | null = null, sets = 3): PlannedExercise =>
    ({ movementId: id, variantId: `${id}-v`, sets, repsMin: 8, repsMax: 12, restSec: 90, supersetGroup: g, warmupSets: [], slot: 'tirage_1', rirTarget: 2, unit: 'reps', role: 'accessoire' } as unknown as PlannedExercise);
  const day: ProgramDay = { label: 'A', exercises: [e('a'), e('b', 'p'), e('c', 'p'), e('d')] } as unknown as ProgramDay;

  it('superset défait : le partenaire se fait seul', () => {
    const next = applyReplacement(day, 1, e('z', 'p', 2));
    expect(next.exercises[1].movementId).toBe('z');
    expect(next.exercises[1].supersetGroup).toBeNull();
    expect(next.exercises[2].supersetGroup).toBeNull();
    expect(next.exercises[0]).toBe(day.exercises[0]);
  });

  it('reprise à la 1re étape de l\'exercice remplacé, rien de perdu avant', () => {
    let st = endWarmup(day, startSession(day, 0));
    const steps = buildSteps(day.exercises);
    st = { ...st, step: steps.findIndex((s) => s.exercise === 1) };
    const next = applyReplacement(day, 1, e('z', null, 2));
    const r = replaceExerciseState(day, next, st, 1);
    const ns = buildSteps(next.exercises);
    expect(ns[r.step].exercise).toBe(1);
    expect(ns.slice(0, r.step).every((s) => s.exercise === 0)).toBe(true);
    expect(r.rest).toBeNull();
    // Exercice plus loin dans la séance : l'étape courante (exercice 0, série 2) est conservée.
    const st2 = { ...st, step: 1 };
    const r2 = replaceExerciseState(day, applyReplacement(day, 3, e('y')), st2, 3);
    expect(r2.step).toBe(1);
  });
});
