// Continuité entre les séances (F5) : « dernière fois », proposition de progression, douleur sur plusieurs séances.
// Fonctions pures sur les lignes déjà lues dans IndexedDB. La v1 PROPOSE (« Essaie 2,5 kg de plus »), n'impose rien.
// Règles : knowledge/generateur-v1.md §5.2 et §6.8, load-calibration.md règle 4 (double progression), V-PRIO (sécurité d'abord).
import { isPerSide } from './sides';
import type { EquipmentProfile, Injury, InjuryZone, Level, PlannedExercise, ProgressionEvent, SetLog, WorkoutSession } from '../data/model';
import { zoneLevel } from '../data/injury-rules';
import { HOLD_RANGE, PREGNANCY_MAX_HOLD_SEC } from '../generator/config';
import { ZONE_GENE } from '../data/labels';
import { nextCalibrationStep, painProposals, type PainProposal, type PainZone } from '../generator/calibration';
import { buildCtx } from '../generator/context';
import { resolveFiche } from '../generator/safety';
import type { Fiche, GeneratorInput } from '../generator/types';
import type { EchelonInfo, EngineContext } from './engine';
import { beginnerFailureLock, doneSessionsCount, jumpAllowed, painFrozen, setRaise, topRun } from './adaptation';
import { ADAPT_TEXT, deloadText, ECHELON_TEXT, exerciseMoreText, fmtKg, harderVariantText, holdMoreText, loadLessText, loadMoreText, PAIN_S1_TEXT, PROGRESSION_TEXT, repsMoreText, restMoreText, setMoreText } from './messages';
import { decideIntensity, type IntensityDecision, type IntensityTime } from './intensity';
import { deloadGapBlocked, deloadLoad, deloadSignal, deloadWeekActive, laterActive, pendingAdapt, restSignal } from './adapt-accept';
import { evaluateEchelon, firstFinishedAt, levelIndex, proposeHold, type EchelonProposal, type ProgVariant } from './progression';
import { CALIBRATION_JUMP, PROGRESSION, type ProgressionConfig } from './progression-config';
import { gapOf, muscleDaysSince, setsEasy } from './gap';
import { INTENS_TEXT, intensifyOptions, intensSignal, type IntensInput, type IntensOption } from './intensification';

/** Pas de charge quand aucun palier réel n'est connu (barre sans disques déclarés, machine, sac à dos…). Valeur prudente, NON SOURCÉ. */
export const DEFAULT_LOAD_STEP_KG = 1;

const isWork = (s: SetLog): boolean => !!s.completedAt && !s.isWarmup;
const byTime = (a: SetLog, b: SetLog): number => (a.completedAt! < b.completedAt! ? -1 : a.completedAt! > b.completedAt! ? 1 : 0);

// ----- « Dernière fois » -----
export interface LastTime {
  variantId: string;
  /** Date ISO de la dernière série sans douleur. */
  date: string;
  /** Dernière charge faite sans douleur (null = poids du corps). */
  loadKg: number | null;
  reps: number | null;
  rir: number | null;
  /** Séries de la dernière séance qui contient cette variante. */
  lastSessionSets: SetLog[];
  /** La dernière séance de cette variante comporte une douleur. */
  lastSessionPain: boolean;
}

export function lastTime(sets: readonly SetLog[], variantId: string, excludeSessionId?: string | null): LastTime | null {
  return lastTimeFromSets(sets.filter((s) => isWork(s) && s.variantId === variantId && s.sessionId !== excludeSessionId).sort(byTime), variantId);
}

function lastTimeFromSets(mine: SetLog[], variantId: string): LastTime | null {
  if (!mine.length) return null;
  const painFree = [...mine].reverse().find((s) => !s.pain);
  const lastSession = mine[mine.length - 1].sessionId;
  const lastSessionSets = mine.filter((s) => s.sessionId === lastSession);
  const base = { variantId, lastSessionSets, lastSessionPain: lastSessionSets.some((s) => s.pain) };
  if (!painFree) return { ...base, date: mine[mine.length - 1].completedAt!, loadKg: null, reps: null, rir: null };
  return { ...base, date: painFree.completedAt!, loadKg: painFree.loadKg, reps: painFree.reps, rir: painFree.rir };
}

// ----- Charges disponibles -----
/** Paliers réels : haltères et kettlebell du profil ; disques (2 x le plus petit) ; sinon pas de 1 kg autour de la charge actuelle. */
export function availableLoadsFor(tags: readonly string[], eq: Pick<EquipmentProfile, 'dumbbellWeightsKg' | 'kettlebellWeightsKg' | 'platesKg'>, currentKg: number | null): number[] {
  const sorted = (a: readonly number[] | undefined) => [...(a ?? [])].filter((n) => n > 0).sort((x, y) => x - y);
  if (tags.includes('halteres') && eq.dumbbellWeightsKg.length) return sorted(eq.dumbbellWeightsKg);
  if (tags.includes('kettlebell') && eq.kettlebellWeightsKg.length) return sorted(eq.kettlebellWeightsKg);
  if (currentKg === null) return [];
  const plates = sorted(eq.platesKg);
  const step = tags.some((t) => t === 'barre' || t === 'barre_ez' || t === 'disques') && plates.length ? 2 * plates[0] : DEFAULT_LOAD_STEP_KG;
  return [currentKg - step, currentKg, currentKg + step].filter((n) => n > 0);
}

// ----- Proposition de progression -----
export type ProgressionReason =
  | 'etalonnage' | 'douleur' | 'plafond' | 'grossesse' | 'maintien' | 'incomplet' | 'double_progression' | 'sommet' | 'baisse' | 'garder' | 'symptome'
  | 'echelon' | 'reprise' | 'paire' | 'ecart'
  // adaptation-regles.md : +1 série (C7), version plus dure (C8), saut trop grand (C6), critère à confirmer (C3), séance manquée (§8),
  // débutant après un échec (C1), réserve sous la cible (C2), +répétitions (C4 / E3).
  | 'serie' | 'variante' | 'saut' | 'attente' | 'manquee' | 'apprentissage' | 'reserve' | 'repetitions'
  // Acceptation en un appui : +30 s de repos, décharge.
  | 'repos' | 'decharge'
  // Lot cohérence point 4 : séance trop facile -> un ajout dans le temps libre de la séance.
  | 'exercice';
