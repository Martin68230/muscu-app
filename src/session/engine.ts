// Machine à états de la séance (F5). Fonctions PURES : (jour de programme, état, action, heure) -> nouvel état.
// Aucune écriture, aucun accès réseau, aucune horloge cachée : l'heure `now` (ms) est toujours fournie. La
// persistance (IndexedDB) est dans store.ts ; le minuteur dans timer.ts.
//
// Déroulé : échauffement -> exercices (séries, supersets) -> fin.
// Les « étapes » (Step) sont dérivées du jour de programme, sans état : le curseur n'est qu'un index dans cette liste,
// donc la reprise après fermeture ne demande de sauvegarder qu'un nombre.
import type { InjuryZone, PlannedExercise, ProgramDay, SessionCursor } from '../data/model';
import { nextCalibrationStep, type CalibrationStep } from '../generator/calibration';
import { SUPERSET_MIN_REST_SEC, TIME, WARMUP } from '../generator/config';
import { echelonCalibrationStep } from './progression';
import { CALIBRATION_JUMP, INTENSIFY } from './progression-config';

/** adaptation-regles.md C1 [kine] : paliers de baisse d'étalonnage au plus par exercice et par séance. NON SOURCÉ. */
export const MAX_CALIB_DROPS = 2;
import { isPerSide, needsRir } from './sides';
import { adjustRest as adjustRestState, REST_ADJUST_STEP_SEC, remainingMs, startRest, type RestState } from './timer';

export class SessionError extends Error {}

export type Phase = 'echauffement' | 'exercices' | 'fin';
export type Outcome = 'en_cours' | 'terminee' | 'abandon' | 'symptome';

export interface Step {
  kind: 'warmup' | 'work';
  /** Index dans `day.exercises`. */
  exercise: number;
  /** Rang de la série (de travail, ou d'échauffement selon `kind`), à partir de 0. */
  set: number;
  /** Face du superset : 0 = A, 1 = B (0 si l'exercice est seul). */
  face: number;
  side: 'gauche' | 'droite' | null;
  /** Repos après cette étape (0 = aucun). */
  restAfterSec: number;
  restKind: 'repos' | 'transition';
  /** Repos de la paire, utilisé à la place de la transition quand le partenaire est sauté. */
  pairRestSec: number;
  block: number;
}

/** Dérive les étapes d'un jour. Superset (même `supersetGroup`) : A1, B1, repos de la paire, A2, B2, … (generateur-v1.md §4.2). */
export function buildSteps(exercises: readonly PlannedExercise[]): Step[] {
  const steps: Step[] = [];
  const done = new Set<number>();
  let block = 0;
  exercises.forEach((first, i) => {
    if (done.has(i)) return;
    const members = [i];
    if (first.supersetGroup) {
      exercises.forEach((o, j) => {
        if (j > i && !done.has(j) && o.supersetGroup === first.supersetGroup) members.push(j);
      });
    }
    members.forEach((m) => done.add(m));
    // Échauffement de chaque exercice du bloc (série d'échauffement : jamais comptée dans le travail).
    members.forEach((m, face) => {
      exercises[m].warmupSets.forEach((_w, k) =>
        steps.push({ kind: 'warmup', exercise: m, set: k, face, side: null, restAfterSec: WARMUP.e3RestSec, restKind: 'repos', pairRestSec: WARMUP.e3RestSec, block }),
      );
    });
    const rounds = Math.max(...members.map((m) => exercises[m].sets));
    for (let r = 0; r < rounds; r++) {
      const active = members.filter((m) => r < exercises[m].sets);
      // SUP-6 : repos de la paire = le plus long des deux, jamais moins de 60 s (exercice seul : son propre repos).
      const pairRest = Math.max(...active.map((m) => exercises[m].restSec), members.length > 1 ? SUPERSET_MIN_REST_SEC : 0);
      active.forEach((m, a) => {
        const sides: ('gauche' | 'droite' | null)[] = isPerSide(exercises[m]) ? ['gauche', 'droite'] : [null];
        sides.forEach((side, s) => {
          const lastSide = s === sides.length - 1;
          const lastInRound = a === active.length - 1;
          let restAfterSec = 0;
          let restKind: Step['restKind'] = 'repos';
          if (!lastSide) restAfterSec = 0; // changement de côté : l'autre côté sert de repos
          else if (!lastInRound) {
            restAfterSec = TIME.supersetTransitionSec;
            restKind = 'transition';
          } else restAfterSec = pairRest;
          steps.push({ kind: 'work', exercise: m, set: r, face: members.indexOf(m), side, restAfterSec, restKind, pairRestSec: pairRest, block });
        });
      });
    }
    block++;
  });
  return steps;
}

/**
 * Exercice sans charge à échelons (poids du corps, élastique) : ce que le moteur doit savoir pour l'étalonnage (progression-et-bilan-v1.md §2).
 * `null` pour un exercice à charge. Construit par l'interface depuis les fiches, l'historique et les décisions de la personne.
 */
export interface EchelonInfo {
  /** Échelon du programme pour cet exercice. */
  echelon: number;
  /** Séance d'étalonnage de la fiche : aucune série faite à ce couple (fiche, échelon), ou séance d'arrivée après une montée ou une descente acceptée. */
  calibration: boolean;
  /** Plafond d'étalonnage (V-ETAL-E (e), E7) : jamais de montée au-dessus. `null` = pas d'autre plafond que `up`. */
  ceiling: number | null;
  /** Aucune montée possible : fiche `capped`, grossesse, symptôme récent, retour de gêne (R7), exercice adapté. */
  noRaise: boolean;
  /** Échelon `e+1` permis (niveau, matériel) et sa variante, ou null. */
  up: { echelon: number; variantId: string } | null;
  /** Échelon `e-1` et sa variante, ou null. */
  down: { echelon: number; variantId: string } | null;
}

