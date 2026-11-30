// SUP-11 (30/11/2026, avis coach + kine, knowledge/core-et-supersets.md §4.5) : balayage des profils avec « gagner du temps » :
// aucun couple interdit n'est produit, et les nouveaux couples (P1 élargie, P5, P6, P8 à P12 isolation + accessoire) existent.
import { describe, expect, it } from 'vitest';
import type { InjuryZone } from '../../src/data/model';
import { generateProgram } from '../../src/generator';
import { PAIR_BEGINNER_DUMBBELL_SLOTS, PAIR_BEGINNER_TAGS, SUPERSET_BEGINNER_MIN_REST_SEC, PAIR_CALF_VARIANT_IDS, PAIR_EXCLUDED_TAGS, PAIR_FIXED_STATION_TAGS, SUPERSET_MIN_REST_SEC } from '../../src/generator/config';
import { canPair, formAllPairs, type DurExercise, type DurSession } from '../../src/generator/duration';
import type { GenExercise, GenProgram } from '../../src/generator/types';
import { FICHES, mk, type MkOpts } from './generator-helpers';

const PUSH = ['poussee_2', 'poussee_3', 'poussee_4'];
const PULL = ['tirage_2', 'tirage_3', 'tirage_4'];
const KINDS: Record<string, [string[], string[], string[]]> = {
  P1: [PUSH, PULL, []],
  P3: [['jambes_2'], ['tronc'], []],
  P5: [['iso_biceps'], ['iso_triceps'], ['coude', 'poignet']],
  P6: [['iso_deltoide_lateral', 'iso_deltoide_posterieur'], ['iso_mollets'], ['epaule', 'cheville']],
  P8: [['iso_biceps'], PUSH, ['coude', 'poignet']],
  P9: [['iso_triceps'], PULL, ['coude', 'poignet']],
  P10: [['iso_deltoide_posterieur'], PUSH, ['epaule']],
  P11: [['iso_deltoide_lateral'], PULL, ['epaule']],
  P12: [['iso_mollets'], [...PUSH, ...PULL], ['cheville']],
  P13: [PUSH, ['iso_triceps'], ['coude', 'poignet']],
  P14: [PULL, ['iso_biceps'], ['coude', 'poignet']],
};
/** SUP-12 : paires permises à un débutant. */
const BEGINNER_KINDS = ['P1', 'P5', 'P13', 'P14'];
const ISO = ['iso_biceps', 'iso_triceps', 'iso_deltoide_lateral', 'iso_deltoide_posterieur', 'iso_mollets'];
const zonesOf = (ficheId: string) => Object.keys(FICHES.find((f) => f.id === ficheId)!.securite.zones);

function grid(): MkOpts[] {
  const out: MkOpts[] = [];
  for (const level of ['debutant', 'intermediaire', 'avance'] as const)
    for (const profile of ['A0', 'C', 'E', 'F'])
      for (const days of [2, 3, 4, 5])
        for (const dur of [45, 60, null])
          for (const goal of ['muscle', 'force', 'sante'])
            out.push({ level, profile, days, dur, goal, place: profile === 'F' ? 'salle' : 'maison' });
  const zones: InjuryZone[] = ['epaule', 'coude', 'poignet', 'dos', 'genou', 'cheville', 'hanche'];
  for (const z of zones)
    for (const l of [1, 2] as const)
      for (const profile of ['C', 'F']) out.push({ level: 'intermediaire', profile, days: 4, dur: 60, goal: 'muscle', injuries: [[z, l]], place: profile === 'F' ? 'salle' : 'maison' });
  for (const preg of ['enceinte', 'post_partum'] as const) for (const profile of ['C', 'F']) out.push({ level: 'intermediaire', profile, preg, place: profile === 'F' ? 'salle' : 'maison' });
  return out;
}

const pairsOf = (p: GenProgram) =>
  p.sessions.flatMap((s) => {
    const g = new Map<string, GenExercise[]>();
    for (const e of s.exercises) if (e.supersetGroup) g.set(e.supersetGroup, [...(g.get(e.supersetGroup) ?? []), e]);
    return [...g.entries()].map(([id, m]) => ({ id, m }));
  });