export interface Progression {
  action: 'etalonnage' | 'hausse' | 'baisse' | 'garder';
  loadKg: number | null;
  echelon: number | null;
  reason: ProgressionReason;
  /** Phrase à afficher ; la personne reste libre de ne pas la suivre. */
  text: string;
  /** F6 : proposition d'échelon (montée, descente, plancher) pour un exercice sans charge. */
  echelonProposal?: EchelonProposal;
  /** F6 : durée de maintien proposée (secondes), seulement si les paliers de maintien sont activés (figés en v1). */
  holdSec?: number | null;
  /** C7 : nombre de séries proposé (proposition seulement, jamais appliquée seule). */
  setsProposal?: number;
  /** C8 : version plus dure de la fiche (proposition seulement). */
  harderVariant?: { variantId: string; nom: string };
  /** Repos : nouveau repos entre les séries (secondes), proposition seulement. */
  restProposal?: number;
  /** Décharge : charge proposée pour la prochaine séance (kg), proposition seulement. */
  deloadProposal?: { loadKg: number };
  /** Point 4 : fourchette de répétitions proposée (proposition seulement). */
  repsProposal?: { repsMin: number; repsMax: number };
  /** Point 4 : un ajout dans le temps libre de la séance (proposition seulement, contenu décidé au démarrage : intensity.fillExerciseTime). */
  exerciseProposal?: boolean;
  /** intensification-au-sommet.md (PROVISOIRE) : au sommet et nettement trop facile, techniques au choix (suggestion, rien n'est appliqué). */
  intensify?: IntensOption[];
  /** ecart-entre-seances.md (PROVISOIRE) : jours depuis la dernière séance de cet exercice et palier appliqué (absent : écart normal). */
  gap?: { days: number; tier: 'moyen' | 'long' | 'tres_long' };
}

/** F6 : exercice sans charge à échelons (poids du corps, élastique) : la clé de suivi est (fiche, échelon), pas la variante. */
export interface BodyweightProgression {
  variants: ProgVariant[];
  level: Level;
  events?: readonly ProgressionEvent[];
  gentler?: { nom: string } | null;
  /** Exercice adapté par une case de sécurité : aucun changement d'échelon. */
  restricted?: boolean;
  /** Séance d'arrivée (montée ou descente acceptée) : étalonnage. */
  arrival?: boolean;
}

export interface ProgressionInput {
  exercise: PlannedExercise;
  /** Toutes les séries enregistrées (le filtre par variante est fait ici). */
  sets: readonly SetLog[];
  pregnant: boolean;
  /** Tags de la variante (pour les paliers) et matériel de la personne. */
  variantTags?: readonly string[];
  equipment?: Pick<EquipmentProfile, 'dumbbellWeightsKg' | 'kettlebellWeightsKg' | 'platesKg'>;
  /** Échelon de la variante et échelons possibles (poids du corps) : niveau de la personne et matériel déjà filtrés par l'appelant. */
  echelon?: number;
  availableEchelons?: number[];
  /** Séance en cours à ignorer. */
  excludeSessionId?: string | null;
  /** F6 : séances (statut, plan) pour la définition de « séance valable » (§1.1). Absent : toutes les séries comptent comme d'une séance terminée. */
  sessions?: readonly WorkoutSession[];
  /** F6 : la dernière séance terminée s'est arrêtée sur un symptôme : aucune hausse (§1.5). */
  frozenBySymptom?: boolean;
  /** F6 : exercice sans charge à échelons. */
  bodyweight?: BodyweightProgression;
  /** F6 : schéma de la fiche (maintiens). */
  holdSchema?: string;
  /** Schéma de la fiche (intensification-au-sommet.md, exclusions [kine] des séries dégressives). */
  ficheSchema?: string;
  cfg?: ProgressionConfig;
  /** V-PROG-E8 « reprise douce active » (seance-manquee-v1.md SM-13) : aucune proposition de montée ; les baisses restent permises. */
  repriseActive?: boolean;
  /**
   * D26 (SUP-8 point 3) : zones pour lesquelles la fiche de cet exercice a une ligne. Si le partenaire de paire a eu « ça fait mal »
   * à la dernière séance sur l'une de ces zones (ou sur une zone inconnue, ou si cette liste est absente : doute), aucune hausse.
   */
  zonesOfFiche?: readonly string[];
  // ----- adaptation-regles.md -----
  /** Niveau de la personne (débutant : règles C1, C3, C7). Absent : `bodyweight.level`, sinon prudence « débutant ». */
  level?: Level;
  /** §5 [kine] : zones de n'importe quelle fiche, pour le gel douleur par zone sur toutes les fiches. */
  zonesOfMovement?: (movementId: string) => readonly string[];
  /** C8 : variantes de la fiche (niveau, matériel) pour la version plus dure d'un exercice chargé ; les D4 sont déjà retirées par l'appelant. */
  variants?: readonly ProgVariant[];
  /** Fiche « technique » ou classe D3 / D4 : C3 sur 2 séances pour le débutant, jamais 3 séries pour le débutant. */
  technical?: boolean;
  /** Plafond de séries de la fiche (DOSE_LIMITS, classe). */
  ficheMaxSets?: number;
  /** §6 [kine] : une séance a été manquée depuis la dernière : aucune montée à la séance de retour (réévaluation à l'ouverture). */
  missedSinceLast?: boolean;
  /** Horloge (ms) pour l'ancienneté du débutant (C7). */
  now?: number;
  /** Maintiens : 30 s après une charge lourde dans la même séance (CORE-ORD-4), calculé par l'appelant. */
  holdMaxSec?: number;
  /** Repos maximal de la classe de l'exercice (secondes) : sans lui, aucune proposition de repos. */
  restMaxSec?: number;
  /** Décisions d'adaptation (acceptées, « plus tard ») : un seul changement à la fois, rien avant la séance suivante après « Plus tard ». */
  adaptEvents?: readonly ProgressionEvent[];
  /**
   * Lot cohérence point 4 (src/session/intensity.ts) : plafond de répétitions du rôle ou de la classe et temps de la séance. Absent :
   * aucune montée par le temps (comportement antérieur).
   */
  intensity?: { repsCeiling: number; time?: IntensityTime };
  /** progression-par-muscle.md MUS-1 : muscles principaux de l'exercice et de n'importe quelle fiche (écart par muscle pour BAISSER seulement). */
  muscles?: { main: readonly string[]; musclesOf: (movementId: string) => readonly string[] };
}

