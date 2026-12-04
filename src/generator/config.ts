// Réglages du générateur v1 (knowledge/generateur-v1.md §10.1, CLAUDE.md règle 10).
//
// TOUTES les valeurs chiffrées NON SOURCÉ ou PROVISOIRE utilisées par le générateur sont ici, avec la règle
// V-… et leur statut en commentaire. La logique (src/generator/*.ts) ne contient aucune valeur sportive en dur :
// changer un réglage ici ne demande pas de toucher au code.
// Statuts : OK = sourcé (SRC1-SRC15 de generateur-v1.md §0) ; PROVISOIRE ; NON SOURCÉ = choix de conception.
// Les cinq « choix par défaut prudents, en attente de l'utilisateur » (§10.1) sont marqués DÉFAUT-1 à DÉFAUT-5.

import type { Level } from '../data/model';

export type Family = 'muscle' | 'force' | 'sante';

// ---------------------------------------------------------------------------------------------
// Périmètre et valeurs par défaut (V-PER §1.2, V-DEF §9)
// ---------------------------------------------------------------------------------------------
/** V-PER, D25 (knowledge/structure-programmes.md §2.3, E-1) : 1 à 6 jours par semaine. */
export const SUPPORTED_DAYS: readonly number[] = [1, 2, 3, 4, 5, 6];
/** V-DEF : niveau absent -> débutant. NON SOURCÉ (prudence). */
export const DEFAULT_LEVEL: Level = 'debutant';
/** V-DEF : objectif absent -> famille sante. NON SOURCÉ. */
export const DEFAULT_FAMILY: Family = 'sante';
/** V-DEF : durée absente -> 45 min. NON SOURCÉ. */
export const DEFAULT_DURATION_MIN = 45;
/** V-PER / V-DEF : durée < 20 min ramenée à 20. NON SOURCÉ. */
export const MIN_DURATION_MIN = 20;
/** V-DEF : « sans limite » = N de départ 7, durée cible 60 min affichée, plafond 75 min. NON SOURCÉ. */
export const UNLIMITED = { startN: 7, targetMin: 60, capMin: 75 } as const;
/** Durées proposées (profile-setup.ts) : sert à proposer « allonger la séance à X min » (V-MSG-FREQ). */
export const DURATION_STEPS_MIN: readonly number[] = [20, 30, 45, 60, 75];

// ---------------------------------------------------------------------------------------------
// Objectifs (V-OBJ §1.3) — correspondance NON SOURCÉ
// ---------------------------------------------------------------------------------------------
/** Objectif de rang 1 -> famille v1. `perte_gras` -> muscle : DÉFAUT-4 (en attente de l'utilisateur). */
export const GOAL_FAMILY: Record<string, Family> = {
  muscle: 'muscle',
  force: 'force',
  perte_gras: 'muscle', // DÉFAUT-4, NON SOURCÉ
  sante: 'sante',
  forme: 'sante',
  cardio: 'sante',
  endurance: 'sante',
  sport: 'sante',
  mobilite: 'sante',
  fonctionnel: 'sante',
};
/**
 * Objectifs qui ont leur propre famille (pas de préfixe « en attendant la version dédiée », V-EXPL).
 * B4 : `cardio` n'est plus « ramené » (séances et blocs de cardio : knowledge/cardio-regles.md) ; `endurance`, `sport`,
 * `perte_gras`, `mobilite`, `fonctionnel` restent ramenés comme avant.
 */
export const NATIVE_GOALS: readonly string[] = ['muscle', 'force', 'sante', 'forme', 'cardio'];
/** Objectifs qui activent l'emplacement 9 `fonctionnel` (§2.2). NON SOURCÉ. */
export const GOALS_WITH_FONCTIONNEL: readonly string[] = ['mobilite', 'fonctionnel'];

// ---------------------------------------------------------------------------------------------
// Répartition, bloc, jours (V-ROT §2.3, V-JOURS §2.4)
// ---------------------------------------------------------------------------------------------
/** V-ROT : bloc de 4 semaines avec les mêmes fiches. DÉFAUT-3, NON SOURCÉ. */
export const BLOCK_WEEKS = 4;
/** V-JOURS : écart minimal entre deux séances corps entier (jours). ~48 h : PROVISOIRE (ACSM via synthèses). */
export const MIN_GAP_DAYS = 2;

// ---------------------------------------------------------------------------------------------
// Grands groupes et emplacements (V-GG §2.1, V-EMP §2.2) — découpage NON SOURCÉ
// ---------------------------------------------------------------------------------------------
export type GG = 'GG1' | 'GG2' | 'GG3' | 'GG4' | 'GG5';
export const GG_LIST: readonly GG[] = ['GG1', 'GG2', 'GG3', 'GG4', 'GG5'];
export const TRONC_SCHEMAS: readonly string[] = ['gainage', 'anti_rotation', 'rotation'];
/** Seuil V-FREQ : chaque grand groupe au moins 2 fois par semaine (SRC1, SRC13 : OK). */
export const FREQ_MIN_PER_WEEK = 2;
/** N de départ selon la durée choisie (V-DUREE §4.4). NON SOURCÉ. Clé = durée minimale du palier. */
export const START_N_BY_DURATION: readonly [number, number][] = [
  [20, 5],
  [30, 5],
  [45, 6],
  [60, 7],
  [75, 8],
];
/**
 * Ordre de retrait du noyau HORS tronc, action 6 (V-DUREE §4.4). NON SOURCÉ.
 * D26 (core-et-supersets.md CORE-TPS-1, écart E1) : le tronc n'est plus dans cette liste. Au-delà du plancher, il est
 * raccourci puis retiré AVANT charnière et tirage_1 (CORE_TRONC_STEPS) ; au plancher, il n'est jamais retiré.
 */
export const CORE_REMOVAL_ORDER: Record<2 | 3, Record<string, readonly string[]>> = {
  2: { A: ['charniere', 'tirage_1'], B: ['charniere', 'tirage_1'] },
  3: {
    A: ['charniere', 'tirage_1'],
    B: ['charniere', 'tirage_1'],
    C: ['tirage_1', 'charniere'],
  },
};
/** Action 2 : ordre de retrait des emplacements accessoires. NON SOURCÉ. */
export const ACCESSORY_REMOVAL_ORDER: readonly string[] = ['fonctionnel', 'jambes_2', 'tirage_2', 'poussee_2'];

// ---------------------------------------------------------------------------------------------
// Doses (V-DOSE §3.2) — fourchettes OK (SRC1, SRC2, SRC4, SRC5, SRC9), valeurs exactes NON SOURCÉ / PROVISOIRE
// ---------------------------------------------------------------------------------------------
export interface DoseRow {
  setsPilier: number;
  setsAutre: number;
  /** Répétitions, variante chargeable (autres que piliers). */
  repsCharge: [number, number];
  /** Répétitions des piliers chargeables (si différent de repsCharge). */
  repsChargePilier?: [number, number];
  /** Répétitions au poids du corps ou à l'élastique. Borne haute 15 : PROVISOIRE (SRC7, SRC9). */
  repsBodyweight: [number, number];
  /** Réserve cible (RIR). Jamais 0 en v1 (SRC1, OK). */
  rir: number;
  /** Avancé, famille muscle : RIR sur variantes « sûres » (machine, poulie, élastique, poids du corps). SRC6 OK ; restriction NON SOURCÉ. */
  rirSafeVariants?: number;
  restPilierSec: number;
  restAutreSec: number;
}
export const DOSE: Record<Family, Record<Level, DoseRow>> = {
  muscle: {
    // séries débutant à 2 : NON SOURCÉ ; réserve 3 débutant : NON SOURCÉ ; repos 90 s : SRC4/SRC2 OK
    debutant: { setsPilier: 2, setsAutre: 2, repsCharge: [10, 12], repsBodyweight: [10, 15], rir: 3, restPilierSec: 90, restAutreSec: 90 },
    intermediaire: { setsPilier: 3, setsAutre: 3, repsCharge: [8, 12], repsBodyweight: [10, 15], rir: 2, restPilierSec: 120, restAutreSec: 90 },
    avance: { setsPilier: 3, setsAutre: 3, repsCharge: [8, 12], repsBodyweight: [10, 15], rir: 2, rirSafeVariants: 1, restPilierSec: 120, restAutreSec: 90 },
  },
  force: {
    // force débutant 6-10 : NON SOURCÉ ; piliers 4-6 : PROVISOIRE (≈ charges lourdes, SRC1/SRC9), 4 plutôt que 1-3 : NON SOURCÉ
    debutant: { setsPilier: 2, setsAutre: 2, repsCharge: [6, 10], repsBodyweight: [10, 15], rir: 3, restPilierSec: 120, restAutreSec: 90 },
    intermediaire: { setsPilier: 3, setsAutre: 2, repsCharge: [8, 12], repsChargePilier: [4, 6], repsBodyweight: [10, 15], rir: 2, restPilierSec: 180, restAutreSec: 90 },
    avance: { setsPilier: 3, setsAutre: 2, repsCharge: [8, 12], repsChargePilier: [4, 6], repsBodyweight: [10, 15], rir: 2, restPilierSec: 180, restAutreSec: 120 },
  },
  sante: {
    // santé 10-15, 2 séries : dans les fourchettes (OK), choix précis NON SOURCÉ ; repos 60-90 s : NON SOURCÉ
    debutant: { setsPilier: 2, setsAutre: 2, repsCharge: [10, 15], repsBodyweight: [10, 15], rir: 3, restPilierSec: 90, restAutreSec: 60 },
    intermediaire: { setsPilier: 2, setsAutre: 2, repsCharge: [10, 15], repsBodyweight: [10, 15], rir: 3, restPilierSec: 90, restAutreSec: 60 },
    avance: { setsPilier: 3, setsAutre: 2, repsCharge: [8, 12], repsBodyweight: [10, 15], rir: 2, restPilierSec: 90, restAutreSec: 60 },
  },
};
/** Tags qui rendent une variante « chargeable » (V-DOSE §3.2) : une charge que l'app étalonne et fait progresser. */
export const CHARGEABLE_TAGS: readonly string[] = [
  'halteres', 'kettlebell', 'barre', 'barre_ez', 'disques', 'machine', 'poulie', 'sac_a_dos', 'bidons_ou_sacs',
];
/**
 * Charges fixes portées (écart sérieux n° 4 du contrôle relecteur du lot 09, knowledge/exercices/vague1/lot-09-lest-sac-bosu/CONTROLE-relecteur.md) :
 * le gilet lesté (`lest`) n'est PAS chargeable. L'app ne connaît pas son poids et ne peut pas l'alléger : pas de charge
 * de départ, pas d'échauffement à ~50 % (E3 au poids du corps), pas de hausse de charge proposée ; dose et progression
 * « sans charge » (répétitions puis échelon), comme l'écrivent les 7 fiches `*-gilet-lest`. Choix prudent NON SOURCÉ.
 * Il reste une charge pour la sécurité : une restriction « sans charge » retire ces variantes (safety.ts), et la réserve
 * reste celle des charges libres (jamais la réserve 1 des variantes « sûres », dose.ts).
 */
export const FIXED_LOAD_TAGS: readonly string[] = ['lest'];
/** Variantes « sûres » pour la réserve 1 (avancé, muscle) : chargées seulement par ces tags. NON SOURCÉ. */
export const SAFE_LOAD_TAGS: readonly string[] = ['machine', 'poulie'];

// ---------------------------------------------------------------------------------------------
// R-REPS : répétitions, séries, repos et réserve par rôle x objectif x niveau, classes de variante D1-D4
// (knowledge/repetitions-regles.md, coach 05/11/2026, durci et validé par kine « sous réserve du relecteur »).
// Fourchettes générales (6-15 répétitions, 30-100 % du max, réserve jamais 0, <= 3 séries) : OK (SRC1, SRC6) ;
// valeurs exactes par ligne : PROVISOIRE ; classes D1-D4, endurance, perte de gras, repos : NON SOURCÉ.
// Ces tables remplacent DOSE pour les variantes hors FIXED_DOSE / TEMPS ; DOSE_LIMITS, NO_FAILURE_FICHES, P-GROS,
// G4-G7 et les plafonds du tronc s'appliquent APRÈS et ne font que baisser (dose.ts).
// ---------------------------------------------------------------------------------------------
/** Rôle de dose (§2) : `pilier_lourd` = emplacements PILLAR_SLOTS (lecture prudente : tirage_1 et charnière restent accessoires). */
export type DoseRole = 'pilier_lourd' | 'accessoire' | 'isolation';
/** Clé d'objectif de la table : `perte_gras` n'a de lignes que pour accessoire / isolation (pilier = muscle). */
export type RepsGoal = 'muscle' | 'perte_gras' | 'force' | 'sante' | 'sport' | 'endurance';
export interface RepsRow {
  sets: number;
  reps: [number, number];
  /** Repos en secondes : bas de la fourchette du tableau (choix de `dev`, durée de séance). */
  restSec: number;
  rir: number;
}
const row = (sets: number, a: number, b: number, restSec: number, rir: number): RepsRow => ({ sets, reps: [a, b], restSec, rir });
/** §3 du fichier (repos : bas de la fourchette). */
export const REPS_TABLE: Record<DoseRole, Partial<Record<RepsGoal, Record<Level, RepsRow>>>> = {
  pilier_lourd: {
    muscle: { debutant: row(2, 8, 12, 90, 3), intermediaire: row(3, 6, 10, 120, 2), avance: row(3, 5, 10, 150, 2) },
    // [kine] force débutant 8-10 (et non 6-8) : technique pas encore stable.
    force: { debutant: row(2, 8, 10, 120, 3), intermediaire: row(3, 4, 6, 180, 2), avance: row(3, 3, 5, 210, 2) }, // décision utilisateur 05/11 : repos du pilier de force au milieu de 180-240
    sante: { debutant: row(2, 10, 15, 90, 3), intermediaire: row(2, 8, 12, 90, 3), avance: row(3, 8, 12, 90, 2) },
    // Décision utilisateur 05/11 : sport intermédiaire réserve 3 ; 6-10 PROVISOIRE (au lieu de 5-8, à resserrer si le kiné confirme 5-8).
    sport: { debutant: row(2, 8, 10, 90, 3), intermediaire: row(3, 6, 10, 120, 3), avance: row(3, 3, 6, 165, 2) }, // repos au milieu de 150-180 (avis kine 05/11 : pilier a 6 repetitions ou moins)
    endurance: { debutant: row(2, 12, 15, 60, 3), intermediaire: row(2, 12, 15, 45, 3), avance: row(3, 12, 15, 45, 2) }, // intermédiaire : réserve 3 (décision utilisateur 05/11)
  },
  accessoire: {
    muscle: { debutant: row(2, 10, 12, 90, 3), intermediaire: row(3, 8, 12, 90, 2), avance: row(3, 8, 12, 90, 2) },
    perte_gras: { debutant: row(2, 10, 15, 60, 3), intermediaire: row(3, 10, 15, 60, 2), avance: row(3, 10, 15, 60, 2) },
    force: { debutant: row(2, 8, 10, 90, 3), intermediaire: row(2, 6, 10, 90, 2), avance: row(3, 6, 8, 120, 2) },
    sante: { debutant: row(2, 10, 15, 60, 3), intermediaire: row(2, 10, 15, 60, 3), avance: row(2, 10, 15, 60, 2) },
    sport: { debutant: row(2, 8, 12, 60, 3), intermediaire: row(2, 6, 10, 90, 3), avance: row(3, 5, 8, 120, 2) }, // intermédiaire : réserve 3 (décision utilisateur 05/11)
    endurance: { debutant: row(2, 12, 15, 45, 3), intermediaire: row(2, 15, 20, 45, 3), avance: row(3, 15, 20, 45, 2) }, // intermédiaire : réserve 3
  },
  isolation: {
    muscle: { debutant: row(2, 12, 15, 60, 3), intermediaire: row(3, 10, 15, 60, 2), avance: row(3, 10, 15, 60, 2) },
    perte_gras: { debutant: row(2, 12, 15, 45, 3), intermediaire: row(3, 12, 15, 45, 2), avance: row(3, 12, 15, 45, 2) },
    force: { debutant: row(2, 10, 12, 60, 3), intermediaire: row(2, 8, 12, 60, 2), avance: row(2, 8, 12, 90, 2) },
    sante: { debutant: row(2, 12, 15, 60, 3), intermediaire: row(2, 12, 15, 60, 3), avance: row(2, 10, 15, 60, 2) },
    sport: { debutant: row(2, 10, 12, 60, 3), intermediaire: row(2, 8, 12, 60, 3), avance: row(2, 8, 12, 60, 2) }, // intermédiaire : réserve 3
    endurance: { debutant: row(2, 15, 20, 45, 3), intermediaire: row(2, 15, 25, 45, 3), avance: row(3, 15, 25, 45, 2) }, // intermédiaire : réserve 3
  },
};
/** Objectif de rang 1 -> clé de la table (objectif inconnu, forme, cardio, mobilité, fonctionnel : santé, comme GOAL_FAMILY). */
export const REPS_GOAL: Record<string, RepsGoal> = {
  muscle: 'muscle', perte_gras: 'perte_gras', force: 'force', sante: 'sante', forme: 'sante', cardio: 'sante',
  mobilite: 'sante', fonctionnel: 'sante', sport: 'sport', endurance: 'endurance',
};
/**
 * Fiches d'isolation (§2 : une articulation, un muscle) placées hors des emplacements `iso_*`. Attribut de fiche absent : liste
 * de préfixes d'id lue par `dev` d'après les exemples du fichier (curl, extension triceps, élévation latérale, mollets, écarté, tirage au visage).
 */
export const ISOLATION_FICHE_PREFIXES: readonly string[] = [
  'curl-', 'extension-triceps-', 'elevation-laterale', 'oiseau-', 'ecarte-', 'ecartement-', 'tirage-visage-', 'shrug-', 'rotation-externe-',
  'releve-mollets', 'tirage-bras-tendus-', 'tirage-w-',
];
/**
 * Variantes dont l'intensité se règle par une charge ou une tension choisie : table par rôle. Les autres (poids du corps, chaise, suspension,
 * gilet lesté, sac de sable, traction assistée) suivent leur classe D1-D4 (§4). L'élastique d'assistance d'une traction ne compte pas.
 */
