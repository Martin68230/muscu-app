// Modèle de données local, prêt pour la synchronisation (phase 6, Supabase).
//
// Chaque enregistrement synchronisable porte les mêmes champs de base :
// - id        : identifiant stable (UUID v4), identique en local et en ligne
// - ownerId   : propriétaire (id local de l'utilisateur, remplacé par l'id Supabase au premier envoi)
// - createdAt / updatedAt : dates ISO 8601 en UTC
// - rev       : compteur de modifications, +1 à chaque écriture
// - deletedAt : suppression logique (null = vivant) pour propager les suppressions
// - syncedAt  : dernier envoi réussi au serveur (null = jamais) ; à envoyer si updatedAt > syncedAt
//
// Les tables ne stockent que des identifiants (mouvement, variante, aliment Ciqual), jamais
// le contenu de la bibliothèque, qui reste un fichier statique de l'app.

export const SCHEMA_VERSION = 6;
// 2 : table signalements (D9)
// 3 : F1 + F3 — zones cuisse et aine, lieu, grossesse et fin de parcours dans le profil, champs d'étalonnage des séries
//     et du programme. Les sauvegardes v1 et v2 restent importables (champs ajoutés = facultatifs à l'import).
// 4 : « Mon sport » (knowledge/saisie-sport-v1.md) — profile.sportPlan (facultatif) et table locale sportSessions. Les sauvegardes v1 à v3 restent
//     importables (table absente = vide). Les séances de sport ne sont JAMAIS des séances de musculation.
// 5 : phase 7 « Nutrition » (docs/nutrition-spec.md §4) : six tables locales PRIVÉES (nutritionProfiles, nutritionGoals, weeklyCheckins,
//     mealPlans, shoppingStates, recipePrefs). Migration additive : aucune donnée existante n'est touchée. Les sauvegardes v1 à v4 restent
//     importables (table absente = vide). Jamais partagées ; exportées et supprimées avec les données.
// 6 : nutrition « semaine validée » : table locale PRIVÉE mealLogs (repas fait / pas fait / écart, jour par jour) et champs facultatifs de mealPlans
//     (status, confirmedAt, locks, previous). Migration additive : aucune donnée existante n'est touchée ; les sauvegardes v1 à v5 restent importables.
// (F5, sans changement de version : programme actif (empreinte, messages), séance en cours (curseur, repos, plan), zone de douleur des séries.
//     tous facultatifs, donc aucune migration IndexedDB ni changement de SCHEMA_VERSION.)

export interface SyncFields {
  id: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  rev: number;
  deletedAt: string | null;
  syncedAt: string | null;
}

export type Level = 'debutant' | 'intermediaire' | 'avance';
/** 10 zones, comme les fiches (format-fiches.md §4.1) ; `cuisse` = face arrière (ischios), `aine` = adducteurs. */
export type InjuryZone = 'cou' | 'epaule' | 'coude' | 'poignet' | 'dos' | 'hanche' | 'genou' | 'cheville' | 'cuisse' | 'aine';
/** Lieu d'entraînement. */
export type TrainingPlace = 'maison' | 'salle';
/** Lieu d'un jour de la semaine (choix par jour, 24/11/2026) : salle, maison, dehors, ou repos (aucune séance ce jour-là). */
export type DayPlace = 'salle' | 'maison' | 'dehors' | 'repos';
/**
 * Préréglage de lieu créé par la personne (28/11/2026) : « Chez Paul », « Salle du boulot »… Nature « maison » ou « salle » (règle 23 liée à la
 * nature, avis kiné du 28/11/2026) ; `tags` = tout le matériel coché (n'importe quelle étiquette, machines comprises). Privé, local, jamais partagé.
 */
export interface PlacePreset {
  id: string;
  name: string;
  kind: 'maison' | 'salle';
  tags: string[];
}
/** Réglage facultatif, privé, jamais partagé (ce n'est pas un ShareDataType). null = pas renseigné, traité comme « non ». */
export type PregnancyStatus = 'non' | 'enceinte' | 'post_partum';
/** Objectif principal (table `goals`, rang 1) : clés de la famille v1 (generateur-v1.md §1.3). */
export type MainGoalKey = 'muscle' | 'force' | 'sante' | 'perte_gras' | 'cardio';
/** 1 = gêne légère, 2 = gêne nette, 3 = douleur (règles détaillées : kine, à valider). */
export type InjuryLevel = 1 | 2 | 3;
export type Side = 'gauche' | 'droite' | 'les_deux' | null;
export type EquipmentPreset = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'perso';
export type SessionStatus = 'prevue' | 'en_cours' | 'faite' | 'reportee' | 'sautee';
export type ShareDataType =
  | 'seances'
  | 'records'
  | 'regularite'
  | 'programme'
  | 'poids_corporel'
  | 'blessures'
  | 'nutrition';