/** Séries de la fiche pour un échelon donné (poids du corps) : même difficulté, quelle que soit la variante. */
export function lastTimeEchelon(sets: readonly SetLog[], movementId: string, echelon: number, excludeSessionId?: string | null): LastTime | null {
  const mine = sets.filter((s) => isWork(s) && s.movementId === movementId && s.echelon === echelon && s.sessionId !== excludeSessionId).sort(byTime);
  return lastTimeFromSets(mine, mine[mine.length - 1]?.variantId ?? '');
}

const plannedFor = (row: WorkoutSession | undefined, movementId: string, fallback: number): number =>
  (row?.plan ? row.plan.exercises.filter((e) => e.movementId === movementId).reduce((n, e) => n + e.sets * (isPerSide(e) ? 2 : 1), 0) : 0) || fallback;

/**
 * D28 : les séries d'une séance créée à la demande (hors programme) ne servent pas de base de progression (« la dernière fois ») ;
 * seule une douleur déclarée pendant une séance créée reste visible (prudence : pas de hausse après une douleur).
 */
export function withoutCreatedSets<T extends { sets: readonly SetLog[]; sessions?: readonly WorkoutSession[] }>(i: T): T {
  const sessions = i.sessions ?? [];
  const created = new Set(sessions.filter((s) => !!s.created).map((s) => s.id));
  // D19 : les séries importées d'un CSV (charges d'une autre app, non vérifiées) ne servent jamais, pas même pour la douleur.
  const imported = new Set(sessions.filter((s) => !!s.imported).map((s) => s.id));
  return created.size || imported.size ? { ...i, sets: i.sets.filter((x) => !imported.has(x.sessionId) && (!created.has(x.sessionId) || x.pain)) } : i;
}

