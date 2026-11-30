// Durée estimée et ajustement (V-DUREE §4.4) ; supersets antagonistes (V-SUP §4.2).
// Fonctions pures sur une forme minimale de séance, utilisables avec des séances construites à la main (T3c, T25).
import type { ExerciseRole, ExerciseUnit, Level, WarmupSet } from '../data/model';
import {
  ACCESSORY_REMOVAL_ORDER_V2, CORE_OUT_OF_FLOOR_IDS, CORE_REMOVAL_ORDER, CORE_SAFE_FAMILIES, CORE_WHEEL_IDS, P3_LEG_ALLOWED_TAGS, PAIR_CALF_VARIANT_IDS, PAIR_EXCLUDED_TAGS, PAIR_FIXED_STATION_TAGS, PAIR_BEGINNER_DUMBBELL_SLOTS, PAIR_BEGINNER_TAGS, PAIR_HIGH_PULL_PREFIXES, PAIR_REAR_DELT_IDS, PAIR_REAR_DELT_VARIANT_IDS, PAIR_TRICEPS_EXCLUDED_VARIANTS, PAIR_UNSTABLE_TAGS,
  SUPERSET_BEGINNER_MIN_REST_SEC, SUPERSET_FORBIDDEN_SCHEMAS, SUPERSET_MIN_REST_SEC, SUPERSET_SLOTS, PER_SIDE_VARIANT_IDS, TIME, WARMUP, type CoreFamily,
} from './config';
import { TYPE_NOYAU, typeOf } from './split';
import type { SlotKey } from './types';

export interface DurExercise {
  slot: SlotKey;
  role: ExerciseRole;
  sets: number;
  repsMin: number;
  repsMax: number;
  unit: ExerciseUnit;
  holdSec: number | null;
  restSec: number;
  unilateral: boolean;
  capped: boolean;
  adaptations: string[];
  replaces?: string | null;
  chargeable: boolean;
  musclesPrincipaux: string[];
  warmupSets: WarmupSet[];
  supersetGroup: string | null;
  /** D26 (SUP-0 à SUP-5) : inconnus = jamais apparié (lecture prudente). */
  schema?: string;
  ficheId?: string;
  /** 13/11/2026 : variante jouée par côté (PER_SIDE_VARIANT_IDS) sans être « unilatérale » pour le générateur : deux fois le temps de travail par série. */
  variantId?: string;
  tags?: string[];
  coreFamily?: CoreFamily | null;
  niveau?: Level;
  backLoaded?: boolean;
  /** SUP-11 point 4 : zones pour lesquelles la fiche a une ligne de sécurité (inconnu + zone déclarée = jamais apparié). */
  zonesFiche?: string[];
  /** SUP-11 point 5 : muscles secondaires (inconnus = jamais apparié hors core). */
  musclesSecondaires?: string[];
}
export interface DurSession<E extends DurExercise = DurExercise> {
  /** 'A' | 'B' | 'C' (corps entier) ou '<TYPE>-<gabarit>' (D25 : HAUT-A, BAS-B…). */
  label: string;
  /** Séances de force de la semaine (1 à 6). */
  days: number;
  /**
   * SUP-10 : muscles principaux de la séance de musculation planifiée la veille (jour calendaire précédent) ; absent ou [] = aucune
   * séance de musculation la veille ; null = inconnu (doute) : aucune paire.
   */
  veille?: string[] | null;
  level: Level;
  pregnant: boolean;
  /** SUP-11 point 4 : zones déclarées par la personne (hors grossesse) ; absent = aucune. */
  zonesDeclarees?: string[];
  exercises: E[];
  e1Sec: number;
  e2Count: number;
}

/** Variante jouée un côté puis l'autre (PER_SIDE_VARIANT_IDS) : une série = deux fois le temps de travail, sans le délai de changement de côté des unilatéraux. */
const perSideOf = (e: Pick<DurExercise, 'variantId'>): boolean => !!e.variantId && PER_SIDE_VARIANT_IDS.includes(e.variantId);