export const ADJUSTABLE_TAGS: readonly string[] = [...CHARGEABLE_TAGS, 'elastique', 'mini_bande'];
/** [kine] §3 : charge « réglable finement », seule admise pour une série <= 5 répétitions (pas l'élastique, le sac à dos ni les bidons). */
export const FINE_LOAD_TAGS: readonly string[] = ['barre', 'barre_ez', 'disques', 'halteres', 'kettlebell', 'machine', 'poulie'];
export const ASSISTANCE_TAGS: readonly string[] = ['barre_traction'];
/** §4 : classe d'une variante non réglable. NON SOURCÉ (choix de coach). Repos : bas de la fourchette, borné par celui du rôle. */
export interface DClassRow {
  reps: [number, number];
  /** Débutant (D3 seulement) : [kine] 6-10. */
  repsDebutant?: [number, number];
  maxSets: number;
  maxSetsDebutant: number;
  restMinSec: number;
  restMaxSec: number;
  minRir: number;
  minRirDebutant: number;
}
export const D_CLASS: Record<1 | 2 | 3 | 4, DClassRow> = {
  1: { reps: [12, 20], maxSets: 2, maxSetsDebutant: 2, restMinSec: 60, restMaxSec: 60, minRir: 3, minRirDebutant: 3 },
  2: { reps: [8, 15], maxSets: 3, maxSetsDebutant: 3, restMinSec: 60, restMaxSec: 90, minRir: 2, minRirDebutant: 3 },
  3: { reps: [5, 10], repsDebutant: [6, 10], maxSets: 3, maxSetsDebutant: 2, restMinSec: 90, restMaxSec: 120, minRir: 2, minRirDebutant: 3 },
  4: { reps: [2, 5], maxSets: 2, maxSetsDebutant: 2, restMinSec: 120, restMaxSec: 180, minRir: 3, minRirDebutant: 3 },
};
/**
 * Classe par défaut d'une variante non réglable : niveau de la variante débutant -> D2, intermédiaire ou avancé -> D3. Exceptions
 * ci-dessous (exemples du §4). Lecture de `dev`, NON SOURCÉ : à confirmer par coach (ex. pompe archer laissée en D3).
 */
export const D_CLASS_BY_NIVEAU: Record<Level, 2 | 3> = { debutant: 2, intermediaire: 3, avance: 3 };
/** D1 très facile (§4 : pompe au mur, assis-debout mains sur les cuisses). Ids de variante. */
export const D1_VARIANTS: readonly string[] = ['pompe-mur', 'assis-debout-mains-cuisses-chaise'];
/** D3 parmi les variantes de niveau débutant (§4 : la pompe au sol). Ids de variante. */
export const D3_VARIANTS: readonly string[] = ['pompe-sol'];
/**
 * D4 très difficile (§4 : pistol, nordique, pompe en équilibre), id de fiche -> zones sensibles qui l'excluent dès le niveau 1
 * ([kine] épaule, coude, poignet pour les poussées ; ischios (cuisse), genou pour la nordique et le pistol). Avancé seulement,
 * 2 séries au plus, réserve 3, 2-5 répétitions (par côté si unilatéral), jamais en grossesse / post-partum.
 */
export const D4_FICHES: Record<string, readonly string[]> = {
  'nordique-ischios': ['cuisse', 'genou'],
  'pompe-equilibre-mur': ['epaule', 'coude', 'poignet'],
  'pistol-squat': ['genou', 'hanche', 'cheville'], // aucune fiche « pistol » aujourd'hui : prête pour le jour où elle arrive
  // Décision de l'utilisateur (05/11/2026) : réservées aux avancés, exclues en grossesse / post-partum et avec une gêne déclarée au
  // poignet, au coude ou à l'épaule. Encore dans D4_NEVER tant que le garde-fou du D3 voisin n'est pas codé (voir plus bas).
  'pompe-un-bras': ['poignet', 'coude', 'epaule'],
  'traction-un-bras': ['poignet', 'coude', 'epaule'], // fiche active (06/11/2026), échelons assistés seulement
};
/**
 * Dose propre à une fiche D4, qui remplace la ligne D4 de D_CLASS (décision de l'utilisateur du 05/11/2026, PROVISOIRE, à confirmer par
 * coach + kine dans le passage unique de fin de lot). Répétitions PAR CÔTÉ. Traction à un bras : assistée ou avec élastique seulement
 * (à porter par les variantes de la future fiche).
 */
export const D4_FICHE_DOSE: Record<string, { reps: [number, number]; maxSets: number; minRir: number }> = {
  'pompe-un-bras': { reps: [4, 8], maxSets: 2, minRir: 3 }, // avis kine 05/11 : 2 series au plus (et non 2-3)
  'traction-un-bras': { reps: [1, 5], maxSets: 2, minRir: 3 },
};
/**
 * Fiches ou variantes JAMAIS proposées par le générateur. MESURE PROVISOIRE (05/11/2026, décision de l'utilisateur) : le garde-fou
 * [kine] « D4 seulement après 2 séances consécutives en haut de fourchette du D3 voisin, à la réserve cible, sans douleur »
 * (repetitions-regles.md §4, adaptation-regles.md E2) n'est PAS codé : aucun fichier de knowledge/ ne dit quel est le « D3 voisin »
 * de chaque D4 (une autre fiche, à fixer par coach + kine). En attendant, TOUTES les D4 sont ici. Quand le garde-fou sera codé :
 * retirer les quatre ids ; la pompe et la traction à un bras suivront alors D4_FICHES (avancé seulement) et D4_FICHE_DOSE.
 */
export const D4_NEVER: readonly string[] = [];
/**
 * [kine 05/11/2026] Garde-fou D4 (repetitions-regles.md §4, tableau « D4 -> D3 voisin ») : une D4 n'est ouverte qu'après 2 séances valables
 * CONSÉCUTIVES de la variante voisine, toutes les séries au haut de leur fourchette, réserve >= D3 (2), sans symptôme, sans douleur ni gel
 * sur la zone (le droit se referme alors), avancé, hors reprise douce et grossesse. `variants` absent = la (les) variante(s) du plus haut
 * échelon de la fiche voisine. Dans la fiche D4, l'échelon suivant s'ouvre après 2 séances au haut de l'échelon d'en dessous (pompe à un
 * bras au sol après la chaise). Traction à un bras : aucune fiche, reste dans D4_NEVER. Choix de coach / kiné, NON SOURCÉ.
 */
export const D4_NEIGHBORS: Record<string, { fiche: string; variants?: readonly string[] }> = {
  'nordique-ischios': { fiche: 'curl-ischios-serviette', variants: ['curl-ischios-serviette-une-jambe'] },
  'pompe-equilibre-mur': { fiche: 'pompe-piquee-pieds-sureleves' },
  'pompe-un-bras': { fiche: 'pompe-archer' },
  // Fiche active depuis le 06/11/2026 : voisin D3 = traction-barre (repetitions-regles.md §4), plus haut échelon de la traction à deux mains.
  'traction-un-bras': { fiche: 'traction-barre', variants: ['traction-barre-supination', 'traction-barre-pronation'] },
};
/** Séances valables consécutives au haut de la fourchette pour ouvrir une D4 (ou l'échelon D4 suivant). NON SOURCÉ (kiné). */
export const D4_OPEN_SESSIONS = 2;
/** Décision du chef de projet (contrôle relecteur 05/11/2026) : pilier chargé, 3 séries au plus (repetitions-regles.md §3 : 2-3 séries). */
export const PILLAR_CHARGED_MAX_SETS = 3;
/** [kine] Traction (même avancée) : réserve >= 2, 3 séries au plus, 5-10 répétitions (au-dessus de 10 : on monte d'échelon). */
export const TRACTION_FICHES: readonly string[] = ['traction-barre', 'traction-gilet-lest', 'traction-prise-large', 'traction-prise-neutre', 'traction-prise-neutre-serree', 'traction-supination', 'traction-supination-prise-serree']; // + 5 tractions de la vague 3 (15/11/2026) : mêmes plafonds de dose
export const TRACTION_RULE = { minRir: 2, maxSets: 3, reps: [5, 10] as [number, number] };
/** [kine] Mouvements techniques à barre (squat, soulevé de terre, good-morning, rowing barre, hip thrust barre) : au plus 12 répétitions. */
export const TECHNICAL_CAP_FICHES: readonly string[] = [
  'squat-arriere-barre', 'squat-avant-barre', 'squat-barre-repere-banc', 'souleve-de-terre-barre', 'souleve-de-terre-roumain-barre',
  'souleve-de-terre-sumo-barre', 'good-morning-barre', 'rowing-barre-penche', 'rowing-buste-penche-prise-supination', 'rowing-pendlay-barre', 'hip-thrust-barre',
];
export const TECHNICAL_MAX_REPS = 12;
/** [kine] Fiches « techniques » (soulevé de terre, good-morning) : jamais de série <= 5 répétitions sans fiche qui l'autorise (aucune aujourd'hui). */
export const TECHNICAL_NO_LOW_FICHES: readonly string[] = [
  'souleve-de-terre-barre', 'souleve-de-terre-roumain-barre', 'souleve-de-terre-sumo-barre', 'good-morning-barre', 'souleve-de-terre-sac',
];
/** Répétitions minimales (bas de fourchette) : technique, débutant ([kine] jamais <= 5), unilatéral (§5 : jamais < 6 par côté, débutant chargé >= 8). */
export const REPS_FLOOR = { technical: 6, debutant: 6, unilateral: 6, unilateralChargedDebutant: 8 };
/**
 * [kine] §6 : douleur ou gêne déclarée sur une zone (profil blessures, niveau >= 1, ligne de la fiche) : aucune fourchette <= 6 répétitions.
 * Bas relevé à 8 (bas de la fourchette 8-12 des exercices « autres » de V-DOSE, choix de `dev`) ; même relèvement pour `noHeavyReps` (D32).
 */
export const PAIN_MIN_REPS = 8;
/** Avancé, réserve 1 : seulement sur machine ou poulie (§3), jamais sur une variante au poids du corps, à l'élastique ou en charge libre. */
export const RIR1_ONLY_TAGS: readonly string[] = ['machine', 'poulie'];
/** [kine] P-GROS : gainage et portés à 20 s au plus par série. */
export const PREGNANCY_MAX_HOLD_SEC = 20;
/** [kine] Gainage (§5) : fourchettes de durée par niveau ; la durée de TEMPS, plus courte, l'emporte (ramenée dans la fourchette). */
export const HOLD_RANGE: Record<Level, [number, number]> = { debutant: [15, 30], intermediaire: [30, 45], avance: [30, 60] };

// ---------------------------------------------------------------------------------------------
// Exercices à durée ou par côté (V-TEMPS §3.3) — NON SOURCÉ en entier ; DÉFAUT-2 (gainage 20-30 s, porté 30-40 s, 2 séries)
// ---------------------------------------------------------------------------------------------
export interface TempsRow {
  unit: 'sec' | 'reps' | 'reps_par_cote';
  debutant: { holdSec?: number; reps?: [number, number] };
  autres: { holdSec?: number; reps?: [number, number] };
  sets: number;
  restSec: number;
}
export const TEMPS: Record<string, TempsRow> = {
  gainage: { unit: 'sec', debutant: { holdSec: 20 }, autres: { holdSec: 30 }, sets: 2, restSec: 60 }, // DÉFAUT-2
  anti_rotation: { unit: 'reps_par_cote', debutant: { reps: [6, 8] }, autres: { reps: [8, 10] }, sets: 2, restSec: 60 },
  rotation: { unit: 'reps_par_cote', debutant: { reps: [8, 10] }, autres: { reps: [10, 12] }, sets: 2, restSec: 60 },
  // Core dynamique de schéma `gainage` (crunchs, relevés de jambes, bascule du bassin, marche de la chenille...) : répétitions, jamais un maintien chronométré
  // (bug « Bascule du bassin 30 s », 02/12/2026). NON SOURCÉ (choix prudent, avis coach + kine). Voir GAINAGE_HOLD_IDS pour les vrais maintiens.
  gainage_reps: { unit: 'reps', debutant: { reps: [8, 12] }, autres: { reps: [10, 15] }, sets: 2, restSec: 60 },
  porte: { unit: 'sec', debutant: { holdSec: 30 }, autres: { holdSec: 40 }, sets: 2, restSec: 60 }, // DÉFAUT-2
  hanche_laterale: { unit: 'reps', debutant: { reps: [10, 15] }, autres: { reps: [12, 15] }, sets: 2, restSec: 60 },
  cheville_mollet: { unit: 'reps', debutant: { reps: [10, 15] }, autres: { reps: [12, 15] }, sets: 2, restSec: 60 },
};
/**
 * V-TEMPS : « pas de RIR demandé » pour ces schémas. PlannedExercise.rirTarget est un nombre : on y met cette valeur
 * (jamais 0, T32) et `rirAsked = false` dit au lecteur de séance de ne pas poser la question. NON SOURCÉ.
 */
export const TEMPS_RIR_PLACEHOLDER = 3;
/**
 * Fiches de schéma `gainage` qui sont de vrais isométriques (consigne « tiens / garde la position ») : seules à recevoir un maintien chronométré.
 * Toute autre fiche `gainage` (hors FIXED_DOSE) est dosée en répétitions (TEMPS.gainage_reps). Garde-fou : tests/unit/dose-coherence-fiches.test.ts.
 */
export const GAINAGE_HOLD_IDS: readonly string[] = [
  'planche', 'planche-laterale', 'planche-laterale-jambe-levee', 'planche-ballon', 'planche-bosu', 'planche-inclinee', 'planche-laterale-appui',
  'gainage-creux', 'copenhague-court', 'marche-de-l-ours', 'marche-du-crabe', 'planche-inversee-avec-jambe-levee',
];

// ---------------------------------------------------------------------------------------------
// Doses fixes par fiche (N4 du recontrôle lot-08-ballons-roue, docs/QUESTIONS.md Q23) — NON SOURCÉ en entier
// ---------------------------------------------------------------------------------------------
// Repères de coach validés par kine, écrits dans chaque fiche (section dosage) ; choix prudent tant que l'utilisateur
// n'a pas répondu à Q23. Ils passent AVANT V-TEMPS et V-DOSE : ni les 10-15 répétitions de V-DOSE, ni le maintien
// de 20-30 s de la ligne `gainage` ne s'appliquent à ces fiches. Ce sont des PLAFONDS (la série s'arrête dès que la
// vitesse du lancer baisse ou que le dos se creuse) : pas de réserve demandée, jamais d'échec, jamais de charge à progresser.
// Identification par id de fiche (liste explicite) : le tag `medecine_ball` seul ne suffit pas (porté, squat, bûcheron
// et rotation assise au ballon lesté gardent leur règle habituelle).
export interface FixedDoseRow {
  unit: 'reps' | 'reps_par_cote';
  reps: [number, number];
  sets: number;
  restSec: number;
}
/** Lancers au ballon lesté contre un mur : 2 séries de 6 à 8 lancers, repos 60 à 90 s -> 90 s (haut de la fourchette, prudent). NON SOURCÉ (Q23). */
export const LANCER_DOSE: FixedDoseRow = { unit: 'reps', reps: [6, 8], sets: 2, restSec: 90 };
/** Lancer en rotation : même dose, par côté. NON SOURCÉ (Q23). */
export const LANCER_ROTATION_DOSE: FixedDoseRow = { ...LANCER_DOSE, unit: 'reps_par_cote' };
/** Gainage dynamique (roue, roulé, genoux-poitrine) : 2 séries, repos 60 s, au plus 6 à 8 répétitions lentes. NON SOURCÉ (fiches, C6 / N4). */
export const GAINAGE_DYNAMIQUE_DOSE: FixedDoseRow = { unit: 'reps', reps: [6, 8], sets: 2, restSec: 60 };
/** Planche avec cercles : 2 séries, repos 60 s, 5 à 8 cercles par sens au plus. NON SOURCÉ (fiche, C5 / N4). */
export const PLANCHE_CERCLES_DOSE: FixedDoseRow = { unit: 'reps_par_cote', reps: [5, 8], sets: 2, restSec: 60 };
/** Id de fiche -> dose fixe. */
export const FIXED_DOSE: Record<string, FixedDoseRow> = {
  'lancer-poitrine-mur': LANCER_DOSE,
  'lancer-bas-haut-mur': LANCER_DOSE,
  'squat-lancer-mur': LANCER_DOSE,
  'lancer-rotation-mur': LANCER_ROTATION_DOSE,
  'roue-abdos': GAINAGE_DYNAMIQUE_DOSE,
  'rollout-ballon': GAINAGE_DYNAMIQUE_DOSE,
  'genoux-poitrine-ballon': GAINAGE_DYNAMIQUE_DOSE,
  'planche-cercles-ballon': PLANCHE_CERCLES_DOSE,
  // Step-up explosif (lot 02, validé kine 12/11/2026, NON SOURCÉ) : 6 répétitions par jambe, 2 séries, sans charge. Plafond que la fiche ne peut pas coder : valable dans le programme ET dans Créer une séance.
  'montee-rapide-chaise': { unit: 'reps_par_cote', reps: [6, 6], sets: 2, restSec: 90 },
  // Vague 2 lot 03 (validé kine 13/11/2026, NON SOURCÉ) : core dynamique de schéma `gainage` (aucun schéma dédié, core-et-supersets.md CF4) : sans cette ligne la ligne TEMPS `gainage` le doserait en maintien de 20 à 30 s. Même plafond que le gainage dynamique : 2 séries, 6 à 8 répétitions lentes, sans charge.
  'crunch-au-sol': GAINAGE_DYNAMIQUE_DOSE,
  'releve-bassin-jambes-pliees': GAINAGE_DYNAMIQUE_DOSE,
  'gainage-lateral-dynamique': { ...GAINAGE_DYNAMIQUE_DOSE, unit: 'reps_par_cote' },
  // Presse des mains (isométrique, effort modéré et constant, jamais maximal) : sans cette ligne V-DOSE la doserait en 8 à 15 répétitions à réserve 2-3, à 3 séries. 2 séries de 6 à 8 pressions, sans réserve demandée ni progression. NON SOURCÉ.
  'presse-des-mains': GAINAGE_DYNAMIQUE_DOSE,
  // Superman alterné et nage au sol (lot 03, relecteur 13/11/2026) : 2 séries de 6 à 8 répétitions lentes, sans charge (NON SOURCÉ, comme les autres du lot).
  'superman-alterne': GAINAGE_DYNAMIQUE_DOSE,
  'nage-au-sol': GAINAGE_DYNAMIQUE_DOSE,
  // Roulé suspendu aux sangles : mouvement de roue, même plafond que la roue abdominale (2 séries, 6 à 8 répétitions lentes).
  'roule-de-l-abdomen-suspendu-aux-sangles': GAINAGE_DYNAMIQUE_DOSE,
  // Avis relecteur 02/12/2026 : mouvements dynamiques plus exigeants, plafonnés comme le gainage dynamique (6-8 répétitions lentes).
  'planche-appui-haut-sur-les-mains-puissance': GAINAGE_DYNAMIQUE_DOSE,
  'montee-de-hanche-laterale-aux-barres-paralleles': GAINAGE_DYNAMIQUE_DOSE,
  // Relevé turc : 1 à 3 répétitions par côté (repère de la fiche), 2 séries, sans maintien chronométré.
  'releve-turc-a-la-kettlebell': { unit: 'reps_par_cote', reps: [1, 3], sets: 2, restSec: 90 },
};