function proposeProgressionCore(i0: ProgressionInput): Progression {
  const i = withoutCreatedSets(i0);
  const ex = i.exercise;
  const bw = i.bodyweight;
  const last = bw && i.echelon !== undefined ? lastTimeEchelon(i.sets, ex.movementId, i.echelon, i.excludeSessionId) : lastTime(i.sets, ex.variantId, i.excludeSessionId);
  const keep = (reason: ProgressionReason, text: string, loadKg = last?.loadKg ?? ex.startLoadKg): Progression => ({
    action: 'garder', loadKg, echelon: i.echelon ?? null, reason, text,
  });

  // Première fois (ou séance d'arrivée à un nouvel échelon) : étalonnage (V-ETAL §5.1, V-ETAL-E7). La suite se règle série par série (engine.completeSet).
  if (!last || bw?.arrival) {
    return { action: 'etalonnage', loadKg: ex.startLoadKg, echelon: i.echelon ?? null, reason: 'etalonnage', text: bw?.arrival ? ECHELON_TEXT.arrival : PROGRESSION_TEXT.etalonnage };
  }

  const movementSets = i.sets.filter((s) => isWork(s) && s.movementId === ex.movementId && s.sessionId !== i.excludeSessionId).sort(byTime);
  const lastMovementSession = movementSets.length ? movementSets[movementSets.length - 1].sessionId : null;
  const painLast = !!lastMovementSession && movementSets.some((s) => s.sessionId === lastMovementSession && s.pain);
  // D26 (SUP-8 point 3) : douleur du partenaire pendant la paire de la dernière séance, sur une zone portée par cette fiche (ou en cas de doute).
  const partnerPain = (() => {
    if (!lastMovementSession) return false;
    const plan = i.sessions?.find((s) => s.id === lastMovementSession)?.plan;
    const g = plan?.exercises.find((e) => e.movementId === ex.movementId)?.supersetGroup;
    if (!plan || !g) return false;
    const partners = new Set(plan.exercises.filter((e) => e.supersetGroup === g && e.movementId !== ex.movementId).map((e) => e.movementId));
    return i.sets.some(
      (s) => s.sessionId === lastMovementSession && s.pain && partners.has(s.movementId) &&
        (!i.zonesOfFiche || !s.painZone || s.painZone === 'inconnu' || i.zonesOfFiche.includes(s.painZone)),
    );
  })();

  const fallbackPlanned = ex.sets * (isPerSide(ex) ? 2 : 1);
  // ----- adaptation-regles.md : entrées communes -----
  const cfg = i.cfg ?? PROGRESSION;
  const level: Level = i.level ?? bw?.level ?? 'debutant'; // niveau inconnu : la lecture la plus prudente (débutant)
  const beginner = level === 'debutant';
  const others = i.sets.filter((s) => s.sessionId !== i.excludeSessionId);
  // §5 [kine] : gel douleur sur la zone, toutes fiches comprises, levé par 2 séances qui sollicitent la zone sans gêne.
  const zoneFrozen = painFrozen({
    movementId: ex.movementId, zones: i.zonesOfFiche, sets: i.sets, sessions: i.sessions, zonesOfMovement: i.zonesOfMovement, excludeSessionId: i.excludeSessionId, cfg,
  });
  const painNow = painLast || partnerPain || zoneFrozen;
  const painText = painLast ? PROGRESSION_TEXT.douleur : PROGRESSION_TEXT.douleurZone;
  // C1 [kine] : débutant, RIR 0 ou échec : aucune montée avant 2 séances valables au bon RIR.
  const failureLock = beginner && beginnerFailureLock(ex.movementId, others, i.sessions, fallbackPlanned, ex.rirTarget, cfg);
  const lastSets = last.lastSessionSets;
  const rirOk = (s: SetLog) => s.rir !== null && s.rir >= ex.rirTarget;
  // Unilatéral : le côté faible décide. « Toutes les séries » couvre les deux côtés (montée seulement si les deux remplissent le critère).
  const allTop = lastSets.length > 0 && lastSets.every((s) => s.reps !== null && s.reps >= ex.repsMax && rirOk(s));
  // Lot cohérence point 4 : séance « trop facile ». Appelé seulement APRÈS tous les gels (grossesse, reprise, douleur, symptôme, séance
  // manquée, débutant après un échec) ; ici : case de sécurité, plafond, superset, changement en attente ou « plus tard », semaine allégée,
  // séance non valable. Une seule proposition par exercice ; les repos ne sont jamais touchés.
  const intensity = (): IntensityDecision | null => {
    if (!i.intensity || ex.adaptation != null || ex.capped || ex.supersetGroup || ex.adaptApplied) return null;
    if (pendingAdapt(i.adaptEvents, ex.movementId) || laterActive(i.adaptEvents, ex.movementId, i.sets)) return null;
    if (deloadWeekActive(i.adaptEvents, ex.movementId, i.now ?? Date.now(), cfg)) return null;
    const row0 = i.sessions?.find((s) => s.id === lastSets[0]?.sessionId);
    if ((row0 && row0.status !== 'faite') || row0?.endReason === 'symptome' || lastSets.length < plannedFor(row0, ex.movementId, fallbackPlanned) || lastSets.some((s) => s.isCalibration)) return null;
    return decideIntensity({
      // C3 / C7 (relecteur 06/11) : série ou ajout seulement après 2 séances valables de suite au haut de la fourchette (techniques compris).
      growthAllowed: topRun(ex.movementId, others, i.sessions, fallbackPlanned, { repsMax: ex.repsMax, rirTarget: ex.rirTarget }) >= cfg.adaptation.topSessionsForSet,
      exercise: ex, lastSets, beginner, repsCeiling: i.intensity.repsCeiling, maxSets: Math.min(cfg.adaptation.roleMaxSets, i.ficheMaxSets ?? Infinity), time: i.intensity.time,
    });
  };
  // intensification-au-sommet.md INT-14 / INT-15 : au sommet (rien au-dessus), séries au haut de la fourchette ou au-dessus à réserve 4+ ->
  // techniques au choix au lieu de « garder » seul. Appelé seulement après les gels (douleur, symptôme, grossesse, plafond, reprise, manquée).
  const atTop = (fallback: Progression, extra: Pick<IntensInput, 'loadKg' | 'loads' | 'easierVersion'>, version = false, sets: readonly SetLog[] = lastSets): Progression => {
    if (!intensSignal(sets, ex.repsMax) || ex.capped) return fallback;
    const opts = intensifyOptions({
      level, movementId: ex.movementId, schema: i.ficheSchema, technical: !!i.technical, adapted: ex.adaptation != null || !!bw?.restricted, superset: !!ex.supersetGroup, jump: !!ex.jump,
      tags: i.variantTags ?? [], perSide: isPerSide(ex), inSession: false, ...extra,
    });
    return opts.length ? { ...fallback, text: version ? INTENS_TEXT.titleVersion : INTENS_TEXT.title, intensify: opts } : fallback;
  };
  const intensityProposal = (d: IntensityDecision | null): Progression | null => {
    if (!d) return null;
    if (d.kind === 'exercice') return { ...keep('exercice', exerciseMoreText()), action: 'hausse', exerciseProposal: true };
    if (d.kind === 'repetitions') return { ...keep('repetitions', repsMoreText(d.repsMin, d.repsMax)), action: 'hausse', repsProposal: { repsMin: d.repsMin, repsMax: d.repsMax } };
    if (d.kind === 'serie') return { ...keep('serie', setMoreText(d.sets)), action: 'hausse', setsProposal: d.sets };
    return null;
  };

  // ----- Exercice sans charge à échelons : montée et descente par échelon (progression.ts) -----
  if (bw && i.echelon !== undefined && ex.unit !== 'sec') {
    const res = evaluateEchelon({
      movementId: ex.movementId, echelon: i.echelon, sets: others, sessions: i.sessions,
      events: bw.events, variants: bw.variants, level: bw.level, pregnant: i.pregnant, capped: ex.capped, restricted: bw.restricted,
      frozen: i.frozenBySymptom || zoneFrozen, fallbackPlanned, gentler: bw.gentler, cfg: i.cfg,
    });
    const p = res.proposal;
    // Réévaluée à chaque ouverture : reprise douce, douleur (zone), séance manquée, débutant après un échec -> aucune montée.
    const noRaise = i.repriseActive || painNow || i.missedSinceLast || failureLock;
    // Décision du chef de projet (06/11/2026, règle de l'utilisateur « variante plus difficile seulement si rien d'autre n'est possible ») :
    // séance trop facile -> ajout, répétitions ou série d'abord (mêmes gels, mêmes 2 séances) ; E2 seulement si aucun de ces moyens ne tient.
    if (p?.kind === 'montee' && !noRaise) {
      const first = bw.restricted ? null : intensityProposal(intensity());
      if (first) return first;
    }
    if (p?.kind === 'montee' && !noRaise) return { action: 'hausse', loadKg: null, echelon: p.to, reason: 'echelon', text: p.title, echelonProposal: p };
    if (p?.kind === 'descente') return { action: 'baisse', loadKg: null, echelon: p.to, reason: 'echelon', text: p.title, echelonProposal: p };
    if (p?.kind === 'plancher') return { ...keep('baisse', p.text), echelonProposal: p };
    if (i.repriseActive) return keep('reprise', '');
    if (painNow) return keep('douleur', painText);
    if (i.pregnant || ex.capped) return keep(i.pregnant ? 'grossesse' : 'plafond', PROGRESSION_TEXT.plafond);
    if (i.frozenBySymptom) return keep('symptome', PROGRESSION_TEXT.symptome);
    if (i.missedSinceLast) return keep('manquee', PROGRESSION_TEXT.manquee);
    if (failureLock) return keep('apprentissage', PROGRESSION_TEXT.apprentissage);
    // E2 : au sommet, mais pas encore assez de séances (ou rien au-dessus) : on garde, jamais de répétition au-delà du haut de la fourchette.
    const upExists = bw.variants.some((v) => v.echelon === i.echelon! + 1 && v.materielOk && levelIndex(v.niveau) <= levelIndex(bw.level));
    if (allTop) {
      // Point 4 : trop facile -> ajout, répétitions ou série selon le temps ; sinon (rien ne tient) la version plus dure reste à E2.
      const up = bw.restricted ? null : intensityProposal(intensity());
      if (up) return up;
      if (upExists && !bw.restricted) return keep('attente', PROGRESSION_TEXT.attente);
      // INT-14 : débutant, 2 séances de suite au sommet.
      const sommet = keep('sommet', PROGRESSION_TEXT.garderVersion);
      if (beginner && topRun(ex.movementId, others, i.sessions, fallbackPlanned, { repsMax: ex.repsMax, rirTarget: ex.rirTarget }) < cfg.adaptation.topSessionsBeginnerOrTechnical) return sommet;
      const easier = bw.variants.some((v) => v.echelon === i.echelon! - 1 && v.materielOk);
      return atTop(sommet, { loadKg: null, loads: [], easierVersion: easier }, true);
    }
    // E3 : +répétitions seulement si la réserve est conforme ; sinon on garde (C2).
    return lastSets.every(rirOk) ? keep('garder', PROGRESSION_TEXT.plusDeRepsVersion) : keep('reserve', PROGRESSION_TEXT.garderVersion);
  }

  // ----- Exercice à charge -----
  const cur = last.loadKg;
  const loads = cur !== null ? availableLoadsFor(i.variantTags ?? [], i.equipment ?? { dumbbellWeightsKg: [], kettlebellWeightsKg: [], platesKg: [] }, cur) : [];
  const painFreeSets = lastSets.filter((s) => !s.pain);

  // Baisse (toujours permise, même `capped`, en grossesse ou après une douleur : §1.3, §7 point 4) : une série sans douleur sous le bas
  // de la fourchette, ou 2 de réserve de moins que la cible. Un seul palier (nextCalibrationStep), jamais sous la plus petite charge.
  const tooHard = painFreeSets.find((s) => (s.reps !== null && s.reps < ex.repsMin) || (s.rir !== null && s.rir <= ex.rirTarget - 2));
  if (tooHard && ex.unit !== 'sec' && cur !== null) {
    const step = nextCalibrationStep({
      rir: tooHard.rir ?? ex.rirTarget, reps: tooHard.reps ?? 0, repsMin: ex.repsMin, repsMax: ex.repsMax, rirTarget: ex.rirTarget,
      capped: true, pain: false, loadKg: cur, availableLoadsKg: loads, echelon: i.echelon, availableEchelons: i.availableEchelons,
    });
    if (step.action === 'baisse' && step.loadKg !== null) return { action: 'baisse', loadKg: step.loadKg, echelon: step.echelon, reason: 'baisse', text: loadLessText(cur - step.loadKg) };
  }

  if (i.repriseActive) return keep('reprise', ''); // aucun texte inventé : la ligne de progression n'est pas affichée
  // V-PRIO : la sécurité l'emporte. Jamais de hausse après une douleur, après un symptôme, sous plafond (R2, charge:legere), ni en grossesse.
  if (painNow) return keep('douleur', painText);
  if (i.frozenBySymptom) return keep('symptome', PROGRESSION_TEXT.symptome);
  if (i.pregnant) return keep('grossesse', PROGRESSION_TEXT.plafond);
  if (ex.capped) return keep('plafond', PROGRESSION_TEXT.plafond);
  if (i.missedSinceLast) return keep('manquee', PROGRESSION_TEXT.manquee);
  if (ex.unit === 'sec') {
    const hold =
      i.holdSchema && ex.holdSec !== null
        ? proposeHold({
            movementId: ex.movementId, schema: i.holdSchema, holdSec: ex.holdSec, sets: others, sessions: i.sessions, pregnant: i.pregnant, capped: ex.capped,
            // [kine 05/11/2026] : reprise douce comprise dans le gel ; plafond = fiche (fourchette du niveau), charge lourde, P-GROS.
            frozen: i.frozenBySymptom || painNow || !!i.repriseActive,
            maxSec: Math.min(i.holdMaxSec ?? Infinity, i.pregnant ? PREGNANCY_MAX_HOLD_SEC : Infinity, i.holdSchema === 'gainage' ? HOLD_RANGE[level][1] : Infinity),
            fallbackPlanned, cfg: i.cfg,
          })
        : null;
    return hold !== null ? { ...keep('maintien', holdMoreText(hold)), holdSec: hold } : keep('maintien', PROGRESSION_TEXT.maintien);
  }

  // Séance valable (§1.1, §7 point 8) : terminée, toutes les séries PRÉVUES de cette séance-là faites (et non celles du plan actuel), hors étalonnage.
  const row = i.sessions?.find((s) => s.id === lastSets[0]?.sessionId);
  if ((row && row.status !== 'faite') || lastSets.length < plannedFor(row, ex.movementId, fallbackPlanned)) return keep('incomplet', PROGRESSION_TEXT.garder);
  if (failureLock) return keep('apprentissage', PROGRESSION_TEXT.apprentissage);
  // load-calibration.md « Série nettement trop légère » B (coach 28/11/2026, PROVISOIRE) : après l'étalonnage, si toutes les séries faites
  // à la DERNIÈRE charge sont au haut de la fourchette ou au-dessus à réserve 4+ (sans douleur), un cran au-dessus (C6 : <= +20 %).
  // Gels déjà passés plus haut (douleur, symptôme, grossesse, plafond, reprise, séance manquée, débutant après échec). Superset : charge
  // fixe. Débutant ou technique : C3 (2 séances au sommet), l'étalonnage compte comme la 1re -> « encore une séance ».
  if (lastSets.some((s) => s.isCalibration)) {
    const atLast = cur === null ? [] : lastSets.filter((s) => s.loadKg === cur);
    const light = atLast.length > 0 && atLast.every((s) => !s.pain && s.reps !== null && s.reps >= ex.repsMax && s.rir !== null && s.rir >= CALIBRATION_JUMP.minRir);
    if (!light || cur === null || ex.adaptApplied || pendingAdapt(i.adaptEvents ?? [], ex.movementId) || deloadWeekActive(i.adaptEvents ?? [], ex.movementId, i.now ?? Date.now(), cfg)) {
      return keep('garder', PROGRESSION_TEXT.garder);
    }
    if (ex.supersetGroup) return keep('paire', PROGRESSION_TEXT.paire);
    if (beginner || i.technical) return keep('attente', PROGRESSION_TEXT.attente);
    const up = loads.filter((l) => l > cur).sort((a, b) => a - b)[0];
    if (up !== undefined && jumpAllowed(cur, up, cfg)) return { action: 'hausse', loadKg: up, echelon: null, reason: 'double_progression', text: loadMoreText(up - cur) };
    return up === undefined ? atTop(keep('sommet', PROGRESSION_TEXT.sommet), { loadKg: cur, loads, easierVersion: false }, false, atLast) : keep('saut', PROGRESSION_TEXT.saut);
  }

  // Acceptation en un appui : un seul changement à la fois par exercice ; pendant la semaine allégée aucune montée.
  const adaptEvents = i.adaptEvents ?? [];
  const nowMs = i.now ?? Date.now();
  if (ex.adaptApplied) return keep('garder', ADAPT_TEXT.applied[ex.adaptApplied]);
  if (pendingAdapt(adaptEvents, ex.movementId)) return keep('garder', PROGRESSION_TEXT.garder);
  if (deloadWeekActive(adaptEvents, ex.movementId, nowMs, cfg)) return keep('garder', ADAPT_TEXT.applied.decharge);
  const later = laterActive(adaptEvents, ex.movementId, i.sets);
  // Décharge (§7.7) : baisse nette sur 2 séances de suite, à réserve égale. Proposition seulement, une par 4 semaines.
  if (!later && cur !== null && !deloadGapBlocked(adaptEvents, nowMs, cfg) && deloadSignal(ex.movementId, ex.variantId, others, i.sessions, fallbackPlanned)) {
    const dl = deloadLoad(cur, loads, cfg);
    if (dl !== null) return { ...keep('decharge', deloadText(cur, dl)), action: 'baisse', deloadProposal: { loadKg: dl } };
  }

  // Double progression (load-calibration.md règle 4) : toutes les séries au haut de la fourchette, à la réserve visée.
  if (allTop) {
    const easy = intensity();
    if (cur === null) return intensityProposal(easy) ?? keep('sommet', PROGRESSION_TEXT.sommet);
    // D26 (SUP-0 point 2, R3) : un exercice en superset garde la charge de départ du plan ; aucune hausse de charge proposée.
    if (ex.supersetGroup) return keep('paire', PROGRESSION_TEXT.paire);
    // C3 [kine] : débutant et fiche « technique » : critère tenu sur 2 séances valables de suite.
    const run = topRun(ex.movementId, others, i.sessions, fallbackPlanned, { repsMax: ex.repsMax, rirTarget: ex.rirTarget });
    if (run < (beginner || i.technical ? cfg.adaptation.topSessionsBeginnerOrTechnical : 1)) return (later ? null : intensityProposal(easy)) ?? keep('attente', PROGRESSION_TEXT.attente);
    // C3 + C6 [kine] : un seul cran au-dessus, et jamais plus de +20 % de la charge actuelle.
    const next = loads.filter((l) => l > cur).sort((a, b) => a - b)[0];
    if (next !== undefined && jumpAllowed(cur, next, cfg)) return { action: 'hausse', loadKg: next, echelon: null, reason: 'double_progression', text: loadMoreText(next - cur) };
    // Point 4 : trop facile et pas de palier possible : ajout, répétitions ou série selon le temps (jamais au-delà de la limite).
    const easyUp = intensityProposal(easy);
    if (easyUp && !later) return easyUp;
    // C6 : alternative dans l'ordre +1 série (C7), puis version plus dure (C8), sinon garder au sommet. Propositions seulement.
    const first = firstFinishedAt(i.sessions ?? []);
    const setsUp = setRaise({
      sets: ex.sets, ficheMaxSets: i.ficheMaxSets, beginner, technicalOrHardClass: !!i.technical, topRun: run,
      followedMs: first === null ? null : (i.now ?? Date.now()) - first, doneSessions: doneSessionsCount(i.sessions), cfg,
    });
    // Point 4 : séance à la limite de durée (« variante ») : la série en plus ne tient pas, seule la version plus dure reste possible.
    if (setsUp !== null && !later && easy?.kind !== 'variante') return { ...keep('serie', setMoreText(setsUp)), action: 'hausse', setsProposal: setsUp };
    // Contrôle relecteur 05/11 : jamais de version plus dure pour un exercice adapté par une case de sécurité (blessure).
    const harder = i.echelon === undefined || ex.adaptation != null ? undefined : (i.variants ?? [])
      .filter((v) => v.echelon === i.echelon! + 1 && v.materielOk && levelIndex(v.niveau) <= levelIndex(level))
      .sort((a, b) => a.rank - b.rank)[0];
    if (harder && !later) return { ...keep('variante', harderVariantText(harder.nom)), action: 'hausse', harderVariant: { variantId: harder.id, nom: harder.nom } };
    if (next === undefined && !later) return atTop(keep('sommet', PROGRESSION_TEXT.sommet), { loadKg: cur, loads, easierVersion: false });
    return next === undefined ? keep('sommet', PROGRESSION_TEXT.sommet) : keep('saut', PROGRESSION_TEXT.saut);
  }
  // Repos (§3) : la dernière série perd plus de 30 % des répétitions de la première malgré une réserve conforme : +30 s, dans la plage de la classe.
  const bonus = cfg.adaptation.restBonusSec;
  if (!later && !tooHard && !ex.supersetGroup && !isPerSide(ex) && i.restMaxSec !== undefined && ex.restSec + bonus <= i.restMaxSec && lastSets.every(rirOk) && restSignal(lastSets, cfg)) {
    return { ...keep('repos', restMoreText(ex.restSec + bonus, bonus)), action: 'hausse', restProposal: ex.restSec + bonus };
  }
  // C4 : +1 répétition seulement si la réserve est conforme sur toutes les séries ; C2 [kine] : réserve sous la cible -> garder.
  return !tooHard && lastSets.every(rirOk) ? keep('garder', PROGRESSION_TEXT.plusDeReps) : keep('reserve', PROGRESSION_TEXT.garderReserve);
}