/** t_exec d'une série : répétitions moyennes x 4 s (x 2 si unilatéral, par côté ou variante par côté) + 10 s si unilatéral ; à durée : maintien (x 2 si unilatéral ou par côté). */
export function tExec(e: Pick<DurExercise, 'unit' | 'holdSec' | 'repsMin' | 'repsMax' | 'unilateral' | 'variantId'>): number {
  const sides = e.unilateral || perSideOf(e);
  if (e.unit === 'sec') return (e.holdSec ?? 0) * (sides ? TIME.unilateralFactor : 1);
  const mean = (e.repsMin + e.repsMax) / 2;
  const factor = sides || e.unit === 'reps_par_cote' ? TIME.unilateralFactor : 1;
  return mean * TIME.secPerRep * factor + (e.unilateral ? TIME.unilateralExtraSec : 0);
}

export function warmupSetSec(w: WarmupSet, unilateral: boolean, perSide = false): number {
  return w.reps * TIME.secPerRep * (unilateral || perSide ? TIME.unilateralFactor : 1) + (unilateral ? TIME.unilateralExtraSec : 0) + WARMUP.e3RestSec;
}

/** Unités de la séance : exercices seuls et paires (dans l'ordre). */
export function units<E extends DurExercise>(s: DurSession<E>): E[][] {
  const out: E[][] = [];
  const seen = new Map<string, E[]>();
  for (const e of s.exercises) {
    if (e.supersetGroup) {
      const g = seen.get(e.supersetGroup);
      if (g) g.push(e);
      else {
        const n = [e];
        seen.set(e.supersetGroup, n);
        out.push(n);
      }
    } else out.push([e]);
  }
  return out;
}

/** T = T_ech + exercices seuls + paires + transitions (secondes). */
export function estimerDuree(s: DurSession): number {
  let t = s.e1Sec + s.e2Count * WARMUP.mobilitySecEach;
  for (const e of s.exercises) for (const w of e.warmupSets) t += warmupSetSec(w, e.unilateral, perSideOf(e));
  const us = units(s);
  for (const u of us) {
    if (u.length === 1) {
      const e = u[0];
      t += e.sets * tExec(e) + (e.sets - 1) * e.restSec;
    } else {
      const sets = Math.max(...u.map((e) => e.sets));
      const rest = pairRestSec(u);
      t += sets * (u.reduce((a, e) => a + tExec(e), 0) + TIME.supersetTransitionSec * (u.length - 1)) + (sets - 1) * rest;
    }
  }
  t += TIME.transitionSec * Math.max(0, us.length - 1) + TIME.transitionSec;
  return t;
}

/** SUP-6 : repos d'une paire = le plus long des deux, jamais moins de 60 s (SUPERSET_MIN_REST_SEC). */
export function pairRestSec(u: readonly Pick<DurExercise, 'restSec'>[]): number {
  const rest = Math.max(...u.map((e) => e.restSec));
  return u.length > 1 ? Math.max(rest, SUPERSET_MIN_REST_SEC) : rest;
}

/**
 * D26 + SUP-11 (30/11/2026, avis coach + kine, core-et-supersets.md §4.5) : paires fermées. P1 élargie aux emplacements de volume
 * (poussée horizontale + tirage), P3 inchangée, P5 biceps + triceps, P6 deltoïde (latéral ou postérieur) + mollets. P2 supprimée,
 * P4 barrée ; P7 (leg extension + leg curl à la machine, accepté sous conditions par le kiné) pas codée : aucune fiche d'extension
 * des jambes à la machine. P8 à P12 (2e avis coach + kine, 30/11/2026) : isolation + accessoire de la même séance, essayées APRÈS les
 * paires antagonistes (le générateur place au plus une isolation par séance : P5 / P6 sont rares).
 */
