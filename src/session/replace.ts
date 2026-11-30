// « Remplacer cet exercice » (lecteur de séance, 30/11/2026) : la personne ne peut pas faire un exercice (machine prise, matériel absent).
// Module PUR : propose au plus 3 fiches équivalentes avec le classement et les filtres du générateur (rankSlot : blessures, matériel du
// lieu du jour, niveau, grossesse / post-partum, règle 23, cases de sécurité), sous les gardes de l'échange du rattrapage (catchup.ts) :
// plafonds V-PLAF et hebdomadaires, CAL-12, zones gênées, gel douleur. Avis coach + kiné du 30/11/2026 (docs/decisions-prises.md) :
// - pas de bouton : cardio, correctif, échauffement, exercice adapté / plafonné / version plus douce / reprise, série de travail déjà faite,
//   douleur notée dans la séance sur l'exercice (parcours douleur), séance gelée par un symptôme ;
// - même emplacement, au moins un muscle principal commun, jamais plus difficile (niveau minimal) ni plus technique, jamais plus de charge
//   sur une zone de protection (lombaires, carré des lombes, coiffe, dentelé) ; aucune fiche liée à une douleur notée dans la séance ;
// - dose du générateur pour la nouvelle fiche, séries <= celles de l'original, aucune charge de départ (série d'essai / étalonnage si pas
//   d'historique de cette fiche) ; un superset est défait (les deux exercices se font seuls, repos normal) ;
// - même muscle principal (le 1er de la fiche d'origine) ; classement : même mouvement d'abord, puis fiche absente du reste de la semaine, puis gain sur les zones grises / orange de la semaine, puis difficulté la plus proche,
//   puis ordre du générateur ; re-choix permis tant que le remplaçant n'a pas de série de travail.
import type { PlannedExercise, ProgramDay } from '../data/model';
import { CATCHUP, CORRECTIF_COU, FIXED_DOSE, TECHNICAL_CAP_FICHES } from '../generator/config';
import { levelIdx, type Ctx } from '../generator/context';
import { buildExercise } from '../generator/dose';
import { plannedOf } from '../generator';
import { makePlaf, splitCapsOk, weekCapsOk } from '../generator/plaf';
import { rankSlot, tierRank } from '../generator/slots';
import type { Fiche, GenExercise, SlotKey } from '../generator/types';
import { e3Sets } from '../generator/warmup';
import { checkZones, hasHeavyShoulderTrap, zoneCapsOk } from '../generator/zones-check';
import type { DurExercise } from '../generator/duration';
import { durOf, genOf } from '../zones/catchup';
import { zoneCoefs, ZONES, type ZoneFiche, type ZoneId } from '../zones/zones';

/** Propositions affichées au plus. */
export const REPLACE_MAX_OPTIONS = 3;
/** Durée de la séance : jamais plus de 2 minutes de plus qu'avec l'exercice d'origine. */
export const REPLACE_MAX_EXTRA_SEC = 120;

export type ReplaceBlock = 'cardio' | 'correctif' | 'adapte' | 'commence' | 'douleur' | 'symptome' | 'inconnu';

export interface ReplaceInput {
  /** Séance en cours (plan joué). */
  day: ProgramDay;
  index: number;
  /** Exercice d'origine quand celui de `index` est déjà un remplaçant (re-choix) ; sinon absent. */
  original?: PlannedExercise | null;
  /** Contexte du générateur pour le lieu du jour. */
  ctx: Ctx;
  pool: readonly Fiche[];
  /** Séances de la semaine type (celle du jour comprise, à `dayIndex`) ; absent = la séance seule (séance créée). */
  week?: { days: readonly ProgramDay[]; dayIndex: number } | null;
  /** Séries de travail déjà faites sur l'exercice `index` dans cette séance. */
  workSetsDone: number;
  /** Exercices (index) arrêtés par « ça fait mal » dans cette séance. */
  painExercises: readonly number[];
  /** Zones de douleur notées dans cette séance (« inconnu » = toutes les zones de l'exercice douloureux). */
  sessionPainZones: readonly string[];
  /** Gel douleur de l'historique (adaptation.ts painFrozen). */
  painFrozen: (ex: PlannedExercise) => boolean;
  /** Dernière séance terminée sur un symptôme (séance gelée). */
  symptomFrozen: boolean;
}