/** Contexte du lecteur de séance : étalonnage = aucune série de travail faite pour cette variante ; paliers réels du profil. */
export function buildEngineContext(p: {
  sets: readonly SetLog[];
  equipment: Pick<EquipmentProfile, 'dumbbellWeightsKg' | 'kettlebellWeightsKg' | 'platesKg'>;
  pregnant: boolean;
  /** variantId -> tags, pour les paliers. Variante inconnue : pas de 1 kg. */
  tagsOfVariant?: (variantId: string) => readonly string[];
  echelonOf?: (variantId: string) => number | undefined;
  availableEchelons?: (ex: PlannedExercise) => number[];
  /** F6 : étalonnage des échelons pour les exercices sans charge (progression-store.echelonInfoFor). */
  echelonInfo?: (ex: PlannedExercise) => EchelonInfo | null;
  excludeSessionId?: string | null;
  /** D26 (SUP-8) : la fiche porte une ligne pour cette zone. */
  zoneOnFiche?: (ex: PlannedExercise, zone: InjuryZone) => boolean;
  /** SUP-10 : muscles principaux de la fiche (null = inconnus). */
  mainMusclesOf?: (ex: PlannedExercise) => string[] | null;
  perSideOf?: (ex: PlannedExercise) => boolean;
  /** adaptation-regles.md §5 [kine] : zones portées par une fiche (gel douleur par zone, étalonnage compris). */
  zonesOfMovement?: (movementId: string) => readonly string[];
  sessions?: readonly WorkoutSession[];
  /** SUP-12 : débutant (true aussi quand le niveau est inconnu : lecture prudente) : paires différées tant que la variante n'a pas 2 séances faites. */
  beginner?: boolean;
}): EngineContext {
  const done = new Set(p.sets.filter((s) => isWork(s) && s.sessionId !== p.excludeSessionId).map((s) => s.variantId));
  // D26 (SUP-2 point 7) : retour après gêne = la dernière séance où la fiche a été faite contient une série « ça fait mal ».
  const lastSessionOf = new Map<string, string>();
  for (const s of p.sets.filter((x) => isWork(x) && x.sessionId !== p.excludeSessionId).sort(byTime)) lastSessionOf.set(s.movementId, s.sessionId);
  const painAfter = new Set(p.sets.filter((s) => isWork(s) && s.pain && lastSessionOf.get(s.movementId) === s.sessionId).map((s) => s.movementId));
  // SUP-12 (kine) : séances distinctes par fiche (ordre chronologique) et par variante, pour « douleur sur les 2 dernières » et « 2 séances faites ».
  const sessionsOfMovement = new Map<string, string[]>();
  const sessionsOfVariant = new Map<string, Set<string>>();
  for (const s of p.sets.filter((x) => isWork(x) && x.sessionId !== p.excludeSessionId).sort(byTime)) {
    const l = sessionsOfMovement.get(s.movementId) ?? [];
    if (l[l.length - 1] !== s.sessionId) l.push(s.sessionId);
    sessionsOfMovement.set(s.movementId, l);
    sessionsOfVariant.set(s.variantId, (sessionsOfVariant.get(s.variantId) ?? new Set()).add(s.sessionId));
  }
  const painRecent = new Set<string>();
  for (const [m, l] of sessionsOfMovement) {
    const last2 = new Set(l.slice(-2));
    if (p.sets.some((s) => isWork(s) && s.pain && s.movementId === m && last2.has(s.sessionId))) painRecent.add(m);
  }
  return {
    pregnant: p.pregnant,
    isCalibration: (ex) => !done.has(ex.variantId),
    availableLoadsKg: (ex, cur) => availableLoadsFor(p.tagsOfVariant?.(ex.variantId) ?? [], p.equipment, cur),
    availableEchelons: p.availableEchelons,
    echelonOf: p.echelonOf ? (ex) => p.echelonOf!(ex.variantId) : undefined,
    echelonInfo: p.echelonInfo,
    afterPain: (ex) => painAfter.has(ex.movementId),
    painRecent: (ex) => painRecent.has(ex.movementId),
    pairNotReady: (ex) => !!p.beginner && (sessionsOfVariant.get(ex.variantId)?.size ?? 0) < 2,
    zoneOnFiche: p.zoneOnFiche,
    mainMusclesOf: p.mainMusclesOf,
    perSideOf: p.perSideOf,
    // §5 [kine] : douleur récente sur une zone de la fiche : l'étalonnage ne monte pas (garder / descendre seulement).
    raiseFrozen: p.zonesOfMovement
      ? (ex) => painFrozen({ movementId: ex.movementId, zones: p.zonesOfMovement!(ex.movementId), sets: p.sets, sessions: p.sessions, zonesOfMovement: p.zonesOfMovement, excludeSessionId: p.excludeSessionId })
      : undefined,
  };
}