/** Contexte d'exécution (jamais enregistré) : matériel, grossesse, étalonnage. Construit par store.ts depuis le profil et l'historique. */
export interface EngineContext {
  /** Grossesse / post-partum : jamais de hausse (V-PRIO). */
  pregnant: boolean;
  /** Première fois pour cette variante : séance d'étalonnage (V-ETAL §5.1). */
  isCalibration(ex: PlannedExercise): boolean;
  /** Charges possibles autour de `currentKg` (paliers réels des haltères du profil, sinon pas de 1 kg). */
  availableLoadsKg(ex: PlannedExercise, currentKg: number | null): number[];
  availableEchelons?(ex: PlannedExercise): number[];
  echelonOf?(ex: PlannedExercise): number | undefined;
  /** F6 : étalonnage des échelons pour un exercice sans charge ; null pour un exercice à charge. */
  echelonInfo?(ex: PlannedExercise): EchelonInfo | null;
  /** D26 (SUP-2 point 7) : retour après gêne (la dernière séance de cette fiche a eu « ça fait mal ») : nouvel étalonnage (R7). */
  afterPain?(ex: PlannedExercise): boolean;
  /** SUP-12 (kine) : « ça fait mal » sur l'une des 2 dernières séances de cette fiche : jamais en paire (tous niveaux). */
  painRecent?(ex: PlannedExercise): boolean;
  /** SUP-12 (kine) : débutant (ou niveau inconnu) dont cette variante n'a pas encore 2 séances faites : paire au plus tôt à la 3e séance. */
  pairNotReady?(ex: PlannedExercise): boolean;
  /** adaptation-regles.md §5 [kine] : gel douleur sur une zone de la fiche : aucune montée d'étalonnage (charge ou échelon). */
  raiseFrozen?(ex: PlannedExercise): boolean;
  /** D26 (SUP-8 point 2) : la fiche de l'exercice porte une ligne pour cette zone (quelle que soit la case). Absent : inconnu. */
  zoneOnFiche?(ex: PlannedExercise, zone: InjuryZone): boolean;
  /** SUP-10 : muscles principaux de la fiche de l'exercice ; null = inconnus (doute : pas de paire). */
  mainMusclesOf?(ex: PlannedExercise): string[] | null;
  /** L'exercice se fait un côté à la fois (variante « un bras », « une jambe », « alterné »…), pour compléter un programme généré avant le champ `perSide`. */
  perSideOf?(ex: PlannedExercise): boolean;
}

/** Complète `perSide` sur la copie du jour jouée (plan enregistré avec la séance) : le lecteur suit ce plan, jamais une déduction à la volée. */
export function withPerSide(day: ProgramDay, ctx: EngineContext): ProgramDay {
  if (!ctx.perSideOf) return day;
  let changed = false;
  const exercises = day.exercises.map((e) => {
    if (isPerSide(e) || e.role === 'cardio' || e.jump || !ctx.perSideOf!(e)) return e;
    changed = true;
    return { ...e, perSide: true };
  });
  return changed ? { ...day, exercises } : day;
}

/**
 * D26 (SUP-2 point 7) : la paire est décidée à la génération, mais le lecteur ne l'applique pas si l'un des deux exercices est en
 * étalonnage (première séance, séance d'arrivée à un échelon, reprise douce) ou en retour après gêne : les deux sont alors faits
 * séparément, chacun avec son repos, sans message d'erreur. Renvoie la copie du jour à jouer (plan enregistré avec la séance).
 */
export function pairsForSession(day: ProgramDay, ctx: EngineContext, opts: { veille?: string[] | null } = {}): ProgramDay {
  const groups = [...new Set(day.exercises.map((e) => e.supersetGroup).filter((g): g is string => !!g))];
  if (!groups.length) return day;
  // SUP-10 (au démarrage, date réellement jouée) : un muscle principal de la paire travaillé comme principal la veille, ou veille
  // inconnue, ou muscles illisibles -> séries classiques (sans message d'erreur). `veille` absent : contrôle déjà fait à la génération.
  const veilleBlocks = (members: PlannedExercise[]): boolean => {
    if (opts.veille === undefined) return false;
    if (opts.veille === null) return true;
    const muscles = members.map((e) => ctx.mainMusclesOf?.(e) ?? null);
    if (muscles.some((m) => m === null)) return true;
    return muscles.some((m) => m!.some((x) => opts.veille!.includes(x)));
  };
  const calibrating = (ex: PlannedExercise) => {
    if (ex.reprise?.calibration) return true;
    const info = ctx.echelonInfo?.(ex) ?? null;
    return info ? info.calibration : ctx.isCalibration(ex);
  };
  let exercises = day.exercises;
  for (const g of groups) {
    const members = exercises.filter((e) => e.supersetGroup === g);
    // SUP-12 (kine, relecteur) : douleur sur l'une des 2 dernières séances d'un membre -> 'gene' ; débutant sans 2 séances faites -> 'debutant'.
    const pain = members.some((e) => !!ctx.afterPain?.(e) || !!ctx.painRecent?.(e));
    const why = members.some(calibrating) ? 'etalonnage' : pain ? 'gene' : members.some((e) => !!ctx.pairNotReady?.(e)) ? 'debutant' : veilleBlocks(members) ? 'veille' : null;
    if (!why) continue;
    exercises = exercises.map((e) => (e.supersetGroup === g ? { ...e, supersetGroup: null, pairDeferred: why } : e));
  }
  return exercises === day.exercises ? day : { ...day, exercises };
}