export interface ReplaceOption {
  exercise: PlannedExercise;
  ficheId: string;
  /** La fiche est déjà ailleurs dans la semaine. */
  inWeek: boolean;
  /** Points gagnés sur les zones grises / orange de la semaine. */
  gain: number;
  /** Même schéma de mouvement que l'original (proposé en premier). */
  sameMove: boolean;
}

const EPS = 1e-9;

/** Raison de l'absence du bouton, ou null si l'exercice peut être remplacé. */
export function replaceBlockOf(i: Pick<ReplaceInput, 'day' | 'index' | 'original' | 'workSetsDone' | 'painExercises' | 'symptomFrozen'> & { known: (id: string) => boolean }): ReplaceBlock | null {
  const ex = i.day.exercises[i.index];
  if (!ex) return 'inconnu';
  if (i.symptomFrozen) return 'symptome';
  if (ex.role === 'cardio' || ex.slot === 'cardio') return 'cardio';
  if (ex.slot === 'correctif' || ex.movementId === CORRECTIF_COU.ficheId) return 'correctif';
  if (i.painExercises.includes(i.index)) return 'douleur';
  if (i.workSetsDone > 0) return 'commence';
  const base = i.original ?? ex;
  if (base.capped || base.adaptation != null || base.adaptApplied || base.reprise || FIXED_DOSE[base.movementId] || base.fromWeek) return 'adapte';
  if (!i.known(base.movementId)) return 'inconnu';
  return null;
}

/** Zones de protection (CATCHUP.noZones) de la fiche : coefficient de zone. */
const protCoefs = (f: ZoneFiche | undefined): number[] => {
  const co = f ? zoneCoefs(f) : new Map<ZoneId, number>();
  return CATCHUP.noZones.map((z) => co.get(z as ZoneId) ?? 0);
};