// ----- Douleur sur plusieurs séances -----
/**
 * Zones douloureuses de chaque séance terminée, de la plus ancienne à la plus récente (entrée de `painProposals`).
 * Une séance sans aucune série de travail enregistrée est ignorée (rien à comparer).
 */
export function painSessions(sets: readonly SetLog[], sessions: readonly WorkoutSession[]): PainZone[][] {
  const finished = sessions
    .filter((s) => (s.status === 'faite' || s.status === 'sautee') && s.endedAt)
    .sort((a, b) => ((a.startedAt ?? a.plannedDate) < (b.startedAt ?? b.plannedDate) ? -1 : 1));
  const out: PainZone[][] = [];
  for (const s of finished) {
    const mine = sets.filter((x) => x.sessionId === s.id && isWork(x));
    if (!mine.length) continue;
    out.push([...new Set(mine.filter((x) => x.pain).map((x): PainZone => x.painZone ?? 'inconnu'))]);
  }
  return out;
}

export interface PainCheck {
  /** Propositions : jamais appliquées sans confirmation de la personne. */
  proposals: (PainProposal & { text: string })[];
  /** Zone « je ne sais pas » deux séances de suite : signe S1 (« consulte si ça persiste »). */
  s1Text: string | null;
}

export function painCheck(sets: readonly SetLog[], sessions: readonly WorkoutSession[], injuries: readonly Injury[]): PainCheck {
  const levels: Partial<Record<InjuryZone, number>> = {};
  (['cou', 'epaule', 'coude', 'poignet', 'dos', 'hanche', 'genou', 'cheville', 'cuisse', 'aine'] as InjuryZone[]).forEach((z) => {
    levels[z] = zoneLevel(injuries, z);
  });
  const { proposals, s1Message } = painProposals(painSessions(sets, sessions), levels);
  return {
    proposals: proposals.map((p) => ({
      ...p,
      text: `Tu as eu mal ${ZONE_GENE[p.zone]} deux séances de suite. Veux-tu passer cette zone au niveau ${p.to} ? C’est toi qui décides.`,
    })),
    s1Text: s1Message ? PAIN_S1_TEXT : null,
  };
}