export interface Profile extends SyncFields {
  displayName: string;
  /** Confirmation « j'ai 18 ans ou plus » (appli réservée aux majeurs). */
  adultConfirmedAt: string | null;
  healthDisclaimerAcceptedAt: string | null;
  level: Level | null;
  daysPerWeek: number | null;
  /** 0 = lundi ... 6 = dimanche */
  blockedWeekdays: number[];
  /** null = sans limite */
  sessionDurationMin: number | null;
  sports: string[];
  heightCm: number | null;
  aiEnabled: boolean;
  /** Ajoutés par F1 : peuvent manquer dans une ancienne sauvegarde (lire avec ?? null). */
  place?: TrainingPlace | null;
  /**
   * Lieu de chaque jour (index 0 = lundi … 6 = dimanche), 7 valeurs. Absent = le lieu unique `place` vaut pour tous les jours (profils existants,
   * aucun changement de comportement). « repos » s'ajoute aux jours impossibles.
   */
  dayPlaces?: DayPlace[];
  /** Préréglages de lieu créés par la personne (en plus de « Maison » et « Salle »). Absent = aucun. */
  placePresets?: PlacePreset[];
  /** Préréglage choisi pour chaque jour (id de placePresets, ou null = lieu de base de dayPlaces). Absent = aucun préréglage perso. */
  dayPresets?: (string | null)[];
  /** Privé, jamais partagé, jamais envoyé à l'IA sans choix explicite. */
  pregnancy?: PregnancyStatus | null;
  /** Date de fin du parcours « profil en cartes » ; null = à faire (l'Accueil propose « Créer mon programme »). */
  profileCompletedAt?: string | null;
  /** Ajouté par F6 : décisions de progression (montée, descente, refus, niveau). Local, jamais partagé. Peut manquer. */
  progressionLog?: ProgressionEvent[];
  /**
   * Ajouté par la fonction « séance manquée » (knowledge/seance-manquee-v1.md SM-D4) : état de reprise douce. Donnée de santé :
   * locale, exportée, supprimée avec le compte, JAMAIS partagée. Absent = valeur par défaut (`repriseOf`, src/session/missed.ts).
   */
  reprise?: RepriseState;
  /** Option « Gagner du temps (exercices enchaînés par deux) » (core-et-supersets.md §12). Absent = non. */
  gagnerDuTemps?: boolean;
  /**
   * D31 (cardio-regles.md §3.2ter) : « Ajouter une séance de cardio ? » (force, muscle, perte de gras : absent = non) ou séance de
   * sport incluse (absent = oui). Réglage conservé, le programme est régénéré.
   */
  seanceCardio?: boolean;
  /** D30 (machines-etiquettes.md §2) : « J'ai accès à une salle ». Absent = non. */
  salleAccess?: boolean;
  /** D30 (cardio-regles.md §5.4) : « Je peux marcher ou courir dehors, sur un trajet sûr ». Absent = non ; aucune localisation. */
  exterieur?: boolean;
  /**
   * 07/11/2026 (`kine`, fiche renfo-cou-isometrique) : question de dépistage du cou, posée une seule fois, locale, jamais partagée.
   * 'non' = « Non, rien » (seule réponse qui autorise un exercice de cou) ; 'oui' ou 'refus' ou absent = aucun exercice de cou.
   */
  neckScreen?: 'non' | 'oui' | 'refus';
  /**
   * « Mon sport » (saisie-sport-v1.md §1.1, §1.2) : sports déclarés (3 au plus), fréquence, jours habituels, jour de match. Local, exporté,
   * supprimé avec les données, JAMAIS partagé. Absent = aucun sport déclaré. Sans lien avec `sports` (qui pilote le générateur de programmes).
   */
  sportPlan?: SportPlanEntry[];
  /**
   * Petit journal local du rattrapage des zones (zones-musculaires.md §7, RAT-2 / RAT-3 / RAT-5) : 4 semaines au plus, aucune donnée de santé,
   * seulement une zone de la carte, un exercice et une cause. Ne sert jamais à calculer une quantité. Exporté, supprimé avec les données.
   * Absent = pas de journal (la semaine précédente est supposée rattrapée).
   */
  catchUpLog?: CatchUpLogEntry[];
}

/** Une zone basse d'une semaine du programme (`week` = date AAAA-MM-JJ du début de la semaine où le rattrapage s'applique). */
export interface CatchUpLogEntry {
  week: string;
  zone: string;
  /** Exercice qui a reçu la série (ou l'exercice entré par l'échange), null si rien n'a été ajouté. */
  movementId: string | null;
  /** Cause quand rien n'a été ajouté. */
  cause?: 'protection' | 'plafond' | 'materiel' | 'manquee' | 'sport';
}