export type PairId = 'P1' | 'P3' | 'P5' | 'P6' | 'P8' | 'P9' | 'P10' | 'P11' | 'P12' | 'P13' | 'P14';
interface PairDef {
  id: PairId;
  a: readonly SlotKey[];
  b: readonly SlotKey[];
  /** Zones déclarées (tout niveau) qui interdisent la paire, même si la fiche n'a pas de ligne pour elles (kine, SUP-11 point 4c). */
  zones: readonly string[];
}
const PUSH_ACC: readonly SlotKey[] = ['poussee_2', 'poussee_3', 'poussee_4'];
const PULL_ACC: readonly SlotKey[] = ['tirage_2', 'tirage_3', 'tirage_4'];
const PAIRS: readonly PairDef[] = [
  { id: 'P1', a: ['poussee_2', 'poussee_3', 'poussee_4'], b: ['tirage_2', 'tirage_3', 'tirage_4'], zones: [] },
  { id: 'P3', a: ['jambes_2'], b: ['tronc'], zones: [] },
  { id: 'P5', a: ['iso_biceps'], b: ['iso_triceps'], zones: ['coude', 'poignet'] },
  { id: 'P6', a: ['iso_deltoide_lateral', 'iso_deltoide_posterieur'], b: ['iso_mollets'], zones: ['epaule', 'cheville'] },
  { id: 'P8', a: ['iso_biceps'], b: PUSH_ACC, zones: ['coude', 'poignet'] },
  { id: 'P9', a: ['iso_triceps'], b: PULL_ACC, zones: ['coude', 'poignet'] },
  { id: 'P10', a: ['iso_deltoide_posterieur'], b: PUSH_ACC, zones: ['epaule'] },
  { id: 'P11', a: ['iso_deltoide_lateral'], b: PULL_ACC, zones: ['epaule'] },
  { id: 'P12', a: ['iso_mollets'], b: [...PUSH_ACC, ...PULL_ACC], zones: ['cheville'] },
  // SUP-12 (décision de l'utilisateur, 30/11/2026) : pectoraux + triceps, dos + biceps (même chaîne : muscle principal commun toujours refusé).
  { id: 'P13', a: PUSH_ACC, b: ['iso_triceps'], zones: ['coude', 'poignet'] },
  { id: 'P14', a: PULL_ACC, b: ['iso_biceps'], zones: ['coude', 'poignet'] },
];
const PAIR_ORDER: readonly PairId[] = ['P1', 'P3', 'P5', 'P6', 'P8', 'P9', 'P10', 'P11', 'P12', 'P13', 'P14'];
/** SUP-12 : paires permises à un débutant : poussée + tirage, biceps + triceps (kine), pecs + triceps, dos + biceps (utilisateur) ; P8 / P9 retirées (relecteur : sans avis du kiné). */
const BEGINNER_PAIRS: readonly PairId[] = ['P1', 'P5', 'P13', 'P14'];
const ISO_SLOTS: readonly SlotKey[] = ['iso_biceps', 'iso_triceps', 'iso_deltoide_lateral', 'iso_deltoide_posterieur', 'iso_mollets'];
/** P8, P10 : la poussée accessoire est horizontale (`poussee_h`), comme P1. */
/** Paires avec une isolation (relecteur 30/11/2026) : les DEUX exercices ont une ligne dos « garder » (jamais un kickback ni un rowing penché). */
const ISO_PAIRS: readonly PairId[] = ['P5', 'P6', 'P8', 'P9', 'P10', 'P11', 'P12', 'P13', 'P14'];
const PUSH_PAIRS: readonly PairId[] = ['P1', 'P8', 'P10', 'P12', 'P13'];
const LEG_SLOTS: readonly SlotKey[] = ['jambes_genou', 'jambes_2'];
const PAIR_REAR_DELT_VARIANTS_OK = (e: DurExercise): boolean => {
  const id = e.ficheId ?? '';
  if (!PAIR_REAR_DELT_IDS.includes(id)) return false;
  const only = PAIR_REAR_DELT_VARIANT_IDS[id];
  return !only || only.includes(e.variantId ?? '');
};
const isFixed = (e: DurExercise) => e.tags!.some((t) => PAIR_FIXED_STATION_TAGS.includes(t));

