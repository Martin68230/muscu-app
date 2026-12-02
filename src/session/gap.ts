// Écart entre deux séances : reprise après pause (knowledge/ecart-entre-seances.md, progression-par-muscle.md ; PROVISOIRE / NON SOURCÉ).
// Fonctions PURES. Palier selon le nombre de jours et le niveau : normal (rien) / moyen (on garde, aucune montée) / long (un cran en dessous) /
// très long (étalonnage, comme la première fois). BAISSER : l'écart se mesure par MUSCLE principal (MUS-1). MONTER : même exercice seulement (MUS-3).
// ECART-11 : dernière série du même exercice très facile (réserve 4+) : l'écart n'annule pas la montée, on monte les répétitions.
import type { Level, PlannedExercise, ProgramDay, SetLog } from '../data/model';

export type GapTier = 'normal' | 'moyen' | 'long' | 'tres_long';

/** ECART-SEUILS : premiers jours de chaque palier. Choix prudents de conception, NON SOURCÉS (aucune étude ne chiffre ces jours) : à valider coach / kiné. */
export const GAP_THRESHOLDS: Record<'debutant' | 'autre', { moyen: number; long: number; tresLong: number }> = {
  debutant: { moyen: 11, long: 22, tresLong: 43 },
  autre: { moyen: 15, long: 29, tresLong: 57 },
};

/** ECART-4 : baisse visée d'un cran (environ 10 %) ; jamais au-delà de 15 %. PROVISOIRE. */
export const GAP_LONG = { targetPct: 90, minPct: 85 };
/** ECART-5 : charge de départ de l'étalonnage de reprise (70 % de la dernière charge), plafonnée à la dernière charge. NON SOURCÉ. */
export const GAP_VERY_LONG_PCT = 70;
/** ECART-11 : réserve minimale de la dernière série pour dire « très facile ». PROVISOIRE. */
export const GAP_EASY_RIR = 4;
/** ECART-11 (kiné 02/12/2026) : au moins 2 séries de travail, toutes avec réserve saisie ; au-delà de 90 jours, plus de « très facile » (étalonnage ECART-5). */
export const GAP_EASY_MIN_SETS = 2;
export const GAP_EASY_MAX_DAYS = 90;

const DAY_MS = 86_400_000;

export function gapTierOf(days: number, level: Level): GapTier {
  const t = GAP_THRESHOLDS[level === 'debutant' ? 'debutant' : 'autre'];
  return days >= t.tresLong ? 'tres_long' : days >= t.long ? 'long' : days >= t.moyen ? 'moyen' : 'normal';
}

/** Jours depuis la dernière série de travail faite (hors échauffement, hors séance en cours) de la fiche ; null si jamais faite. */
export function daysSinceLast(sets: readonly SetLog[], movementId: string, nowMs: number, excludeSessionId?: string | null): number | null {
  let last = -Infinity;
  for (const s of sets) {
    if (s.movementId !== movementId || !s.completedAt || s.isWarmup || s.deletedAt || s.sessionId === excludeSessionId) continue;
    const t = Date.parse(s.completedAt);
    if (Number.isFinite(t) && t > last) last = t;
  }
  return Number.isFinite(last) ? Math.max(0, Math.floor((nowMs - last) / DAY_MS)) : null;
}

/** MUS-1 : jours depuis le dernier travail d'un des muscles principaux de l'exercice, avec n'importe quel exercice ; null si aucun. */
export function muscleDaysSince(main: readonly string[], musclesOf: (movementId: string) => readonly string[], sets: readonly SetLog[], nowMs: number, excludeSessionId?: string | null): number | null {
  if (!main.length) return null;
  const want = new Set(main);
  const cache = new Map<string, boolean>();
  let last = -Infinity;
  for (const s of sets) {
    if (!s.completedAt || s.isWarmup || s.deletedAt || s.sessionId === excludeSessionId) continue;
    let hit = cache.get(s.movementId);
    if (hit === undefined) {
      hit = musclesOf(s.movementId).some((m) => want.has(m));
      cache.set(s.movementId, hit);
    }
    if (!hit) continue;
    const t = Date.parse(s.completedAt);
    if (Number.isFinite(t) && t > last) last = t;
  }
  return Number.isFinite(last) ? Math.max(0, Math.floor((nowMs - last) / DAY_MS)) : null;
}