/**
 * D26 (SUP-8) : après « ça fait mal » sur un exercice d'une paire, la paire est dissoute. Partenaire qui a encore des séries : le lecteur
 * propose « Continuer seul » et « Passer au suivant », sauf si la zone déclarée est portée par la fiche du partenaire, ou inconnue
 * (lecture prudente) : seulement « Passer au suivant ». Aucune décision automatique.
 */
export interface PairPain {
  partner: number;
  canContinue: boolean;
}
export const NEUTRAL_CONTEXT: EngineContext = {
  pregnant: false,
  isCalibration: () => false,
  availableLoadsKg: (_ex, cur) => (cur === null ? [] : [Math.max(0, cur - 1), cur, cur + 1]),
};

export interface EngineState {
  phase: Phase;
  /** Index de l'étape courante dans `buildSteps(day.exercises)` ; `steps.length` = terminé. */
  step: number;
  skipped: number[];
  painExercises: number[];
  rest: RestState | null;
  startedAt: number;
  endedAt: number | null;
  outcome: Outcome;
  /** Charge en cours par exercice (préremplit la série suivante). */
  loads: Record<number, number | null>;
  workSetsDone: number;
  /** F6 : échelon changé pendant la séance par exercice (une seule fois, à la première série de travail). */
  echelonSwitches: Record<number, { echelon: number; variantId: string; from: number }>;
  /** F6 : exercices dont la première série de travail a déjà décidé de l'échelon. */
  calibDecided: number[];
  /** adaptation-regles.md C1 [kine] : un index d’exercice par baisse de charge d’étalonnage faite dans la séance (2 au plus). */
  calibDrops?: number[];
  /** Point 4 (06/11/2026) : un index d'exercice par série propre consécutive d'étalonnage (réserve >= 4 au haut de la fourchette) ; remis à zéro sinon. */
  calibClean?: number[];
  /** Point 4 : un index d'exercice par hausse d'étalonnage faite dans la séance (1 au plus, 2 si séries nettement trop légères). */
  calibRaises?: number[];
  /** 28/11/2026 : à un bras ou une jambe, côté gauche « nettement trop léger » noté en attente (-(index + 1)) jusqu'au côté droit. */
  calibLight?: number[];
}

export interface SetInput {
  reps?: number | null;
  loadKg?: number | null;
  /** « Combien de répétitions te restait-il ? » 0 à 4 (« 4+ » vaut 4). */
  rir?: number | null;
  side?: 'gauche' | 'droite' | null;
  holdSec?: number | null;
  /** Le lecteur exige la réserve (RIR) à chaque série de travail : sans elle, la série est refusée (sauf douleur). */
  requireRir?: boolean;
  pain?: boolean;
  painZone?: InjuryZone | 'inconnu' | null;
  comment?: string;
}

export interface SetEntry {
  exercise: number;
  step: number;
  set: number;
  face: number;
  isWarmup: boolean;
  side: 'gauche' | 'droite' | null;
  reps: number | null;
  loadKg: number | null;
  rir: number | null;
  /** Ressenti 0 à 4 (même échelle que la réserve) pour les exercices à durée ou « par côté » à dose fixe : enregistré, jamais lu par les règles de progression. */
  felt: number | null;
  holdSec: number | null;
  pain: boolean;
  painZone: InjuryZone | 'inconnu' | null;
  comment: string;
  completedAt: number;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  targetRir: number | null;
  isCalibration: boolean;
  capped: boolean;
  echelon: number | null;
  /** Variante réellement faite (change si l'échelon change pendant la séance). */
  variantId: string;
}

export interface SetResult {
  state: EngineState;
  entry: SetEntry;
  /** Étalonnage : charge (ou échelon) proposée pour la série suivante ; null hors étalonnage. */
  suggestion: CalibrationStep | null;
  /** F6 : l'échelon change pour les séries restantes de l'exercice (étalonnage d'un exercice sans charge). */
  echelonChange: { exercise: number; from: number; to: number; variantId: string } | null;
  /** D26 (SUP-8) : douleur pendant une paire : partenaire et choix proposés ; null hors paire. */
  pairPain?: PairPain | null;
  /** C1 [kine] : 2 baisses de charge déjà faites sur cet exercice dans la séance : plus de 3e baisse, message « version plus facile ou on arrête là ». */
  dropLimit?: boolean;
  /** Étalonnage : série propre, la charge est gardée seulement en attendant une 2e série propre (texte « on montera »). */
  waitClean?: boolean;
  /** Étalonnage sans charge : série très facile mais aucun échelon supérieur permis (dernier échelon, niveau, matériel, plafond…). */
  echelonTop?: boolean;
  /** intensification-au-sommet.md (PROVISOIRE) : étalonnage, série très facile (réserve 4+, haut de la fourchette) mais aucun cran ni échelon au-dessus, hors gel et reprise : options au choix. */
  loadTop?: boolean;
  /** reserve-4-plus.md : série à réserve 4+ sous le haut de la fourchette : répétitions visées à la série suivante (jamais seulement « garde la même charge »). */
  moreReps?: number;
  /** reserve-4-plus.md : série à réserve 4+ au haut de la fourchette, un cran / échelon existe : la montée se décide à la séance suivante. */
  easyUp?: boolean;
}

