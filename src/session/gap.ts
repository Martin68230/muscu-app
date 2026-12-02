// Écart entre deux séances d'un même exercice : reprise après pause (knowledge/ecart-entre-seances.md, PROVISOIRE / NON SOURCÉ).
// Fonctions PURES. Palier selon le nombre de jours depuis la dernière série de travail du MÊME exercice et le niveau :
// normal (rien) / moyen (on garde, aucune montée) / long (un cran en dessous) / très long (étalonnage, comme la première fois).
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

/** Textes (ecart-entre-seances.md §2). */
export const GAP_TEXT = {
  moyen: (n: number) => `Ça fait ${n} jours depuis ta dernière séance sur cet exercice : on garde la même charge.`,
  moyenVersion: (n: number) => `Ça fait ${n} jours depuis ta dernière séance sur cet exercice : on garde la même version.`,
  long: (n: number) => `Ça fait ${n} jours depuis ta dernière séance sur cet exercice : on reprend un peu plus léger.`,
  longVersion: (n: number) => `Ça fait ${n} jours depuis ta dernière séance sur cet exercice : on reprend avec une version un peu plus facile.`,
  tresLong: (n: number) => `Ça fait ${n} jours depuis ta dernière séance sur cet exercice : on reprend en douceur, comme au début.`,
  grossesse: (n: number) => `Ça fait ${n} jours : écoute ton corps, avance à ton rythme.`,
};

export interface GapInfo {
  days: number;
  /** Palier réellement applicable (un palier « long » sans cran inférieur possible devient « moyen »). */
  tier: GapTier;
  /** Charge de départ proposée (long / très long), null sinon. */
  loadKg: number | null;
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
}

/** Palier effectif et texte ; null si aucun écart à signaler (normal, jamais fait). */
export function gapOf(i: GapInput): GapInfo | null {
  const days = daysSinceLast(i.sets, i.movementId, i.nowMs, i.excludeSessionId);
  if (days === null) return null;
  const tier = gapTierOf(days, i.level);
  if (tier === 'normal') return null;
  // ECART-9a : grossesse / post-partum : aucun changement automatique, texte d'écoute seulement.
  if (i.pregnant) return { days, tier: 'moyen', loadKg: null, text: GAP_TEXT.grossesse(days) };
  const bw = i.curKg === null;
  if (i.hold) return { days, tier: 'moyen', loadKg: null, text: GAP_TEXT.moyenVersion(days).replace('la même version', 'la même durée') };
  if (tier === 'tres_long') {
    return { days, tier, loadKg: bw ? null : veryLongGapLoad(i.curKg!, i.loads), text: GAP_TEXT.tresLong(days) };
  }
  if (tier === 'long') {
    if (bw) return i.easierExists ? { days, tier, loadKg: null, text: GAP_TEXT.longVersion(days) } : { days, tier: 'moyen', loadKg: null, text: GAP_TEXT.moyenVersion(days) };
    const l = longGapLoad(i.curKg!, i.loads);
    return l === null ? { days, tier: 'moyen', loadKg: null, text: GAP_TEXT.moyen(days) } : { days, tier, loadKg: l, text: GAP_TEXT.long(days) };
  }
  return { days, tier, loadKg: null, text: bw ? GAP_TEXT.moyenVersion(days) : GAP_TEXT.moyen(days) };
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
}

/**
 * Applique l'écart à la COPIE du plan de la séance (jamais au programme) : moyen = aucune montée ; long = un cran en dessous (ou échelon -1) ;
 * très long = étalonnage depuis 70 % de la dernière charge (plafonné à celle-ci). Pas de grossesse, pas d'exercice jamais fait, pas de cardio.
 * Ne remplace pas la reprise douce (l'appelant ne l'appelle pas quand elle est active) ; on ne remonte jamais une charge déjà plus basse.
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
    });
    if (!g) return ex0;
    changed = true;
    const ex: PlannedExercise = { ...ex0 };
    const base = ex0.reprise ?? { calibration: false, noRaise: false, maxKg: null };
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