/** SUP-0 + SUP-11 : un exercice peut-il entrer dans une paire ? (définition fermée ; tout ce qui échoue est interdit, SUP-3). */
export function pairEligible(e: DurExercise): boolean {
  if (!SUPERSET_SLOTS.includes(e.slot)) return false; // point 1 : accessoires seulement (jamais pilier, charnière, tirage_1, jambes_3/4)
  if (e.capped || e.adaptations.length > 0 || e.replaces) return false; // point 5, SUP-2 point 5, SUP-9
  if (!e.tags || !e.schema) return false; // matériel ou schéma inconnu : jamais apparié (lecture prudente)
  if (!e.musclesPrincipaux.length) return false; // SUP-11 point 5 : muscles inconnus : refus
  if (e.tags.some((t) => PAIR_EXCLUDED_TAGS.includes(t))) return false; // point 2 : liste B1 sans machine ni poulie (SUP-11)
  // SUP-11 point 2 : machine ou poulie seulement si la ligne dos de la fiche est « garder » (jamais tirage buste penché, ni charge sur l'axe).
  if (isFixed(e) && e.backLoaded !== false) return false;
  // Point 3 : poussee_v, saut, porte, cardio ; seule exception : l'élévation latérale de l'emplacement iso_deltoide_lateral (SUP-11).
  if (SUPERSET_FORBIDDEN_SCHEMAS.includes(e.schema) && !(e.slot === 'iso_deltoide_lateral' && e.schema === 'poussee_v')) return false;
  // P6, P12 : mollets assis ou au poids du corps avec appui, liste fermée de variantes (jamais debout chargé, sac à dos compris).
  if (e.slot === 'iso_mollets' && !PAIR_CALF_VARIANT_IDS.includes(e.variantId ?? '')) return false;
  if (e.slot === 'iso_deltoide_posterieur' && !PAIR_REAR_DELT_VARIANTS_OK(e)) return false; // kine : oiseau buste penché exclu
  if (e.slot === 'iso_triceps' && PAIR_TRICEPS_EXCLUDED_VARIANTS.includes(e.variantId ?? '')) return false; // kine : jamais au-dessus de la tête
  if (e.niveau === 'avance') return false; // SUP-3 : niveau avancé
  if (e.ficheId && CORE_OUT_OF_FLOOR_IDS.includes(e.ficheId)) return false; // inventaire : extension-dorsale-ballon jamais en paire
  return true;
}