// ----- Aides -----
function nextStepIndex(steps: readonly Step[], from: number, skipped: readonly number[]): number {
  let i = from;
  while (i < steps.length && skipped.includes(steps[i].exercise)) i++;
  return i;
}
const clone = (s: EngineState): EngineState => ({
  ...s,
  skipped: [...s.skipped],
  painExercises: [...s.painExercises],
  loads: { ...s.loads },
  echelonSwitches: { ...s.echelonSwitches },
  calibDecided: [...s.calibDecided],
  calibDrops: [...(s.calibDrops ?? [])],
  calibClean: [...(s.calibClean ?? [])],
  calibRaises: [...(s.calibRaises ?? [])],
});

function hasWarmup(day: ProgramDay): boolean {
  const w = day.warmup;
  return !!w && (!!w.general || w.mobility.length > 0);
}

function num(v: unknown, label: string, min: number, max: number, integer = false): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v))) {
    throw new SessionError(`${label} invalide`);
  }
  return v;
}

/** Charge d'une série d'échauffement : pourcentage de la charge de travail (arrondi vers le bas), ou échelon -> poids du corps. */
export function warmupLoadKg(workKg: number | null, percent: number | null, allowed: readonly number[] = []): number | null {
  if (workKg === null || percent === null) return null;
  const raw = (workKg * percent) / 100;
  const below = [...allowed].filter((l) => l <= raw).sort((a, b) => b - a)[0];
  return below ?? Math.floor(raw * 2) / 2;
}

// ----- Actions -----
export function startSession(day: ProgramDay, now: number): EngineState {
  const steps = buildSteps(day.exercises);
  const loads: Record<number, number | null> = {};
  day.exercises.forEach((ex, i) => (loads[i] = ex.startLoadKg));
  return {
    phase: hasWarmup(day) ? 'echauffement' : steps.length ? 'exercices' : 'fin',
    step: 0,
    skipped: [],
    painExercises: [],
    rest: null,
    startedAt: now,
    endedAt: null,
    outcome: 'en_cours',
    loads,
    workSetsDone: 0,
    echelonSwitches: {},
    calibDecided: [],
    calibDrops: [],
  };
}

function assertRunning(state: EngineState): void {
  if (state.outcome !== 'en_cours') throw new SessionError('La séance est terminée.');
}

/** Fin de l'échauffement (ou « passer l'échauffement ») : passe aux exercices. */
export function endWarmup(day: ProgramDay, state: EngineState): EngineState {
  assertRunning(state);
  if (state.phase !== 'echauffement') return state;
  const s = clone(state);
  s.phase = buildSteps(day.exercises).length ? 'exercices' : 'fin';
  return s;
}

/**
 * Série faite. `pain: true` équivaut à `markPain` : l'exercice s'arrête, les séries restantes sont annulées, aucune
 * hausse, pas de repos (generateur-v1.md §6.8 point 2).
 */
