// Réglages de la progression par échelons et du bilan de séance (F6) : knowledge/progression-et-bilan-v1.md.
//
// TOUTES les valeurs chiffrées de ce fichier sont NON SOURCÉ (choix de conception prudent) ou PROVISOIRE : aucune source
// lue ne dit combien de séances sont nécessaires avant de durcir un exercice au poids du corps, ni comment valider un
// record (progression-et-bilan-v1.md §0). Elles sont codées avec les CHOIX PAR DÉFAUT de §5 en attendant la décision de
// l'utilisateur et le contrôle de `relecteur` (CLAUDE.md règle 10). La logique (progression.ts, summary.ts) ne contient
// aucune de ces valeurs en dur : changer un réglage ici change le résultat (testé).
import { D_CLASS, TECHNICAL_CAP_FICHES } from '../generator/config';

export interface ProgressionConfig {
  echelon: {
    /** Q1 (§5) : séances valables de suite à la fourchette haute avant de PROPOSER l'échelon suivant. NON SOURCÉ. */
    validSessionsToRaise: number;
    /** V-PROG-E11 : séances valables pour remonter vers un échelon déjà quitté par une descente. NON SOURCÉ. */
    validSessionsToRaiseAfterDescent: number;
    /** V-PROG-E2 point 8 : séances valables de plus après un refus avant de reproposer. NON SOURCÉ. */
    validSessionsAfterRefusal: number;
    /** V-PROG-E5 : séances de suite « trop dur » avant de proposer de redescendre. NON SOURCÉ. */
    validSessionsToLower: number;
    /** V-PROG-E5 : part des séries (arrondie vers le haut) en échec pour qu'une séance compte « trop dur ». NON SOURCÉ. */
    lowerShare: number;
    /** V-PROG-E5 : « trop dur ressenti » = réserve <= réserve cible - cette marge. Reprend CALIBRATION.lowerMargin. NON SOURCÉ. */
    lowerRirMargin: number;
    /** Fourchette poids du corps de repli (generateur-v1.md §3.2) quand une série n'a pas gardé sa cible. NON SOURCÉ. */
    defaultRepsMin: number;
    defaultRepsMax: number;
    /** Réserve cible de repli. NON SOURCÉ. */
    defaultRirTarget: number;
    /** Le bouton « 4+ » vaut 4 (generateur-v1.md §5.2). */
    rirButtonMax: number;
    /**
     * V-ETAL-E §2 (e) : première séance d'un exercice, la montée d'étalonnage est-elle permise (d'un seul échelon, jamais au-dessus
     * du plus haut échelon permis) ? La spec est ambiguë : (e) borne au « plafond = échelon de départ », T18 demande une montée.
     * true = T18 (retenu) ; false = lecture littérale de (e) : plafond = échelon de départ. NON SOURCÉ.
     */
    firstSessionRaiseAllowed: boolean;
  };
  /** V-PROG-E6 / E7 : passage de niveau (débutant vers intermédiaire seulement). Q3. NON SOURCÉ. */
  level: {
    minFiches: number;
    minWeeksFollowed: number;
    /** Aucune douleur ni symptôme sur cette période (semaines). */
    quietWeeks: number;
    /** Une proposition par bloc de cette durée (semaines), pour tout le profil. */
    blockWeeks: number;
  };
  /** V-PROG-T (§1.6) : paliers de maintien. NON SOURCÉ en entier ; Q4 : FIGÉS en v1 tant que `coach`/`kine` et `relecteur` n'ont pas validé. */
  hold: {
    enabled: boolean;
    perSchema: Record<string, { startBeginnerSec: number; startOtherSec: number; stepSec: number; capSec: number }>;
    validSessionsToRaise: number;
    /** Plafond au-dessus duquel un maintien ne donne jamais de record (le plus bas des plafonds, par prudence). */
    recordCapSec: number;
  };
  /**
   * Adaptation automatique après chaque séance (knowledge/adaptation-regles.md, coach + kine 05/11/2026, sous réserve du relecteur).
   * Toutes NON SOURCÉ sauf mention ; changer une valeur ici change le résultat (testé dans adaptation-regles.test.ts).
   */
  adaptation: {
    /** C6 [kine] : plafond de saut de charge, en part de la charge actuelle (+20 %). PROVISOIRE (lecture la plus prudente : un seul cran ET <= +20 %). */
    maxLoadJumpRatio: number;
    /** C3 [kine] : débutant ou fiche « technique » : séances valables de suite au haut de la fourchette avant +charge. NON SOURCÉ. */
    topSessionsBeginnerOrTechnical: number;
    /** C7 : séances de suite au haut de la fourchette avant de proposer +1 série. NON SOURCÉ. */
    topSessionsForSet: number;
    /** C7 : plafond de séries du rôle (SRC1 ACSM : 2-3 séries par exercice). PROVISOIRE. */
    roleMaxSets: number;
    /** C7 [kine] : débutant 2 -> 3 séries seulement après ce nombre de semaines ET de séances valables. NON SOURCÉ. */
    beginnerSetMinWeeks: number;
    beginnerSetMinSessions: number;
    /** C1 [kine] : débutant, RIR 0 ou échec : séances valables au bon RIR avant toute montée. NON SOURCÉ. */
    beginnerCleanSessionsAfterFailure: number;
    /** §5 [kine] : séances valables qui sollicitent la zone sans gêne avant de lever le gel douleur. NON SOURCÉ. */
    painCleanSessions: number;
    /** §9 [kine] : pas maximal d'une montée de durée (secondes). NON SOURCÉ. */
    holdMaxStepSec: number;
    /** §3 repos : la dernière série perd plus de cette part des répétitions de la première (malgré une réserve conforme) : +30 s proposées. NON SOURCÉ. */
    restDropRatio: number;
    restBonusSec: number;
    /** §7.7 décharge : baisse de charge proposée (part de la charge ; 10 % = bas de la plage 10-20 %), au plus une proposition par N jours, aucune montée pendant N jours. NON SOURCÉ. */
    deloadRatio: number;
    deloadMinGapDays: number;
    deloadWeekDays: number;
  };
  bilan: {
    /** Q8 : au-delà, durée « non fiable » (séance reprise) et exclue des comparaisons. NON SOURCÉ. */
    maxReliableDurationMin: number;
    /** Un repos pris plus long que cela n'est pas un repos (pause) : exclu de la moyenne. Reprend REST_MAX_MS. NON SOURCÉ. */
    maxRestTakenSec: number;
    /** Il faut au moins ce nombre de repos pris pour afficher une moyenne. NON SOURCÉ. */
    minRestsForAverage: number;
    /** Q7 : seuil « similaire » pour les répétitions et le tonnage (en %). NON SOURCÉ. */
    similarPercent: number;
    /** Q7 : « similaire » si l'écart de séries est de cette valeur ou moins. NON SOURCÉ. */
    similarSets: number;
    /** Q7 : séances de référence examinées au plus (on remonte si la référence est abandonnée, interrompue ou douloureuse). NON SOURCÉ. */
    maxReferenceBack: number;
    /** kine 23/10 : pas de record si la réserve est sous max(réserve cible - cette marge, plancher). NON SOURCÉ. */
    recordRirMargin: number;
    recordRirFloor: number;
  };
}