/** Sports de la liste fermée ; `autre` = nom libre (SportPlanEntry.name). */
export type SportKey = 'foot' | 'danse' | 'volley' | 'raquette' | 'basket' | 'hand' | 'autre';
export const SPORT_KEYS: readonly SportKey[] = ['foot', 'danse', 'volley', 'raquette', 'basket', 'hand', 'autre'];
/** Intensité ressentie en 3 niveaux (test de la parole) : choix obligatoire, jamais préremplie. */
export type SportEffort = 'facile' | 'soutenue' | 'tres_dur';
export const SPORT_EFFORTS: readonly SportEffort[] = ['facile', 'soutenue', 'tres_dur'];
export type SportFeeling = 'jambes_lourdes' | 'epaule_fatiguee' | 'courbatures' | 'gene_douleur' | 'malaise_vertige';
export const SPORT_FEELINGS: readonly SportFeeling[] = ['jambes_lourdes', 'epaule_fatiguee', 'courbatures', 'gene_douleur', 'malaise_vertige'];
/** Signes qui accompagnent une gêne et déclenchent le renvoi vers un professionnel (saisie-sport-v1.md §7 (a)). */
export type SportSign = 'gonflement' | 'nuit' | 'perte_force' | 'engourdissement';
export const SPORT_SIGNS: readonly SportSign[] = ['gonflement', 'nuit', 'perte_force', 'engourdissement'];
export const INJURY_ZONES: readonly InjuryZone[] = ['cou', 'epaule', 'coude', 'poignet', 'dos', 'hanche', 'genou', 'cheville', 'cuisse', 'aine'];

export interface SportPlanEntry {
  sport: SportKey;
  /** `autre` seulement : nom libre, 40 caractères au plus, jamais envoyé ni partagé. */
  name?: string;
  /** Séances par semaine (0 à 7) ; absent = 1. */
  perWeek?: number;
  /** Jours habituels, 0 = lundi ... 6 = dimanche. */
  weekdays?: number[];
  /** Jour de match (0 à 6). */
  matchWeekday?: number | null;
  /** Foot et raquette : « avec des sauts » (compte les contacts). */
  jumps?: boolean;
  /** `autre` : « bras au-dessus de la tête » (compte l'épaule). */
  overhead?: boolean;
  /**
   * S2-F (avis kine 13/11/2026) : intensité HABITUELLE déclarée. Seule « tres_dur » (plus restrictif) est acceptée ; « facile » est refusé
   * (il assouplirait un refus de sécurité sur une déclaration non vérifiable). Absent = « soutenue » 60 min.
   */
  habitualEffort?: 'tres_dur';
}

/**
 * Séance de sport notée (saisie-sport-v1.md §1.3, §7). Table locale, privée, jamais une WorkoutSession : ni série, ni progression, ni
 * dernière fois, ni plafond de séries, ni régularité des séances de force. Sert seulement à la charge (src/sport/sport-load.ts).
 */
export interface SportSession extends SyncFields {
  sport: SportKey;
  name?: string | null;
  /** Début (ISO). La fin = début + durée. */
  startedAt: string;
  /** 5 à 240 minutes. */
  durationMin: number;
  effort: SportEffort;
  /** Match ou compétition (intensité « très dur » par défaut à la saisie). */
  match?: boolean;
  jumps?: boolean;
  overhead?: boolean;
  feelings: SportFeeling[];
  painZone?: InjuryZone | null;
  signs?: SportSign[];
  /** 200 caractères au plus. */
  note?: string;
}

/** SM-D4 : état de reprise après une absence (un seul objet, sur le profil). */
export interface RepriseState {
  /** Palier en cours (0 à 4), figé au démarrage de la première séance de reprise. */
  palier: 0 | 1 | 2 | 3 | 4;
  actif: boolean;
  /** Jour de démarrage de la première séance de reprise (AAAA-MM-JJ). */
  depuis: string | null;
  /** Séances valables (SM-13) depuis `depuis`. */
  valables: number;
  /** Plancher imposé (symptôme, « pas bien ») : 0 ou 2, consommé au prochain démarrage. */
  palierMin: 0 | 2;
  /** Message de sécurité R5 + bouton T-22 pas encore pressé. */
  securiteALire: boolean;
  /** Charge de référence C0 par variante. */
  refKg: Record<string, number>;
  /** Charge à laquelle l'étalonnage a fait descendre l'exercice à la dernière séance de reprise. */
  descenteKg: Record<string, number>;
  /** « Je ne me sens pas bien » pas encore consommé par un démarrage (affiche T-19 à la reprise). */
  apresMalaise: boolean;
  /** Message de reprise (T-13/T-14/T-20/T-15) déjà affiché. */
  msgVu: boolean;
  /** Dernier jour où T-19 / T3 a été affiché (seul champ partagé avec le cardio). */
  conseilVuLe: string | null;
}