/**
 * Version plus douce de la fiche (champ `versionPlusDouce`), seulement si elle passe tous les filtres (matériel, niveau,
 * blessures, grossesse) ; sinon null : on garde la même variante sans hausse (§6.8 point 2 iii).
 */
export function gentlerAlternative(ficheId: string, input: GeneratorInput): { ficheId: string; nom: string; variantId: string } | null {
  const fiche: Fiche | undefined = input.fiches.find((f) => f.id === ficheId);
  const target = fiche?.securite.versionPlusDouce;
  if (!target) return null;
  const alt = input.fiches.find((f) => f.id === target);
  if (!alt) return null;
  const first = resolveFiche(alt, buildCtx(input)).candidates[0];
  return first ? { ficheId: alt.id, nom: alt.nom, variantId: first.variant.id } : null;
}

export { fmtKg };

/** Raisons de sécurité dont le texte propre (douleur, gel…) reste affiché : l'écart s'y ajoute sans jamais autoriser de hausse. */
/** ECART-11 : raisons de sécurité pour lesquelles « très facile » ne change rien (gels, plafond, séance incomplète). */
const GAP_NO_EASY: readonly ProgressionReason[] = ['douleur', 'symptome', 'grossesse', 'plafond', 'reprise', 'manquee', 'apprentissage', 'incomplet', 'paire', 'maintien', 'saut', 'sommet'];
const GAP_KEEPS_TEXT: readonly ProgressionReason[] = ['douleur', 'symptome', 'manquee', 'apprentissage'];