/**
 * Décision de l'utilisateur (05/11/2026), PROVISOIRE : plafond du saut de charge ENTRE DEUX SÉRIES pendant l'étalonnage d'un exercice
 * chargé. Un seul cran de matériel est toujours proposé (donc « un cran » et « 2 crans » sont tenus) ; le plafond en % s'y ajoute.
 * Techniques lourds (squat, soulevé de terre, développé couché, rowing barre) : +20 % ; autres : +50 %. Seulement après une série propre
 * (réserve >= 4, sans douleur) ; jamais pendant un gel douleur (engine.raiseFrozen : aucune montée).
 */
export const CALIBRATION_JUMP = {
  heavyTechnicalRatio: 0.2, // PROVISOIRE
  otherRatio: 0.5, // PROVISOIRE
  minRir: 4, // PROVISOIRE (« 4+ »)
  // Décision de l'utilisateur du 06/11/2026 (lot cohérence point 4) : 1re hausse après 2 séries propres CONSÉCUTIVES, puis au plus une hausse par
  // exercice et par séance d'étalonnage. NON SOURCÉ.
  cleanSetsToRaise: 2,
  maxRaisesPerSession: 1,
  // knowledge/load-calibration.md « Série nettement trop légère » (coach 28/11/2026, PROVISOIRE) : réserve 4+ et répétitions >= haut + 3 ->
  // hausse dès la série suivante, sans attendre la 2e série propre ; au plus 2 hausses ainsi par exercice et par séance (techniques lourds : 1).
  tooLightExtraReps: 3, // PROVISOIRE (choix de conception, plus prudent que l'APRE de Mann 2010)
  tooLightMaxRaises: 2, // PROVISOIRE
  heavyTechnicalFiches: [
    ...TECHNICAL_CAP_FICHES, 'souleve-de-terre-sac', 'developpe-couche-barre', 'developpe-couche-prise-serree-barre', 'developpe-incline-barre',
  ] as readonly string[],
};