/** Règles de paire entre deux exercices donnés (a dans les emplacements A de la paire, b dans ceux de B). */
function pairOk(s: DurSession, p: PairDef, a: DurExercise, b: DurExercise): boolean {
  if (a.supersetGroup || b.supersetGroup) return false;
  if (!pairEligible(a) || !pairEligible(b)) return false;
  if (LEG_SLOTS.includes(a.slot) && LEG_SLOTS.includes(b.slot)) return false; // SUP-2 point 2
  if (a.musclesPrincipaux.some((m) => b.musclesPrincipaux.includes(m))) return false; // SUP-1 (OK, S-SUP)
  // SUP-10 : aucun muscle principal de la paire n'est muscle principal d'un exercice de la séance de la veille.
  if (s.veille && [...a.musclesPrincipaux, ...b.musclesPrincipaux].some((m) => s.veille!.includes(m))) return false;
  // SUP-5 : jamais deux exercices du même schéma, sauf un exercice d'isolation (P13 développé + extension triceps, P14 tirage + curl).
  if (a.schema === b.schema && !ISO_SLOTS.includes(a.slot) && !ISO_SLOTS.includes(b.slot)) return false;
  if (a.coreFamily && b.coreFamily) return false; // SUP-2 points 3 et 4 : core + core, même famille
  const core = a.coreFamily ? a : b.coreFamily ? b : null;
  if (core) {
    const other = core === a ? b : a;
    // P3 : core CF1 ou CF2, jamais roue abdominale ; SUP-2 point 4 : jamais avec une charnière, un rowing penché, une fiche
    // dont la ligne dos n'est pas « garder » (inconnu : refusé).
    if (!CORE_SAFE_FAMILIES.includes(core.coreFamily!) || CORE_WHEEL_IDS.includes(core.ficheId ?? '')) return false;
    if (other.schema === 'charniere' || (other.ficheId ?? '').startsWith('rowing') || other.backLoaded !== false) return false;
  }
  // SUP-12 (décision de l'utilisateur, 30/11/2026) : refus « principal de l'un = secondaire de l'autre » et « même prise » retirés ;
  // seuls restent le muscle PRINCIPAL commun (SUP-1) et la zone blessée portée par les deux fiches (ci-dessous).
  // SUP-11 point 6 (coach) : matériel proche : au plus une station fixe (machine ou poulie), sauf poulie + poulie.
  if (isFixed(a) && isFixed(b) && (a.tags!.includes('machine') || b.tags!.includes('machine'))) return false;
  // SUP-11 point 4 (kine) : zone déclarée (tout niveau, même case « garder ») portée par les deux fiches, ou zone de la paire : refus.
  const zones = s.zonesDeclarees ?? [];
  if (zones.length) {
    if (!a.zonesFiche || !b.zonesFiche) return false; // inconnu : lecture prudente
    if (zones.some((z) => a.zonesFiche!.includes(z) && b.zonesFiche!.includes(z))) return false;
    if (zones.some((z) => p.zones.includes(z))) return false;
  }
  // P1, P8, P10, P12 : la poussée accessoire est horizontale ou inclinée, jamais poussee_v.
  if (PUSH_PAIRS.includes(p.id) && [a, b].some((e) => PUSH_ACC.includes(e.slot) && e.schema !== 'poussee_h')) return false;
  // P11 (coach) : jamais un tirage haut ou vers le visage avec l'élévation latérale (deltoïde et trapèze déjà sollicités).
  if (p.id === 'P11' && PAIR_HIGH_PULL_PREFIXES.some((x) => (b.ficheId ?? '').startsWith(x))) return false;
  // P5, P6, P8 à P12 (relecteur) : les deux exercices ont une ligne dos « garder » (jamais un kickback ni un rowing penché).
  if (ISO_PAIRS.includes(p.id) && (a.backLoaded !== false || b.backLoaded !== false)) return false;
  // P6, P12 (kine, relecteur) : mollet fatigué = appui moins sûr : l'autre exercice n'est jamais instable (porte, sangles).
  if ((p.id === 'P6' || p.id === 'P12') && [a, b].some((e) => e.slot !== 'iso_mollets' && e.tags!.some((t) => PAIR_UNSTABLE_TAGS.includes(t)))) return false;
  // P12 (coach + kine) : mollet fatigué = appui moins sûr : jamais avec un tirage ou une poussée instable (porte, sangles) ni penché.
  if (p.id === 'P12' && (b.tags!.some((t) => PAIR_UNSTABLE_TAGS.includes(t)) || b.backLoaded !== false)) return false;
  // SUP-12 : débutant : paires du haut du corps seulement, exercices simples, stables et guidés (liste de matériel fermée, haltères seulement
  // en curl / extension triceps), ligne dos « garder », aucune zone déclarée (kine).
  if (s.level === 'debutant') {
    if (!BEGINNER_PAIRS.includes(p.id) || zones.length) return false;
    for (const e of [a, b]) {
      if (e.backLoaded !== false || e.niveau !== 'debutant') return false;
      if (!e.tags!.every((t) => PAIR_BEGINNER_TAGS.includes(t))) return false;
      if (e.tags!.includes('halteres') && !PAIR_BEGINNER_DUMBBELL_SLOTS.includes(e.slot)) return false;
    }
  }
  // P3 plus strict que SUP-0 : jambes_2 au poids du corps ou à l'élastique seulement (aucune charge, haltères compris).
  if (p.id === 'P3' && (a.chargeable || !a.tags!.every((t) => P3_LEG_ALLOWED_TAGS.includes(t)))) return false;
  return true;
}