// ---------------------------------------------------------------------------------------------
// D32 : limites de dose écrites dans les fiches (repères lisibles par le code). Ne font que BAISSER la dose de V-DOSE / V-VOL.
// Chaque valeur est recopiée d'une fiche au statut `utilisable` ou `complete_kine` (contrôlée par kine et relecteur) ; la
// fiche fait foi. Lecture la plus restrictive en cas de doute (docs/D32-bilan.md).
// ---------------------------------------------------------------------------------------------
export interface DoseLimit {
  /** Réserve minimale (RIR) : jamais moins. */
  minRir?: number;
  /** Nombre de séries au plus (V-VOL ne dépasse jamais). */
  maxSets?: number;
  /** Jamais la dose « pilier lourd » (4-6 répétitions) : répétitions et repos des exercices « autres » de V-DOSE. */
  noHeavyReps?: boolean;
}
/**
 * Fiches « Pas d'échec » (« arrête la série avec au moins 2 répétitions en réserve », ou « pas d'échec » sans nombre : lu comme
 * 2, lecture restrictive) : réserve >= 2, jamais la réserve 1 de l'avancé (rirSafeVariants). Source : texte des fiches (statut OK).
 */
const NO_FAILURE_FICHES: readonly string[] = [
  'planche', 'curl-incline-halteres', 'developpe-incline-halteres', 'curl-barre', 'developpe-couche-barre', 'developpe-couche-prise-serree-barre',
  'developpe-incline-barre', 'developpe-militaire-barre', 'extension-triceps-barre-ez-allonge', 'good-morning-barre', 'hip-thrust-barre',
  'releve-mollets-debout-barre', 'rowing-barre-ez', 'rowing-barre-penche', 'rowing-pendlay-barre', 'shrug-barre', 'souleve-de-terre-barre',
  'souleve-de-terre-roumain-barre', 'souleve-de-terre-sumo-barre', 'squat-arriere-barre', 'squat-avant-barre', 'squat-barre-repere-banc',
  'pompe-pieds-ballon', 'roue-abdos', 'squat-ballon-lest', 'squat-lancer-mur', 'fente-gilet-lest', 'montee-gilet-lest', 'pompe-gilet-lest',
  'pont-fessier-gilet-lest', 'rowing-sac-de-sable', 'souleve-de-terre-sac', 'squat-bosu', 'squat-gilet-lest', 'squat-sac-berceau', 'traction-gilet-lest',
];
/** Clé = id de fiche ou id de variante (la variante l'emporte si les deux existent ; les limites se cumulent, la plus stricte gagne). */
export const DOSE_LIMITS: Record<string, DoseLimit> = {
  ...Object.fromEntries(NO_FAILURE_FICHES.map((id) => [id, { minRir: 2 }])),
  // Fiche good-morning-barre : « exercice avancé, charge légère : 2 à 3 séries, 2 à 3 répétitions en réserve ».
  'good-morning-barre': { minRir: 2, maxSets: 3 },
  // Fiche rowing-pendlay-barre : « exercice avancé, charge légère à modérée : 2 à 3 séries, 2 à 3 répétitions en réserve ».
  'rowing-pendlay-barre': { minRir: 2, maxSets: 3 },
  // 01/11/2026 (relecteur des exemples de programmes, B1) : RIR 1 de l'avancé en 3 x 10-15 sur deux fiches dont le texte dit « volume faible au départ »
  // (nordique des ischios : aucun nombre de séries ni de répétitions sourcé) et « jamais sans pompe piquée maîtrisée » (pompe en équilibre contre un mur).
  // Mesure PROVISOIRE la plus restrictive des champs existants : réserve >= 2, 2 séries au plus. Valeurs et blocage de l'échelon 2 à fixer par coach + kine.
  'nordique-ischios': { minRir: 2, maxSets: 2 },
  'pompe-equilibre-mur': { minRir: 2, maxSets: 2 },
  // Fiche montee-sur-marche, variante haltères : « seulement sur la première ou la deuxième marche, haltères légers » : jamais 4-6.
  'montee-sur-marche-halteres': { noHeavyReps: true },
  // Vague 2 lot 03 : fente marchée « haltères légers » (fiche : jamais au-dessus des épaules) : jamais la dose lourde.
  'fente-marchee-halteres': { noHeavyReps: true },
  // Vague 2 lot 02 (relecteur 12/11/2026) : le plafond de 2 séries du step-up rapide vaut aussi pour la progression en séance (FIXED_DOSE ne la limite pas).
  'montee-rapide-chaise': { maxSets: 2 },
  // Variantes nommées « haltères légers » dans leur fiche : jamais la dose lourde (lecture restrictive).
  'tirage-w-halteres-legers': { noHeavyReps: true },
  'oiseau-halteres-assis': { noHeavyReps: true },
  'oiseau-banc-incline-halteres': { noHeavyReps: true },
  'extension-triceps-couche-deux-halteres': { noHeavyReps: true },
  // Vague 2 lot 04 (kine 13/11/2026, CAL-9 levé sous conditions : intermédiaire minimum, dose légère, jamais jusqu'à l'échec ; NON SOURCÉ) : triceps en isolation
  // = réserve >= 2, jamais la dose lourde, 2 séries au plus. Aucune dose nouvelle : ces limites ne font que BAISSER la dose.
  'extension-triceps-elastique': { minRir: 2, noHeavyReps: true, maxSets: 2 },
  'kickback-triceps-halteres': { minRir: 2, noHeavyReps: true, maxSets: 2 },
  // Curl de poignet : correctif d'avant-bras seulement (CORRECTIF.ids), haltère très léger, jamais jusqu'à l'échec, jamais de progression (CORRECTIF.label, charge jamais augmentée).
  'curl-poignet-halteres': { minRir: 2, noHeavyReps: true, maxSets: 2 },
  // « Charge nettement plus légère qu'au curl normal » (fiche), curl concentration : isolation, jamais la dose lourde.
  'curl-inverse-halteres': { minRir: 2, noHeavyReps: true },
  'curl-concentration-halteres': { noHeavyReps: true },
  // Descente lente : tendon du coude et épaule très sollicités (fiche) : réserve >= 2, jamais la dose lourde, 3 séries au plus.
  'traction-negative-barre': { minRir: 2, noHeavyReps: true, maxSets: 3 },
  // Oiseau et tirage au visage à l'élastique : une articulation, charge légère.
  // Développé Arnold (relecteur 13/11/2026) : « haltères légers », rotation de l'épaule sous charge : réserve >= 2, jamais la dose lourde, 3 séries au plus.
  'developpe-arnold-halteres': { minRir: 2, noHeavyReps: true, maxSets: 3 },
  'oiseau-elastique': { noHeavyReps: true },
  'tirage-visage-elastique-barre': { noHeavyReps: true },
};
/**
 * D32 : surfaces instables (bosu, ballon de gym, sangles de suspension, ballon lesté, roue) : réserve >= 2, jamais la réserve 1 de
 * l'avancé. Choix prudent de `dev` (lecture restrictive de squat-bosu « Pas d'échec »), NON SOURCÉ : à confirmer par `coach` / `kine`.
 */
export const UNSTABLE_TAGS: readonly string[] = ['bosu', 'swiss_ball', 'sangles_suspension', 'medecine_ball', 'roue_abdos'];
export const UNSTABLE_MIN_RIR = 2;

/** Limite cumulée d'une fiche et de sa variante (la plus stricte de chaque champ). */
export function doseLimitOf(ficheId: string, variantId: string, tags: readonly string[] = []): DoseLimit {
  const parts = [DOSE_LIMITS[ficheId], DOSE_LIMITS[variantId]].filter((x): x is DoseLimit => !!x);
  if (tags.some((t) => UNSTABLE_TAGS.includes(t))) parts.push({ minRir: UNSTABLE_MIN_RIR });
  const out: DoseLimit = {};
  for (const p of parts) {
    if (p.minRir !== undefined) out.minRir = Math.max(out.minRir ?? 0, p.minRir);
    if (p.maxSets !== undefined) out.maxSets = Math.min(out.maxSets ?? Infinity, p.maxSets);
    if (p.noHeavyReps) out.noHeavyReps = true;
  }
  return out;
}

/**
 * D32 : nom affiché d'une variante dont le nom contredit celui de sa fiche (ex. « Marche rapide en intervalles (Marche rapide
 * continue) ») : le nom de la variante seul est affiché ; les ids ne changent pas. Le renommage de la fiche reste à faire par `coach`.
 */
export const VARIANT_NAME_ALONE: readonly string[] = ['marche-rapide-continue'];
export function itemNom(ficheNom: string, variant: { id: string; nom: string }): string {
  return VARIANT_NAME_ALONE.includes(variant.id) ? variant.nom : `${ficheNom} (${variant.nom})`;
}

/**
 * Fiches jamais placées par le générateur, ni comme exercice ni en échauffement, même `utilisable` (consultables dans
 * la bibliothèque). Écart sérieux n° 3 du contrôle relecteur du lot 09 (knowledge/exercices/vague1/lot-09-lest-sac-bosu/CONTROLE-relecteur.md) :
 * equilibre-unipodal-bosu est de schéma `mobilite`, sans emplacement ni ligne TEMPS ; si un emplacement l'appelait un jour,
 * V-DOSE la doserait en 10 à 15 répétitions à réserve 2, l'inverse de la fiche (courts maintiens, jamais fatigué).
 * Exclue tant qu'aucun emplacement d'équilibre dosé selon la fiche n'existe. Choix prudent de `dev`.
 */
/**
 * Famille kettlebell (24/11/2026, règle 23) : exercices TECHNIQUES (swing, épaulé, arraché, relevé turc, moulin, bottoms-up, tirage haut,
 * développé poussé, développé debout, rowing renégat), niveau intermédiaire ou avancé, consultables dans la bibliothèque, jamais placés par le
 * générateur (ni débutant, ni maison, ni salle) tant qu'aucun avis coach / kiné ne prévoit leur dosage dans un programme. Pour les rouvrir : retirer l'identifiant.
 */
export const KETTLEBELL_TECHNIQUE_FICHES: readonly string[] = [
  'swing-a-la-kettlebell', 'epaule-a-la-kettlebell', 'arrache-a-la-kettlebell', 'releve-turc-a-la-kettlebell', 'moulin-a-la-kettlebell',
  'epaule-de-kettlebell-renversee', 'tirage-haut-sumo-a-la-kettlebell', 'developpe-pousse-a-la-kettlebell', 'developpe-militaire-debout-a-la-kettlebell',
  'rowing-renegat-a-la-kettlebell',
];
export const GENERATOR_EXCLUDED_FICHES: readonly string[] = ['equilibre-unipodal-bosu', ...KETTLEBELL_TECHNIQUE_FICHES];

/** Emplacements « piliers » (exercices principaux de la séance). */
export const MAIN_EXERCISE_SLOTS: readonly string[] = ['jambes_genou', 'poussee_1', 'tirage_1', 'charniere'];
/**
 * Lancers au ballon lesté contre un mur (lot 08) : jamais un exercice principal (décision de l'utilisateur du 25/10/2026, choix prudent) ;
 * ils restent possibles aux emplacements secondaires. Dosage fixe : FIXED_DOSE (Q23).
 */
/**
 * Vague 2 lot 01 (12/11/2026) : fiches d'isolation (une articulation) ou de maintien statique sans charge : jamais exercice principal, un pilier de force
 * (4-6 répétitions, charge) ne doit pas devenir un écarté, un curl, une extension ou un maintien au mur. Possibles aux emplacements secondaires.
 */
/**
 * Fiches du catalogue (bibliothèque, choix à la main) jamais placées automatiquement : lot 5 (13/11/2026) : tirage de sac sur le sol (sac non pesé, charge variable,
 * dose NON SOURCÉE : placement automatique seulement quand le coach aura sourcé la charge). Annuler : retirer l'id.
 */
export const MANUAL_ONLY_FICHES: readonly string[] = ['tirage-sac-sur-sol', 'elevation-frontale-halteres', 'souleve-de-terre-halteres', 'pompe-profonde', 'pompe-touche-epaule'];
// 26/11/2026 : pompe-profonde et pompe-touche-epaule (jeu hasaneyldrm, poussee_h) hors générateur : grande amplitude d'épaule / instabilité à 3-5 répétitions en objectif force (relecteur) ; à rouvrir avec un minimum de répétitions validé kiné.

export const PILLAR_EXCLUDED_FICHES: readonly string[] = [
  'lancer-poitrine-mur', 'lancer-rotation-mur', 'lancer-bas-haut-mur', 'squat-lancer-mur',
  'ecarte-sol-elastique', 'curl-ischios-elastique', 'extension-genou-elastique', 'extension-hanche-quatre-pattes', 'haussement-epaules-halteres', 'chaise-murale',
  // Vague 2 lot 02 : step-up explosif (plafonds 6 rép. par jambe, 2 séries, non codables dans la fiche) : jamais exercice principal.
  'montee-rapide-chaise',
  // Vague 2 lot 02 (relecteur 12/11/2026) : good morning à l'élastique léger, jamais exercice principal (dose de pilier lourd contraire à la fiche).
  'good-morning-elastique',
  // Vague 2 lot 03 (13/11/2026) : maintien sans charge, isolation, élastique, pas libre ou haltères légers : jamais exercice principal (un pilier de force ne doit pas devenir un superman, une presse des mains ou une montée sans charge).
  'superman-alterne', 'nage-au-sol', 'presse-des-mains', 'extension-hanche-debout-elastique', 'adduction-hanche-elastique-debout',
  'fente-laterale-glissee-serviette', 'montee-laterale-marche', 'fente-marchee-halteres',
  // Vague 2 lot 04 (validé kine 13/11/2026) : isolations (oiseau, tirage au visage, curls, triceps), correctif d'avant-bras, descente lente (traction négative) et
  // développé Arnold (rotation de l'épaule sous charge, haltères légers) : jamais exercice principal (un pilier de force ne doit pas devenir l'un d'eux). Choix prudent de `dev`.
  'oiseau-elastique', 'tirage-visage-elastique-barre', 'curl-concentration-halteres', 'curl-inverse-halteres', 'curl-poignet-halteres',
  'extension-triceps-elastique', 'kickback-triceps-halteres', 'developpe-arnold-halteres', 'traction-negative-barre',
];

// ---------------------------------------------------------------------------------------------
// Plafonds de sécurité (V-PRIO §6.0 : P-CAP, P-GROS, P-ZONE3)
// ---------------------------------------------------------------------------------------------
/** P-GROS (G5 : repères HAS OK, codage PROVISOIRE ; « famille ramenée à sante » NON SOURCÉ). */
export const PREGNANCY = {
  family: 'sante' as Family,
  reps: [10, 15] as [number, number],
  minRir: 3,
  setsDebutant: 1,
  setsOther: 2,
  maxDurationMin: 60,
};
/** DÉFAUT-5 : sous plafond (R2, charge:legere, grossesse), variante sans historique : échelon le plus bas et charge la plus légère. */
export const CAPPED_LOWEST_START = true;
/** P-ZONE3 : nombre d'emplacements du noyau vides (cause zones niveau 3) qui fait refuser le programme. NON SOURCÉ. */
export const P_ZONE3_MAX_EMPTY_CORE = 3;
/** Niveau de priorité donné à la ligne Grossesse quand deux `adapter: variante:` s'opposent (V-GROS). NON SOURCÉ (prudence : la grossesse gagne). */
export const PREGNANCY_CASE_PRIORITY = 4;

// ---------------------------------------------------------------------------------------------
// Volume (V-VOL §3.4, V-PLAF)
// ---------------------------------------------------------------------------------------------
export const VOLUME = {
  /** Muscles suivis en famille muscle (liste NON SOURCÉ ; seuil 10 : SRC1 OK). */
  muscles: ['quadriceps', 'fessiers', 'ischios', 'pectoraux', 'grand_dorsal'] as readonly string[],
  /** Les `deltoides_*` sont comptés ensemble. */
  deltoidPrefix: 'deltoides_',
  targetMuscle: 10,
  /** Méthode fractionnaire (SRC3, préprint : PROVISOIRE) : principal = 1, secondaire = 0,5. */
  secondaryWeight: 0.5,
  /** Plafond hebdomadaire par muscle : seuil SRC1 OK, usage comme plafond NON SOURCÉ. */
  maxPerMuscleWeek: 20,
  /** V-PLAF : séries fractionnaires par muscle et par séance (SRC3 : PROVISOIRE). Débutant, santé, grossesse, zone gênée, reprise. */
  maxPerMuscleSession: 10,
  /**
   * D33 (programmes-v3.md §5, PV3-PLAF-1, avis du kiné K-01, NON SOURCÉ au-dessus de ~11) : intermédiaire et avancé, 12 atteint
   * seulement par un emplacement prévu par STR-REP (G2) ; les ajouts automatiques (V-VOL « +1 série », isolation) s'arrêtent à 11.
   */
  maxPerMuscleSessionSlots: 12,
  maxPerMuscleSessionAuto: 11,
  /** G3 : au plus 2 exercices de charnière par séance (la seconde au poids du corps, lecture restrictive de « charge légère »). NON SOURCÉ. */
  maxHingesPerSession: 2,
  /** V-PLAF : exercices et séries de travail par séance, séries par exercice. NON SOURCÉ. */
  maxExercisesPerSession: 8,
  maxWorkSetsPerSession: 24,
  maxSetsPerExercise: 4,
  /** Minimum de séries du « noyau » (§4.4 action 7, SRC1 : au moins 2 séries). */
  minSets: 2,
};