export function completeSet(day: ProgramDay, state: EngineState, input: SetInput, ctx: EngineContext, now: number): SetResult {
  assertRunning(state);
  if (state.phase !== 'exercices') throw new SessionError("Termine d'abord l'échauffement.");
  const steps = buildSteps(day.exercises);
  const cur = nextStepIndex(steps, state.step, state.skipped);
  if (cur >= steps.length) throw new SessionError('Plus de série à faire.');
  const st = steps[cur];
  const ex = day.exercises[st.exercise];
  const pain = input.pain === true;

  const reps = num(input.reps, 'Répétitions', 0, 500, true);
  const loadKg = num(input.loadKg, 'Charge', 0, 1000);
  const rir = num(input.rir, 'Réserve', 0, 4, true);
  const holdSec = num(input.holdSec, 'Durée de maintien', 0, 3600);
  if (!pain && st.kind === 'work') {
    if (ex.unit === 'sec' ? (holdSec ?? ex.holdSec) === null : reps === null) throw new SessionError('Saisis les répétitions faites.');
    if (input.requireRir && needsRir(ex, false) && rir === null) throw new SessionError(ex.unit === 'sec' ? 'Indique combien de temps tu aurais pu tenir en plus.' : 'Indique combien de répétitions te restaient.');
  }

  const info = ctx.echelonInfo?.(ex) ?? null;
  const sw = state.echelonSwitches[st.exercise];
  // Reprise douce (seance-manquee-v1.md SM-12) : étalonnage de nouveau, « garder / descendre » seulement, plafond C0.
  const rep = ex.reprise ?? null;
  const calibrating = st.kind === 'work' && (!!rep?.calibration || (info ? info.calibration : ctx.isCalibration(ex)));
  const capped = ex.capped || ctx.pregnant;
  const curEchelon = sw ? sw.echelon : info ? info.echelon : null;
  const entry: SetEntry = {
    exercise: st.exercise,
    step: cur,
    set: st.set,
    face: st.face,
    isWarmup: st.kind === 'warmup',
    side: st.side ?? input.side ?? null,
    reps,
    loadKg: loadKg ?? (st.kind === 'warmup' ? null : state.loads[st.exercise] ?? null),
    rir: st.kind === 'warmup' || ex.unit !== 'reps' ? null : rir,
    felt: st.kind === 'warmup' || ex.unit === 'reps' || !needsRir(ex, false) ? null : rir,
    holdSec: ex.unit === 'sec' ? (holdSec ?? ex.holdSec) : null,
    pain,
    painZone: pain ? (input.painZone ?? 'inconnu') : null,
    comment: (input.comment ?? '').slice(0, 500),
    completedAt: now,
    targetRepsMin: st.kind === 'work' ? ex.repsMin : null,
    targetRepsMax: st.kind === 'work' ? ex.repsMax : null,
    targetRir: st.kind === 'work' && ex.unit !== 'sec' ? ex.rirTarget : null,
    isCalibration: calibrating,
    capped,
    // Exercice à charge : pas d'échelon enregistré (progression-et-bilan-v1.md §2 point 4) dès que le contexte sait les distinguer.
    echelon: curEchelon ?? (ctx.echelonInfo ? null : ctx.echelonOf?.(ex) ?? null),
    variantId: sw ? sw.variantId : ex.variantId,
  };

  const next = clone(state);
  if (st.kind === 'work') next.workSetsDone += 1;

  let suggestion: CalibrationStep | null = null;
  let echelonChange: SetResult['echelonChange'] = null;
  let pairPain: PairPain | null = null;
  let dropLimit = false;
  let waitClean = false;
  let echelonTop = false;
  let loadTop = false;
  let moreReps: number | undefined;
  let easyUp = false;
  if (pain) {
    // R4 : l'exercice s'arrête, séries restantes annulées, charge gelée, pas de repos.
    next.skipped.push(st.exercise);
    next.painExercises.push(st.exercise);
    next.rest = null;
    next.step = nextStepIndex(steps, cur + 1, next.skipped);
    // SUP-8 : la paire est dissoute ; le partenaire n'est plus enchaîné (les étapes restantes du bloc prennent le repos complet).
    if (ex.supersetGroup) {
      const partner = day.exercises.findIndex((e, j) => j !== st.exercise && e.supersetGroup === ex.supersetGroup);
      const hasMore = partner >= 0 && !next.skipped.includes(partner) && steps.some((s, k) => k > cur && s.kind === 'work' && s.exercise === partner);
      if (hasMore) {
        const z = entry.painZone;
        const carried = z === null || z === 'inconnu' || !ctx.zoneOnFiche ? true : ctx.zoneOnFiche(day.exercises[partner], z);
        pairPain = { partner, canContinue: !carried };
      }
    }
  } else {
    if (st.kind === 'work') {
      if (info && calibrating && ex.unit !== 'sec') {
        // F6 §2 : la première série de travail de la fiche décide de l'échelon pour les séries restantes (une seule fois par séance).
        if (!state.calibDecided.includes(st.exercise)) {
          next.calibDecided.push(st.exercise);
          if (entry.rir !== null && entry.reps !== null && curEchelon !== null) {
            const canRaise = !capped && !info.noRaise && !rep?.noRaise && !ctx.raiseFrozen?.(ex) && (info.ceiling === null || curEchelon < info.ceiling);
            const step = echelonCalibrationStep({
              reps: entry.reps, rir: entry.rir, repsMin: ex.repsMin, repsMax: ex.repsMax, rirTarget: ex.rirTarget,
              echelon: curEchelon, up: info.up, down: info.down, canRaise,
            });
            suggestion = { action: step.action, loadKg: null, echelon: step.echelon };
            echelonTop = step.top === true;
            // Relecteur 30/11 : options au sommet seulement si la montée n'est bloquée QUE par le dernier échelon (jamais sous un gel ni en reprise).
            loadTop = echelonTop && entry.rir >= INTENSIFY.minRir && !capped && !info.noRaise && !rep && !ctx.raiseFrozen?.(ex);
            if (step.action !== 'garder' && step.variantId) {
              next.echelonSwitches[st.exercise] = { echelon: step.echelon, variantId: step.variantId, from: curEchelon };
              echelonChange = { exercise: st.exercise, from: curEchelon, to: step.echelon, variantId: step.variantId };
            }
          }
        }
        else if (entry.rir !== null && entry.reps !== null && curEchelon !== null) {
          // reserve-4-plus.md : la décision d'échelon reste UNE par séance, mais le message « très facile, rien au-dessus » (options) est redonné à chaque série concernée.
          const canRaise = !capped && !info.noRaise && !rep?.noRaise && !ctx.raiseFrozen?.(ex) && (info.ceiling === null || curEchelon < info.ceiling);
          const again = echelonCalibrationStep({
            reps: entry.reps, rir: entry.rir, repsMin: ex.repsMin, repsMax: ex.repsMax, rirTarget: ex.rirTarget, echelon: curEchelon, up: info.up, down: info.down, canRaise,
          });
          if (again.action === 'garder' && again.top === true) {
            suggestion = { action: 'garder', loadKg: null, echelon: again.echelon };
            echelonTop = true;
            loadTop = entry.rir >= INTENSIFY.minRir && !capped && !info.noRaise && !rep && !ctx.raiseFrozen?.(ex);
          }
        }
        next.loads[st.exercise] = entry.loadKg;
      } else if (calibrating && entry.rir !== null && entry.reps !== null && ex.unit !== 'sec') {
        const maxKg = rep?.maxKg ?? null;
        // Point 4 (décision de l'utilisateur) : hausse seulement après 2 séries propres consécutives, et une seule hausse par séance.
        const clean = !entry.pain && entry.rir >= CALIBRATION_JUMP.minRir && entry.reps >= ex.repsMax;
        // Relecteur 06/11 : le compte est par SÉRIE ; à un bras ou une jambe, la série = gauche puis droite, les deux propres. Le 1er côté
        // propre est noté en attente (-(index + 1)) ; un côté non propre remet tout à zéro ; aucune hausse entre les deux côtés.
        const pending = -(st.exercise + 1);
        const lastSide = !isPerSide(ex) || st.side === 'droite';
        const prev = state.calibClean ?? [];
        const reset = (next.calibClean ?? []).filter((x) => x !== st.exercise && x !== pending);
        let streak = 0;
        if (!clean) next.calibClean = reset;
        else if (!lastSide) next.calibClean = [...reset, ...prev.filter((x) => x === st.exercise), pending];
        else if (isPerSide(ex) && !prev.includes(pending)) next.calibClean = reset;
        else {
          streak = prev.filter((x) => x === st.exercise).length + 1;
          next.calibClean = [...reset, ...prev.filter((x) => x === st.exercise), st.exercise];
        }
        // load-calibration.md « Série nettement trop légère » (28/11/2026) : réserve 4+ et répétitions >= haut de la fourchette + marge ->
        // hausse dès la série suivante (sans attendre une 2e série propre), un cran, plafonds de saut inchangés ; à un bras ou une jambe,
        // les deux côtés doivent l'être. Jamais en superset (charge fixe, D26) ; plafond, grossesse, gel douleur : `capped` ci-dessous.
        const lightSet = clean && !ex.supersetGroup && entry.reps >= ex.repsMax + CALIBRATION_JUMP.tooLightExtraReps;
        const prevLight = state.calibLight ?? [];
        next.calibLight = prevLight.filter((x) => x !== pending);
        if (lightSet && !lastSide) next.calibLight.push(pending);
        const tooLight = lightSet && lastSide && (!isPerSide(ex) || prevLight.includes(pending));
        const raisesDone = (state.calibRaises ?? []).filter((x) => x === st.exercise).length;
        const heavyTechnical = CALIBRATION_JUMP.heavyTechnicalFiches.includes(ex.movementId);
        const raiseLocked = tooLight
          ? raisesDone >= (heavyTechnical ? CALIBRATION_JUMP.maxRaisesPerSession : CALIBRATION_JUMP.tooLightMaxRaises)
          : streak < CALIBRATION_JUMP.cleanSetsToRaise || raisesDone >= CALIBRATION_JUMP.maxRaisesPerSession;
        const noRaise = capped || !!rep?.noRaise || !!ctx.raiseFrozen?.(ex);
        const loads = ctx.availableLoadsKg(ex, entry.loadKg);
        suggestion = nextCalibrationStep({
          rir: entry.rir,
          reps: entry.reps,
          repsMin: ex.repsMin,
          repsMax: ex.repsMax,
          rirTarget: ex.rirTarget,
          capped: noRaise || raiseLocked,
          // Décision utilisateur 05/11 (PROVISOIRE) : plafond du saut entre deux séries et série propre exigée.
          maxJumpRatio: heavyTechnical ? CALIBRATION_JUMP.heavyTechnicalRatio : CALIBRATION_JUMP.otherRatio,
          minRirToRaise: CALIBRATION_JUMP.minRir,
          pain: false,
          loadKg: entry.loadKg,
          availableLoadsKg: maxKg === null ? loads : loads.filter((l) => l <= maxKg),
          echelon: entry.echelon ?? undefined,
          availableEchelons: ctx.availableEchelons?.(ex),
        });
        if (maxKg !== null && suggestion.loadKg !== null && suggestion.loadKg > maxKg) suggestion = { ...suggestion, action: 'baisse', loadKg: maxKg };
        // INT-14 : charge gardée parce qu'il n'y a plus de cran au-dessus (pas un gel, pas une attente) : techniques au choix à l'écran.
        if (suggestion.action === 'garder' && lastSide && clean && !noRaise && !rep && !ex.supersetGroup && entry.loadKg !== null && entry.rir >= INTENSIFY.minRir) {
          const allowed = maxKg === null ? loads : loads.filter((l) => l <= maxKg);
          loadTop = !allowed.some((l) => l > entry.loadKg!);
        }
        if (suggestion.action === 'hausse') next.calibRaises = [...(next.calibRaises ?? []), st.exercise];
        // Texte C (load-calibration.md) : série propre, charge gardée seulement pour attendre la 2e série propre (jamais sous un gel).
        else if (suggestion.action === 'garder' && lastSide && clean && !noRaise && !tooLight && streak < CALIBRATION_JUMP.cleanSetsToRaise && raisesDone < CALIBRATION_JUMP.maxRaisesPerSession) waitClean = true;
        // adaptation-regles.md C1 [kine] : au plus MAX_CALIB_DROPS paliers de baisse dans une même séance sur un exercice ; ensuite on garde
        // la charge et l'écran propose une version plus facile ou d'arrêter là (la baisse reste un choix de la personne).
        if (suggestion.action === 'baisse') {
          const done = (state.calibDrops ?? []).filter((x) => x === st.exercise).length;
          if (done >= MAX_CALIB_DROPS) {
            suggestion = { action: 'garder', loadKg: entry.loadKg, echelon: suggestion.echelon };
            dropLimit = true;
          } else next.calibDrops = [...(next.calibDrops ?? []), st.exercise];
        }
        next.loads[st.exercise] = suggestion.loadKg;
      } else next.loads[st.exercise] = entry.loadKg;
    }
    // reserve-4-plus.md (PROVISOIRE) : réserve 4+ = trop facile, quel que soit le nombre de répétitions : on ne dit jamais seulement « garde ».
    // (1) sous le haut de la fourchette : plus de répétitions à la série suivante ; (2) au haut : cran / échelon (règles existantes) ; (3) sinon options du sommet.
    if (st.kind === 'work' && !pain && ex.unit === 'reps' && entry.rir !== null && entry.reps !== null && entry.rir >= INTENSIFY.minRir && !echelonChange && (!suggestion || suggestion.action === 'garder')) {
      if (entry.reps < ex.repsMax) {
        // RES4-4 : aucune proposition sous plafond, reprise ou gel (texte neutre « Garde la même charge »).
        if (!capped && !rep && !ctx.raiseFrozen?.(ex) && !ex.supersetGroup) moreReps = Math.min(entry.reps + 2, ex.repsMax);
        suggestion = suggestion ?? { action: 'garder', loadKg: entry.loadKg, echelon: entry.echelon };
      } else if (!calibrating) {
        // Séance habituelle : la montée se décide à la séance suivante (double progression) ; ici seulement le message, ou les options si rien n'est au-dessus.
        const okTop = !capped && !rep && !ctx.raiseFrozen?.(ex) && !ex.supersetGroup;
        const above = entry.loadKg !== null ? ctx.availableLoadsKg(ex, entry.loadKg).some((l) => l > entry.loadKg!) : !!info?.up && (info.ceiling === null || (curEchelon ?? 0) < info.ceiling);
        suggestion = suggestion ?? { action: 'garder', loadKg: entry.loadKg, echelon: entry.echelon };
        if (okTop && !above) {
          loadTop = true;
          echelonTop = entry.loadKg === null && !!info;
        } else if (okTop) easyUp = true; // jamais de promesse de montée sous plafond, reprise, gel ou superset (RES4-4)
      }
    }
    const nextIdx = nextStepIndex(steps, cur + 1, next.skipped);
    next.step = nextIdx;
    if (nextIdx < steps.length && st.restAfterSec > 0) {
      // Superset dont le partenaire est sauté : repos de la paire à la place de la transition de 15 s.
      // D26 (SUP-8) : partenaire arrêté et séries restantes de A : la série suivante est encore A, donc repos complet (pas 15 s).
      const sameBlock = steps[nextIdx].block === st.block && steps[nextIdx].exercise !== st.exercise;
      const useTransition = st.restKind === 'transition' && sameBlock;
      next.rest = startRest(now, useTransition ? st.restAfterSec : st.restKind === 'transition' ? st.pairRestSec : st.restAfterSec, useTransition ? 'transition' : 'repos');
    } else next.rest = null;
  }
  if (next.step >= steps.length) {
    next.phase = 'fin';
    next.rest = null;
  }
  return { state: next, entry, suggestion, echelonChange, pairPain, ...(dropLimit ? { dropLimit } : {}), ...(waitClean ? { waitClean } : {}), ...(echelonTop ? { echelonTop } : {}), ...(loadTop ? { loadTop } : {}), ...(moreReps !== undefined ? { moreReps } : {}), ...(easyUp ? { easyUp } : {}) };
}

