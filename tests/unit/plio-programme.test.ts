// R-PLIO dans les programmes générés (knowledge/programmes-v3.md PV3-PLIO-1 à 5, T-D33-09 à 13, T-D33-17) : sport de saut = une séance mixte
// par semaine (sauts en tête, jambes légères ensuite). Bug signalé : volley sans aucun exercice sauté dans la séance de jambes.
import { describe, expect, it } from 'vitest';
import type { SportPlanEntry } from '../../src/data/model';
import { generateProgram, toProgramDays, type GenProgram, type GeneratorInput } from '../../src/generator';
import { JUMPS, PLIO_PROGRAM } from '../../src/generator/config';
import { LEG_SCHEMAS } from '../../src/generator/sport-legs-light';
import { mk, type MkOpts } from './generator-helpers';

const prog = (i: GeneratorInput): GenProgram => {
  const r = generateProgram(i);
  if (!r.ok) throw new Error('pas de programme');
  return r.program;
};
const sportOf = (sports: string[], o: MkOpts = {}, rank = 1): GeneratorInput => {
  const i = mk({ profile: 'C', level: 'intermediaire', days: 4, goal: 'sport', ...o });
  return { ...i, profile: { ...i.profile, sports }, goals: [{ goalKey: 'sport', rank }] };
};
const jumpSessions = (p: GenProgram) => p.sessions.filter((s) => s.jumps);
const totalJumpSessions = (p: GenProgram) => jumpSessions(p).length + (p.cardioSessions ?? []).filter((c) => c.jumps).length;

describe('R-PLIO programmée : volley / danse (bug « aucun saut dans la séance de jambes »)', () => {
  for (const sport of ['volley', 'danse']) {
    for (const level of ['intermediaire', 'avance'] as const) {
      for (const [place, profile] of [['maison', 'C'], ['maison', 'A0'], ['salle', 'F']] as const) {
        it(`${sport}, ${level}, ${place} (${profile}) : une seule séance avec sauts, 2 à 3 exercices, sauts en premier, sous le départ de contacts`, () => {
          const p = prog(sportOf([sport], { level, place, profile }));
          expect(totalJumpSessions(p)).toBe(1);
          const s = jumpSessions(p)[0];
          expect(['CE', 'BAS', 'LEGS']).toContain(s.type);
          expect(s.jumps!.items.length).toBeGreaterThanOrEqual(2);
          expect(s.jumps!.items.length).toBeLessThanOrEqual(JUMPS.maxExercises);
          expect(s.jumps!.contacts).toBeLessThanOrEqual(JUMPS.startContacts[level]);
          for (const j of s.jumps!.items) { expect(j.soft).toBe(false); expect(j.reps).toBeGreaterThanOrEqual(5); expect(j.reps).toBeLessThanOrEqual(8); expect(j.restSec).toBeGreaterThanOrEqual(60); }
          // Dans le modèle stocké : les sauts sont avant tout autre exercice de la séance (condition 2).
          const day = toProgramDays(p).find((d) => d.weekday === s.weekday)!;
          const firstOther = day.exercises.findIndex((e) => e.slot !== 'sauts');
          expect(day.exercises.slice(0, firstOther).every((e) => e.slot === 'sauts' && !!e.jump)).toBe(true);
          expect(day.exercises.slice(firstOther).some((e) => e.slot === 'sauts')).toBe(false);
          // Durée : la séance reste dans la durée choisie (45 min).
          expect(s.estimatedMin).toBeLessThanOrEqual(45);
        });
      }
    }
  }

  it('jambes légères ensuite : bilatéral, sans charge, 2 séries, réserve >= 3, 3 exercices de jambes au plus, tags sans charge', () => {
    for (const days of [3, 4, 5]) {
      const s = jumpSessions(prog(sportOf(['volley'], { days })))[0];
      const legs = s.exercises.filter((e) => LEG_SCHEMAS.includes(e.schema));
      expect(legs.length).toBeLessThanOrEqual(PLIO_PROGRAM.maxLegExercises);
      for (const e of legs) {
        expect(e.sets).toBeLessThanOrEqual(2);
        expect(e.rirTarget).toBeGreaterThanOrEqual(3);
        expect(e.unilateral).toBeFalsy();
        expect(e.tags.every((t) => PLIO_PROGRAM.legTags.includes(t))).toBe(true);
        expect(e.supersetGroup).toBeNull();
      }
    }
  });

  it('espacement : aucune autre séance à jambes lourdes les 2 jours calendaires avant la séance avec sauts (R-PLIO condition 3)', () => {
    for (const days of [3, 4, 5]) {
      const p = prog(sportOf(['volley'], { days }));
      const s = jumpSessions(p)[0];
      const heavy = p.sessions.filter((x) => x !== s && ['CE', 'BAS', 'LEGS'].includes(x.type)).map((x) => x.weekday);
      for (const k of [1, 2]) expect(heavy).not.toContain((s.weekday - k + 7) % 7);
    }
  });

  it('la séance avec sauts est la séance de jambes la plus reposée (écart le plus grand depuis les jambes lourdes d\'avant)', () => {
    const p = prog(sportOf(['volley'], { days: 4 }));
    const s = jumpSessions(p)[0];
    const heavy = p.sessions.filter((x) => ['CE', 'BAS', 'LEGS'].includes(x.type)).map((x) => x.weekday);
    const gap = (d: number) => Math.min(...heavy.filter((h) => h !== d).map((h) => (d - h + 7) % 7));
    for (const d of heavy) expect(gap(s.weekday)).toBeGreaterThanOrEqual(gap(d));
  });
});

describe('R-PLIO programmée : aucun saut quand une condition manque (jamais forcée)', () => {
  const none = (i: GeneratorInput) => expect(totalJumpSessions(prog(i))).toBe(0);
  it('foot : aucune pliométrie programmée', () => none(sportOf(['foot'])));
  it('débutant (règle 23) : aucun saut', () => none(sportOf(['volley'], { level: 'debutant' })));
  it('sport en rang 3 : aucun saut', () => { const i = sportOf(['volley'], { goal: 'muscle' }); none({ ...i, goals: [{ goalKey: 'muscle', rank: 1 }, { goalKey: 'sport', rank: 3 }] }); });
  it('douleur ou gêne au genou, à la cheville ou au dos (même niveau 1) : aucun saut', () => {
    for (const z of ['genou', 'cheville', 'dos', 'hanche'] as const) none(sportOf(['volley'], { injuries: [[z, 1]] }));
  });
  it('grossesse : aucun saut', () => none(sportOf(['volley'], { preg: 'enceinte' })));
  it('post-partum : aucun saut', () => none(sportOf(['volley'], { preg: 'post_partum' })));
  it('reprise après pause : aucun saut', () => none(sportOf(['volley'], { options: { repriseActive: true } })));
  it('sport déclaré 3 fois par semaine ou plus : aucun saut programmé', () => {
    const plan: SportPlanEntry[] = [{ sport: 'volley', perWeek: 3, weekdays: [1, 3, 5] }];
    const i = sportOf(['volley']);
    none({ ...i, profile: { ...i.profile, sportPlan: plan } });
  });
  it('2 jours de force : pas de séance admissible, jamais forcée (la séance dédiée de sport porte les sauts ou rien)', () => {
    const p = prog(sportOf(['volley'], { days: 2 }));
    expect(jumpSessions(p).length).toBe(0);
    expect(totalJumpSessions(p)).toBeLessThanOrEqual(1);
  });
});