// ---------------------------------------------------------------------------------------------
// Échauffement (V-ECH §4.3) — contenu, durées et pourcentages NON SOURCÉ ; principe E3 : SRC11, SRC2 OK
// ---------------------------------------------------------------------------------------------
export const WARMUP = {
  generalSec: 120,
  generalReducedSec: 60,
  mobilitySecEach: 45,
  mobilityCount: 2,
  mobilityReducedCount: 1,
  e3RestSec: 45,
  e3LightReps: 8,
  e3LightPercent: 50,
  e3HeavyReps: 3,
  e3HeavyPercent: 75,
  /** 2e série E3 seulement si répétitions cibles <= 6 et aucun plafond. */
  e3HeavyIfRepsMaxAtMost: 6,
  e3BodyweightReps: 6,
  /** E1 : variantes cardio sans saut, dans cet ordre (ids de variantes). */
  cardioVariants: ['marche-rapide-continue', 'montees-genoux-marche', 'jumping-jacks-sans-saut', 'boxe-vide-lente', 'pas-chasses-lents'],
  mobilityLegs: ['mobilite-cheville-au-mur', 'mobilite-hanches-90-90'],
  mobilityUpper: ['glissement-mur-epaules', 'cercles-de-bras', 'extension-thoracique'],
  mobilityHinge: ['chat-vache'],
  /** V-COU : fiche douce cou (niveaux 1-2), la première qui passe les filtres. */
  neckSoft: ['rotation-douce-cou', 'inclinaison-douce-cou', 'retraction-cervicale'],
  cooldown: ['etirement-fessiers-figure-4', 'etirement-pectoraux-mur'],
};

// ---------------------------------------------------------------------------------------------
// Durée (V-DUREE §4.4) — NON SOURCÉ (4 s dans la fourchette 2-6 s de SRC1/SRC2)
// ---------------------------------------------------------------------------------------------
export const TIME = {
  secPerRep: 4,
  unilateralFactor: 2,
  unilateralExtraSec: 10,
  transitionSec: 60,
  supersetTransitionSec: 15,
  /** « Ajout » : si T < D - 10 min et N < 8. */
  addIfUnderMarginSec: 600,
  displayRoundMin: 5,
};
/**
 * « Unilatéral » = l'id ou le nom de la variante contient une de ces expressions (minuscules, sans accent, tirets lus comme des espaces).
 * Détection automatique, faute de champ `unilateral` dans les fiches. « un haltère » n'y est plus : « un haltère à deux mains » est bilatéral
 * (« Un bras à la fois » est attrapé par « un bras »). Le mot « alterné » est cherché entier (pas « alternée » de la marche rapide).
 */
export const UNILATERAL_MARKERS: readonly string[] = ['un bras', 'une jambe', 'unijambiste', 'bulgare', 'fente', 'copenhague', 'planche laterale', 'unipodal'];
export const UNILATERAL_WORDS: readonly string[] = ['alterne'];
/**
 * Variantes dont la consigne de la fiche dit de faire toutes les répétitions (ou la durée) d'un côté, puis de l'autre (abduction,
 * montée sur marche, rotation externe…) mais dont le nom ne contient aucun marqueur ci-dessus. Elles s'exécutent par côté (affichage
 * « de chaque côté », lecteur gauche puis droite, retour 13/11/2026) SANS entrer dans les règles « unilatéral » du générateur
 * (choix de variante, plancher de répétitions, réserve) : la dose et la sélection ne changent pas. Liste vérifiée par test.
 */
export const PER_SIDE_VARIANT_IDS: readonly string[] = [
  'abduction-couchee-cote-base', 'abduction-couchee-cote-dos-mur', 'abduction-couchee-cote-mini-bande', 'abduction-debout-chaise',
  'abduction-debout-mur', 'abduction-debout-mini-bande', 'abduction-poulie-debout', 'abduction-quatre-pattes-sol',
  'abduction-quatre-pattes-mini-bande', 'adduction-couchee-cote-base', 'adduction-couchee-cote-chaise', 'adduction-hanche-elastique-debout-cheville',
  'bucheron-ballon-lest-haut-bas', 'bucheron-ballon-lest-bas-haut', 'cheville-elastique-eversion', 'cheville-elastique-inversion',
  'curl-ischios-elastique-chaise', 'curl-ischios-elastique-mur', 'equilibre-mouvement-mur', 'equilibre-mouvement-libre',
  'equilibre-mouvement-ballon', 'extension-genou-chaise-sans-charge', 'extension-genou-chaise-elastique', 'extension-hanche-sans-materiel',
  'extension-hanche-mini-bande', 'extension-hanche-debout-elastique-cheville', 'gainage-lateral-dynamique-genoux',
  'gainage-lateral-dynamique-jambes-tendues', 'lancer-rotation-mur-pieds-fixes', 'lancer-rotation-mur-pivot', 'montee-gilet-lest-marche',
  'montee-laterale-marche-rampe', 'montee-rapide-chaise-sans-charge', 'montee-sur-banc-poids-du-corps', 'montee-sur-marche-poids-du-corps',
  'montee-sur-marche-halteres', 'montee-sur-box-haute', 'montee-sur-chaise', 'ouverture-livre-couche-cote', 'ouverture-livre-quatre-pattes',
  'pallof-elastique-genoux', 'pallof-elastique-debout', 'pallof-elastique-pieds-serres', 'rotation-bucheron-sans-charge',
  'rotation-bucheron-halteres', 'rotation-bucheron-elastique', 'rotation-externe-elastique-coude-colle', 'rotation-externe-halteres-couche',
  'rotation-externe-poulie-debout', 'rowing-serviette-debout', 'rowing-serviette-assis', 'releve-tibial-mur-un-pied',
  // Vague 2 lot 04 (consigne « termine un côté, puis change ») : exercices à un bras à la fois.
  'coquille-sans-materiel', 'coquille-mini-bande', 'coquille-mini-bande-pause', // lot 6 : coquille de hanche, un côté puis l'autre
  'curl-concentration-banc', 'curl-concentration-chaise', 'kickback-triceps-banc', 'kickback-triceps-chaise', 'curl-poignet-halteres-banc', 'curl-poignet-halteres-cuisse',
  // Lot 7 (15/11/2026) : extension de hanche debout, un côté puis l'autre.
  'extension-hanche-debout-mur', 'extension-hanche-debout-chaise',
  // Fiches du jeu hasaneyldrm (vague 3, 15/11/2026) : un côté puis l'autre.
  'abduction-de-hanche-assis-elastique', 'balayage-diagonal-avec-halteres-halteres',
];

// ---------------------------------------------------------------------------------------------
// Choix de la variante (V-ECHELON §6.3) — NON SOURCÉ
// ---------------------------------------------------------------------------------------------
/** DÉFAUT-1 : intermédiaire = un échelon sous le plus haut de son niveau. */
export const INTERMEDIATE_ECHELON_OFFSET = 1;
/** Départage à échelon égal, familles force/muscle : ordre des tags (equipment-taxonomy.md §3). */
export const TAG_ORDER: readonly string[] = ['barre', 'halteres', 'kettlebell', 'machine', 'poulie', 'elastique'];

// ---------------------------------------------------------------------------------------------
// Achat le plus utile (V-ACHAT §7.2) — NON SOURCÉ
// ---------------------------------------------------------------------------------------------
export const ACHAT_CANDIDATES: readonly string[] = ['sac_a_dos', 'bidons_ou_sacs', 'elastique', 'halteres', 'barre_traction', 'banc', 'kettlebell'];
export const OBJETS_QUOTIDIEN: readonly string[] = ['sac_a_dos', 'bidons_ou_sacs'];

// ---------------------------------------------------------------------------------------------
// Étalonnage (V-ETAL §5.2, load-calibration.md) — NON SOURCÉ ; marge 2 : PROVISOIRE (SRC7)
// ---------------------------------------------------------------------------------------------
export const CALIBRATION = {
  /** Le bouton « 4+ » vaut 4 et plafonne la condition de hausse. */
  rirButtonMax: 4,
  raiseMargin: 2,
  lowerMargin: 2,
};
/** R4 / §6.8 point 2 : séances consécutives avec « ça fait mal » sur la même zone avant de PROPOSER un niveau plus haut. NON SOURCÉ. */
export const PAIN_SESSIONS_FOR_PROPOSAL = 2;

// ---------------------------------------------------------------------------------------------
// D26 : core (tronc) et supersets — knowledge/core-et-supersets.md (validé sous réserve par `relecteur`, 30/10/2026),
// knowledge/famille-core-inventaire.md. TOUT est NON SOURCÉ (choix de conception prudents), sauf SUP-1 (OK, S-SUP).
// ---------------------------------------------------------------------------------------------
export type CoreFamily = 'gainage' | 'anti_rotation' | 'rotation' | 'flexion' | 'extension';
/** CORE-ALT-1 : ordre de rotation des familles CF1 à CF5. NON SOURCÉ. */
export const CORE_FAMILY_ORDER: readonly CoreFamily[] = ['gainage', 'anti_rotation', 'rotation', 'flexion', 'extension'];
/** CORE-FAM-1 : famille déduite du schéma quand la fiche n'a pas l'attribut `famille_core`. */
export const CORE_FAMILY_FROM_SCHEMA: Record<string, CoreFamily> = { gainage: 'gainage', anti_rotation: 'anti_rotation', rotation: 'rotation' };
/** Familles « sûres » (CF1, CF2) : débutant, grossesse/post-partum, dos niveau 2, séance à charge lourde, P3. */
export const CORE_SAFE_FAMILIES: readonly CoreFamily[] = ['gainage', 'anti_rotation'];
/** Inventaire (kiné, 2e passage) : hors famille core (travail de hanche) ; exclue de l'emplacement `tronc` par id. */
// Lot 5 (13/11/2026) : marche de l'ours et pont du crabe (appui sur les mains, exercices fonctionnels) : jamais dans l'emplacement tronc.
export const CORE_NOT_CORE_IDS: readonly string[] = ['copenhague-court', 'marche-de-l-ours', 'marche-du-crabe'];
/** Inventaire : CF5 qui ne compte PAS dans le plancher (schéma charnière, hors GG5) ; jamais en superset. */
export const CORE_OUT_OF_FLOOR_IDS: readonly string[] = ['extension-dorsale-ballon', 'superman-alterne', 'nage-au-sol'];
/** Roue abdominale et roulé au ballon (CF1 dynamique) : débutant, dos dès le niveau 1, grossesse, charge lourde, P3. */
export const CORE_WHEEL_IDS: readonly string[] = ['roue-abdos', 'rollout-ballon', 'roule-de-l-abdomen-suspendu-aux-sangles'];
/** CF1 dynamiques ou instables retirées au dos niveau 2 (CORE-SEC-3, R7 ; planche-ballon / planche-bosu : à confirmer par `kine`). */
export const CORE_CF1_DYNAMIC_IDS: readonly string[] = ['planche-cercles-ballon', 'genoux-poitrine-ballon', 'planche-ballon', 'planche-bosu', 'gainage-lateral-dynamique'];
/**
 * CORE-ORD-4 : CF1 à répétitions (dose fixe dynamique) exclues après une charge lourde. Lecture restrictive de `dev`
 * (la règle ne permet que le maintien <= 30 s en CF1 et les répétitions V-TEMPS en CF2) : docs/D26-bilan.md.
 */
export const CORE_HEAVY_EXCLUDED_IDS: readonly string[] = [...CORE_WHEEL_IDS, 'genoux-poitrine-ballon', 'planche-cercles-ballon', 'gainage-lateral-dynamique'];
/** §11 point 2 (kiné) : rotation russe chargée et lancer rotatif rapide « non proposés par défaut » : jamais placés par le générateur. */
export const CORE_NOT_DEFAULT_IDS: readonly string[] = ['rotation-russe', 'lancer-rotation-mur'];
/** CORE-FREQ-1/2 : plancher hebdomadaire (séances avec core, séries de core). NON SOURCÉ (question Q3 ouverte). */
export const CORE_FLOOR = { sessions: 2, sets: 4 } as const;
/** CORE-DOSE-1 : séries par exercice de core (V-TEMPS). NON SOURCÉ. */
export const CORE_SETS_PER_EXERCISE = 2;
/** CORE-DOSE-3, CORE-ALT-3 : plafonds de core. NON SOURCÉ. */
export const CORE_MAX = { exercisesPerSession: 2, setsPerSession: 6, setsPerWeek: 12, rotationPerSession: 1 } as const;
export type CoreGoal = 'force' | 'muscle' | 'cardio' | 'sante';
/** CORE-FREQ-4, table §2.2 : cible de séances avec core (séries cible = 2 x séances). Lignes 4 à 6 jours : phase 4. NON SOURCÉ. */
export const CORE_TARGET_SESSIONS: Record<number, Record<CoreGoal, number>> = {
  2: { force: 2, muscle: 2, cardio: 2, sante: 2 },
  3: { force: 2, muscle: 3, cardio: 2, sante: 3 },
  4: { force: 2, muscle: 3, cardio: 2, sante: 3 },
  5: { force: 4, muscle: 4, cardio: 4, sante: 4 },
  6: { force: 4, muscle: 4, cardio: 4, sante: 4 },
};
/** CORE-FREQ-5 (3) : en corps entier, séances qui reçoivent le core d'abord (A puis C, puis B). NON SOURCÉ. */
export const CORE_SESSION_PRIORITY: Record<2 | 3, readonly ('A' | 'B' | 'C')[]> = { 2: ['A', 'B'], 3: ['A', 'C', 'B'] };
/** E1 / CORE-TPS-1 : séances qui perdent en premier leur core AU-DELÀ du plancher (rotation A, C, B conservée). NON SOURCÉ. */
export const CORE_REMOVAL_SESSION_ORDER: Record<2 | 3, readonly ('A' | 'B' | 'C')[]> = { 2: ['A', 'B'], 3: ['A', 'C', 'B'] };
/** CORE-ORD-4 (a) et SUP-0 point 2 (liste B1) : matériel « lourd ». */
export const HEAVY_TAGS_B1: readonly string[] = ['barre', 'barre_ez', 'disques', 'rack', 'kettlebell', 'lest', 'sac_de_sable', 'machine', 'poulie'];
/** CORE-ORD-4 (b) : pilier jambes_genou / charnière réellement lourd (haltères et sac à dos exclus ; machine et poulie couvertes par (a)). */
export const HEAVY_TAGS_PILLAR: readonly string[] = ['barre', 'barre_ez', 'disques', 'rack', 'kettlebell', 'lest', 'sac_de_sable'];
/** CORE-ORD-4 (c) : rowings penchés chargés, par id (liste à tenir à jour), plus toute fiche `rowing-*` à matériel B1. */
export const HEAVY_ROW_IDS: readonly string[] = ['rowing-barre-penche', 'rowing-pendlay-barre', 'rowing-barre-ez', 'rowing-sac-de-sable'];
/** CORE-ORD-4 : maintien maximal (s) du core après une charge lourde. NON SOURCÉ. */
export const CORE_HEAVY_MAX_HOLD_SEC = 30;
/** CORE-SEC-3 : table dos par famille et par niveau (la plus restrictive de la table et de la fiche s'applique). NON SOURCÉ (kiné). */
export interface CoreDosRule {
  retire?: boolean;
  sansCharge?: boolean;
  maxRepsPerSide?: number;
  maxHoldSec?: number;
  capped?: boolean;
  excludeIds?: readonly string[];
}
export const CORE_DOS: Record<1 | 2 | 3, Record<CoreFamily, CoreDosRule>> = {
  1: {
    gainage: { excludeIds: CORE_WHEEL_IDS },
    anti_rotation: {},
    rotation: { sansCharge: true, maxRepsPerSide: 8 },
    // CF4 : « courte et lente, jambes pliées, sans lest » ; crunch-bicyclette retirée dès le niveau 1 (inventaire, kiné).
    flexion: { sansCharge: true, excludeIds: ['crunch-bicyclette'] },
    extension: { sansCharge: true },
  },
  2: {
    gainage: { maxHoldSec: 20, capped: true, excludeIds: [...CORE_WHEEL_IDS, ...CORE_CF1_DYNAMIC_IDS, 'planche-laterale-jambe-levee'] },
    anti_rotation: { maxHoldSec: 20, capped: true },
    rotation: { retire: true },
    flexion: { retire: true },
    extension: { retire: true },
  },
  3: {
    gainage: { retire: true },
    anti_rotation: { retire: true },
    rotation: { retire: true },
    flexion: { retire: true },
    extension: { retire: true },
  },
};
/** SUP-0 point 1 : emplacements accessoires seuls appariables. */
// SUP-11 (30/11/2026, avis coach + kine ; statuts par point dans core-et-supersets.md §4.5, NON SOURCÉ sauf mention) : emplacements de volume 3 / 4 et isolation ajoutés.
export const SUPERSET_SLOTS: readonly string[] = [
  'poussee_2', 'poussee_3', 'poussee_4', 'tirage_2', 'tirage_3', 'tirage_4', 'jambes_2', 'tronc',
  'iso_biceps', 'iso_triceps', 'iso_deltoide_lateral', 'iso_deltoide_posterieur', 'iso_mollets',
];
/** SUP-0 point 3, SUP-3 : schémas jamais appariés (exception SUP-11 : élévation latérale, schéma poussee_v, dans iso_deltoide_lateral seulement). */
export const SUPERSET_FORBIDDEN_SCHEMAS: readonly string[] = ['poussee_v', 'saut', 'porte', 'cardio'];
/**
 * SUP-11 point 2 (kine + coach, NON SOURCÉ) : matériel jamais apparié = liste B1 SAUF `machine` et `poulie` (accessoires guidés,
 * non-débutants seulement : SUP-4 inchangé), à condition que la ligne `dos` de la fiche soit « garder » (backLoaded === false).
 */