/** « Ça fait mal » : même effet que `completeSet({pain: true})`. La série en cours est enregistrée avec pain = true. */
export function markPain(
  day: ProgramDay,
  state: EngineState,
  input: Omit<SetInput, 'pain'> & { zone?: InjuryZone | 'inconnu' | null },
  ctx: EngineContext,
  now: number,
): SetResult {
  const { zone, ...rest } = input;
  return completeSet(day, state, { ...rest, pain: true, painZone: zone ?? rest.painZone ?? 'inconnu' }, ctx, now);
}

export function skipRest(state: EngineState): EngineState {
  assertRunning(state);
  if (!state.rest) return state;
  return { ...clone(state), rest: null };
}

/**
 * Repos réellement pris (secondes) quand la personne quitte l'écran de repos ; null si : repos sauté avant la fin (exclu de la moyenne),
 * transition de superset, repos d'échauffement, pas de série de travail ensuite, ou pause plus longue que `maxSec`
 * (progression-et-bilan-v1.md §3.1 point 2). `prev` = dernière série enregistrée : le repos a commencé à son heure.
 */
export function restTaken(day: ProgramDay, state: EngineState, prev: { completedAt: number; isWarmup: boolean } | null, now: number, maxSec: number): number | null {
  const rest = state.rest;
  if (!rest || rest.kind !== 'repos' || !prev || prev.isWarmup) return null;
  if (remainingMs(rest, now) > 0) return null;
  const steps = buildSteps(day.exercises);
  const next = steps[nextStepIndex(steps, state.step, state.skipped)];
  if (!next || next.kind !== 'work') return null;
  const sec = Math.round((now - prev.completedAt) / 1000);
  return sec > 0 && sec <= maxSec ? sec : null;
}