/** F6 (progression-et-bilan-v1.md §1) : ce que la personne a accepté ou refusé. Une ligne par décision. */
export type ProgressionEvent =
  | { type: 'montee' | 'descente'; movementId: string; from: number; to: number; variantId: string; at: string }
  | { type: 'refus'; kind: 'montee' | 'descente'; movementId: string; from: number; to: number; at: string }
  | { type: 'niveau'; accepted: boolean; at: string }
  /** Montée ou descente acceptée puis annulée parce que le programme a été régénéré entre-temps. */
  | { type: 'annule'; movementId: string; at: string }
  /** Adaptation après séance (knowledge/adaptation-regles.md §6) : acceptée / « plus tard » / appliquée à la séance suivante / annulée (gel, changement). */
  | { type: 'adapt_accepte'; kind: AdaptKind; movementId: string; at: string; sets?: number; variantId?: string; restSec?: number; repsMin?: number; repsMax?: number }
  | { type: 'adapt_plus_tard'; kind: AdaptKind; movementId: string; at: string }
  | { type: 'adapt_applique' | 'adapt_annule'; kind: AdaptKind; movementId: string; at: string; reason?: string };

/** Changement proposé après séance puis accepté en un appui : une série en plus, une version plus dure, 30 s de repos en plus, ou une décharge de 10 %. */
/** Lot cohérence point 4 (06/11/2026) : fourchette de répétitions plus haute, ajout dans le temps libre de la séance (séance trop facile). */
export type AdaptKind = 'serie' | 'variante' | 'repos' | 'decharge' | 'repetitions' | 'exercice';

export interface EquipmentProfile extends SyncFields {
  preset: EquipmentPreset;
  /** Tags de knowledge/equipment-taxonomy.md (hors implicites). */
  tags: string[];
  /** Implicites décochés par la personne (ex. pas de chaise stable). */
  disabledImplicit: string[];
  dumbbellWeightsKg: number[];
  kettlebellWeightsKg: number[];
  /** Ajoutés par D7 : peuvent manquer dans une ancienne sauvegarde (lire avec normalizeEquipment). */
  dumbbellKind?: 'fixes' | 'reglables' | null;
  /** Poids des disques disponibles (barre). */
  platesKg?: number[];
  /** Matériel de la salle décoché (machine absente de ma salle, pas de rack…) ; absent ou vide = salle complète. Utilisé les jours de salle (lieu par jour). */
  gymOff?: string[];
  /** Matériel non listé, texte libre : jamais utilisé comme tag de fiche. */
  other?: string;
}

export interface Goal extends SyncFields {
  goalKey: string;
  /** 1 = objectif prioritaire */
  rank: number;
}

export interface Injury extends SyncFields {
  zone: InjuryZone;
  side: Side;
  level: InjuryLevel;
  note: string;
  active: boolean;
  /** Zone cou : douleur depuis un choc, une chute, un accident ou un coup du lapin (règle C3) -> niveau 3. */
  afterShock?: boolean;
}

export type ExerciseUnit = 'reps' | 'sec' | 'reps_par_cote';
/** `cardio` (B4) : bloc ou séance de cardio, une « série » à durée (unit `sec`), effort modéré. */
export type ExerciseRole = 'pilier' | 'autre' | 'tronc' | 'fonctionnel' | 'cardio';
export interface WarmupSet {
  reps: number;
  /** Pourcentage de la charge de travail, ou null si on utilise un échelon. */
  percent: number | null;
  echelon: number | null;
}