export const PAIR_EXCLUDED_TAGS: readonly string[] = ['barre', 'barre_ez', 'disques', 'rack', 'kettlebell', 'lest', 'sac_de_sable'];
/** SUP-11 : stations fixes (au plus une par paire, sauf poulie + poulie). NON SOURCÉ (préférence d'usage, coach). */
export const PAIR_FIXED_STATION_TAGS: readonly string[] = ['machine', 'poulie'];
/**
 * SUP-11 point 3 (P6, P12) : mollets admis en paire, liste fermée de VARIANTES (relecteur 30/11/2026) : assis, ou debout au poids du corps avec
 * appui (mur, marche) ; jamais debout chargé (sac à dos, bidons, élastique), ni sur une jambe, ni sur une box. NON SOURCÉ (kine).
 */
export const PAIR_CALF_VARIANT_IDS: readonly string[] = [
  'releve-mollets-mur', 'releve-mollets-marche', 'releve-mollets-assis-chaise', 'releve-mollets-assis-haltere', 'releve-mollets-assis-une-jambe',
  'marche-talons', 'marche-pointes', 'marche-pointes-talons-enchainees',
];
/** P6, P10 (kine, relecteur) : deltoïde postérieur admis en paire : poitrine appuyée, machine / poulie, tirage vers le visage debout ; jamais buste penché sans appui (oiseau à l'élastique exclu : ses variantes sont penchées). NON SOURCÉ. */
export const PAIR_REAR_DELT_IDS: readonly string[] = ['oiseau-banc-incline', 'oiseau-machine-poulie', 'face-pull-elastique', 'tirage-visage-elastique-barre', 'oiseau-halteres'];
/** Variantes de `oiseau-halteres` admises (poitrine appuyée seulement). */
export const PAIR_REAR_DELT_VARIANT_IDS: Record<string, readonly string[]> = { 'oiseau-halteres': ['oiseau-halteres-banc-incline'] };
/** P9 (kine) : extension triceps jamais au-dessus de la tête (élastique sous le pied). NON SOURCÉ. */
export const PAIR_TRICEPS_EXCLUDED_VARIANTS: readonly string[] = ['extension-triceps-elastique-pied'];
/** P11 (coach) : tirages hauts ou vers le visage jamais avec l'élévation latérale. NON SOURCÉ. */
export const PAIR_HIGH_PULL_PREFIXES: readonly string[] = ['face-pull', 'tirage-visage', 'rowing-menton', 'tirage-haut'];
/** P12 (kine) : matériel d'une posture instable, jamais enchaîné avec les mollets. NON SOURCÉ. */
export const PAIR_UNSTABLE_TAGS: readonly string[] = ['ancrage_porte', 'sangles_suspension'];
/**
 * SUP-12 (30/11/2026, décision de l'utilisateur) : paires ouvertes aux débutants, exercices simples, stables et guidés seulement :
 * matériel de cette liste (haltères seulement en isolation bras), ligne dos « garder », aucune zone déclarée, repos de paire >= 90 s (kine).
 * Règle 23 inchangée (le générateur ne donne jamais d'exercice technique à un débutant). NON SOURCÉ.
 */
export const PAIR_BEGINNER_TAGS: readonly string[] = ['poids_du_corps', 'elastique', 'machine', 'poulie', 'tapis', 'chaise', 'mur', 'banc', 'marche_escalier', 'serviette', 'halteres'];
export const PAIR_BEGINNER_DUMBBELL_SLOTS: readonly string[] = ['iso_biceps', 'iso_triceps'];
export const SUPERSET_BEGINNER_MIN_REST_SEC = 90;
/** SUP-6 : repos minimal d'une paire (s). NON SOURCÉ (prudence, fatigue interne plus élevée : S-SUP). */
export const SUPERSET_MIN_REST_SEC = 60;
/** SUP-0 point 2 / P3 : tags permis pour `jambes_2` en P3 (poids du corps ou élastique, plus les objets d'appui implicites). */
export const P3_LEG_ALLOWED_TAGS: readonly string[] = ['poids_du_corps', 'elastique', 'tapis', 'chaise', 'mur', 'marche_escalier', 'serviette', 'porte'];

// ---------------------------------------------------------------------------------------------
// Profils de matériel A à F (tools/couverture.mjs) : utilisés par les tests, la démo, et le preset F (V-MAT §6.2)
// ---------------------------------------------------------------------------------------------
export const IMPLICIT_TAGS: readonly string[] = ['poids_du_corps', 'tapis', 'chaise', 'mur', 'marche_escalier', 'serviette', 'porte'];

// ---------------------------------------------------------------------------------------------
// Cardio (B4) — knowledge/cardio-regles.md (validé sous réserve par `relecteur` le 24/10/2026, 10 réserves du recontrôle).
// Choix prudents appliqués tant que l'utilisateur n'a pas décidé (docs/QUESTIONS.md Q5-Q10) : aucun saut, aucune corde,
// aucune course, aucun cardio dehors, aucune fiche machine (réserve n° 8 du recontrôle), aucun intervalle soutenu (3.3bis non codé), effort modéré.
// ---------------------------------------------------------------------------------------------
export interface CardioType {
  /** Variante de fiche (échelon 1, sans saut). */
  variantId: string;
  /** Niveau minimal pour ce type (§4, §5). */
  minLevel: Level;
  /** Permis avec le réglage « enceinte » (§5 Grossesse). */
  grossesse: boolean;
  /** Permis avec le réglage « post-partum » (§5 Post-partum : liste blanche marche rapide, vélo assis, escaliers avec rampe). */
  postPartum: boolean;
  /** Zones qui retirent ce type dès le niveau 1, en plus des cases de la fiche (§5 Blessures, « en cas de doute : retiré »). */
  excludeZones: readonly string[];
}
export const CARDIO = {
  goalKey: 'cardio',
  /**
   * §4 : types proposés, par ordre de préférence (départage par cet ordre ; marche rapide d'abord, possible pour tout profil).
   * Choix des types : NON SOURCÉ (§4, §5). Fiches existantes seulement (lot-03) : aucune fiche vélo, rameur, tapis de course,
   * elliptique, corde, step ou escaliers (§4 « Manquent »). Exclus : `jumping-jacks-saut`, `montees-genoux-course`,
   * `pas-chasses-rapides`, `mountain-climbers-rapide` (saut / course / effort non modéré, Q5-Q6), `marche-rapide-alternee`
   * (fractionné doux : seulement après 4 semaines, §3.3, non codé en v1).
   */
  types: [
    { variantId: 'marche-rapide-continue', minLevel: 'debutant', grossesse: true, postPartum: true, excludeZones: [] },
    { variantId: 'montees-genoux-marche', minLevel: 'debutant', grossesse: true, postPartum: false, excludeZones: [] },
    { variantId: 'pas-chasses-lents', minLevel: 'debutant', grossesse: true, postPartum: false, excludeZones: [] },
    { variantId: 'jumping-jacks-sans-saut', minLevel: 'debutant', grossesse: false, postPartum: false, excludeZones: [] },
    { variantId: 'boxe-vide-lente', minLevel: 'debutant', grossesse: false, postPartum: false, excludeZones: [] },
    // §4 / correction kine R-e : intermédiaire minimum, jamais en grossesse / post-partum ; Q10 : épaule / poignet -> retiré.
    { variantId: 'mountain-climbers-chaise', minLevel: 'intermediaire', grossesse: false, postPartum: false, excludeZones: ['epaule', 'poignet'] },
  ] as readonly CardioType[],
  /** §3.2 : séances de musculation corps entier quand le cardio est l'objectif principal, selon N. NON SOURCÉ. */
  principalMuscuByDays: { 2: 2, 3: 2, 4: 2, 5: 2, 6: 3 } as Record<number, 2 | 3>,
  /** §3.2 : séances de cardio dédiées selon N (N = 2 : blocs après chaque séance). NON SOURCÉ. */
  principalDedicatedByDays: { 2: 0, 3: 1, 4: 2, 5: 3, 6: 3 } as Record<number, number>,
  /** §3.2 : plafond de séances dédiées par semaine ; débutant 2 (Q7 : décision de l'utilisateur en attente). NON SOURCÉ. */
  maxDedicated: { debutant: 2, intermediaire: 3, avance: 3 } as Record<Level, number>,
  /** §3.3 / §6.1-6.3 : durée de départ d'une séance dédiée (min) ; avancé « 30-45 au départ » -> 30 (bas). NON SOURCÉ. */
  dedicatedStartMin: { debutant: 20, intermediaire: 30, avance: 30 } as Record<Level, number>,
  /** §3.3 : durée maximale d'une séance dédiée (min), jamais plus que D. NON SOURCÉ. */
  dedicatedMaxMin: { debutant: 40, intermediaire: 45, avance: 60 } as Record<Level, number>,
  /** §3.4 : durée d'un bloc après la musculation : départ au bas de la fourchette (10, §3.1 point 4 « départ bas »), maximum par niveau. NON SOURCÉ. */
  blockStartMin: 10,
  blockMaxMin: { debutant: 15, intermediaire: 20, avance: 25 } as Record<Level, number>,
  /** §3.4 (a), §6.8 : sous 10 min, pas de bloc. NON SOURCÉ. */
  blockMinMin: 10,
  /** §3.4 (d), §6.4 : cardio secondaire : 2 blocs par semaine au plus, 25 % de la durée de la séance de musculation au plus. NON SOURCÉ. */
  secondaryBlocksMax: 2,
  secondaryMaxShare: 0.25,
  /** §3.5 : +10 % de durée au plus par semaine, arrondi vers le bas (garde-fou 110 % : PROVISOIRE, C8 extrapolé). */
  weeklyIncrease: 0.1,
  /** §3.5 : semaine de récupération toutes les 4 semaines (= 4e semaine du bloc), durée -30 %. NON SOURCÉ. */
  recoveryWeek: 4,
  recoveryFactor: 0.7,
  /** 9bis Q4(d), réserve n° 10 du recontrôle : grossesse / post-partum : durées du débutant, sans progression (lecture la plus prudente). NON SOURCÉ. */
  pregnancyLevel: 'debutant' as Level,
  /** §2 : repère OMS affiché (C1 : OK), jamais imposé. */
  omsMin: [150, 300] as [number, number],
};

// ---------------------------------------------------------------------------------------------
// D25 — structure des programmes v2 (knowledge/structure-programmes.md, validé sous réserve par coach, kine, relecteur ;
// décision de l'utilisateur du 30/10/2026 sur la règle 15). Toutes les valeurs ci-dessous sont NON SOURCÉ (choix de
// conception) sauf mention ; la limite de 10 séries fractionnaires par muscle et par séance reste VOLUME (V-PLAF, PROVISOIRE).
// ---------------------------------------------------------------------------------------------
export type SessionType = 'CE' | 'HAUT' | 'BAS' | 'PUSH' | 'PULL' | 'LEGS';
/** §2.3 : séances de la semaine par nombre de jours (familles muscle / force, intermédiaire et avancé). NON SOURCÉ. */
export const SPLIT_BY_DAYS: Record<number, readonly string[]> = {
  1: ['A'],
  2: ['A', 'B'],
  3: ['A', 'B', 'C'],
  4: ['HAUT-A', 'BAS-A', 'HAUT-B', 'BAS-B'],
  5: ['HAUT-A', 'BAS-A', 'PUSH-B', 'PULL-B', 'LEGS-B'],
  6: ['PUSH-A', 'PULL-A', 'LEGS-A', 'PUSH-B', 'PULL-B', 'LEGS-B'],
};
/** STR-REP-6 / STR-REP-14 (c) : au plus 4 séances de force (haut / bas) pour débutant, famille sante ou zone sensible à 5-6 jours. */
export const LIGHT_SPLIT_MAX_FORCE = 4;
/** STR-REP-14 (c) : zones au niveau >= 2 qui ramènent 5-6 jours à haut / bas. */
export const SPLIT_SENSITIVE_ZONES: readonly string[] = ['epaule', 'dos', 'genou', 'hanche'];
/** STR-REP-14 (b) : une séance HAUT, PUSH ou PULL de moins de 3 exercices de force devient un jour léger. */
export const SPLIT_MIN_FORCE_EXERCISES = 3;
/** STR-REP-1 : 1 jour, débutant ou famille sante : séance de 45 min au plus (ajout `kine`). */
export const ONE_DAY_BEGINNER_MAX_MIN = 45;
/** STR-REP-11 (b) : grossesse / post-partum : séances de force par semaine au plus (débutante ou niveau absent : 2). PROVISOIRE (G5). */
export const PREGNANCY_MAX_FORCE = { debutant: 2, autres: 3 } as const;
/** STR-REP-8 (ajout `kine`) : un débutant n'enchaîne jamais plus de 2 jours de force de suite ; 1 jour sans force par semaine au moins. */
export const BEGINNER_MAX_CONSECUTIVE_FORCE = 2;
export const MIN_DAYS_WITHOUT_FORCE = 1;
/** STR-REP-4 : N de départ par durée pour HAUT, BAS, PUSH, PULL, LEGS (V-DUREE moins 1, minimum 4) ; « sans limite » = 6. */
export const SPLIT_START_N_BY_DURATION: readonly [number, number][] = [
  [20, 4],
  [30, 4],
  [45, 5],
  [60, 6],
  [75, 7],
];
export const SPLIT_UNLIMITED_START_N = 6;
/**
 * §1.1 point 5 : ordre de retrait des accessoires (premier retiré d'abord) ; le noyau du type n'est jamais retiré (STR-REP-4).
 * Les emplacements d'indice 2 gardent l'ordre existant d'ACCESSORY_REMOVAL_ORDER (fonctionnel, jambes_2, tirage_2, poussee_2).
 */
export const ACCESSORY_REMOVAL_ORDER_V2: readonly string[] = [
  'fonctionnel', 'poussee_4', 'tirage_4', 'jambes_4', 'poussee_3', 'tirage_3', 'jambes_3', 'jambes_2', 'tirage_2', 'poussee_2',
];
/** STR-REP-12 : jour léger (30 min au plus, sans charge) ; mobilité 2 à 4 fiches. NON SOURCÉ (`kine`). */
/** E1 seul (secondes) ; mobilité : 4 fiches au plus de 75 s (5 min avec 4 fiches, bas de « 5 à 10 min »), dans les 30 min. */
export const LIGHT_DAY = { maxMin: 30, mobilityMax: 4, mobilitySecEach: 75 } as const;

// ---------------------------------------------------------------------------------------------
// Cardio par objectif (knowledge/cardio-regles.md §3.4 (f)-(k), §3.7 ; validé sous réserve) et STR-SEA-4. NON SOURCÉ.
// ---------------------------------------------------------------------------------------------
export const CARDIO_V2 = {
  /** §3.7 (d) : nombre de blocs selon le rang du cardio (rang 2 : 2 ; rang 3 ou plus : 1). */
  blocksByRank: { 2: 2, 3: 1 } as Record<number, number>,
  /** §3.4 (f) : rampe du débutant : le 2e bloc n'existe qu'à partir de la semaine 3 ; aucun bloc ne s'allonge pendant le premier bloc de 4 semaines. */
  beginnerSecondBlockFromWeek: 3,
  /** §3.4 (g), §3.7 (a), STR-REP-7 : bloc « facile » (après jambes lourdes, ou séance HAUT) : 15 min au plus, marche seulement. */
  easyMaxMin: 15,
  easyVariants: ['marche-rapide-continue'] as readonly string[],
  /** §3.4 (k) : tags de variante qui rendent un exercice de jambes « lourd » (l'élastique et le poids du corps ne comptent pas). */
  heavyLegTags: ['barre', 'barre_ez', 'disques', 'rack', 'kettlebell', 'lest', 'sac_de_sable', 'halteres', 'sac_a_dos', 'bidons_ou_sacs', 'machine', 'poulie'] as readonly string[],
  heavyLegSlots: ['jambes_genou', 'charniere'] as readonly string[],
  legSchemas: ['squat', 'fente', 'charniere', 'cheville_mollet', 'hanche_laterale'] as readonly string[],
  /** STR-REP-7 (avis `kine`) : zones d'appui qui limitent le bloc à 15 min, facile. */
  supportZones: ['genou', 'hanche', 'cheville', 'dos'] as readonly string[],
  /** STR-SEA-4 (`kine`) : les 2 dernières minutes de tout bloc ou séance de cardio en allure lente, comprises dans la durée. */
  slowEndMin: 2,
};

// ---------------------------------------------------------------------------------------------
// Statut des règles D30 / D31 (knowledge/cardio-regles.md §3.2bis, §3.2ter, §5 ; structure-programmes.md §2.4 ; machines-etiquettes.md),
// validées sous réserve par `coach`, `kine` et `relecteur`, décidées par l'utilisateur (DECISIONS-utilisateur.md D30, D31).
// ---------------------------------------------------------------------------------------------
export const PENDING_RULES = {
  /** Q5 : sauts (5.2, 5.2bis). Codé : séance de sport incluse (famille « sauts »), version douce d'abord pour le débutant. */
  sauts: { status: 'VALIDE_SOUS_RESERVE', enabled: true },
  /** Q6 : course (5.3). Règles codées (fonctions pures) ; aucune fiche de course : jamais proposée (FICHES_NON_DISPONIBLES). */
  course: { status: 'VALIDE_SOUS_RESERVE', enabled: true },
  /** Q7 : plafond de séances de cardio dédiées selon l'objectif et le niveau (3.2bis). */
  plafondCardioObjectif: { status: 'VALIDE_SOUS_RESERVE', enabled: true },
  /** Q8 : cardio dehors (5.4), réglage du profil, sans GPS. */
  exterieur: { status: 'VALIDE_SOUS_RESERVE', enabled: true },
  /** Q10 : étiquettes de machines et accès à une salle (machines-etiquettes.md). */
  etiquettesMachines: { status: 'VALIDE_SOUS_RESERVE', enabled: true },
  /** STR-ISO : isolation (intermédiaire / avancé ; exception du débutant en prise de muscle). */
  isolationDebutant: { status: 'VALIDE_SOUS_RESERVE', enabled: true },
  /** D28 « Créer une séance » (5.1 (6ter)) : écran codé (étape 2, src/ui/screens/CreateSession.tsx) ; réglages PROVISOIRE / NON SOURCÉ (CREER_SEANCE). */
  creerSeance: { status: 'PROVISOIRE_NON_SOURCE', enabled: true },
} as const;