export function adjustRest(state: EngineState, deltaSec: number, now: number): EngineState {
  assertRunning(state);
  if (!state.rest) return state;
  const s = clone(state);
  s.rest = adjustRestState(state.rest, deltaSec, now);
  return s;
}
export { REST_ADJUST_STEP_SEC };

/** Saute l'exercice courant (confirmation demandée par l'interface avant l'appel). */
export function skipExercise(day: ProgramDay, state: EngineState): EngineState {
  assertRunning(state);
  if (state.phase !== 'exercices') return state;
  const steps = buildSteps(day.exercises);
  const cur = nextStepIndex(steps, state.step, state.skipped);
  if (cur >= steps.length) return state;
  const s = clone(state);
  s.skipped.push(steps[cur].exercise);
  s.rest = null;
  s.step = nextStepIndex(steps, cur + 1, s.skipped);
  if (s.step >= steps.length) s.phase = 'fin';
  return s;
}

/**
 * « Remplacer cet exercice » (src/session/replace.ts) : `next` = jour avec l'exercice `index` remplacé (superset défait). Les étapes changent
 * (séries, échauffement, côtés) : la séance reprend à la PREMIÈRE étape de l'exercice remplacé ou de son ancien partenaire (aucune série de
 * travail faite sur eux : l'appelant le garantit), la charge en cours de l'exercice est oubliée. Avant les exercices : rien ne bouge.
 */