/**
 * Lot cohérence, point 4 (décision de l'utilisateur du 06/11/2026, sous réserve du relecteur) : séance « trop facile » (toutes les séries
 * au haut de la fourchette ou au-dessus, réserve >= 3) -> la séance suivante monte, selon le temps disponible (src/session/intensity.ts).
 * `easyRir` vient de la demande de l'utilisateur ; on exige en plus la cible + 1 (une réserve 3 pour une cible 3 n'est pas « trop facile »,
 * biais de sous-estimation d'environ 1 répétition, Halperin 2022, adaptation-regles.md §3). `repsStep` : NON SOURCÉ (pas de 2 répétitions,
 * dans la fourchette du rôle ou de la classe, jamais au-delà).
 */
export const INTENSITY = {
  easyRir: 3,
  repsStep: 2, // NON SOURCÉ
} as const;

export const PROGRESSION: ProgressionConfig = {
  echelon: {
    validSessionsToRaise: 2, // Q1, NON SOURCÉ
    validSessionsToRaiseAfterDescent: 3, // V-PROG-E11, NON SOURCÉ
    validSessionsAfterRefusal: 2, // NON SOURCÉ
    validSessionsToLower: 2, // NON SOURCÉ
    lowerShare: 0.5, // NON SOURCÉ (asymétrie assumée avec la montée : plus facile de redescendre)
    lowerRirMargin: 2, // NON SOURCÉ
    // Repli quand une série n'a pas gardé sa cible (anciennes données) : classe D2, classe par défaut d'une variante de niveau débutant
    // (repetitions-regles.md §4, generator/config.ts D_CLASS), au lieu de l'ancien 10-15 unique. NON SOURCÉ (choix de coach).
    defaultRepsMin: D_CLASS[2].reps[0],
    defaultRepsMax: D_CLASS[2].reps[1],
    defaultRirTarget: 3,
    rirButtonMax: 4,
    firstSessionRaiseAllowed: true, // ambiguïté (e) / T18, voir docs/f6-notes-dev.md
  },
  level: { minFiches: 3, minWeeksFollowed: 8, quietWeeks: 4, blockWeeks: 4 }, // Q3, NON SOURCÉ
  hold: {
    // [kine 05/11/2026] Allumé sous 4 conditions testées (adaptation-regles.test.ts) : aucune montée en grossesse / post-partum, fiche
    // capped, gel (douleur, symptôme, reprise douce) ; plafond = le plus bas de la ligne, de la fiche, 30 s après charge lourde, 20 s
    // P-GROS ; une position dégradée ou un symptôme refusent ; pas <= 5 s. Valeurs 45 / 60 s : NON SOURCÉ.
    enabled: true,
    perSchema: {
      gainage: { startBeginnerSec: 20, startOtherSec: 30, stepSec: 5, capSec: 45 }, // NON SOURCÉ
      porte: { startBeginnerSec: 30, startOtherSec: 40, stepSec: 5, capSec: 60 }, // NON SOURCÉ
    },
    validSessionsToRaise: 2, // NON SOURCÉ
    recordCapSec: 45, // NON SOURCÉ
  },
  adaptation: {
    maxLoadJumpRatio: 0.2, // C6, PROVISOIRE (plafond)
    topSessionsBeginnerOrTechnical: 2, // C3 [kine], NON SOURCÉ
    topSessionsForSet: 2, // C7, NON SOURCÉ
    roleMaxSets: 3, // C7, PROVISOIRE (SRC1)
    beginnerSetMinWeeks: 4, // C7 [kine], NON SOURCÉ
    beginnerSetMinSessions: 8, // C7 [kine], NON SOURCÉ
    beginnerCleanSessionsAfterFailure: 2, // C1 [kine], NON SOURCÉ
    painCleanSessions: 2, // §5 [kine], NON SOURCÉ
    holdMaxStepSec: 5, // §9 [kine], NON SOURCÉ
    restDropRatio: 0.3, // §3 repos, NON SOURCÉ
    restBonusSec: 30, // §3 repos, NON SOURCÉ
    deloadRatio: 0.1, // §7.7 décharge, NON SOURCÉ (bas de la plage 10-20 %)
    deloadMinGapDays: 28, // §7.7 [kine] : une proposition par 4 semaines
    deloadWeekDays: 7, // §7.7 [kine] : aucune montée pendant la semaine
  },
  bilan: {
    maxReliableDurationMin: 180, // Q8, NON SOURCÉ
    maxRestTakenSec: 600, // NON SOURCÉ
    minRestsForAverage: 2, // §3.1 point 2
    similarPercent: 5, // Q7, NON SOURCÉ
    similarSets: 1, // Q7, NON SOURCÉ
    maxReferenceBack: 3, // Q7, NON SOURCÉ
    recordRirMargin: 1, // kine 23/10, NON SOURCÉ
    recordRirFloor: 1, // kine 23/10, NON SOURCÉ
  },
};