export interface PlannedExercise {
  movementId: string;
  variantId: string;
  sets: number;
  repsMin: number;
  repsMax: number;
  restSec: number;
  /** Même valeur = enchaînés en superset ; null = seul. */
  supersetGroup: string | null;
  // Ajoutés par F3 (generateur-v1.md §5.3) :
  /** Réserve cible (répétitions en réserve). */
  rirTarget: number;
  unit: ExerciseUnit;
  holdSec: number | null;
  warmupSets: WarmupSet[];
  role: ExerciseRole;
  /** Emplacement de la séance (generateur-v1.md §2.2), ex. `jambes_genou`. */
  slot: string;
  startLoadKg: number | null;
  /** Charge bloquée (charge:legere, niveau 2, grossesse) : jamais de hausse automatique. */
  capped: boolean;
  /** Message de sécurité affiché avec l'exercice (cou : arrêt immédiat), absent sinon. */
  cappedLabel?: string | null;
  /** Case de sécurité appliquée (charge:legere, amplitude:<v>, appui:<v>), pour l'affichage. */
  adaptation: string | null;
  substitut: boolean;
  /**
   * Reprise douce (seance-manquee-v1.md SM-12), seulement sur la copie du plan d'une séance : étalonnage de nouveau, « garder /
   * descendre » seulement (sauf palier 4 séance 1), plafond C0. Absent hors reprise.
   */
  reprise?: { calibration: boolean; noRaise: boolean; maxKg: number | null } | null;
  /**
   * D26 (core-et-supersets.md SUP-2 point 7), seulement sur la copie du plan d'une séance : superset décidé à la génération mais
   * NON appliqué cette fois-ci, parce qu'un des deux exercices est en étalonnage ou en retour après gêne. Absent sinon.
   * SUP-12 (core-et-supersets.md §4.6) : 'debutant' = débutant dont un exercice n'a pas encore 2 séances faites seul.
   */
  pairDeferred?: 'etalonnage' | 'gene' | 'veille' | 'debutant' | null;
  /**
   * Exercice d'un seul côté (un bras, une jambe, alterné, planche latérale…) qui reste en répétitions ou en durée : une série = les deux côtés,
   * gauche puis droite, avec le même nombre de répétitions (ou la même durée) de chaque côté. Déduit de la variante par `isUnilateral`.
   * Absent = les deux côtés ensemble. `unit: 'reps_par_cote'` (dose fixe, rotation) a le même sens.
   */
  perSide?: boolean;
  /** Changement accepté après la séance précédente et appliqué à ce plan (série en plus, version plus dure, repos allongé, décharge). */
  adaptApplied?: AdaptKind;
  /** Cardio (cardio-regles.md §3.4 (g), STR-REP-7) : effort « facile » au lieu de « modéré ». Absent = modéré. */
  intensity?: 'moderee' | 'facile';
  /** STR-SEA-4 : dernières minutes du cardio en allure lente (comprises dans la durée). Absent = 0. */
  slowEndMin?: number;
  /** Rampe du débutant (cardio-regles.md §3.4 (f)) : exercice présent seulement à partir de cette semaine du programme. */
  fromWeek?: number;
  /**
   * « Remplacer cet exercice » (src/session/replace.ts), seulement sur la copie du plan d'une séance : exercice d'origine remplacé pendant la
   * séance (sans son propre champ `replacedFrom`). Historique, calendrier et bilan lisent les séries de la fiche réellement faite. Absent sinon.
   */
  replacedFrom?: PlannedExercise;
  /**
   * D30 (cardio-regles.md §5.2) : série de sauts d'une séance dédiée : version douce nommée, version prévue douce ou non, T8 à
   * afficher avant. Absent hors sauts.
   */
  jump?: { soft: boolean; softVariantId: string | null; softNom: string | null; contacts: number };
  /** D30 (§5.4) : séance de marche faisable dehors (rappels T9 et alternative intérieure). Absent = intérieur. */
  outdoor?: boolean;
  /**
   * D34 (PV3-VAR-4) : version des semaines paires du bloc (jeu 2 des accessoires tournants, ou paire de superset décidée sur le jeu 2).
   * Seulement dans Program.days ; la copie jouée (plan d'une séance) n'en a jamais. Absent = même exercice toutes les semaines.
   */
  alt?: PlannedExercise;
  /** D34 : exercice d'un emplacement à rotation (la fiche change d'une semaine à l'autre) : comparaison par fiche (E-04). */
  rotation?: boolean;
}

/** Échauffement d'une séance (F5) : exercices de la fiche, pas de série à saisir. */
export interface PlannedWarmupItem {
  ficheId: string;
  variantId: string;
  nom: string;
  sec: number;
}
export interface PlannedWarmup {
  generalSec: number;
  general: PlannedWarmupItem | null;
  mobility: PlannedWarmupItem[];
  cooldown: PlannedWarmupItem | null;
}

export interface ProgramDay {
  dayIndex: number;
  label: string;
  exercises: PlannedExercise[];
  // Ajoutés par F5 : peuvent manquer dans une ancienne sauvegarde.
  /** 0 = lundi ... 6 = dimanche. */
  weekday?: number;
  /** Lieu de la séance (salle, maison ou dehors) quand le profil choisit un lieu par jour ; absent sinon. */
  place?: 'salle' | 'maison' | 'dehors';
  /** Durée affichée, arrondie aux 5 min supérieures. */
  estimatedMin?: number;
  warmup?: PlannedWarmup;
  /** D25 : type de séance (CE, HAUT, BAS, PUSH, PULL, LEGS). Absent = corps entier (ancienne sauvegarde). */
  sessionType?: string;
}

/** D25 (STR-REP-12) : jour léger proposé, jamais exigé : échauffement court et mobilité, sans charge ni séries comptées. */
export interface LightDay {
  weekday: number;
  estimatedMin: number;
  warmup: PlannedWarmup;
  /** D30 (STR-REP-12) : cardio doux facultatif (marche à plat, facile), absent si une zone ou la grossesse l'exclut. */
  cardio?: { ficheId: string; variantId: string; nom: string; minutes: number } | null;
}