describe('SUP-11 : balayage des profils, aucun couple interdit', () => {
  it('chaque paire produite respecte SUP-0 à SUP-12 ; débutant : paires sûres seulement ; grossesse, post-partum : zéro paire', { timeout: 600_000 }, () => {
    const seen: Record<string, number> = Object.fromEntries(Object.keys(KINDS).map((k) => [k, 0]));
    let programs = 0;
    let beginnerPairs = 0;
    for (const o of grid()) {
      const r = generateProgram(mk({ ...o, options: { gagnerDuTemps: true } }));
      if (!r.ok) continue;
      programs++;
      const declared = (o.injuries ?? []).map((z) => z[0] as string);
      const pairs = pairsOf(r.program);
      if (o.preg) expect(pairs, JSON.stringify(o)).toEqual([]);
      for (const { id, m } of pairs) {
        const ctx = `${JSON.stringify(o)} ${id} ${m.map((e) => e.ficheId).join('+')}`;
        expect(m.length, ctx).toBe(2);
        const kind = id.match(/-(P\d+)(-\d+)?$/)![1];
        const [as, bs, kz] = KINDS[kind];
        const [a, b] = m; // ordre de la séance (A ou B en premier, le lecteur joue les deux)
        expect((as.includes(a.slot) && bs.includes(b.slot)) || (as.includes(b.slot) && bs.includes(a.slot)), ctx).toBe(true);
        for (const e of m) {
          expect(e.tags.some((t) => PAIR_EXCLUDED_TAGS.includes(t)), ctx).toBe(false); // jamais barre, disques, kettlebell…
          expect(e.niveau, ctx).not.toBe('avance');
          expect(e.capped || e.adaptations.length > 0 || !!e.replaces, ctx).toBe(false);
          expect(['saut', 'porte', 'cardio', 'charniere'], ctx).not.toContain(e.schema);
          if (e.schema === 'poussee_v') expect(e.slot, ctx).toBe('iso_deltoide_lateral');
          if (e.tags.some((t) => PAIR_FIXED_STATION_TAGS.includes(t))) expect(e.backLoaded, ctx).toBe(false);
          if (e.slot === 'iso_mollets') expect(PAIR_CALF_VARIANT_IDS, ctx).toContain(e.variantId);
          if (/^P(5|6|8|9|1[01234])$/.test(kind)) expect(e.backLoaded, ctx).toBe(false);
          if (PUSH.includes(e.slot)) expect(e.schema, ctx).toBe('poussee_h');
          if (e.slot === 'iso_triceps') expect(e.variantId, ctx).not.toBe('extension-triceps-elastique-pied');
          expect(e.restSec, ctx).toBeGreaterThanOrEqual(SUPERSET_MIN_REST_SEC);
        }
        expect(a.restSec, ctx).toBe(b.restSec); // repos de la paire, après B
        expect(a.musclesPrincipaux.some((x) => b.musclesPrincipaux.includes(x)), ctx).toBe(false);
        if (!ISO.includes(a.slot) && !ISO.includes(b.slot)) expect(a.schema, ctx).not.toBe(b.schema);
        if (o.level === 'debutant') {
          beginnerPairs++;
          expect(BEGINNER_KINDS, ctx).toContain(kind);
          expect(declared, ctx).toEqual([]);
          for (const e of m) {
            expect(e.backLoaded, ctx).toBe(false);
            expect(e.niveau, ctx).toBe('debutant');
            expect(e.tags.every((t) => PAIR_BEGINNER_TAGS.includes(t)), ctx).toBe(true);
            if (e.tags.includes('halteres')) expect(PAIR_BEGINNER_DUMBBELL_SLOTS, ctx).toContain(e.slot);
            expect(e.restSec, ctx).toBeGreaterThanOrEqual(SUPERSET_BEGINNER_MIN_REST_SEC);
          }
        }
        expect(m.filter((e) => e.tags.includes('machine')).length + m.filter((e) => e.tags.includes('poulie')).length <= 1 || m.every((e) => e.tags.includes('poulie') && !e.tags.includes('machine')), ctx).toBe(true);
        for (const z of declared) {
          expect(zonesOf(a.ficheId).includes(z) && zonesOf(b.ficheId).includes(z), ctx).toBe(false);
          expect(kz, ctx).not.toContain(z);
        }
        // Les deux membres se suivent dans la séance (lecteur : A, transition, B, repos).
        const s = r.program.sessions.find((x) => x.exercises.includes(a))!;
        expect(s.exercises.indexOf(b) - s.exercises.indexOf(a), ctx).toBe(1);
        seen[kind]++;
      }
    }
    expect(programs).toBeGreaterThan(400);
    // Les couples ouverts par SUP-11 existent vraiment (sinon la fonctionnalité ne sert à rien).
    expect(seen.P1).toBeGreaterThan(0);
    expect(seen.P8 + seen.P9 + seen.P10 + seen.P11 + seen.P12).toBeGreaterThan(0);
    expect(beginnerPairs).toBeGreaterThan(0); // SUP-12 : les débutants ont bien des paires sûres
    // @ts-ignore -- types Node absents du tsconfig de l'app ; trace lue au contrôle (nombre de paires par type)
    if (typeof process !== 'undefined' && process.env.SUP11_TRACE) require('node:fs').writeFileSync(process.env.SUP11_TRACE, JSON.stringify({ programs, beginnerPairs, seen }));
  });

  it('sans « gagner du temps » : aucune paire (option « avec ou sans superset » gardée)', () => {
    for (const profile of ['C', 'F']) {
      const r = generateProgram(mk({ level: 'intermediaire', profile, days: 4, dur: 60, place: profile === 'F' ? 'salle' : 'maison' }));
      expect(r.ok && pairsOf(r.program)).toEqual([]);
    }
  });
});