export function replaceExerciseState(prev: ProgramDay, next: ProgramDay, state: EngineState, index: number): EngineState {
  assertRunning(state);
  const s = clone(state);
  delete s.loads[index];
  delete s.echelonSwitches[index];
  if (state.phase !== 'exercices') return s;
  const group = prev.exercises[index]?.supersetGroup ?? null;
  const members = new Set([index, ...prev.exercises.map((e, j) => (group && e.supersetGroup === group ? j : -1)).filter((j) => j >= 0)]);
  const oldSteps = buildSteps(prev.exercises);
  const cur = nextStepIndex(oldSteps, state.step, state.skipped);
  const steps = buildSteps(next.exercises);
  if (cur < oldSteps.length && members.has(oldSteps[cur].exercise)) {
    const first = steps.findIndex((st) => members.has(st.exercise) && !state.skipped.includes(st.exercise));
    s.step = first < 0 ? nextStepIndex(steps, 0, s.skipped) : first;
  } else if (cur < oldSteps.length) {
    const o = oldSteps[cur];
    const same = steps.findIndex((st) => st.kind === o.kind && st.exercise === o.exercise && st.set === o.set && st.side === o.side);
    s.step = same < 0 ? steps.findIndex((st) => st.exercise === o.exercise) : same;
  }
  s.rest = null;
  return s;
}

/** Terminer. Aucune série de travail faite : la séance compte comme abandonnée (rien à enregistrer comme « faite »). */
export function finishSession(state: EngineState, now: number): EngineState {
  assertRunning(state);
  return { ...clone(state), phase: 'fin', rest: null, endedAt: now, outcome: state.workSetsDone > 0 ? 'terminee' : 'abandon' };
}

export function abandonSession(state: EngineState, now: number): EngineState {
  assertRunning(state);
  return { ...clone(state), phase: 'fin', rest: null, endedAt: now, outcome: 'abandon' };
}

export interface SymptomReport {
  state: EngineState;
  /** Toujours vrai : la séance est interrompue. */
  stopped: true;
  /** U1 affiché d'abord (U2) quand le cas est urgent. */
  urgent: boolean;
}
/** « J'ai un symptôme » : interrompt proprement la séance (les séries déjà faites restent enregistrées). */
export function reportSymptom(state: EngineState, now: number, urgent = false): SymptomReport {
  if (state.outcome !== 'en_cours') return { state, stopped: true, urgent };
  return { state: { ...clone(state), phase: 'fin', rest: null, endedAt: now, outcome: 'symptome' }, stopped: true, urgent };
}

// ----- Lecture -----
export interface SessionView {
  phase: Phase;
  outcome: Outcome;
  cursor: SessionCursor | null;
  exercise: PlannedExercise | null;
  exerciseIndex: number | null;
  isWarmupSet: boolean;
  /** « Série 2/3 » : rang de 1 à `setsTotal` (échauffement : rang et total des séries d'échauffement). */
  setNumber: number;
  setsTotal: number;
  side: 'gauche' | 'droite' | null;
  /** Superset : exercice partenaire de la paire, ou null. */
  partnerIndexes: number[];
  inSuperset: boolean;
  /** Charge à préremplir. */
  loadKg: number | null;
  resting: RestState | null;
  /** Étapes de travail faites / prévues (sauts et douleurs déduits des prévues). */
  progress: { done: number; total: number };
}

export function currentView(day: ProgramDay, state: EngineState): SessionView {
  const steps = buildSteps(day.exercises);
  const cur = nextStepIndex(steps, state.step, state.skipped);
  const st = state.phase === 'exercices' && cur < steps.length ? steps[cur] : null;
  const base = st ? day.exercises[st.exercise] : null;
  const sw = st ? state.echelonSwitches[st.exercise] : undefined;
  // F6 : après un changement d'échelon, l'exercice affiché est la nouvelle variante (même fiche).
  const ex = base && sw ? { ...base, variantId: sw.variantId } : base;
  const group = ex?.supersetGroup ?? null;
  const partners = group ? day.exercises.map((e, i) => (e.supersetGroup === group && i !== st!.exercise ? i : -1)).filter((i) => i >= 0) : [];
  const kept = steps.map((s, i) => ({ s, i })).filter(({ s }) => s.kind === 'work' && !state.skipped.includes(s.exercise));
  const done = state.phase === 'exercices' ? kept.filter(({ i }) => i < cur).length : state.workSetsDone;
  return {
    phase: state.phase,
    outcome: state.outcome,
    cursor: st ? { exercise: st.exercise, set: st.set, face: st.face, step: cur } : null,
    exercise: ex,
    exerciseIndex: st ? st.exercise : null,
    isWarmupSet: st?.kind === 'warmup',
    setNumber: st ? st.set + 1 : 0,
    setsTotal: st && ex ? (st.kind === 'warmup' ? ex.warmupSets.length : ex.sets) : 0,
    side: st?.side ?? null,
    partnerIndexes: partners,
    inSuperset: group !== null && partners.length > 0,
    loadKg: st ? (st.kind === 'warmup' ? warmupLoadKg(state.loads[st.exercise] ?? null, ex!.warmupSets[st.set]?.percent ?? null) : state.loads[st.exercise] ?? null) : null,
    resting: state.rest,
    progress: { done, total: kept.length },
  };
}