export interface Program extends SyncFields {
  templateKey: string | null;
  name: string;
  split: 'corps_entier' | 'haut_bas' | 'haut_bas_ppl' | 'push_pull_legs' | 'perso';
  startDate: string;
  weeks: number;
  active: boolean;
  days: ProgramDay[];
  // Ajoutés par F5 : peuvent manquer dans une ancienne sauvegarde.
  /** Empreinte stable des entrées du générateur (profil, matériel, blessures, objectifs) : si elle change, on régénère. */
  inputsHash?: string;
  generatorVersion?: string;
  /** Explication de 2 lignes (V-EXPL) et messages du générateur (V-MSG-*), pour l'écran d'aperçu. */
  explanation?: string[];
  messages?: { id: string; text: string; session?: string; data?: Record<string, unknown> }[];
  durationMin?: number;
  /** Famille de l'objectif (muscle, force, sante), pour l'affichage. */
  family?: string;
  /** Empreinte du matériel seul, et vrai si ce programme remplace un programme généré avec un autre matériel (message à l'accueil). */
  equipmentHash?: string;
  equipmentChanged?: boolean;
  /**
   * SM-D3 : réponse à la carte « séance manquée », par jour manqué (AAAA-MM-JJ). Une régénération du programme l'efface (nouvelle ligne).
   * Peut manquer dans une ancienne sauvegarde.
   */
  missedAnswers?: Record<string, MissedAnswer>;
  /** D25 : jours légers (facultatifs) de la semaine type. Peut manquer. */
  lightDays?: LightDay[];
  /** D31 : état de l'option « Ajouter une séance de cardio ? » ou de la séance de sport incluse (aperçu, profil). Peut manquer. */
  cardioOption?: { kind: 'option' | 'sport'; offered: boolean; accepted: boolean; disabledReason: string | null } | null;
}

export interface MissedAnswer {
  reponse: 'decaler' | 'quand_je_peux' | 'sauter';
  at: string;
}

/** Position dans la séance (F5) : exercice du jour, série de travail, face du superset (0 = A, 1 = B), pas global. */
export interface SessionCursor {
  exercise: number;
  set: number;
  face: number;
  step: number;
}
/** `renonce` = « Sauter cette séance » ; `pas_bien` = « Je ne me sens pas bien » (seance-manquee-v1.md SM-D1) : status `sautee`, sans début ni fin. */
export type SessionEndReason = 'terminee' | 'abandon' | 'symptome' | 'renonce' | 'pas_bien';

export interface WorkoutSession extends SyncFields {
  programId: string | null;
  programDayIndex: number | null;
  plannedDate: string;
  status: SessionStatus;
  startedAt: string | null;
  endedAt: string | null;
  note: string;
  // Ajoutés par F5 (reprise après fermeture) : peuvent manquer dans une ancienne sauvegarde.
  cursor?: SessionCursor | null;
  /** Fin du repos en cours, en millisecondes (heure réelle) ; null = pas de repos. */
  restEndsAt?: number | null;
  restTotalMs?: number | null;
  restKind?: 'repos' | 'transition' | null;
  phase?: 'echauffement' | 'exercices' | 'fin' | null;
  skippedExercises?: number[];
  /** Exercices arrêtés par « ça fait mal » dans cette séance. */
  painExercises?: number[];
  /** Charge en cours par exercice (index -> kg), pour préremplir la série suivante. */
  loadsKg?: Record<string, number | null>;
  /** Copie du jour de programme suivi : la reprise ne dépend pas d'une régénération du programme. */
  plan?: ProgramDay | null;
  lastActionAt?: string | null;
  endReason?: SessionEndReason | null;
  /** Ajoutés par F6 : échelon changé pendant la séance (index d'exercice -> échelon, variante, échelon de départ) et exercices déjà décidés. */
  echelonSwitches?: Record<string, { echelon: number; variantId: string; from: number }>;
  calibDecided?: number[];
  /** Baisses de charge d’étalonnage de la séance (index d’exercice, une entrée par baisse ; 2 au plus par exercice). */
  calibDrops?: number[];
  calibClean?: number[];
  calibRaises?: number[];
  /** Bilan calculé à la fin (recalculable à partir des séries) ; absent si séance abandonnée ou arrêtée par un symptôme. */
  summary?: Record<string, unknown> | null;
  // Ajoutés par « séance manquée » (SM-D1, SM-D2) : peuvent manquer dans une ancienne sauvegarde.
  /** Instant de la décision (reportée, sautée, pas bien) : clé de tri de la rotation (SM-18). */
  decidedAt?: string | null;
  /** Jour planifié d'origine D d'une séance décalée (lignes O et N, et la ligne `faite` qui en découle). */
  originDate?: string | null;
  /** Nouveau jour D' (ligne O seulement). */
  postponedTo?: string | null;
  /** Vrai sur la ligne N (et la séance faite qui en découle) : déjà décalée une fois (SM-6). */
  dejaDecalee?: boolean;
  /**
   * D28 « Créer une séance » : séance ponctuelle hors programme (programId null). heavyLegs, impact et contacts nourrissent l'espacement
   * 24 / 48 / 72 h et les contacts de sauts des séances créées suivantes ; request permet de recomposer la séance (jour ajouté au calendrier).
   */
  created?: CreatedMeta | null;
  /** D19 : séance importée d'un CSV Hevy ou Strong. Affichage seulement : jamais lue par la progression, la dernière fois, le rattrapage des zones, l'espacement ni les séries par semaine. */
  imported?: boolean;
}