/** Première paire (a, b) permise pour cette définition, dans l'ordre de la séance. */
function findPair<E extends DurExercise>(s: DurSession<E>, p: PairDef): [E, E] | null {
  if (s.pregnant) return null; // SUP-9
  // SUP-4 levé par SUP-12 (décision de l'utilisateur, 30/11/2026) : débutant permis sous les conditions de pairOk.
  if (s.veille === null) return null; // SUP-10 : veille inconnue -> pas de paire (lecture prudente)
  for (const a of s.exercises) {
    if (!p.a.includes(a.slot)) continue;
    for (const b of s.exercises) if (b !== a && p.b.includes(b.slot) && pairOk(s, p, a, b)) return [a, b];
  }
  return null;
}

/** V-SUP resserré par D26 (SUP-0 à SUP-5, SUP-9) et élargi par SUP-11 : une paire de ce type est-elle possible ? */
export function canPair(s: DurSession, id: PairId): boolean {
  return findPair(s, PAIRS.find((x) => x.id === id)!) !== null;
}

function formPair<E extends DurExercise>(s: DurSession<E>, id: PairId): boolean {
  const found = findPair(s, PAIRS.find((x) => x.id === id)!);
  if (!found) return false;
  const [a, b] = found;
  // Nom libre (formAllPairs est rappelé après les ajouts et les plafonds : jamais deux paires du même nom).
  const used = new Set(s.exercises.map((e) => e.supersetGroup));
  let n = 1;
  while (used.has(n === 1 ? `${s.label}-${id}` : `${s.label}-${id}-${n}`)) n++;
  const g = n === 1 ? `${s.label}-${id}` : `${s.label}-${id}-${n}`;
  // SUP-12 (kine) : débutant : repos de la paire d'au moins 90 s (repos de la paire = le plus long des deux, pairRestSec).
  const minRest = s.level === 'debutant' ? SUPERSET_BEGINNER_MIN_REST_SEC : 0;
  const A = { ...a, supersetGroup: g, restSec: Math.max(a.restSec, minRest) };
  const B = { ...b, supersetGroup: g, restSec: Math.max(b.restSec, minRest) };
  // La paire garde la place du premier exercice (V-ORDRE).
  const rest = s.exercises.filter((e) => e !== a && e !== b);
  const at = s.exercises.filter((e, i) => e !== b && i < s.exercises.indexOf(a)).length;
  rest.splice(at, 0, A, B);
  s.exercises = rest;
  return true;
}

/** Forme les paires dans l'ordre PAIR_ORDER (antagonistes d'abord) si permises (option « gagner du temps ») ; plusieurs paires d'un même type si la séance le permet. */
export function formAllPairs<E extends DurExercise>(s: DurSession<E>): DurSession<E> {
  const c = { ...s, exercises: [...s.exercises] };
  for (const id of PAIR_ORDER) while (formPair(c, id));
  return c;
}

function removeSlot<E extends DurExercise>(s: DurSession<E>, slot: SlotKey): boolean {
  const e = s.exercises.find((x) => x.slot === slot);
  if (!e) return false;
  s.exercises = s.exercises
    .filter((x) => x !== e)
    .map((x) => (e.supersetGroup && x.supersetGroup === e.supersetGroup ? { ...x, supersetGroup: null } : x));
  return true;
}

export interface AdjustResult<E extends DurExercise> {
  session: DurSession<E>;
  /** Actions appliquées, dans l'ordre (pour les tests et l'explication). */
  actions: string[];
  removedCore: SlotKey[];
  removedAccessory: SlotKey[];
  /** T > D même réduite aux piliers (seul cas toléré, V-MSG-DUREE avec la durée réelle). */
  overBudget: boolean;
  trace: number[];
}