/** Fiches que les règles citent mais qui n'existent pas encore (vague 2 de `coach`) : jamais proposées par le générateur. */
export const FICHES_NON_DISPONIBLES: readonly string[] = [
  'saut-longueur-pieds-joints',
  'velo', 'rameur', 'tapis-de-course', 'elliptique', 'presse-a-cuisses',
];

/** 3.2bis : plafond de séances de cardio dédiées par semaine, selon l'objectif de rang 1 et le niveau. NON SOURCÉ (OMS : repère seul). */
export const CARDIO_CAPS = {
  /** Objectif cardio : inchangé (= CARDIO.maxDedicated). */
  cardio: { debutant: 2, intermediaire: 3, avance: 3 } as Record<Level, number>,
  /** Forme / santé. */
  sante: { debutant: 1, intermediaire: 2, avance: 2 } as Record<Level, number>,
  /**
   * Force, prise de muscle : 0 par défaut ; nombre si l'option est acceptée (3.2ter A). Perte de gras : incluse par défaut (D33 n° 5,
   * PV3-CAR-1, NON SOURCÉ) : même nombre (intermédiaire 1, kiné 31/10/2026), limité par les 6 jours d'entraînement.
   */
  option: { debutant: 1, intermediaire: 1, avance: 2 } as Record<Level, number>,
  /** Sport : 1, incluse par défaut (3.2ter B). */
  sport: { debutant: 1, intermediaire: 1, avance: 1 } as Record<Level, number>,
  /** Grossesse / post-partum : 1 séance au plus, 20 min au plus, modérée, sans saut ni course (tout objectif). */
  pregnancyMax: 1,
  pregnancyMaxMin: 20,
  /** 3.2 : jamais plus de 3 séances dédiées ; 3.2bis : jamais plus de 300 min modérées par semaine (OMS, OK). */
  absoluteMax: 3,
  omsWeekMaxMin: 300,
};

/** 3.2ter A : option « Ajouter une séance de cardio ? ». NON SOURCÉ (choix de `coach`, confirmés par `kine`). */
export const CARDIO_OPTION = {
  goals: ['force', 'muscle', 'perte_gras'] as readonly string[],
  /** D33 n° 5 (PV3-CAR-1) : objectifs pour lesquels la séance est incluse par défaut (retirable dans le profil). NON SOURCÉ. */
  defaultOnGoals: ['perte_gras'] as readonly string[],
  /** Offerte à partir de 3 jours de force choisis. */
  minForceDays: 3,
  /** Au plus 6 jours d'entraînement (force + cardio, jours légers exclus). */
  maxTrainingDays: 6,
  startMin: { debutant: 20, intermediaire: 30, avance: 30 } as Record<Level, number>,
  maxMin: { debutant: 30, intermediaire: 40, avance: 45 } as Record<Level, number>,
  /** Blocs de 3.4 réduits à 1 quand la séance est acceptée. */
  blocksWhenAccepted: 1,
};

/** 3.2ter B et sports.md : familles des sports déclarés (clés du profil, sans accent). NON SOURCÉ (classement de sports.md). */
export const SPORT_FAMILIES = {
  sauts: ['volley', 'basket', 'hand', 'handball', 'danse', 'detente'] as readonly string[],
  intermittent: ['foot', 'football', 'tennis', 'badminton', 'padel', 'squash', 'raquettes'] as readonly string[],
  /** 3.2ter B : 10 à 15 min d'effort modéré après les sauts (bas de la fourchette). */
  moderateAfterJumpsMin: 10,
};

/** 5.1 (2) : zones qui excluent sauts et course à tout niveau (1, 2 ou 3), décision de l'utilisateur et `kine`. */
export const IMPACT_EXCLUDED_ZONES: readonly string[] = ['genou', 'cheville', 'dos', 'hanche', 'cuisse', 'aine'];
/** STR-REP-12 et lecture prudente : zones de membre inférieur au niveau >= 2 : aucune séance de cardio dédiée ajoutée. */
export const LOWER_LIMB_ZONES: readonly string[] = ['genou', 'hanche', 'cheville', 'cuisse', 'aine'];

/**
 * 5.2 : mouvements avec saut autorisés (faible hauteur) et leur version douce. `jumpVariant` / `softVariant` = variantes de fiches
 * existantes, ou null (« non disponible » : fiche à créer en vague 2). `minLevel` = niveau du tableau 5.2 ; le niveau de la variante
 * de fiche s'applique aussi (le plus restrictif des deux). Liste et versions douces : NON SOURCÉ (`coach`, `kine`).
 */
export interface JumpMovement {
  key: string;
  jumpVariant: string | null;
  softVariant: string | null;
  minLevel: Level;
  /** 5.2 (`kine`) : retiré si épaule ou poignet au niveau 2 ou 3 (la version douce reste). */
  noShoulderWrist23?: boolean;
}
export const JUMP_MOVEMENTS: readonly JumpMovement[] = [
  { key: 'jumping_jacks', jumpVariant: 'jumping-jacks-saut', softVariant: 'jumping-jacks-sans-saut', minLevel: 'debutant', noShoulderWrist23: true },
  // Corde : aucune fiche (tag corde_a_sauter) : non disponible.
  { key: 'corde', jumpVariant: null, softVariant: null, minLevel: 'debutant', noShoulderWrist23: true },
  // `montees-genoux-course` est une course sur place (« Course sur place, genoux hauts ») : pas un saut de 5.2 ; non disponible.
  { key: 'montees_genoux', jumpVariant: null, softVariant: 'montees-genoux-marche', minLevel: 'debutant' },
  // Pas chassés ou patineur à petit bond : aucune variante qui corresponde (patineur existant = réception sur une jambe, exclue).
  { key: 'patineur', jumpVariant: null, softVariant: 'pas-chasses-lents', minLevel: 'intermediaire' },
  { key: 'petits_rebonds', jumpVariant: 'rebonds-deux-pieds', softVariant: 'releve-mollets-mur', minLevel: 'debutant' },
  // Saut en longueur sur place (D28) : fiche de vague 2 (réception tenue 2 s) ; la fiche actuelle n'a pas ses lignes de zone en « retirer ».
  { key: 'saut_longueur', jumpVariant: null, softVariant: null, minLevel: 'intermediaire' },
  // Squat avec petit saut : aucune fiche de faible hauteur (`saut-vertical` = saut en extension, hors liste).
  { key: 'squat_petit_saut', jumpVariant: null, softVariant: null, minLevel: 'intermediaire' },
];

/** 5.2, 5.2bis : contacts, séries, repos, espacements. Plafonds PROVISOIRE (Davies 2015) ; le reste NON SOURCÉ. */
export const JUMPS = {
  startContacts: { debutant: 40, intermediaire: 60, avance: 80 } as Record<Level, number>,
  capContacts: { debutant: 60, intermediaire: 100, avance: 120 } as Record<Level, number>,
  weeklyStep: 5,
  /** Série (5.2) : 10 à 15 sauts (débutant), 10 à 20 (autres) : départ au bas (10). */
  seriesReps: 10,
  /** R-PLIO (séance mixte, 5.2bis) : séries de 5 à 8 sauts. */
  plioSeries: [5, 8] as [number, number],
  maxExercises: 3,
  /** 5.2bis condition 6 : 60 s minimum ferme (60 à 90 s), en marchant. */
  restSec: 60,
  /** 5.2bis condition 4 : échauffement 5 min (7 si la séance dépasse 45 min), 10 petits rebonds au plus, comptés. */
  warmupMin: 5,
  warmupMinLong: 7,
  warmupBounces: 10,
  maxPerWeek: 1,
  minGapHoursBetweenJumpSessions: 72,
  /** 5.1 (5) (`kine`) : après une séance à jambes lourdes : 48 h ET deux jours calendaires complets. */
  heavyLegsGapHours: 48,
  heavyLegsGapDays: 2,
  recoveryFactor: 0.7,
};

/** 5.1 (6bis), 6ter : séances avec impact (sauts ou course). NON SOURCÉ. */
export const IMPACT = { beginnerMaxPerWeek: 2, createMaxPerWeek: 3, createMinGapHours: 48 };

/** 5.3 : course en 12 paliers. Paliers 1, 2, 12 : PROVISOIRE (NHS) ; les autres et toutes les règles de passage : NON SOURCÉ. */
export interface RunStage { run: number; walk: number; reps: number; lastRun: number }
export const RUN = {
  /** Course / marche (min) x répétitions, puis une dernière course. Palier 12 : 30 min continues. */
  stages: [
    { run: 1, walk: 1.5, reps: 7, lastRun: 1 },
    { run: 1.5, walk: 2, reps: 5, lastRun: 1.5 },
    { run: 2, walk: 2, reps: 4, lastRun: 2 },
    { run: 3, walk: 2, reps: 3, lastRun: 2 },
    { run: 4, walk: 2, reps: 3, lastRun: 2 },
    { run: 6, walk: 3, reps: 2, lastRun: 4 },
    { run: 8, walk: 3, reps: 2, lastRun: 2 },
    { run: 12, walk: 3, reps: 1, lastRun: 8 },
    { run: 16, walk: 3, reps: 1, lastRun: 6 },
    { run: 20, walk: 2, reps: 1, lastRun: 6 },
    { run: 25, walk: 2, reps: 1, lastRun: 5 },
    { run: 30, walk: 0, reps: 0, lastRun: 0 },
  ] as readonly RunStage[],
  /** Durée d'une sortie (min), calcul de `coach` (5.3) : 5 min de marche + corps du palier + 5 min de marche. */
  sortieMin: [29, 29, 28, 27, 30, 32, 34, 33, 35, 38, 42, 40] as readonly number[],
  warmupMin: 5,
  cooldownMin: 5,
  /** Palier 0 : 2 semaines de suite avec au moins 2 marches rapides de 20 min, les 2 dernières d'au moins 29 min. */
  palier0: { weeks: 2, perWeek: 2, minMin: 20, lastTwoMin: 29 },
  passAfterOutings: 2,
  maxStagesPerWeek: 1,
  maxLongestGrowth: 0.5,
  maxTotalGrowth: 0.3,
  /** Version sur place : 10 x (30 s de foulées / 60 s de marche), 5 min cumulées, sans palier, 2 par semaine au plus. */
  onSpot: { reps: 10, runSec: 30, walkSec: 60, maxPerWeek: 2 },
  /** Fréquence (5.3) : débutant rang 1 : 2 ; forme / santé : 1 ; autres : 3 au plus ; jamais deux jours de suite. */
  perWeek: { debutantCardio: 2, sante: 1, autres: 3 },
  /** Pause : plus de 2 semaines = marche, puis 2 paliers plus bas ; plus de 12 semaines = palier 0 refait. */
  pause: { weeks: 2, stagesDown: 2, redoPalier0Weeks: 12 },
};

/** 5.4 : la course dehors exige ces trois éléments actifs ; sinon l'extérieur = marche seulement. */
export const OUTDOOR_RUN_REQUIRES = ['wakeLock', 'sound', 'lookFallback'] as const;

/** machines-etiquettes.md : tags masqués sans le lieu « salle » ni l'accès à une salle, et retirés en grossesse / post-partum (G9). */
export const MACHINE_TAGS: readonly string[] = ['machine', 'poulie', 'machine_cardio'];

/**
 * D33 n° 8 (programmes-v3.md §8, PV3-SALLE-1, NON SOURCÉ, décision de l'utilisateur ; `porte` ajouté par le kiné) : avec l'accès à une
 * salle, une variante qui porte un de ces tags n'est pas proposée hors échauffement / activation / mobilité. Pénurie (moins de 2 fiches
 * pleines d'un plan après le filtre) : seuls `elastique` et `mini_bande` reviennent, pour ce plan, avec « (à la maison) ».
 */
export const SALLE_EXCLUS: readonly string[] = ['sac_a_dos', 'bidons_ou_sacs', 'sac_de_sable', 'bosu', 'elastique', 'mini_bande', 'porte', 'ancrage_porte'];
export const SALLE_PENURIE_READMIS: readonly string[] = ['elastique', 'mini_bande'];
export const SALLE_PENURIE_MIN_FICHES = 2;
/** Lieu « dehors » (lieu par jour, 24/11/2026) : seul le matériel qui se porte ; jamais machine, banc, barre ni haltères lourds. */
export const OUTDOOR_TAGS: readonly string[] = ['poids_du_corps', 'marche_escalier', 'mur', 'elastique', 'mini_bande', 'corde_a_sauter', 'sac_a_dos', 'lest', 'sangles_suspension', 'serviette'];
/** Classement en salle (24/11/2026) : tags d'un exercice « de salle » (machine, poulie, barre, haltères, banc, traction), préférés aux basiques (poids du corps, élastique, chaise). */
export const GYM_RANK_TAGS: readonly string[] = ['machine', 'poulie', 'barre', 'barre_ez', 'rack', 'banc', 'banc_inclinable', 'barre_traction', 'halteres', 'kettlebell', 'disques'];
export const SALLE_HOME_SUFFIX = ' (à la maison)';

/** STR-ISO-0 à 5 (structure-programmes.md §2.4). NON SOURCÉ. */
export const ISOLATION = {
  /** Emplacements, dans l'ordre d'ajout ; muscle principal exigé, schéma de fiche, zones qui retirent l'exercice dès le niveau 1. */
  // D33 (programmes-v3.md PV3-ISO-6, PV3-ISO-3, STR-ISO-3bis ; NON SOURCÉ) : liste fermée d'identifiants (élévation ou curl seulement) ;
  // exclue en plus toute fiche dont `deltoides_anterieurs` ou `triceps` est muscle principal (jamais un développé au-dessus de la tête) ;
  // aucune fiche admissible : emplacement vide, sans erreur. Attribut de fiche `isolation: oui` (E-11) : pas encore codé.
  slots: [
    { slot: 'iso_biceps', schema: 'tirage_h', muscle: 'biceps', zones: ['coude', 'poignet'], ids: ['curl-barre', 'curl-incline-halteres', 'curl-halteres', 'curl-elastique', 'curl-concentration-halteres', 'curl-inverse-halteres'] },
    { slot: 'iso_deltoide_lateral', schema: 'poussee_v', muscle: 'deltoides_lateraux', zones: ['epaule'], ids: ['elevation-laterale-assis-halteres', 'elevation-laterale'] },
    // CAL-20 (13/11/2026, NON SOURCÉ) : deltoïde postérieur (oiseau, tirage au visage), même dose que les autres isolations (2 séries), mêmes plafonds.
    {
      slot: 'iso_deltoide_posterieur', schema: 'tirage_h', muscle: 'deltoides_posterieurs', zones: ['epaule'],
      ids: ['oiseau-halteres', 'oiseau-banc-incline', 'oiseau-elastique', 'oiseau-un-bras-appuye', 'oiseau-machine-poulie', 'face-pull-elastique', 'tirage-visage-elastique-barre', 'tirage-visage-sangles'],
    },
    // CAL-9 levé sous conditions par le kiné (13/11/2026) : liste fermée aux 2 fiches validées ; niveau intermédiaire minimum (niveau_min des fiches : jamais un débutant),
    // 2 séries (ISOLATION.setsPerExercise), jamais jusqu'à l'échec (DOSE_LIMITS), toute gêne au coude retire l'exercice (zones ci-dessous + cases des fiches).
    { slot: 'iso_triceps', schema: 'poussee_h', muscle: 'triceps', zones: ['coude'], ids: ['extension-triceps-elastique', 'kickback-triceps-halteres'] },
    {
      slot: 'iso_mollets', schema: 'cheville_mollet', muscle: 'mollets', zones: ['cheville'],
      ids: ['releve-mollets', 'releve-mollets-assis', 'releve-mollets-halteres', 'marche-pointes-talons', 'releve-mollets-debout-barre', 'releve-mollets-machine'],
    },
  ] as readonly {
    slot: 'iso_biceps' | 'iso_deltoide_lateral' | 'iso_deltoide_posterieur' | 'iso_triceps' | 'iso_mollets'; schema: string; muscle: string; zones: readonly string[]; ids: readonly string[];
  }[],
  /** PV3-ISO-6 : muscles principaux qui excluent une fiche de tout emplacement d'isolation. */
  excludedPrincipal: ['deltoides_anterieurs', 'triceps'] as readonly string[],
  setsPerExercise: 2,
  maxPerSession: 2,
  maxSetsPerGroupWeek: 4,
  /** STR-ISO-1 : 8 semaines de base (2 blocs), 80 % des séances de force prévues faites, aucune douleur persistante la dernière semaine. */
  beginnerBaseWeeks: 8,
  beginnerDoneRatio: 0.8,
  /** STR-ISO-5 : pause de plus de 4 semaines : isolation retirée jusqu'à un nouveau bloc de base. */
  pauseWeeks: 4,
  /** STR-ISO-2 : objectif « prise de muscle » rang 1, au moins 3 jours, corps entier ou haut / bas. */
  goal: 'muscle',
  minDays: 3,
};

/**
 * Emplacement correctif (décision du chef de projet, 06/11/2026) : petites zones restées grises sur la semaine (SLOTLESS_ZONES), couvertes
 * en fin de séance par 1 à 2 exercices légers de fiches existantes. Listes fermées par zone (ordre = préférence, du plus simple au plus
 * exigeant) ; la dose vient de la fiche (TEMPS, ligne « isolation » de R-REPS, DOSE_LIMITS, P-GROS), plafonnée à `maxSets`, charge la plus
 * légère jamais augmentée. Adducteurs : aucune fiche légère (copenhague court jugé trop exigeant, à confirmer par `coach` / `kine`).
 */