/** ECART-11 : la dernière séance de la variante est « très facile » : toutes les séries sans douleur, réserve 4+ (au moins une série). */
export function lastSessionEasy(sets: readonly SetLog[], variantId: string): boolean {
  const mine = sets.filter((s) => s.variantId === variantId && !!s.completedAt && !s.isWarmup && !s.deletedAt).sort((a, b) => (a.completedAt! < b.completedAt! ? -1 : 1));
  if (!mine.length) return false;
  return setsEasy(mine.filter((s) => s.sessionId === mine[mine.length - 1].sessionId));
}

/** Séries de la dernière séance : au moins 2, toutes sans douleur, réserve saisie et 4+. */
export function setsEasy(sets: readonly SetLog[]): boolean {
  return sets.length >= GAP_EASY_MIN_SETS && sets.every((s) => !s.pain && s.rir !== null && s.rir !== undefined && s.rir >= GAP_EASY_RIR);
}

const tenths = (kg: number): number => Math.round(kg * 10);

/** ECART-4 : un cran en dessous (environ -10 %, jamais plus de -15 %) ; null si aucun cran ne convient (on garde la charge). */
export function longGapLoad(cur: number, loads: readonly number[]): number | null {
  const lower = [...loads].filter((l) => tenths(l) < tenths(cur)).sort((a, b) => b - a);
  if (!lower.length) return null;
  const wanted = lower.find((l) => tenths(l) * 100 <= tenths(cur) * GAP_LONG.targetPct) ?? lower[0];
  return tenths(wanted) * 100 >= tenths(cur) * GAP_LONG.minPct ? wanted : null;
}

/** ECART-5 : charge de départ de l'étalonnage de reprise : 70 % de la dernière charge, arrondie vers le bas au cran réel (jamais sous le plus léger, jamais au-dessus de la dernière charge). */
export function veryLongGapLoad(cur: number, loads: readonly number[]): number {
  const raw = Math.floor((tenths(cur) * GAP_VERY_LONG_PCT) / 100);
  const sorted = [...loads].sort((a, b) => a - b);
  const below = sorted.filter((l) => tenths(l) <= raw);
  const kg = sorted.length ? (below.length ? below[below.length - 1] : sorted[0]) : raw / 10;
  return Math.min(kg, cur);
}

/** Textes (ecart-entre-seances.md §2, progression-par-muscle.md §2). */
export const GAP_TEXT = {
  moyen: (n: number) => `Ça fait ${n} jours depuis ta dernière séance sur cet exercice : on garde la même charge.`,
  moyenVersion: (n: number) => `Ça fait ${n} jours depuis ta dernière séance sur cet exercice : on garde la même version.`,
  long: (n: number) => `Ça fait ${n} jours depuis ta dernière séance sur cet exercice : on reprend un peu plus léger.`,
  longVersion: (n: number) => `Ça fait ${n} jours depuis ta dernière séance sur cet exercice : on reprend avec une version un peu plus facile.`,
  tresLong: (n: number) => `Ça fait ${n} jours depuis ta dernière séance sur cet exercice : on reprend en douceur, comme au début.`,
  grossesse: (n: number) => `Ça fait ${n} jours : écoute ton corps, avance à ton rythme.`,
  /** MUS-1 : le muscle a été travaillé récemment par un autre exercice : aucune baisse. */
  muscleRecent: (m: number) => `Tu as travaillé ce muscle il y a ${m} jours avec un autre exercice : on garde ta charge, mais commence par une série d’essai.`,
  muscleMoyen: (m: number) => `Ça fait ${m} jours que tu n’as pas travaillé ce muscle : on garde la même charge.`,
  muscleLong: (m: number) => `Ça fait ${m} jours que tu n’as pas travaillé ce muscle : on reprend un peu plus léger.`,
  muscleTresLong: (m: number) => `Ça fait ${m} jours que tu n’as pas travaillé ce muscle : on reprend en douceur, comme au début.`,
  /** ECART-11 : dernière série très facile malgré l'écart : on monte les répétitions, la charge suit la règle normale. */
  facile: (n: number) => `Ça fait ${n} jours, mais ta dernière série était très facile : on monte les répétitions.`,
  /** ECART-11, solution prudente (écart très long, débutant) : répétitions un peu plus hautes, charge identique. */
  facilePrudent: (n: number) => `Ça fait ${n} jours, mais ta dernière série était très facile : on garde la même charge et on monte un peu les répétitions.`,
};

export interface GapInfo {
  /** Jours affichés : écart du muscle quand il sert à baisser (MUS-1), sinon écart de l'exercice. */
  days: number;
  /** Palier réellement applicable (un palier « long » sans cran inférieur possible devient « moyen »). */
  tier: GapTier;
  /** Charge de départ proposée (long / très long), null sinon. */
  loadKg: number | null;
  /** Aucune montée de charge / d'échelon à cette séance. */
  noRaise: boolean;
  /** ECART-11 : dernière série très facile : aucune baisse ni étalonnage (« reps » : règle normale pour la charge ; « prudent » : charge identique). */
  easy?: 'reps' | 'prudent';
  text: string;
}