/** Propositions classées (au plus REPLACE_MAX_OPTIONS) ; [] si rien de sûr. */
export function replacementOptions(i: ReplaceInput): ReplaceOption[] {
  if (replaceBlockOf({ ...i, known: (id) => i.ctx.fichesById.has(id) })) return [];
  const { ctx, day, index } = i;
  const current = day.exercises[index];
  const orig = i.original ?? current;
  const origF = ctx.fichesById.get(orig.movementId)!;
  const slot = orig.slot as SlotKey;
  const tpl = day.label.slice(-1);
  const type = day.sessionType && day.sessionType !== 'CE' ? day.sessionType : null;
  const state = { label: ['A', 'B', 'C'].includes(tpl) ? (type ? `${type}-${tpl}` : tpl) : day.label, placedSchema: {} as Partial<Record<SlotKey, string>> };
  day.exercises.forEach((x, j) => { if (j !== index && x.role !== 'cardio') state.placedSchema[x.slot as SlotKey] = ctx.fichesById.get(x.movementId)?.schema ?? ''; });
  // Jamais un doublon dans la séance ; l'original et le remplaçant courant sont exclus (re-choix = un autre).
  const used = new Set(day.exercises.map((e) => e.movementId));
  used.add(orig.movementId);
  const weekDays = i.week?.days ?? [day];
  const dayIndex = i.week ? i.week.dayIndex : 0;
  const weekIds = new Set(weekDays.flatMap((d, j) => (j === dayIndex ? [] : d.exercises.map((e) => e.movementId))));
  // Douleurs de la séance : fiches touchées et zones (« inconnu » = toutes les zones des fiches douloureuses).
  const painIds = new Set(i.painExercises.map((j) => day.exercises[j]?.movementId).filter((x): x is string => !!x));
  const painZones = new Set(i.sessionPainZones.filter((z) => z !== 'inconnu'));
  if (i.sessionPainZones.includes('inconnu')) for (const id of painIds) for (const z of Object.keys(ctx.fichesById.get(id)?.securite.zones ?? {})) painZones.add(z);

  const gens = (d: ProgramDay) => d.exercises.map((e) => genOf(e, ctx)).filter((e): e is GenExercise & DurExercise => e !== null);
  const baseExercises = day.exercises.map((x, j) => (j === index ? orig : x));
  const baseDay = { ...day, exercises: baseExercises };
  const weekAt = (exs: PlannedExercise[]) => weekDays.map((d, j) => ({ exercises: gens(j === dayIndex ? { ...day, exercises: exs } : d) }));
  const baseWeek = weekAt(baseExercises);
  const baseCheck = checkZones(baseWeek, ctx, i.pool);
  const lowZones = ZONES.filter((z) => baseCheck.status[z.id] !== 'rouge').map((z) => z.id);
  const plaf = makePlaf(ctx, 'auto');
  const baseSec = durOf(baseDay, gens(baseDay), ctx);
  const origProt = protCoefs(origF as unknown as ZoneFiche);
  const origFirst = origF.musclesPrincipaux[0];
  const origLevel = levelIdx(origF.niveauMin);
  const hasNeck = day.exercises.some((x) => x.movementId === CORRECTIF_COU.ficheId && x.slot === 'correctif');

  const out: (ReplaceOption & { key: (number | string)[] })[] = [];
  for (const r of rankSlot(slot, state, used, ctx, i.pool as Fiche[])) {
    if (tierRank(r.tier) > 1 || r.cand.capped || r.cand.adapted) continue; // emplacement rempli pleinement, sans case de sécurité
    const f = r.cand.fiche;
    if (!f.musclesPrincipaux.includes(origFirst)) continue; // même muscle principal (le premier de la fiche d'origine)
    if (levelIdx(f.niveauMin) > origLevel) continue; // jamais plus difficile
    if (TECHNICAL_CAP_FICHES.includes(f.id) && !TECHNICAL_CAP_FICHES.includes(origF.id)) continue; // jamais plus technique
    if (FIXED_DOSE[f.id]) continue;
    const prot = protCoefs(f as unknown as ZoneFiche);
    if (prot.some((c, k) => c > origProt[k] + EPS)) continue; // lombaires / coiffe / dentelé : jamais plus chargés
    const fz = Object.keys(f.securite.zones);
    if (ctx.zones.some((z) => !z.isG && z.level >= 1 && fz.includes(z.key))) continue;
    if (painIds.has(f.id) || fz.some((z) => painZones.has(z))) continue;
    const alt = buildExercise(r.cand, slot, r.tier, ctx);
    alt.warmupSets = e3Sets(alt, ctx);
    alt.sets = Math.min(orig.sets, alt.sets);
    if (alt.capped || alt.adaptations.length || alt.sets < 1) continue;
    const planned: PlannedExercise = { ...plannedOf(alt), supersetGroup: null, startLoadKg: null };
    if (i.painFrozen(planned)) continue;
    const trial = baseExercises.map((x, j) => (j === index ? planned : x));
    const tDay = { ...day, exercises: trial };
    const tGen = gens(tDay);
    const after = weekAt(trial);
    if (!splitCapsOk(tGen, plaf) || !weekCapsOk(after, ctx) || !zoneCapsOk(baseWeek, after, ctx)) continue;
    if (hasNeck && hasHeavyShoulderTrap({ exercises: tGen.map((g) => ({ ...g, alt: undefined })) }, ctx)) continue; // CAL-12
    if (durOf(tDay, tGen, ctx) > baseSec + REPLACE_MAX_EXTRA_SEC) continue;
    const pts = checkZones(after, ctx, i.pool).points;
    const gain = lowZones.reduce((a, z) => a + Math.max(0, (pts[z] ?? 0) - (baseCheck.points[z] ?? 0)), 0);
    const inWeek = weekIds.has(f.id);
    const gap = Math.abs(levelIdx(f.niveauMin) - origLevel);
    const sameMove = f.schema === origF.schema;
    out.push({ exercise: planned, ficheId: f.id, inWeek, gain, sameMove, key: [sameMove ? 0 : 1, inWeek ? 1 : 0, -Math.round(gain * 100), gap, ...r.key] });
  }
  const cmp = (a: (number | string)[], b: (number | string)[]): number => {
    for (let k = 0; k < Math.max(a.length, b.length); k++) {
      if (a[k] === b[k]) continue;
      if (a[k] === undefined) return -1;
      if (b[k] === undefined) return 1;
      return a[k] < b[k] ? -1 : 1;
    }
    return 0;
  };
  return out.sort((a, b) => cmp(a.key, b.key)).slice(0, REPLACE_MAX_OPTIONS).map(({ key: _k, ...o }) => o);
}

/** Jour avec l'exercice `index` remplacé ; un superset est défait (le partenaire se fait seul). */
export function applyReplacement(day: ProgramDay, index: number, next: PlannedExercise): ProgramDay {
  const group = day.exercises[index]?.supersetGroup ?? null;
  return {
    ...day,
    exercises: day.exercises.map((e, j) => (j === index ? { ...next, supersetGroup: null } : group && e.supersetGroup === group ? { ...e, supersetGroup: null } : e)),
  };
}
