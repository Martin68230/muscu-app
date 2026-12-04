// R-PLIO dans les programmes générés (knowledge/programmes-v3.md PV3-PLIO-1 à 5 ; cardio-regles.md §5.2bis conditions 1 à 11 ; décision D33 n° 1).
// Une personne qui pratique un sport de saut (volley, basket, hand, danse) avec un vrai objectif sport reçoit UNE séance « mixte » par semaine :
// sauts en tête (jambes fraîches, après l'échauffement), puis la force des jambes en mode « jambes légères » (sport-legs-light.ts : bilatéral, sans
// charge, 2 séries, réserve >= 3). Le mode ne fait que RETIRER ou ALLÉGER. Aucune valeur sportive nouvelle : séries dans config.ts (PLIO_PROGRAM).
// Pas de séance mixte (jamais forcée) : débutant, grossesse / post-partum, gêne aux jambes ou au dos, reprise, semaine légère, sport >= 3 fois par
// semaine, séance dédiée de sport qui porte déjà les sauts (D31 B), aucun jour admissible (48 h et 2 jours calendaires après des jambes lourdes).
import type { SportPlanEntry } from '../data/model';
import type { DayLoad } from '../sport/week-map';
import { CREER_SEANCE as C, IMPACT_EXCLUDED_ZONES, itemNom, JUMPS, PLIO_PROGRAM as P } from './config';
import { levelIdx, type Ctx } from './context';
import { ajusterDuree, estimerDuree, type DurSession } from './duration';
import { impactExclusion, jumpDayAllowed, plioBlockMin, variantSafe } from './impact';
import { USABLE_STATUTS } from './safety';
import { sportFamily } from './dedicated';
import { lightenLegs, LEG_SCHEMAS } from './sport-legs-light';
import type { Fiche, GenExercise, JumpBlock, JumpItem } from './types';

type Sess = DurSession<GenExercise>;

export interface PlioInput {
  ctx: Ctx;
  goals: readonly { goalKey: string; rank: number }[];
  sportPlan?: readonly SportPlanEntry[];
  sportMap: readonly DayLoad[] | null;
  sessions: readonly Sess[];
  dayOf: (label: string) => number;
  typeOf: (label: string) => string;
  /** Jours des séances à jambes lourdes (CE, BAS, LEGS). */
  heavyDays: ReadonlySet<number>;
  /** Séance A1 (jambes légères déjà) : jamais choisie. */
  a1Label: string | null;
  /** La séance dédiée de sport porte déjà les sauts de la semaine (une seule séance avec sauts). */
  dedicatedHostsJumps: boolean;
  pool: readonly Fiche[];
  /** Temps disponible de la séance (s). */
  budgetSec: (label: string) => number;
}

export interface PlioPick {
  label: string;
  /** Séance recomposée : jambes légères, plafonnée à 3 exercices de jambes, durée ajustée par V-DUREE (à recopier dans la séance). */
  exercises: GenExercise[];
  e1Sec: number;
  e2Count: number;
  block: JumpBlock;
  /** Secondes ajoutées à la séance (bloc de sauts + échauffement allongé). */
  extraSec: number;
}

/** PV3-PLIO-1 : le profil reçoit-il des sauts programmés ? (sport de saut, sport = objectif de rang 1 ou 2, aucune exclusion de 5.1.) */
export function plioWanted(ctx: Ctx, goals: PlioInput['goals'], sportPlan?: PlioInput['sportPlan']): boolean {
  if (ctx.level === 'debutant' || ctx.pregnant || ctx.postPartum || ctx.lightWeek || impactExclusion(ctx)) return false;
  // Douleur récente au bas du corps (même sans zone active) : aucun saut.
  if ([...ctx.recentPainZones].some((z) => IMPACT_EXCLUDED_ZONES.includes(z))) return false;
  if (sportFamily(ctx.sports) !== 'sauts') return false;
  const g = goals.find((x) => x.goalKey === 'sport');
  if (!g || g.rank > P.maxGoalRank) return false;
  const perWeek = (sportPlan ?? []).reduce((a, e) => a + (ctx.sports.includes(e.sport) ? e.perWeek ?? 1 : 0), 0);
  return perWeek <= P.maxSportPerWeek;
}

/** PV3-PLIO-5 : bloc de sauts de la liste fermée (3 premiers mouvements disponibles), séries du niveau ; contacts échauffement compris. */
export function programJumpBlock(ctx: Ctx, series: readonly number[]): JumpBlock | null {
  const items: JumpItem[] = [];
  for (const p of C.plio) {
    if (items.length >= JUMPS.maxExercises) break;
    const f = ctx.fichesById.get(p.ficheId);
    if (!f || !USABLE_STATUTS.includes(f.statut) || !variantSafe(f, ctx, p.variantId)) continue;
    const v = f.variantes.find((x) => x.id === p.variantId);
    if (!v || levelIdx(v.niveau) > ctx.levelI) continue;
    const softOk = !!p.softVariantId && variantSafe(f, ctx, p.softVariantId);
    const sv = softOk ? f.variantes.find((x) => x.id === p.softVariantId) : undefined;
    items.push({
      variantId: p.variantId, ficheId: f.id, nom: itemNom(f.nom, v), softVariantId: softOk ? p.softVariantId : null, softNom: sv ? itemNom(f.nom, sv) : null,
      soft: false, sets: series[items.length] ?? 2, reps: p.reps, restSec: JUMPS.restSec,
    });
  }
  if (!items.length) return null;
  return { items, contacts: items.reduce((a, x) => a + x.sets * x.reps, 0) + JUMPS.warmupBounces, capContacts: JUMPS.capContacts[ctx.level], warmupMin: JUMPS.warmupMin };
}