export interface GapInput {
  movementId: string;
  sets: readonly SetLog[];
  level: Level;
  nowMs: number;
  /** Dernière charge de travail de la variante (null : poids du corps). */
  curKg: number | null;
  /** Charges réelles autour de la dernière charge. */
  loads: readonly number[];
  /** Exercice en secondes (maintien) : aucun changement automatique de durée, seulement « aucune montée ». */
  hold?: boolean;
  /** Un échelon plus facile existe et est permis (poids du corps). */
  easierExists?: boolean;
  pregnant?: boolean;
  excludeSessionId?: string | null;
  /** MUS-1 : jours depuis le dernier travail du muscle principal (tous exercices) ; absent : écart de l'exercice seul. */
  mDays?: number | null;
  /** MUS-10 : exercice à impact, balistique ou technique : l'écart exact de l'exercice est gardé. */
  exactOnly?: boolean;
  /** ECART-11 : la dernière séance de cet exercice était très facile. L'appelant a déjà exclu douleur et gels. */
  easy?: boolean;
}

/** Palier effectif et texte ; null si aucun écart à signaler (normal, jamais fait). */
export function gapOf(i: GapInput): GapInfo | null {
  const n = daysSinceLast(i.sets, i.movementId, i.nowMs, i.excludeSessionId);
  if (n === null) return null;
  const tierN = gapTierOf(n, i.level);
  if (tierN === 'normal') return null;
  // ECART-9a : grossesse / post-partum : aucun changement automatique, texte d'écoute seulement.
  if (i.pregnant) return { days: n, tier: 'moyen', loadKg: null, noRaise: true, text: GAP_TEXT.grossesse(n) };
  const bw = i.curKg === null;
  if (i.hold) return { days: n, tier: 'moyen', loadKg: null, noRaise: true, text: GAP_TEXT.moyenVersion(n).replace('la même version', 'la même durée') };
  // ECART-11 : très facile malgré l'écart -> on monte les répétitions ; jamais de baisse ni d'étalonnage à cause de l'écart.
  // Jamais pour un geste à impact / balistique / technique (MUS-10) ni au-delà de 90 jours.
  if (i.easy && !i.exactOnly && n <= GAP_EASY_MAX_DAYS) {
    const prudent = tierN === 'tres_long' || i.level === 'debutant';
    return prudent
      ? { days: n, tier: 'moyen', loadKg: null, noRaise: true, easy: 'prudent', text: GAP_TEXT.facilePrudent(n) }
      : { days: n, tier: 'moyen', loadKg: null, noRaise: false, easy: 'reps', text: GAP_TEXT.facile(n) };
  }
  // MUS-1 : pour baisser, l'écart se mesure par muscle (sauf geste à impact / technique, MUS-10).
  const useMuscle = i.mDays !== null && i.mDays !== undefined && !i.exactOnly && i.mDays < n;
  const m = useMuscle ? i.mDays! : n;
  const tier = gapTierOf(m, i.level);
  // Muscle travaillé récemment par un autre exercice : aucune baisse, mais aucune montée tant que cet exercice n'a pas été refait (MUS-4).
  if (tier === 'normal') {
    return { days: n, tier: 'moyen', loadKg: null, noRaise: true, text: tierN === 'moyen' ? (bw ? GAP_TEXT.moyenVersion(n) : GAP_TEXT.moyen(n)) : GAP_TEXT.muscleRecent(m) };
  }
  const say = (t: 'moyen' | 'long' | 'tresLong', ver = false): string => {
    if (useMuscle) return t === 'moyen' ? GAP_TEXT.muscleMoyen(m) : t === 'long' ? GAP_TEXT.muscleLong(m) : GAP_TEXT.muscleTresLong(m);
    return t === 'moyen' ? (ver ? GAP_TEXT.moyenVersion(n) : GAP_TEXT.moyen(n)) : t === 'long' ? (ver ? GAP_TEXT.longVersion(n) : GAP_TEXT.long(n)) : GAP_TEXT.tresLong(n);
  };
  if (tier === 'tres_long') return { days: m, tier, loadKg: bw ? null : veryLongGapLoad(i.curKg!, i.loads), noRaise: true, text: say('tresLong') };
  if (tier === 'long') {
    if (bw) return i.easierExists ? { days: m, tier, loadKg: null, noRaise: true, text: say('long', true) } : { days: m, tier: 'moyen', loadKg: null, noRaise: true, text: say('moyen', true) };
    const l = longGapLoad(i.curKg!, i.loads);
    return l === null ? { days: m, tier: 'moyen', loadKg: null, noRaise: true, text: say('moyen') } : { days: m, tier, loadKg: l, noRaise: true, text: say('long') };
  }
  return { days: m, tier, loadKg: null, noRaise: true, text: say('moyen', bw) };
}