// ----- Cas construits (règles une à une) -----
const dx = (o: Partial<DurExercise> & Pick<DurExercise, 'slot' | 'schema' | 'musclesPrincipaux'>): DurExercise => ({
  role: 'autre', sets: 2, repsMin: 10, repsMax: 15, unit: 'reps', holdSec: null, restSec: 60, unilateral: false, capped: false, adaptations: [],
  chargeable: true, warmupSets: [], supersetGroup: null, ficheId: o.schema, tags: ['halteres'], coreFamily: null, niveau: 'intermediaire',
  backLoaded: false, musclesSecondaires: [], zonesFiche: [], ...o,
});
const sess = (exercises: DurExercise[], o: Partial<DurSession> = {}): DurSession => ({
  label: 'A', days: 3, level: 'intermediaire', pregnant: false, e1Sec: 0, e2Count: 0, exercises, ...o,
});
const curl = (o: Partial<DurExercise> = {}) => dx({ slot: 'iso_biceps', schema: 'tirage_h', musclesPrincipaux: ['biceps'], musclesSecondaires: ['avant_bras'], ficheId: 'curl-halteres', zonesFiche: ['coude'], ...o });
const tri = (o: Partial<DurExercise> = {}) => dx({ slot: 'iso_triceps', schema: 'poussee_h', musclesPrincipaux: ['triceps'], ficheId: 'extension-triceps-elastique', tags: ['elastique'], zonesFiche: ['coude'], ...o });
const press = (o: Partial<DurExercise> = {}) => dx({ slot: 'poussee_3', schema: 'poussee_h', musclesPrincipaux: ['pectoraux'], musclesSecondaires: ['triceps'], ficheId: 'developpe-machine', tags: ['machine'], ...o });
const row = (o: Partial<DurExercise> = {}) => dx({ slot: 'tirage_3', schema: 'tirage_h', musclesPrincipaux: ['grand_dorsal'], musclesSecondaires: ['biceps'], ficheId: 'rowing-poulie-assis', tags: ['poulie'], ...o });
const groups = (s: DurSession) => formAllPairs(s).exercises.map((e) => e.supersetGroup);