export interface CreatedMeta {
  heavyLegs: boolean;
  impact: boolean;
  contacts: number;
  request: { zone: string; sport: string | null; chairStable: boolean; durationMin: number; intensity: string };
}

export interface SetLog extends SyncFields {
  sessionId: string;
  movementId: string;
  variantId: string;
  exerciseIndex: number;
  setIndex: number;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  reps: number | null;
  loadKg: number | null;
  /** Répétitions en réserve (« combien t'en restait-il ? »). */
  rir: number | null;
  /** Douleur signalée : pas de progression sur cet exercice (CLAUDE.md règle 11). */
  pain: boolean;
  comment: string;
  completedAt: string | null;
  // Ajoutés par F1 (generateur-v1.md §5.3) : peuvent manquer dans une ancienne sauvegarde.
  /** Réserve cible de la série. */
  targetRir?: number | null;
  isCalibration?: boolean;
  isWarmup?: boolean;
  /** Échelon de la variante faite (progression au poids du corps). */
  echelon?: number | null;
  /** Élastiques : résistance utilisée. */
  bandResistance?: string | null;
  /** Schémas à durée : secondes tenues. */
  holdSec?: number | null;
  side?: 'gauche' | 'droite' | null;
  capped?: boolean;
  /** Zone de la douleur signalée (« ça fait mal »), ou 'inconnu' (« je ne sais pas »). */
  painZone?: InjuryZone | 'inconnu' | null;
  /** Ajouté par F6 : repos réellement pris après cette série de travail (secondes), absent si sauté, interrompu ou hors travail. */
  restTakenSec?: number | null;
  /** Ressenti 0 à 4 (« combien t'en restait-il ? ») d'un exercice à durée ou « par côté » à dose fixe : jamais lu par la progression. */
  felt?: number | null;
}

export interface BodyWeight extends SyncFields {
  date: string;
  kg: number;
}

export interface MealItem {
  /** Code aliment Ciqual. */
  foodCode: string;
  grams: number;
}

export interface Meal extends SyncFields {
  date: string;
  time: string | null;
  label: string;
  items: MealItem[];
}

export interface Supplement extends SyncFields {
  /** Enregistré par la personne, jamais prescrit par l'app. */
  name: string;
  doseAmount: number | null;
  doseUnit: string;
  frequency: string;
  startDate: string | null;
  endDate: string | null;
}

export type SexForFormula = 'homme' | 'femme' | 'non_precise';
export type NutritionAnswer = 'non' | 'oui' | 'refus' | null;

/** Profil nutrition (docs/nutrition-spec.md §4) : donnée de santé, locale, jamais partagée, jamais envoyée à l'IA. */
export interface NutritionProfile extends SyncFields {
  birthYear: number | null;
  sexForFormula: SexForFormula | null;
  activityLevel: 'peu' | 'actif' | 'tres_actif' | null;
  /** Réponses du dépistage N2 (grossesse, allaitement, post-partum, maladie, rapportAlimentation, medicament). */
  screening: Record<string, NutritionAnswer>;
  screeningResult: 'libre' | 'prudent' | 'reperes' | null;
  screenedAt: string | null;
  allergens: string[];
  allergenFree: string[];
  severeAllergy: boolean;
  diet: string[];
  glutenStrict: boolean;
  mealsPerDay: number;
  mealTimes: string[];
  maxCookMin: number | null;
  appliances: string[];
  budget: 'eco' | 'normal';
  batchCooking: boolean;
  optimizeShopping: boolean;
  dislikedFoods: string[];
  likedFoods: string[];
  /** 0 = lundi */
  weighDay: number;
  showTrendOnHome: boolean;
  /** Repas optionnels (petit-déjeuner, goûter, en-cas par jour) et lots : champ facultatif (ancienne sauvegarde = valeurs par défaut). */
  mealConfig?: Record<string, unknown>;
}

export interface NutritionGoal extends SyncFields {
  kind: 'perte' | 'maintien' | 'prise';
  startDate: string;
  startKg: number;
  targetKg: number | null;
  targetDate: string | null;
  pace: 'doux' | 'standard' | 'ferme';
  endedAt: string | null;
}

export interface WeeklyCheckin extends SyncFields {
  /** Lundi de la semaine, 'YYYY-MM-DD'. */
  weekStart: string;
  bodyWeightId: string | null;
  adherence: 'oui' | 'peu_pres' | 'non' | null;
  trendKgAfter: number | null;
  kcalAdjust: number;
  note: string;
}