export interface GapDayInput {
  sets: readonly SetLog[];
  level: Level;
  nowMs: number;
  pregnant: boolean;
  /** Charges réelles autour d'une charge (ctx.availableLoadsKg). */
  loadsFor: (ex: PlannedExercise, kg: number | null) => number[];
  /** Variante un échelon plus facile (poids du corps), si permise. */
  downOf?: (ex: PlannedExercise) => { variantId: string } | null;
  /** Dernière charge de travail de la variante. */
  lastLoad: (variantId: string) => number | null;
  /** MUS-1 : muscles principaux de l'exercice et muscles principaux d'une fiche (absent : écart de l'exercice seul). */
  mainOf?: (ex: PlannedExercise) => readonly string[];
  musclesOf?: (movementId: string) => readonly string[];
  /** MUS-10 : exercice à impact / balistique / technique. */
  exactOf?: (ex: PlannedExercise) => boolean;
  /** Gel de sécurité sur cet exercice (symptôme, zone gelée, séance manquée) : « très facile » ne s'applique pas. */
  frozenOf?: (ex: PlannedExercise) => boolean;
}

/**
 * Applique l'écart à la COPIE du plan de la séance (jamais au programme) : moyen = aucune montée ; long = un cran en dessous (ou échelon -1) ;
 * très long = étalonnage depuis 70 % de la dernière charge (plafonné à celle-ci). Pas de grossesse, pas d'exercice jamais fait, pas de cardio.
 * Dernière série très facile : aucune baisse (ECART-11). Ne remplace pas la reprise douce (l'appelant ne l'appelle pas quand elle est active).
 */
export function applyGapToDay(day: ProgramDay, d: GapDayInput): ProgramDay {
  if (d.pregnant) return day;
  let changed = false;
  const exercises = day.exercises.map((ex0): PlannedExercise => {
    if (ex0.role === 'cardio') return ex0;
    const cur = d.lastLoad(ex0.variantId);
    const down = cur === null && ex0.unit !== 'sec' ? d.downOf?.(ex0) ?? null : null;
    const g = gapOf({
      movementId: ex0.movementId, sets: d.sets, level: d.level, nowMs: d.nowMs, curKg: cur, loads: cur === null ? [] : d.loadsFor(ex0, cur),
      hold: ex0.unit === 'sec', easierExists: !!down, pregnant: false,
      mDays: d.mainOf && d.musclesOf ? muscleDaysSince(d.mainOf(ex0), d.musclesOf, d.sets, d.nowMs) : undefined,
      exactOnly: d.exactOf?.(ex0) ?? false, easy: lastSessionEasy(d.sets, ex0.variantId) && ex0.adaptation == null && !ex0.capped && !ex0.supersetGroup && !ex0.adaptApplied && !(d.frozenOf?.(ex0) ?? false),
    });
    if (!g) return ex0;
    if (g.easy === 'reps') return ex0; // ECART-11 : la règle normale de montée du même exercice s'applique
    changed = true;
    const ex: PlannedExercise = { ...ex0 };
    const base = ex0.reprise ?? { calibration: false, noRaise: false, maxKg: null };
    if (g.easy === 'prudent') {
      ex.reprise = { ...base, noRaise: true };
      return ex;
    }
    if (g.tier === 'tres_long' && ex0.unit !== 'sec') {
      if (g.loadKg !== null) {
        ex.startLoadKg = ex0.startLoadKg === null ? g.loadKg : Math.min(ex0.startLoadKg, g.loadKg);
        ex.reprise = { calibration: true, noRaise: false, maxKg: cur };
      } else {
        // Poids du corps : un échelon plus facile si permis, étalonnage de la reprise.
        if (down) ex.variantId = down.variantId;
        ex.reprise = { calibration: true, noRaise: true, maxKg: null };
      }
      return ex;
    }
    if (g.tier === 'long') {
      if (g.loadKg !== null && ex0.startLoadKg !== null) ex.startLoadKg = Math.min(ex0.startLoadKg, g.loadKg);
      else if (down) ex.variantId = down.variantId;
    }
    ex.reprise = { ...base, noRaise: true };
    return ex;
  });
  return changed ? { ...day, exercises } : day;
}