/** Copie modifiable pour les tests (valeurs imbriquées incluses). */
export function withProgression(patch: { [K in keyof ProgressionConfig]?: Partial<ProgressionConfig[K]> }): ProgressionConfig {
  const out = JSON.parse(JSON.stringify(PROGRESSION)) as ProgressionConfig;
  for (const k of Object.keys(patch) as (keyof ProgressionConfig)[]) Object.assign(out[k], patch[k]);
  return out;
}

/**
 * knowledge/intensification-au-sommet.md (coach 30/11/2026, PROVISOIRE, suggestion seulement) : au sommet (plus de cran ni d'échelon
 * supérieur), séries au haut de la fourchette ou au-dessus à réserve 4+ (INT-14) -> l'app PROPOSE une technique au choix, jamais imposée.
 * `minRir` : INT-14 (« 4+ »). `dropMinRatio` / `dropMaxRatio` : INT-10, cran inférieur entre 10 % et 40 % plus léger (NON SOURCÉ ; S1 :
 * baisses habituelles de 20-25 %). `dropTags` : INT-9, matériel où la série dégressive est proposée (liste de conception, à valider `kine`).
 */
export const INTENSIFY = {
  minRir: 4, // PROVISOIRE (INT-14)
  dropMinRatio: 0.6, // NON SOURCÉ (INT-10 : au plus 40 % plus léger)
  dropMaxRatio: 0.9, // NON SOURCÉ (INT-10 : au moins 10 % plus léger)
  dropTags: ['machine', 'machines', 'poulie', 'halteres', 'elastique'] as readonly string[], // INT-9, NON SOURCÉ
  /** INT-9 : jamais de dégressive (barre libre, traction, suspension) ; INT-2 : pas de pause sous une barre chargée sur le dos. */
  noDropTags: ['barre', 'barre_ez', 'disques', 'barre_traction', 'barres_dips', 'sangles_suspension', 'anneaux'] as readonly string[], // NON SOURCÉ
  /** [kine 30/11/2026] poids libres : pas de dégressive au-dessus de la tête, en charnière, squat, fente ni rowing penché (fatigue en fin de série). NON SOURCÉ. */
  freeWeightTags: ['halteres', 'kettlebell'] as readonly string[],
  noDropFreeSchemas: ['poussee_v', 'charniere', 'squat', 'fente', 'tirage_h'] as readonly string[], // NON SOURCÉ
  noPauseTags: ['barre', 'disques'] as readonly string[], // NON SOURCÉ
} as const;