describe('SUP-11 : règles une à une', () => {
  it('P5 biceps + triceps formée ; refusée au débutant, en grossesse, avec coude ou poignet déclaré, ou avec un exercice adapté', () => {
    expect(canPair(sess([curl(), tri()]), 'P5')).toBe(true);
    expect(canPair(sess([curl(), tri()], { level: 'debutant' }), 'P5')).toBe(false); // variante de niveau intermédiaire
    const deb = { niveau: 'debutant' as const };
    expect(canPair(sess([curl(deb), tri(deb)], { level: 'debutant' }), 'P5')).toBe(true); // SUP-12
    expect(canPair(sess([curl(deb), tri(deb)], { level: 'debutant', zonesDeclarees: ['genou'] }), 'P5')).toBe(false); // débutant : aucune zone déclarée
    expect(canPair(sess([curl(), tri()], { pregnant: true }), 'P5')).toBe(false);
    expect(canPair(sess([curl({ zonesFiche: [] }), tri({ zonesFiche: [] })], { zonesDeclarees: ['poignet'] }), 'P5')).toBe(false);
    expect(canPair(sess([curl(), tri()], { zonesDeclarees: ['genou'] }), 'P5')).toBe(true);
    expect(canPair(sess([curl({ adaptations: ['amplitude:reduite'] }), tri()]), 'P5')).toBe(false);
  });
  it('zone déclarée portée par les deux fiches : refus ; fiche aux zones inconnues avec une zone déclarée : refus', () => {
    expect(canPair(sess([press({ tags: ['halteres'], zonesFiche: ['epaule'] }), row({ zonesFiche: ['epaule'] })], { zonesDeclarees: ['epaule'] }), 'P1')).toBe(false);
    expect(canPair(sess([press({ tags: ['halteres'], zonesFiche: ['epaule'] }), row({ zonesFiche: [] })], { zonesDeclarees: ['epaule'] }), 'P1')).toBe(true);
    expect(canPair(sess([press({ tags: ['halteres'], zonesFiche: undefined }), row()], { zonesDeclarees: ['dos'] }), 'P1')).toBe(false);
  });
  it('P1 élargie : machine + poulie (une station fixe chacune) refusée ; poulie + poulie permise ; machine + haltères permise', () => {
    expect(canPair(sess([press(), row()]), 'P1')).toBe(false);
    expect(canPair(sess([press({ tags: ['poulie'] }), row()]), 'P1')).toBe(true);
    expect(canPair(sess([press(), row({ tags: ['halteres', 'banc'] })]), 'P1')).toBe(true);
  });
  it('machine ou poulie dont la ligne dos n’est pas « garder » : jamais en paire', () => {
    expect(canPair(sess([press({ tags: ['halteres'] }), row({ backLoaded: true })]), 'P1')).toBe(false);
  });
  it('barre, barre EZ, kettlebell, disques : jamais en paire ; poussée verticale jamais en P1', () => {
    for (const t of ['barre', 'barre_ez', 'kettlebell', 'disques', 'lest']) expect(canPair(sess([curl({ tags: [t] }), tri()]), 'P5')).toBe(false);
    expect(canPair(sess([press({ schema: 'poussee_v', tags: ['halteres'] }), row()]), 'P1')).toBe(false);
  });
  it('SUP-12 : seuls le muscle principal commun et la zone blessée commune bloquent ; secondaire et prise ne bloquent plus', () => {
    expect(canPair(sess([press({ tags: ['halteres'], musclesPrincipaux: ['pectoraux', 'biceps'] }), row()]), 'P1')).toBe(true);
    expect(canPair(sess([press({ tags: ['halteres'], musclesPrincipaux: ['pectoraux', 'grand_dorsal'] }), row()]), 'P1')).toBe(false);
    expect(canPair(sess([curl(), tri({ musclesSecondaires: ['avant_bras'] })]), 'P5')).toBe(true);
    expect(canPair(sess([curl(), tri({ musclesSecondaires: undefined })]), 'P5')).toBe(true);
  });
  it('SUP-12 : P13 pectoraux + triceps et P14 dos + biceps ; même schéma permis avec une isolation ; débutant : matériel simple seulement', () => {
    expect(canPair(sess([press({ tags: ['halteres'] }), tri()]), 'P13')).toBe(true);
    expect(canPair(sess([press({ tags: ['halteres'], musclesPrincipaux: ['pectoraux', 'triceps'] }), tri()]), 'P13')).toBe(false);
    expect(canPair(sess([row(), curl()]), 'P14')).toBe(true);
    expect(canPair(sess([row(), curl()], { zonesDeclarees: ['coude'] }), 'P14')).toBe(false);
    const deb = { niveau: 'debutant' as const };
    expect(canPair(sess([press({ ...deb }), tri(deb)], { level: 'debutant' }), 'P13')).toBe(true);
    expect(canPair(sess([press({ ...deb, tags: ['halteres'] }), tri(deb)], { level: 'debutant' }), 'P13')).toBe(false); // jamais d'haltères libres en poussée
    expect(canPair(sess([row({ ...deb, tags: ['elastique', 'ancrage_porte'] }), curl(deb)], { level: 'debutant' }), 'P14')).toBe(false);
    expect(canPair(sess([row({ ...deb, backLoaded: true, tags: ['elastique'] }), curl(deb)], { level: 'debutant' }), 'P14')).toBe(false);
    const lat = dx({ slot: 'iso_deltoide_lateral', schema: 'poussee_v', musclesPrincipaux: ['deltoides_lateraux'], ficheId: 'elevation-laterale', niveau: 'debutant', tags: ['elastique'] });
    expect(canPair(sess([lat, row({ ...deb, tags: ['elastique'] })], { level: 'debutant' }), 'P11')).toBe(false); // P11 hors liste débutant
    expect(canPair(sess([curl(deb), press({ ...deb })], { level: 'debutant' }), 'P8')).toBe(false); // P8 hors liste débutant (relecteur)
  });
  it('SUP-12 : débutant : repos de la paire porté à 90 s', () => {
    const deb = { niveau: 'debutant' as const };
    const out = formAllPairs(sess([curl(deb), tri(deb)], { level: 'debutant' })).exercises;
    expect(out.every((e) => e.supersetGroup === 'A-P5' && e.restSec >= SUPERSET_BEGINNER_MIN_REST_SEC)).toBe(true);
  });
  it('P6 : mollets debout chargés refusés ; mollets assis permis ; élévation latérale (poussee_v) admise dans iso_deltoide_lateral seulement', () => {
    const lat = dx({ slot: 'iso_deltoide_lateral', schema: 'poussee_v', musclesPrincipaux: ['deltoides_lateraux'], ficheId: 'elevation-laterale' });
    const calf = (variantId: string) => dx({ slot: 'iso_mollets', schema: 'cheville_mollet', musclesPrincipaux: ['mollets'], ficheId: 'releve-mollets', variantId, tags: ['poids_du_corps'] });
    expect(canPair(sess([lat, calf('releve-mollets-assis-chaise')]), 'P6')).toBe(true);
    for (const v of ['releve-mollets-bidons-ou-sacs', 'releve-mollets-elastique', 'releve-mollets-sac-a-dos', 'releve-mollets-une-jambe']) expect(canPair(sess([lat, calf(v)]), 'P6')).toBe(false);
    expect(canPair(sess([lat, calf('releve-mollets-assis-chaise')], { zonesDeclarees: ['cheville'] }), 'P6')).toBe(false);
    expect(canPair(sess([{ ...lat, tags: ['elastique', 'ancrage_porte'] }, calf('releve-mollets-mur')]), 'P6')).toBe(false);
  });
  it('P8 à P12 : isolation + accessoire, avec leurs conditions', () => {
    const pompe = press({ slot: 'poussee_2', tags: ['poids_du_corps'], ficheId: 'pompe', musclesSecondaires: ['triceps', 'deltoides_anterieurs'] });
    const rowE = row({ tags: ['elastique'], ficheId: 'rowing-elastique' });
    expect(canPair(sess([curl(), pompe]), 'P8')).toBe(true);
    expect(canPair(sess([curl(), pompe], { zonesDeclarees: ['poignet'] }), 'P8')).toBe(false);
    expect(canPair(sess([tri(), rowE]), 'P9')).toBe(true);
    expect(canPair(sess([tri({ variantId: 'extension-triceps-elastique-pied' }), rowE]), 'P9')).toBe(false);
    const rear = (ficheId: string, variantId?: string) =>
      dx({ slot: 'iso_deltoide_posterieur', schema: 'tirage_h', musclesPrincipaux: ['deltoides_posterieurs'], ficheId, variantId, tags: ['elastique'] });
    expect(canPair(sess([rear('oiseau-banc-incline'), pompe]), 'P10')).toBe(true);
    expect(canPair(sess([rear('oiseau-elastique'), pompe]), 'P10')).toBe(false);
    expect(canPair(sess([rear('oiseau-halteres', 'oiseau-halteres-assis'), pompe]), 'P10')).toBe(false);
    expect(canPair(sess([rear('oiseau-un-bras-appuye'), pompe]), 'P10')).toBe(false);
    expect(canPair(sess([rear('oiseau-banc-incline'), pompe], { zonesDeclarees: ['epaule'] }), 'P10')).toBe(false);
    expect(canPair(sess([tri({ backLoaded: true }), rowE]), 'P9')).toBe(false); // kickback buste penché
    const lat = dx({ slot: 'iso_deltoide_lateral', schema: 'poussee_v', musclesPrincipaux: ['deltoides_lateraux'], ficheId: 'elevation-laterale' });
    expect(canPair(sess([lat, rowE]), 'P11')).toBe(true);
    expect(canPair(sess([lat, row({ tags: ['elastique'], ficheId: 'face-pull-elastique' })]), 'P11')).toBe(false);
    const calf = dx({ slot: 'iso_mollets', schema: 'cheville_mollet', musclesPrincipaux: ['mollets'], ficheId: 'releve-mollets', variantId: 'releve-mollets-mur', tags: ['poids_du_corps'] });
    expect(canPair(sess([calf, pompe]), 'P12')).toBe(true);
    expect(canPair(sess([calf, row({ tags: ['elastique', 'ancrage_porte'] })]), 'P12')).toBe(false);
    expect(canPair(sess([calf, row({ tags: ['halteres'], backLoaded: true })]), 'P12')).toBe(false);
    expect(canPair(sess([{ ...calf, variantId: 'releve-mollets-sac-a-dos', tags: ['sac_a_dos'] }, pompe]), 'P12')).toBe(false);
    expect(canPair(sess([calf, pompe], { level: 'debutant' }), 'P12')).toBe(false);
  });
  it('antagonistes d’abord : P1 formée avant P8 quand les deux sont possibles', () => {
    expect(groups(sess([press({ slot: 'poussee_2', tags: ['halteres'] }), row({ tags: ['elastique'] }), curl()]))).toEqual(['A-P1', 'A-P1', null]);
  });
  it('plusieurs paires d’un même type : noms distincts, même après un second passage ; membres consécutifs', () => {
    const s = sess([press({ slot: 'poussee_2', tags: ['halteres'] }), press({ tags: ['halteres'], ficheId: 'pompe' }), row({ slot: 'tirage_2' }), row({ tags: ['elastique'], ficheId: 'rowing-elastique' }), curl(), tri()]);
    const once = formAllPairs(s);
    const twice = formAllPairs(once);
    const g = twice.exercises.map((e) => e.supersetGroup);
    expect(g).toEqual(groups(once));
    expect(new Set(g.filter(Boolean))).toEqual(new Set(['A-P1', 'A-P1-2', 'A-P5']));
    for (const id of ['A-P1', 'A-P1-2', 'A-P5']) {
      const i = g.indexOf(id);
      expect(g[i + 1]).toBe(id);
    }
  });
});