/**
 * ecart-entre-seances.md (PROVISOIRE) : un écart de plusieurs jours depuis la dernière séance du même exercice ne laisse jamais monter
 * (moyen), fait reprendre un cran plus léger (long) ou en étalonnage (très long) ; le plan de la séance est ajusté par applyGapToDay.
 * La reprise douce (séance manquée) garde la priorité : aucun texte d'écart en même temps.
 */
export function proposeProgression(i0: ProgressionInput): Progression {
  const p = proposeProgressionCore(i0);
  if (i0.repriseActive || p.action === 'etalonnage' || p.reason === 'reprise') return p;
  const i = withoutCreatedSets(i0);
  const ex = i.exercise;
  const bw = i.bodyweight;
  const last = bw && i.echelon !== undefined ? lastTimeEchelon(i.sets, ex.movementId, i.echelon, i.excludeSessionId) : lastTime(i.sets, ex.variantId, i.excludeSessionId);
  if (!last) return p;
  const cur = bw ? null : last.loadKg;
  const g = gapOf({
    movementId: ex.movementId, sets: i.sets, level: i.level ?? bw?.level ?? 'debutant', nowMs: i.now ?? Date.now(), curKg: cur,
    loads: cur === null ? [] : availableLoadsFor(i.variantTags ?? [], i.equipment ?? { dumbbellWeightsKg: [], kettlebellWeightsKg: [], platesKg: [] }, cur),
    hold: ex.unit === 'sec', easierExists: !!bw?.variants.some((v) => v.echelon === (i.echelon ?? 0) - 1 && v.materielOk), pregnant: i.pregnant, excludeSessionId: i.excludeSessionId,
    // MUS-1 : pour baisser, l'écart se mesure par muscle principal (jamais pour monter, MUS-3) ; MUS-10 : impact / technique gardent l'écart exact.
    mDays: i.muscles ? muscleDaysSince(i.muscles.main, i.muscles.musclesOf, i.sets, i.now ?? Date.now(), i.excludeSessionId) : undefined,
    exactOnly: !!ex.jump || !!i.technical,
    // ECART-11 : dernière série du MÊME exercice très facile (réserve 4+, sans douleur), hors gel de sécurité.
    easy: !GAP_NO_EASY.includes(p.reason) && ex.adaptation == null && !ex.capped && !ex.supersetGroup && !ex.adaptApplied && setsEasy(last.lastSessionSets),
  });
  if (!g) return p;
  const gap = { days: g.days, tier: g.tier as 'moyen' | 'long' | 'tres_long' };
  if (p.action === 'baisse') return { ...p, gap };
  // ECART-11 : très facile malgré l'écart : on monte les répétitions ; la charge suit la règle normale (« reps ») ou reste identique (« prudent »).
  if (g.easy === 'reps') return p.action === 'hausse' ? { ...p, gap } : { ...p, gap, text: g.text };
  if (g.easy === 'prudent') {
    if (p.action === 'hausse' && p.repsProposal) return { ...p, gap, text: g.text };
    return { action: 'garder', loadKg: last.loadKg, echelon: i.echelon ?? null, reason: 'ecart', text: g.text, gap, ...(p.intensify ? { intensify: p.intensify } : {}) };
  }
  // Toute hausse devient « garder » (jamais de montée au retour d'un écart) ; douleur / gel : leur texte reste, l'écart s'ajoute.
  if (p.action === 'hausse') return { action: 'garder', loadKg: last.loadKg, echelon: i.echelon ?? null, reason: 'ecart', text: g.text, gap };
  return { ...p, gap, intensify: undefined, text: GAP_KEEPS_TEXT.includes(p.reason) ? `${g.text} ${p.text}`.trim() : g.text };
}