export interface MealPlan extends SyncFields {
  weekStart: string;
  generatorVersion: string;
  dayTargets: unknown[];
  slots: unknown[];
  inputsHash: string;
  /** Plan complet de la semaine (créneaux, lots, contrôles, ingrédients) : facultatif. */
  result?: Record<string, unknown>;
  /** Graine du tirage : « régénérer » en choisit une autre. */
  seed?: number;
  /** brouillon (modifiable, régénérable) ou valide (figée, ajoutée au calendrier et à l'historique). Absent = brouillon. */
  status?: 'brouillon' | 'valide';
  confirmedAt?: string | null;
  /** Repas verrouillés : clés `jour-type-rang` (survivent à une régénération). */
  locks?: string[];
  /** Dernier état avant le dernier changement (un seul niveau d'annulation). */
  previous?: Record<string, unknown> | null;
}

/** Un repas du plan : fait, pas fait ou fait autrement (écart), avec une note courte. Privé, jamais partagé. */
export interface MealLog extends SyncFields {
  /** Jour civil local 'YYYY-MM-DD'. */
  date: string;
  /** Clé du repas : `jour-type-rang` (ex. 0-dejeuner-0). */
  slotKey: string;
  state: 'fait' | 'pas_fait' | 'ecart';
  /** Ce qu'on a vraiment mangé (écart), texte libre court. */
  note: string;
  /** Estimation facultative des kcal réellement mangées (écart). */
  kcal: number | null;
}

export interface ShoppingState extends SyncFields {
  weekStart: string;
  checked: string[];
  pantry: string[];
  custom: { name: string; qty: string }[];
}

export interface RecipePref extends SyncFields {
  recipeId: string;
  state: 'favori' | 'bloque';
}

export interface Share extends SyncFields {
  dataType: ShareDataType;
  /** null = réglage par défaut pour tous les amis ; sinon un ami précis (phase 6). */
  friendId: string | null;
  enabled: boolean;
}

export type ReportChoice = 'consigne' | 'image' | 'douleur' | 'materiel' | 'autre';

/** Signalement d'un problème sur une fiche (D9). Privé ; visible de l'admin seulement une fois synchronisé (phase 6). */
export interface Report extends SyncFields {
  /** Id de la fiche (mouvement). */
  ficheId: string;
  /** Variante affichée au moment du signalement, ou null. */
  variantId: string | null;
  choice: ReportChoice;
  text: string;
}

/** Tables synchronisables : nom de table -> type. */
export interface SyncedTables {
  profile: Profile;
  equipment: EquipmentProfile;
  goals: Goal;
  injuries: Injury;
  programs: Program;
  sessions: WorkoutSession;
  sets: SetLog;
  bodyWeights: BodyWeight;
  meals: Meal;
  supplements: Supplement;
  shares: Share;
  signalements: Report;
  sportSessions: SportSession;
  nutritionProfiles: NutritionProfile;
  nutritionGoals: NutritionGoal;
  weeklyCheckins: WeeklyCheckin;
  mealPlans: MealPlan;
  shoppingStates: ShoppingState;
  recipePrefs: RecipePref;
  mealLogs: MealLog;
}

export type TableName = keyof SyncedTables;
export type Row<T extends TableName> = SyncedTables[T];
/** Ce que l'appelant fournit : tout sauf les champs de base. */
export type NewRow<T extends TableName> = Omit<Row<T>, keyof SyncFields>;

export const TABLES: TableName[] = [
  'profile',
  'equipment',
  'goals',
  'injuries',
  'programs',
  'sessions',
  'sets',
  'bodyWeights',
  'meals',
  'supplements',
  'shares',
  'signalements',
  'sportSessions',
  'nutritionProfiles',
  'nutritionGoals',
  'weeklyCheckins',
  'mealPlans',
  'shoppingStates',
  'recipePrefs',
  'mealLogs',
];

/** Tables de la phase 7 : privées par défaut, jamais partagées (aucun ShareDataType ne les expose en v1). */
export const NUTRITION_TABLES: TableName[] = [
  'nutritionProfiles',
  'nutritionGoals',
  'weeklyCheckins',
  'mealPlans',
  'shoppingStates',
  'recipePrefs',
  'mealLogs',
];

/**
 * Réglages propres à l'appareil, jamais synchronisés ni exportés :
 * id de l'appareil, id local de l'utilisateur, clé API IA (CLAUDE.md règle 9c).
 */
export interface DeviceSettings {
  key: 'device';
  deviceId: string;
  localUserId: string;
  aiApiKey: string | null;
  lastSyncAt: string | null;
}

/** Partages : tout est privé par défaut (CLAUDE.md règle 7). */
export const DEFAULT_SHARES: Record<ShareDataType, boolean> = {
  seances: false,
  records: false,
  regularite: false,
  programme: false,
  poids_corporel: false,
  blessures: false,
  nutrition: false,
};

/** Types qui ne peuvent jamais être partagés sans un choix explicite de la personne. */
export const SENSITIVE_SHARE_TYPES: ShareDataType[] = ['poids_corporel', 'blessures', 'nutrition'];