/**
 * V-DUREE : tant que T > D, appliquer la prochaine action (1 à 6), recalculer ; jamais retirer un pilier ni E1, ni raccourcir un repos.
 * D26 (CORE-TPS-1) : après les accessoires et l'échauffement, le tronc AU-DELÀ du plancher est raccourci (2 -> 1 série) puis retiré,
 * avant la charnière et tirage_1 ; un tronc qui fait partie du plancher (`coreProtected`) n'est jamais retiré.
 */
export function ajusterDuree<E extends DurExercise>(s0: DurSession<E>, dSec: number, opts: { coreProtected?: boolean } = {}): AdjustResult<E> {
  const s: DurSession<E> = { ...s0, exercises: [...s0.exercises] };
  const actions: string[] = [];
  const removedCore: SlotKey[] = [];
  const removedAccessory: SlotKey[] = [];
  const trace = [estimerDuree(s)];
  const type = typeOf(s.label);
  // D25 (§1.1) : accessoires par indice décroissant ; le noyau du type n'est jamais retiré (STR-REP-4). Corps entier : ordre existant
  // (fonctionnel, jambes_2, tirage_2, poussee_2) puis action 6 sur le noyau (CORE_REMOVAL_ORDER ; 1 jour : ligne de 2 jours).
  const accessories = ACCESSORY_REMOVAL_ORDER_V2.filter((x) => !TYPE_NOYAU[type].includes(x as SlotKey));
  const coreOrder = type === 'CE' ? (CORE_REMOVAL_ORDER[s.days <= 2 ? 2 : 3][s.label] ?? []) : [];
  const steps: [string, () => boolean][] = [
    ...(['P1', 'P3'] as const).map((id) => [`paire:${id}`, () => formPair(s, id)] as [string, () => boolean]),
    ...accessories.map(
      (slot) => [`retrait:${slot}`, () => removeSlot(s, slot as SlotKey) && (removedAccessory.push(slot as SlotKey), true)] as [string, () => boolean],
    ),
    [
      'series:2',
      () => {
        let changed = false;
        s.exercises = s.exercises.map((e) => {
          if (e.role !== 'pilier' && e.sets > 2) {
            changed = true;
            return { ...e, sets: 2 };
          }
          return e;
        });
        return changed;
      },
    ],
    [
      'e3:75',
      () => {
        let changed = false;
        s.exercises = s.exercises.map((e) => {
          const ws = e.warmupSets.filter((w) => w.percent !== WARMUP.e3HeavyPercent);
          if (ws.length !== e.warmupSets.length) {
            changed = true;
            return { ...e, warmupSets: ws };
          }
          return e;
        });
        return changed;
      },
    ],
    [
      'echauffement:court',
      () => {
        if (s.e1Sec <= WARMUP.generalReducedSec && s.e2Count <= WARMUP.mobilityReducedCount) return false;
        s.e1Sec = Math.min(s.e1Sec, WARMUP.generalReducedSec);
        s.e2Count = Math.min(s.e2Count, WARMUP.mobilityReducedCount);
        return true;
      },
    ],
    ...(opts.coreProtected
      ? []
      : ([
          [
            'tronc:1serie',
            () => {
              const e = s.exercises.find((x) => x.slot === 'tronc');
              if (!e || e.sets <= 1) return false;
              s.exercises = s.exercises.map((x) => (x === e ? { ...x, sets: 1 } : x));
              return true;
            },
          ],
          ['retrait:tronc', () => removeSlot(s, 'tronc') && (removedCore.push('tronc'), true)],
        ] as [string, () => boolean][])),
    ...coreOrder.map(
      (slot) => [`retrait:${slot}`, () => removeSlot(s, slot as SlotKey) && (removedCore.push(slot as SlotKey), true)] as [string, () => boolean],
    ),
  ];
  for (const [name, step] of steps) {
    if (estimerDuree(s) <= dSec) break;
    if (step()) {
      actions.push(name);
      trace.push(estimerDuree(s));
    }
  }
  return { session: s, actions, removedCore, removedAccessory, overBudget: estimerDuree(s) > dSec, trace };
}