export const CORRECTIF = {
  ids: {
    coiffe_rotateurs: ['rotation-externe-epaule', 'rotation-externe-poulie', 'ytw-sol', 'face-pull-elastique', 'ecartement-serviette'],
    carre_des_lombes: ['planche-laterale', 'planche-laterale-jambe-levee'],
    flechisseurs_hanche: ['dead-bug-jambes-seules', 'dead-bug', 'gainage-creux'],
    peroniers: ['cheville-elastique', 'marche-pointes-talons', 'equilibre-unipodal'],
    abducteurs: ['abduction-couchee-cote', 'abduction-quatre-pattes', 'abduction-hanche-debout', 'marche-laterale-poids-du-corps', 'marche-laterale-elastique', 'abduction-hanche-machine', 'abduction-hanche-poulie'],
    adducteurs: ['adduction-couchee-cote'],
    mollets_soleaire: ['releve-mollets-assis', 'releve-mollets', 'marche-pointes-talons'],
    tibiaux: ['releve-tibial-mur', 'marche-pointes-talons'],
    // 07/11/2026 : avant-bras (fiches de `coach`, cases de `kine`). Cou : placement automatique sous les conditions de `kine` (CORRECTIF_COU).
    cou: ['renfo-cou-isometrique'],
    avant_bras: ['essorage-serviette', 'flexion-poignet-avant-bras', 'extension-poignet-avant-bras', 'curl-poignet-halteres'],
  } as Readonly<Record<string, readonly string[]>>,
  maxSets: 2,
  maxPerSession: 2,
  maxPerSessionDebutant: 1,
  label: 'Exercice correctif : charge légère, jamais augmentée.',
};

/**
 * Cou (décision de l'utilisateur 07/11/2026, conditions de `kine`) : placement automatique, même pour un débutant, SEULEMENT si le
 * dépistage est répondu « Non, rien », variante la plus simple, 1 série de 2 maintiens de 3 s, jamais augmentée, pas de grossesse /
 * post-partum / reprise, aucune gêne déclarée au cou, à l'épaule ou au dos (niveau 2 et plus pour l'épaule et le dos). NON SOURCÉ.
 */
export const CORRECTIF_COU = {
  /** Activé le 07/11/2026 après les 2 bloquants du relecteur (message d'arrêt affiché, arrêt retirant le cou : neck-stop.ts) et la validation de `kine`. */
  enabled: true,
  ficheId: 'renfo-cou-isometrique',
  variantId: 'renfo-cou-simple',
  sets: 1,
  holdSec: 3,
  holds: 2,
  blockZonesFromLevel2: ['epaule', 'dos'] as readonly string[],
  stopMessage: 'Arrête tout de suite si tu ressens une douleur, un vertige, un engourdissement ou des fourmillements. Ne refais pas cet exercice et parle à un professionnel de santé si ça revient ou si ça dure.',
};

/**
 * Progression du cou par paliers (kiné + relecteur 14/11/2026, knowledge/calibrage-kaggle.md « 14/11/2026 progression du cou » ; NON SOURCÉ / PROVISOIRE).
 * Le palier 1 est la dose de CORRECTIF_COU. Direction AVANT seulement à tous les paliers (directions latérales / arrière : second lot, relecteur B1).
 * Plafonds : 8 s par maintien, 2 séries, 3 maintiens par série, 48 s cumulées, 6 min par séance. Débutant : plafonné au palier 3 (relecteur B2).
 * Montée : 3 séances de suite faites sans symptôme ni douleur ET 14 jours depuis la dernière montée ET « encore X s possible » >= maintien + 5 s à la dernière séance
 * (déclaratif, jamais une cible). Retour au palier 1 : symptôme / douleur sur le cou, plus de 21 jours sans cou, ou gêne cou / épaule / dos (niveau >= 1).
 * Annuler : enabled = false (palier 1 partout).
 */
export const NECK_PROGRESSION = {
  enabled: true,
  stages: [
    { sets: 1, holds: 2, holdSec: 3 },
    { sets: 1, holds: 3, holdSec: 5 },
    { sets: 2, holds: 3, holdSec: 5 },
    { sets: 2, holds: 3, holdSec: 8 },
  ] as readonly { sets: number; holds: number; holdSec: number }[],
  beginnerMaxStage: 3,
  maxHoldSec: 8,
  maxCumulSec: 48,
  maxSessionSec: 6 * 60,
  cleanSessionsToRise: 3,
  riseMinDays: 14,
  resetAfterDays: 21,
  felt: { extraSecNeeded: 5 },
  zonesFromLevel1: ['cou', 'epaule', 'dos'] as readonly string[],
  pressureText: 'Pression légère : tu peux parler, jamais au maximum.',
  riseText: 'Prochain palier après 3 séances sans gêne et 14 jours. Le plafond est volontairement prudent, même si tu peux tenir plus longtemps.',
};

/**
 * CAL-11 (knowledge/calibrage-kaggle.md §5, kiné 12/11/2026 ; dose NON SOURCÉ) : compléments en PUSH / HAUT quand les deltoïdes sont au plafond.
 * Dose fixe (2 séries, jamais de montée de charge), au plus 2 exercices et 4 séries par séance, une zone par exercice. Triceps EXCLU (CAL-9 refusé).
 */
export const CAL11 = {
  enabled: true,
  types: ['PUSH', 'HAUT'] as readonly string[],
  setsPerAdd: 2,
  maxExercises: 2,
  maxSets: 4,
  /** PV3-REINV-1 : temps libre minimal (s) avant un ajout. */
  minFreeSec: 4 * 60,
  /** Séance <= 19 séries de travail (haut de CAL-3), ajout compris. */
  maxSessionSets: 19,
  /** Douleur déclarée sur la zone liée dans les 7 derniers jours (même passée) : aucun ajout. */
  painDays: 7,
  dentele: { ids: ['pompe-plus'] as readonly string[], repsMin: 8, repsMax: 12, rir: 3 },
  coiffe: { repsMin: 12, repsMax: 15, rir: 3 },
  /** Gainage / anti-rotation en appui sur les mains ou les poignets : refusés si le poignet est gêné (niveau >= 1). */
  handSupportedCoreIds: ['planche', 'planche-ballon', 'planche-bosu', 'planche-bras-jambe-leves', 'planche-cercles-ballon', 'planche-touche-epaule', 'genoux-poitrine-ballon', 'bird-dog', 'bird-dog-jambe-seule', 'bird-dog-pause', 'rollout-ballon', 'roue-abdos', 'marche-de-l-ours', 'marche-du-crabe'] as readonly string[],
  stopMessage: 'Arrête tout de suite si tu ressens une douleur vive, un pincement, un engourdissement ou des fourmillements, et ne refais pas cet exercice. Douleur la nuit, perte de force ou gonflement : consulte un professionnel de santé.',
};

/** STR-REP-12 : cardio doux du jour léger (marche à plat, facile), proposé jamais exigé : départ au bas de la fourchette. NON SOURCÉ. */
export const LIGHT_DAY_CARDIO = { startMin: 10, maxMin: { debutant: 15, autres: 20 } };

/**
 * 5.2bis, cas test D28 : calcul de durée d'une séance « pliométrie en tête + force lente ». NON SOURCÉ (calcul de `coach`, confirmé par `kine`).
 * Série de sauts ~8 s, repos 60 s (minimum ferme) ; 1 min pour T8 et les transitions ; force : répétition lente 4 s (descente 3 s),
 * 5 s de changement de jambe, repos 60 s, 1 min d'installation ; retour au calme 3 min.
 */
export const PLIO_COMPOSE = {
  jumpSeriesSec: 8, jumpRestSec: 60, jumpTransitionsMin: 1,
  repSec: 4, sideSwitchSec: 5, strengthRestSec: 60, setupMin: 1, cooldownMin: 3,
};

/** §5.1 (1) (G7, HAS 2019, PROVISOIRE) : schémas de fiche à impact, jamais en grossesse ni en post-partum, même en échauffement. */
export const IMPACT_SCHEMAS: readonly string[] = ['saut', 'course'];
/**
 * §5.1 (1) : variantes avec saut ou course rangées dans d'autres schémas (cardio), jamais en grossesse ni en post-partum. Liste tenue à
 * jour avec les fiches (variantes avec saut de JUMP_MOVEMENTS, course sur place, pas chassés rapides, mountain climbers rapides).
 */
export const IMPACT_VARIANTS: readonly string[] = ['jumping-jacks-saut', 'montees-genoux-course', 'pas-chasses-rapides', 'mountain-climbers-rapide', 'rebonds-deux-pieds', 'corde-intervalles'];

/**
 * 07/11/2026 (décision de l'utilisateur) : cardio « Corde à sauter » en intervalles. Proposée seulement dans une séance de cardio
 * dédiée (jamais dans un bloc après la musculation, cardio-regles.md §5.1 (6)), 1 par semaine, courte et fixe. NON SOURCÉ.
 */
export const ROPE = {
  variantId: 'corde-intervalles',
  tag: 'corde_a_sauter',
  maxPerWeek: 1,
  minutes: { debutant: 8, intermediaire: 10, avance: 10 } as Record<Level, number>,
};

// ---------------------------------------------------------------------------------------------
// D28 « Créer une séance » (knowledge/creer-seance-v1.md, rédigé par `coach` le 12/11/2026, avis `kine` §8 du 12/11/2026).
// Statut global : PROVISOIRE quand la règle reprend une règle déjà sourcée (citée), NON SOURCÉ pour les chiffres propres à cet écran.
// Le relecteur doit encore passer UNE fois sur ce bloc (dose, sauts, espacement). Le composeur (create-session.ts) ne contient aucune
// valeur sportive : tout vient d'ici ou des réglages existants (JUMPS, IMPACT, PLIO_COMPOSE, VOLUME).
// ---------------------------------------------------------------------------------------------
export type CreateZone = 'jambes' | 'haut' | 'tronc' | 'corps_entier';
export type CreateIntensity = 'douce' | 'moderee' | 'soutenue';
export type CreateBlock = 'explosive' | 'slow' | 'posterior' | 'finisher';

/** Une fiche de la liste fermée d'un bloc : variantes acceptables dans l'ordre de préférence, conditions propres à « Créer ». */
export interface CreateEntry {
  id: string;
  variants: readonly string[];
  minLevel: Level;
  /** §4 : chaise exigée stable et calée contre un mur (réponse de la personne) ; sinon l'entrée est écartée. */
  needsStableChair?: boolean;
  /** Séries au plus (ex. force explosive : 2). */
  maxSets?: number;
  /** Répétitions imposées (ex. montée rapide : 6 par jambe) ; sinon la table de repetitions-regles.md (force lente : slowReps). */
  reps?: [number, number];
  /** Intensités où l'entrée est interdite. */
  notIn?: readonly CreateIntensity[];
  /** Zones dont une gêne (même niveau 1, ou douleur des 7 derniers jours) retire l'entrée. */
  blockZones?: readonly string[];
  /** Descente lente de 3 s ou nordique : retirée en séance adoucie (24 à 48 h). */
  slow3s?: boolean;
  /** Consigne de tempo affichée. */
  tempo?: string;
}