const seriesOf = (b: JumpBlock): number => b.items.reduce((a, x) => a + x.sets, 0);
const contactsOf = (b: JumpBlock): number => b.items.reduce((a, x) => a + x.sets * x.reps, 0) + JUMPS.warmupBounces;

/**
 * PV3-PLIO-4 : jambes légères (bilatéral, sans charge, 2 séries, réserve >= 3), au plus 3 exercices de jambes, tags sans charge ; ce qui dépasse est retiré
 * (jamais reporté). Idempotent : rappelé après les ajouts du générateur (remplissage, compléments) pour que la séance mixte reste légère.
 */
export function lightMixed(s: Sess, pool: readonly Fiche[], ctx: Ctx): void {
  lightenLegs(s, pool, ctx);
  let legs = 0;
  s.exercises = s.exercises.filter((e) => {
    if (!LEG_SCHEMAS.includes(e.schema)) return true;
    if (e.tags.some((t) => !P.legTags.includes(t)) || legs >= P.maxLegExercises) return false;
    legs++;
    return true;
  });
}

/** Retire une série de sauts (la dernière), jamais du repos (condition 6) ; renvoie false si le minimum est atteint. */
function trimOne(b: JumpBlock): boolean {
  if (seriesOf(b) <= P.minSeries) return false;
  const last = [...b.items].reverse().find((x) => x.sets > 0)!;
  last.sets--;
  b.items = b.items.filter((x) => x.sets > 0);
  b.contacts = contactsOf(b);
  return true;
}

/**
 * Choisit la séance mixte (PV3-PLIO-2 (B) : la séance admissible au plus grand écart depuis les jambes lourdes d'avant, la plus tôt en cas d'égalité)
 * et la recompose. Renvoie null (aucun saut, jamais forcé) si une condition manque.
 */
export function pickPlioSession(i: PlioInput): PlioPick | null {
  const { ctx } = i;
  if (i.dedicatedHostsJumps || !plioWanted(ctx, i.goals, i.sportPlan)) return null;
  const level = ctx.level;
  const series = P.series[level as 'intermediaire' | 'avance'];
  if (!series) return null;
  const gapOf = (d: number): number => {
    const gaps = [...i.heavyDays].filter((h) => h !== d).map((h) => (d - h + 7) % 7);
    return gaps.length ? Math.min(...gaps) : 7;
  };
  const cands = i.sessions
    .filter((s) => ['CE', 'BAS', 'LEGS'].includes(i.typeOf(s.label)) && s.label !== i.a1Label)
    .map((s) => ({ s, d: i.dayOf(s.label) }))
    .filter(({ d }) => {
      const others = new Set([...i.heavyDays].filter((h) => h !== d));
      const day = i.sportMap?.[d];
      // Jamais deux jours d'impact de suite (5.1 (6bis)) : ni le jour d'un sport déclaré, ni la veille, ni le lendemain. Jamais deux séances le même jour (jambes avant les sauts).
      const sportNear = [-1, 0, 1].some((k) => i.sportMap?.[(d + k + 7) % 7]?.sportDay);
      const sameDay = i.sessions.filter((x) => i.dayOf(x.label) === d).length > 1;
      return jumpDayAllowed(d, others, level) && !sameDay && !sportNear && (!day || (day.legs === 'ok' && !day.jumpLock && !day.matchDay));
    })
    .sort((a, b) => gapOf(b.d) - gapOf(a.d) || a.d - b.d);
  for (const { s } of cands) {
    const trial: Sess = { ...s, exercises: s.exercises.map((e) => ({ ...e })) };
    lightMixed(trial, i.pool, ctx);
    const block = programJumpBlock(ctx, series);
    if (!block) return null;
    // V-DUREE (duration.ts) : le temps du bloc de sauts est pris sur les accessoires (jamais un pilier, jamais le noyau, jamais du repos) ; sinon une série
    // de sauts en moins (condition 6), jamais moins de P.minSeries ; sinon pas de séance mixte.
    const budget = i.budgetSec(s.label);
    const extra = (b: JumpBlock, e1Sec: number): number => plioBlockMin(seriesOf(b)) * 60 + Math.max(0, b.warmupMin * 60 - e1Sec);
    let fit = ajusterDuree(trial, budget - extra(block, trial.e1Sec), { coreProtected: true });
    while (fit.overBudget || estimerDuree(fit.session) + extra(block, fit.session.e1Sec) > budget) {
      if (!trimOne(block)) break;
      fit = ajusterDuree(trial, budget - extra(block, trial.e1Sec), { coreProtected: true });
    }
    if (estimerDuree(fit.session) + extra(block, fit.session.e1Sec) > budget) continue;
    return { label: s.label, exercises: fit.session.exercises, e1Sec: fit.session.e1Sec, e2Count: fit.session.e2Count, block, extraSec: extra(block, fit.session.e1Sec) };
  }
  return null;
}
