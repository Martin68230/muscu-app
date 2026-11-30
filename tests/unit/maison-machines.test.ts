// Mes lieux : machines d'un lieu « maison » perso (avis kiné du 28/11/2026, knowledge/machines-etiquettes.md §6). Cochées = proposées les jours de
// maison ; jamais en grossesse / post-partum ; règle 23 liée à la nature du lieu (jamais de matériel spécialisé à la maison) ; sans machine : inchangé.
import { describe, expect, it } from 'vitest';
import type { DayPlace } from '../../src/data/model';
import { generateProgram, type GenProgram } from '../../src/generator';
import { buildCtx } from '../../src/generator/context';
import { PLACE_PRESETS } from '../../src/generator/day-places';
import type { GeneratorInput } from '../../src/generator/types';
import { LEVELS, mk, type MkOpts } from './generator-helpers';

const MACHINE = ['machine', 'poulie', 'machine_cardio'];
const usesMachine = (p: GenProgram) => p.sessions.some((s) => s.exercises.some((e) => e.tags.some((t) => MACHINE.includes(t))));
const sig = (p: GenProgram) => JSON.stringify(p.sessions.map((s) => [s.label, s.weekday, s.exercises.map((e) => [e.ficheId, e.variantNom, e.sets])]));

function gen(o: MkOpts, dp: DayPlace[] | undefined, homeMachines?: string[], extraTags: string[] = []): { input: GeneratorInput; p: GenProgram } {
  const input = mk(o);
  if (dp) input.profile.dayPlaces = dp;
  input.equipment.tags = [...input.equipment.tags, ...extraTags];
  if (homeMachines) input.equipment.homeMachines = homeMachines;
  const r = generateProgram(input);
  if (!r.ok) throw new Error(`pas de programme : ${r.code}`);
  return { input, p: r.program };
}
const WITH = ['poulie', 'machine'];

describe('lieu maison avec machines', () => {
  it('poulie et machine cochées : des exercices à la poulie / à la machine sont proposés les jours de maison', () => {
    const { p } = gen({ profile: 'C', level: 'intermediaire', days: 3, goal: 'muscle', dur: 60 }, PLACE_PRESETS.toutMaison, WITH, WITH);
    expect(usesMachine(p)).toBe(true);
  });
  it('maison sans machine : programme inchangé (homeMachines absent ou vide ; poulie cochée dans l\'ancien matériel sans lieu perso)', () => {
    for (const level of LEVELS) {
      const o: MkOpts = { profile: 'C', level, days: 3, goal: 'muscle', dur: 45 };
      const ref = sig(gen(o, PLACE_PRESETS.toutMaison).p);
      expect(sig(gen(o, PLACE_PRESETS.toutMaison, []).p)).toBe(ref);
      const old = gen(o, PLACE_PRESETS.toutMaison, undefined, WITH).p;
      expect(usesMachine(old)).toBe(false);
    }
  });
  it('seulement en lieu par jour : un lieu unique « maison » n\'ouvre pas les machines', () => {
    const { p } = gen({ profile: 'C', level: 'intermediaire', days: 3, goal: 'muscle', dur: 60, place: 'maison' }, undefined, WITH, WITH);
    expect(usesMachine(p)).toBe(false);
  });
  it('grossesse et post-partum : machines retirées malgré le lieu maison', () => {
    for (const preg of ['enceinte', 'post_partum'] as const) {
      const { input, p } = gen({ profile: 'C', level: 'intermediaire', days: 3, goal: 'muscle', preg }, PLACE_PRESETS.toutMaison, WITH, WITH);
      expect(usesMachine(p)).toBe(false);
      for (const t of MACHINE) expect(buildCtx(input, { place: 'maison' }).available.has(t)).toBe(false);
    }
  });
  it('règle 23 : jamais de matériel spécialisé un jour de maison, même avec machines (tous niveaux)', () => {
    for (const level of LEVELS) {
      const { input, p } = gen({ profile: 'C', level, days: 3, goal: 'force', dur: 60 }, PLACE_PRESETS.toutMaison, WITH, [...WITH, 'materiel_specialise']);
      expect(buildCtx(input, { place: 'maison' }).specialiseForbidden).toBe(true);
      expect(p.sessions.every((s) => s.exercises.every((e) => !e.tags.includes('materiel_specialise')))).toBe(true);
    }
  });
  it('machines de maison : seulement celles cochées (pas de machine guidée si seule la poulie l\'est)', () => {
    const { input } = gen({ profile: 'C', level: 'intermediaire', days: 3, goal: 'muscle' }, PLACE_PRESETS.toutMaison, ['poulie'], ['poulie']);
    const ctx = buildCtx(input, { place: 'maison' });
    expect(ctx.available.has('poulie')).toBe(true);
    expect(ctx.available.has('machine')).toBe(false);
    expect(buildCtx(input, { place: 'dehors' }).available.has('poulie')).toBe(false);
  });
});