export const CREER_SEANCE = {
  /** La fonction `createSession` est codée ; l'écran l'est aussi (PENDING_RULES.creerSeance actif, étape 2). */
  status: 'PROVISOIRE_NON_SOURCE',
  source: 'knowledge/creer-seance-v1.md',
  /** §1 : objectif de la séance -> objectif de dose (repetitions-regles.md) : forme = santé, détente et sport = sport. */
  objectiveGoal: { forme: 'sante', detente: 'sport', sport: 'sport' } as Record<string, string>,
  /** §1 : sports dont la case « avec des sauts » est pré-cochée (sports.md règle 4) ; foot et raquette : cochable, jamais d'office (D31 n° 2). */
  jumpSports: ['volley', 'danse', 'basket', 'hand'] as readonly string[],
  /** §3 CAL-1 : exercices de force selon la durée choisie (plus grand seuil <= durée) ; 7 au plus ; le bloc de sauts en compte 1. NON SOURCÉ. */
  strengthCount: [[20, 2], [30, 3], [45, 5], [60, 6]] as readonly (readonly [number, number])[],
  maxStrength: 7,
  jumpsCountForOne: 1,
  /** Force explosive (bloc 3) : à partir de cette durée seulement (le cas de 30 min n'en a pas). NON SOURCÉ. */
  explosiveMinDurationMin: 45,
  /** Finisher de tronc (bloc 6) : à partir de cette durée. NON SOURCÉ. */
  coreMinDurationMin: 45,
  /** §3 : séries par exercice selon l'intensité (débutant : 2 ; jamais 4 ou plus, STR-REP / SRC1). */
  sets: { douce: 2, moderee: 3, moderateBeginner: 2, soutenue: 3 },
  /** §3 : séries au plus d'un exercice unilatéral placé après des sauts. */
  afterJumpsUnilateralMaxSets: 2,
  /** §3 : séance adoucie (24 à 48 h après des jambes lourdes). */
  softenedSets: 2,
  /** §3 : réserve : +1 en douce, -1 en soutenue, jamais sous 2 ; 3 au moins pour un unilatéral ou une force de jambes après des sauts (`kine` 12/11/2026). */
  rirDelta: { douce: 1, moderee: 0, soutenue: -1 } as Record<CreateIntensity, number>,
  rirFloor: 2,
  rirUnilateralOrAfterJumps: 3,
  /** §3 : force lente 8 à 12, plafond 15 pour toutes les répétitions. */
  slowReps: [8, 12] as [number, number],
  repsCap: 15,
  /** §3 : repos entre séries de force 60 à 90 s (douce 90). */
  restSec: { min: 60, max: 90, douce: 90 },
  /** §3 : total de séries de la séance (force + séries de sauts) par zone (CAL-3) et plafond absolu 19. */
  totalSets: { jambes: [10, 18], haut: [12, 21], corps_entier: [12, 20], tronc: [0, 19] } as Record<CreateZone, [number, number]>,
  totalSetsMax: 19,
  /** §3 : marge de durée (min) sous la durée choisie, échauffement et retour au calme compris. */
  marginMin: 2,
  /** §2 : retour au calme 3 min, 5 min si la durée est >= 45 min. */
  cooldownMin: 3,
  cooldownLongMin: 5,
  cooldownLongFromMin: 45,
  /** §2 bloc 2 : exercices de sauts au plus (2 jusqu'à 30 min, 3 au-delà) ; séries de départ par exercice (5.2bis) ; séries minimales avant de retirer les sauts. */
  jumpExercises: { short: 2, long: 3, longFromMin: 45 },
  jumpStartSeries: [4, 3, 2] as readonly number[],
  jumpMinSeries: 3,
  /** §3 contacts : soutenue = départ + 20 seulement avec une séance de sauts sans douleur dans les 14 jours ; +5 au plus par rapport à elle. */
  contacts: { soutenueBonus: 20, recentDays: 14, stepOverPrevious: 5, beginnerMax: 20 },
  /** §3 espacement des séances de jambes (heures depuis la fin de la dernière séance de jambes lourdes). */
  spacing: { refuseHours: 24, softenHours: 48, warnHours: 72 },
  /** Textes : §4 (grossesse, plafond hebdomadaire) mot pour mot ; les autres sont une rédaction de `dev`, à relire par `kine` ou `coach`. */
  text: {
    header: 'Séance ponctuelle : elle s’ajoute à ton programme, elle ne le remplace pas.',
    pregnancy: 'Cette séance n’est pas proposée pendant la grossesse ou le post-partum ; ton programme adapté reste disponible.',
    weekCap: 'Tu as déjà beaucoup travaillé cette zone cette semaine ; essaie une autre zone ou attends.',
    tooClose: 'Tes jambes ont travaillé il y a moins de 24 h : elles ont besoin de récupérer. Essaie plutôt une séance du haut du corps ou du tronc.',
    softened: 'Tes jambes ont travaillé il y a moins de 48 h : séance adoucie (intensité douce, 2 séries, sans sauts ni exercice sur une jambe).',
    warn72: 'Tes jambes ont travaillé il y a moins de 72 h : écoute-les et allège si elles sont lourdes.',
    heavyLegs: 'Cette séance demande plus à tes jambes : si elles sont lourdes, fais la version sans saut en premier.',
    tomorrowLegs: 'Une séance de jambes est prévue demain : garde de la réserve aujourd’hui.',
    jumpsOff: 'Pas de sauts aujourd’hui : ',
    unstableChair: 'Chaise non calée : aucun exercice sur chaise ; chaise murale, fente arrière contre un mur et pont fessier au sol à la place.',
    tooShort: 'Cette durée est trop courte pour cette séance ; choisis une durée plus longue ou une autre zone.',
    detenteNoLegs: 'Les sauts ne se font qu’avec les jambes ou le corps entier : séance sans saut.',
    notMedical: 'Cette séance ne remplace pas l’avis d’un professionnel de santé. Arrête-toi en cas de douleur.',
    noExercise: 'Aucun exercice de cette zone ne convient à ton profil et à ton matériel.',
    beginnerSoft: 'Version sans saut : montée sur la pointe des pieds.',
  },
  /** Raisons courtes d'un verrou des sauts (codes de createSessionCheck et du composeur), pour « Pas de sauts aujourd'hui : … ». */
  lockReason: {
    grossesse: 'grossesse ou post-partum',
    zone: 'une zone gênée du bas du corps ou du dos',
    'douleur-recente': 'une douleur dans les 7 derniers jours sur une zone du bas du corps ou du dos',
    reprise: 'reprise après une pause',
    'seance-interrompue': 'une séance interrompue aujourd’hui',
    'sauts-moins-de-48h': 'moins de 48 h depuis ta dernière séance de sauts',
    'impact-deux-jours-de-suite': 'une séance avec impact hier',
    'plus-de-3-impacts-par-semaine': '3 séances avec impact déjà cette semaine',
    adoucie: 'séance adoucie',
    debutant: 'niveau débutant',
    'douleur-sauts-recents': 'une douleur à ta dernière séance de sauts',
    'signe-arret': 'un signe d’arrêt des sauts à ta dernière séance',
    indisponible: 'aucun saut disponible avec ton matériel et ton profil',
    duree: 'durée trop courte',
    demande: 'sauts non demandés',
  } as Record<string, string>,
  /** §2 et §5 : listes fermées de fiches par bloc de jambes (ordre = préférence). NON SOURCÉ (`coach`, `kine`). */
  legs: {
    explosive: [
      // Step-up explosif : fiche montee-rapide-chaise (lot 2, validée kine 12/11/2026). Les plafonds (6 rép. par jambe, 2 séries, jamais en soutenue) ne sont pas codables dans la fiche : ils sont appliqués ici en dur (creer-seance-v1.md §5).
      {
        id: 'montee-rapide-chaise', variants: ['montee-rapide-chaise-sans-charge'], minLevel: 'intermediaire', needsStableChair: true, maxSets: 2, reps: [6, 6],
        notIn: ['soutenue'], blockZones: ['genou', 'hanche', 'cheville', 'dos'],
        tempo: 'Montée rapide, descente en 3 secondes, le pied entier posé : aucun décollage.',
      },
    ] as readonly CreateEntry[],
    slow: {
      debutant: [
        { id: 'squat-assis-debout', variants: ['squat-assis-debout-chaise'], minLevel: 'debutant', needsStableChair: true },
        { id: 'squat-poids-du-corps', variants: ['squat-poids-du-corps-libre'], minLevel: 'debutant' },
        { id: 'chaise-murale', variants: ['chaise-murale-haute'], minLevel: 'debutant' },
      ] as readonly CreateEntry[],
      autres: [
        { id: 'squat-bulgare', variants: ['squat-bulgare-chaise'], minLevel: 'intermediaire', needsStableChair: true, slow3s: true, tempo: 'Descente en 3 secondes, une main contre un mur ou le dossier.' },
        { id: 'descente-une-jambe-chaise', variants: ['descente-une-jambe-chaise-appui'], minLevel: 'intermediaire', needsStableChair: true, slow3s: true, tempo: 'Descente en 3 secondes, une main contre le mur.' },
        { id: 'squat-fendu', variants: ['squat-fendu-mur'], minLevel: 'debutant', tempo: 'Descente en 3 secondes.' },
        { id: 'fente-arriere', variants: ['fente-arriere-mur'], minLevel: 'debutant', tempo: 'Descente en 3 secondes.' },
        { id: 'chaise-murale', variants: ['chaise-murale-haute', 'chaise-murale-cuisses-horizontales'], minLevel: 'debutant' },
        { id: 'squat-poids-du-corps', variants: ['squat-poids-du-corps-libre'], minLevel: 'debutant', tempo: 'Descente en 3 secondes.' },
      ] as readonly CreateEntry[],
    },
    posterior: {
      debutant: [
        { id: 'pont-fessier', variants: ['pont-fessier-sol'], minLevel: 'debutant' },
        { id: 'curl-ischios-serviette', variants: ['curl-ischios-serviette-pont'], minLevel: 'debutant' },
        { id: 'curl-ischios-elastique', variants: ['curl-ischios-elastique-mur'], minLevel: 'debutant' },
      ] as readonly CreateEntry[],
      autres: [
        { id: 'hip-thrust-chaise', variants: ['hip-thrust-chaise-une-jambe-elastique', 'hip-thrust-chaise-une-jambe', 'hip-thrust-chaise-deux-jambes'], minLevel: 'intermediaire', needsStableChair: true },
        { id: 'pont-fessier-une-jambe', variants: ['pont-fessier-une-jambe-sol'], minLevel: 'intermediaire' },
        { id: 'curl-ischios-elastique', variants: ['curl-ischios-elastique-mur'], minLevel: 'debutant' },
        { id: 'curl-ischios-serviette', variants: ['curl-ischios-serviette-une-jambe', 'curl-ischios-serviette-pont'], minLevel: 'debutant' },
        // Nordique assisté : seulement avec un ancrage sûr (tag partenaire_ou_ancrage au profil), jamais en séance adoucie.
        { id: 'nordique-ischios', variants: ['nordique-ischios-court'], minLevel: 'intermediaire', slow3s: true },
        { id: 'pont-fessier', variants: ['pont-fessier-sol'], minLevel: 'debutant' },
      ] as readonly CreateEntry[],
    },
    finisher: {
      debutant: [
        { id: 'releve-mollets', variants: ['releve-mollets-mur'], minLevel: 'debutant' },
        { id: 'marche-pointes-talons', variants: ['marche-pointes'], minLevel: 'debutant' },
      ] as readonly CreateEntry[],
      autres: [
        { id: 'releve-mollets', variants: ['releve-mollets-une-jambe', 'releve-mollets-marche', 'releve-mollets-mur'], minLevel: 'debutant' },
        { id: 'marche-pointes-talons', variants: ['marche-pointes'], minLevel: 'debutant' },
      ] as readonly CreateEntry[],
    },
    /** Ordre de priorité des blocs quand le nombre d'exercices est limité (le dernier est retiré en premier). */
    priority: ['slow', 'posterior', 'explosive', 'finisher', 'slow', 'posterior'] as readonly CreateBlock[],
    /** Ordre d'affichage (§2 : blocs 3, 4, 5, 6). */
    displayOrder: ['explosive', 'slow', 'posterior', 'finisher'] as readonly CreateBlock[],
  },
  /** §2 bloc 2 : liste fermée de sauts (5.2) : variante avec saut, variante douce, répétitions par série (5 à 8). Intermédiaire et avancé seulement dans « Créer ». */
  plio: [
    { ficheId: 'squat-petit-saut', variantId: 'squat-petit-saut-saut', softVariantId: 'squat-petit-saut-douce', reps: 6 },
    { ficheId: 'saut-longueur-pieds-joints', variantId: 'saut-longueur-sur-place', softVariantId: null, reps: 5 },
    { ficheId: 'rebonds-chevilles', variantId: 'rebonds-deux-pieds', softVariantId: 'rebonds-chevilles-pointe', reps: 8 },
    { ficheId: 'saut-lateral-pieds-joints', variantId: 'saut-lateral-joints-un-saut', softVariantId: null, reps: 5 }, // lot 5 (13/11/2026) : « Créer une séance » seulement
  ] as readonly { ficheId: string; variantId: string; softVariantId: string | null; reps: number }[],
  plioMinLevel: 'intermediaire' as Level,
  /** Débutant : la montée sur la pointe des pieds seulement (0 contact), 2 séries de 10. */
  beginnerSoft: { ficheId: 'releve-mollets', variantId: 'releve-mollets-mur', sets: 2, reps: 10 },
  /** §2 bloc 7 : étirements par zone (ids de fiches de mobilité). */
  stretch: {
    jambes: ['etirement-quadriceps', 'etirement-ischios-serviette', 'etirement-flechisseurs-hanche', 'etirement-mollets-mur'],
    corps_entier: ['etirement-quadriceps', 'etirement-ischios-serviette', 'etirement-flechisseurs-hanche', 'etirement-pectoraux-mur'],
    haut: ['etirement-pectoraux-mur', 'passage-de-bras-serviette', 'rotation-thoracique-assise'],
    tronc: ['chat-vache', 'ouverture-livre-thoracique', 'etirement-flechisseurs-hanche'],
  } as Record<CreateZone, readonly string[]>,
  /** §2 bloc 1 : squats poids du corps en échauffement des jambes. */
  warmupLegsExtra: ['squat-poids-du-corps'] as readonly string[],
  /** Emplacements du générateur utilisés pour haut du corps / tronc / corps entier, dans l'ordre de priorité (V-EMP). */
  slots: {
    haut: ['poussee_1', 'tirage_1', 'tronc', 'poussee_2', 'tirage_2', 'poussee_3', 'tirage_3'],
    corps_entier: ['jambes_genou', 'poussee_1', 'tirage_1', 'charniere', 'tronc', 'poussee_2', 'tirage_2'],
    tronc: ['tronc', 'tronc', 'tronc', 'tronc'],
  } as Record<'haut' | 'corps_entier' | 'tronc', readonly string[]>,
  /** Gabarits des emplacements (A : squat / gainage, B : anti-rotation, C : rotation). */
  trunkLabels: ['A', 'B', 'C', 'A'] as readonly string[],
};

// ---------------------------------------------------------------------------------------------
// Rattrapage des zones sur plusieurs semaines (knowledge/zones-musculaires.md §7, avis kine du 13/11/2026 qui l'emporte sur le tableau 7.4)
// PROVISOIRE / NON SOURCÉ. Le rattrapage ne fait qu'AJOUTER peu et ne relève jamais une dose, un plafond (11 / 12, 20, durée) ni une charge.
// ---------------------------------------------------------------------------------------------
export const CATCHUP = {
  status: 'PROVISOIRE_NON_SOURCE',
  source: 'knowledge/zones-musculaires.md §7 (avis kine 13/11/2026)',
  /** RAT-1 : par semaine, 2 zones et +2 séries au plus (un échange compte 1), +6 min au plus. */
  maxZones: 2,
  maxExtraSets: 2,
  maxExtraMin: 6,
  /** RAT-1 : épaule (deltoïdes) = 1 zone et +1 série, sur un exercice d'isolation léger déjà au programme, jamais au-dessus de la tête. */
  shoulderZones: ['epaules_avant', 'epaules_cote', 'epaules_arriere'] as readonly string[],
  shoulderMaxZones: 1,
  /** RAT-1 : zones de protection, aucun rattrapage (ni série, ni échange) ; aucune série non plus sur un exercice qui les charge. */
  noZones: ['coiffe_rotateurs', 'dentele_anterieur', 'lombaires', 'carre_des_lombes'] as readonly string[],
  /** RAT-1 : une zone qui n'a plus que 1 point de retard (sous le seuil rouge) n'est pas rattrapée. */
  minShortfall: 1,
  /** Douleur levée : le rattrapage reste coupé 7 jours après (avis kine 13/11/2026). */
  painAfterDays: 7,
  /** RAT-2 : sans journal (nouvel appareil, import) la semaine précédente est supposée rattrapée : 1 zone et +1 série. */
  assumed: { maxZones: 1, maxExtraSets: 1 },
  /** RAT-2 / RAT-3 / RAT-5 : journal local de 4 semaines au plus ; message après 2 semaines basses, revue du programme après 4. */
  logWeeks: 4,
  stuckWeeks: 2,
  reviewWeeks: 4,
  /**
   * PAR CYCLE (13/11/2026, coach + kiné ; PROVISOIRE / NON SOURCÉ) : les « semaines » ci-dessus sont des CYCLES de N séances. Cycle clos après `maxDays` jours au plus ;
   * moins de `minSessions` séances dans un cycle clos par le temps = jamais jugé ; plus de `maxDays` jours sans séance = rupture, aucun rattrapage.
   */
  cycle: { maxDays: 14, minSessions: 2 },
  /** RAT-6 : garde de l'échange (points). Aucune perte sous le seuil rouge ni sur ces zones ; au plus -1 point par zone et -2 au total. */
  swap: {
    maxLossPerZone: 1,
    maxLossTotal: 2,
    noLossZones: ['quadriceps_vastes', 'quadriceps_droit_femoral', 'fessiers_grand', 'fessiers_moyen', 'ischios', 'mollets_gastrocnemien', 'mollets_soleaire'] as readonly string[],
  },
  /** RAT-7 : zones chargées par les jambes ou par l'épaule (lecture de la charge du sport). */
  legZones: ['quadriceps_vastes', 'quadriceps_droit_femoral', 'fessiers_grand', 'fessiers_moyen', 'ischios', 'mollets_gastrocnemien', 'mollets_soleaire', 'abducteurs', 'adducteurs', 'flechisseurs_hanche', 'tibiaux', 'peroniers'] as readonly string[],
  shoulderLoadZones: ['epaules_avant', 'epaules_cote', 'epaules_arriere', 'coiffe_rotateurs', 'dentele_anterieur', 'pectoraux_haut', 'pectoraux_milieu_bas', 'triceps_long_chef', 'triceps_lateral_medial'] as readonly string[],
  /** Un exercice au-dessus de la tête n'est jamais un rattrapage d'épaule. */
  overheadSchemas: ['poussee_v'] as readonly string[],
} as const;

/**
 * Plafond hebdomadaire (13/11/2026, avis coach + kiné) : les séries où le muscle est SECONDAIRE ne comptent plus, SAUF pour les épaules
 * (somme des trois chefs), les trapèzes, les triceps, biceps, avant-bras (coude, tendons) et les érecteurs du rachis (lombaires, relecteur 13/11), qui gardent le comptage fractionnaire (secondaire = 0,5).
 */
export const weekCountsSecondary = (muscle: string): boolean =>
  muscle === 'deltoides' || muscle.startsWith(VOLUME.deltoidPrefix) || muscle.startsWith('trapezes') || ['triceps', 'biceps', 'avant_bras', 'erecteurs_rachis'].includes(muscle);

/**
 * Plafonds relevés (décision de l'utilisateur du 13/11/2026, avis kiné ; NON SOURCÉ comme plafond) : 24 séries par semaine et par muscle
 * principal (au lieu de 20), plafonds de zone x1,2 (20 -> 24, 10 -> 12), pour l'intermédiaire et l'avancé SANS blessure, hors santé,
 * grossesse / post-partum, reprise, semaine allégée. Les six groupes protégés (épaules, trapèzes, triceps, biceps, avant-bras, érecteurs
 * du rachis / lombaires) restent à 20 / 10. Le plafond par séance ne change pas. Annuler : RAISED_CAPS.enabled = false.
 */
export const RAISED_CAPS = { enabled: true, weekMuscle: 24, zoneFactor: 1.2 };

/**
 * Compléments de fin de séance PUSH / PULL / LEGS (13/11/2026, avis coach + kiné ; PROVISOIRE / NON SOURCÉ) : seulement avec les plafonds relevés, muscles non protégés,
 * dose fixe. Annuler : `COMPLEMENTS.enabled = false`.
 */
export const COMPLEMENTS = {
  enabled: true, maxPerSession: 3, minFreeSec: 4 * 60,
  /** Signes d'arrêt des compléments : ceux de CAL-11 + la mention « facultatif » (le message distingue ces ajouts de ceux de CAL-11). */
  stopMessage: `${CAL11.stopMessage} Exercice complémentaire, facultatif.`,
};

/**
 * Fiches du haut du corps du jeu hasaneyldrm (sans image du dépôt) proposées par le générateur, par GROUPE : clé = schéma (poussee_h, poussee_v, tirage_h, tirage_v) ; un groupe absent reste en
 * bibliothèque et en choix manuel (index.ts). Activation progressive après balayage de profils (plafonds de zone, cou, épaules) : voir docs/decisions-prises.md.
 */
export const HASAN_UPPER_ACTIVE: readonly string[] = ['poussee_h', 'poussee_v', 'tirage_h', 'tirage_v']; // poussee_h activée le 26/11/2026 après balayage (tests/unit/hasan-upper-balayage.test.ts)

/** Muscles principaux dont les fiches du jeu restent hors générateur même dans un groupe actif : zones à plafond protégé et petites zones (avant-bras, trapèzes, coiffe, dentelé, cou) : leur dose vient des fiches validées à la main. Dos large (grand_dorsal) activé le 27/11/2026 (balayage sans dépassement, HASAN_LATE_MUSCLES). */
export const HASAN_UPPER_EXCLUDED_MUSCLES: readonly string[] = ['avant_bras', 'trapezes', 'rhomboides', 'coiffe_des_rotateurs', 'dentele_anterieur', 'cou'];
/** Muscles principaux dont les fiches du jeu passent après toutes les fiches validées à la main du même plan (slots.ts, rankKey) : rotation et variété seulement, jamais le choix par défaut. */
export const HASAN_LATE_MUSCLES: readonly string[] = ['grand_dorsal'];
/** Même liste pour les muscles SECONDAIRES : la coiffe, le dentelé et le cou ne reçoivent aucun travail incident d'une fiche du jeu (cases de sécurité propres à ces zones). */
export const HASAN_UPPER_EXCLUDED_SECONDARY: readonly string[] = ['coiffe_des_rotateurs', 'dentele_anterieur', 'cou'];

/**
 * R-PLIO dans les programmes générés (knowledge/programmes-v3.md PV3-PLIO-1 à 5, D33 n° 1) : une séance de force avec jambes devient « mixte » :
 * sauts en tête (jambes fraîches), puis force des jambes en mode « jambes légères » (sport-legs-light.ts). PROVISOIRE / NON SOURCÉ (coach, kine).
 * Séries par exercice (liste fermée CREER_SEANCE.plio, 3 premiers) : intermédiaire 3 + 2 + 2 séries = 44 contacts + 10 d'échauffement = 54 (cas test D28,
 * départ 60) ; avancé 4 + 3 + 3 = 63 + 10 = 73 (départ 80). Débutant : aucun saut programmé (règle 23, D30 : version douce « Créer » seulement).
 */
export const PLIO_PROGRAM = {
  series: { intermediaire: [3, 2, 2], avance: [4, 3, 3] } as Record<'intermediaire' | 'avance', readonly number[]>,
  /** PV3-PLIO-1 (a) : le sport est un vrai objectif (rang 1 ou 2). */
  maxGoalRank: 2,
  /** PV3-PLIO-1 (c) / PV3-SPO-2 : à 3 séances de sport par semaine ou plus, aucun saut programmé (le sport charge déjà les jambes). */
  maxSportPerWeek: 2,
  /** PV3-PLIO-4 : au plus 3 exercices de jambes après les sauts. */
  maxLegExercises: 3,
  /** PV3-PLIO-4 : tags de matériel admis après les sauts (aucune charge). */
  legTags: ['poids_du_corps', 'tapis', 'chaise', 'mur', 'elastique', 'mini_bande'] as readonly string[],
  /** Séries de sauts minimales avant de retirer le bloc (R-PLIO condition 6 : on retire une série, jamais du repos). */
  minSeries: 5,
};
