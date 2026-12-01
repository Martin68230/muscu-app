// knowledge/intensification-au-sommet.md (coach 30/11/2026, PROVISOIRE) : au sommet (dernier cran de charge ou dernier échelon permis),
// quand la séance est nettement trop facile, l'app PROPOSE une technique pour rendre l'exercice plus dur SANS charge en plus, au choix de
// la personne (rien n'est appliqué, aucune charge ni série ne change). Les gels (douleur, symptôme, grossesse, plafond, reprise, séance
// manquée, débutant après un échec, superset) sont vérifiés par l'appelant AVANT ; ici : INT-15 (case de sécurité, technique, sauts) et
// INT-9 / INT-10 (série dégressive). Écartés : lest (INT-4, passe par les échelons), pyramides (INT-13), « plus de répétitions » au-delà
// de la fourchette (INT-5 / INT-17 : contraire à la règle C4 [kine] en vigueur, adaptation-regles.md).
import type { Level, SetLog } from '../data/model';
import { KETTLEBELL_TECHNIQUE_FICHES } from '../generator/config';
import { INTENSIFY } from './progression-config';

export type IntensKind = 'tempo' | 'pause' | 'degressive';
export interface IntensOption {
  kind: IntensKind;
  /** Libellé court du bouton. */
  label: string;
  /** Consigne affichée quand la personne choisit l'option. */
  text: string;
}

export interface IntensInput {
  level: Level;
  /** Fiche : les balistiques (swing…) n'ont aucune option (INT-1). */
  movementId: string;
  /** Schéma de la fiche (poussee_v, charniere, squat…) ; inconnu = lecture prudente (pas de dégressive avec poids libres). */
  schema?: string;
  /** Fiche technique (classes D3 / D4, plafonds techniques) : aucune proposition (INT-15). */
  technical: boolean;
  /** Exercice adapté par une case de sécurité (blessure) : aucune proposition (INT-15). */
  adapted: boolean;
  /** Superset : aucune proposition (INT-15 ; D26 charge fixe). */
  superset: boolean;
  /** Série de sauts : aucune proposition (INT-1, balistique). */
  jump: boolean;
  /** Étiquettes de matériel de la variante. */
  tags: readonly string[];
  /** Un bras ou une jambe à la fois : pas de dégressive (INT-9, unilatéral chargé). */
  perSide: boolean;
  /** Charge actuelle (null = poids du corps ou élastique sans charge). */
  loadKg: number | null;
  /** Charges disponibles pour cette variante. */
  loads: readonly number[];
  /** Poids du corps : une version plus facile de l'échelle existe (dégressive « mécanique », INT-16b). */
  easierVersion: boolean;
  /** Pendant l'étalonnage (première fois) : pas de dégressive, seulement tempo ou pause pour les séries restantes. */
  inSession: boolean;
}

export const INTENS_TEXT = {
  title: 'Tu es au plus dur de ce que permet ton matériel et c’est encore facile. Garde cette charge ; si tu veux, essaie une de ces options :',
  titleVersion: 'C’est la version la plus difficile prévue pour toi et c’est encore facile. Garde-la ; si tu veux, essaie une de ces options :',
  degressive: {
    label: 'Série dégressive',
    text: 'Sur ta dernière série seulement : quand tu as fini, pose le poids en contrôle (sans le lâcher), prends tout de suite le poids juste en dessous et continue ; arrête quand il te reste 1 à 2 répétitions. Une fois par semaine au plus pour ce muscle, et sur 2 exercices au plus par séance.',
    textVersion: 'Sur ta dernière série seulement : quand tu as fini, enchaîne sans pause avec la version plus facile et continue ; arrête quand il te reste 1 à 2 répétitions. Une fois par semaine au plus pour ce muscle, et sur 2 exercices au plus par séance.',
  },
  /** Coach 01/12/2026 (PROVISOIRE) : exercice à élastique, texte seulement (aucune valeur d'étirement) ; jamais pour un débutant (aucune option ne lui est proposée). */
  elastiqueAstuce: ' Avec l’élastique, tu peux aussi te placer un peu plus loin de l’ancrage ou le raccourcir, si l’élastique est intact, l’ancrage solide et que tu ne le lâches jamais d’un coup. Un double élastique n’est possible que si tu l’as dans Mon matériel.',
  note: 'C’est une suggestion : tu peux l’ignorer. Respire normalement, ne bloque jamais ta respiration, et arrête si tu as mal. Tension élevée ou problème cardiaque : demande l’avis de ton médecin avant ces options. Pour progresser encore, il faudra un poids plus lourd (Mon matériel) ou un autre exercice.',
} as const;

type Phase = 'descente' | 'montee' | 'retour' | 'effort';
type PausePos = 'bas' | 'haut' | null;
interface SchemaConsigne { phase: Phase; tempo: string; pause: PausePos; pauseText?: string }
const TEMPO_LABEL: Record<Phase, string> = { descente: 'Descente lente', montee: 'Montée lente', retour: 'Retour lent', effort: 'Effort lent' };
const PAUSE_LABEL = { bas: 'Pause en bas', haut: 'Pause en haut' } as const;
/** Ajouté à chaque consigne de tempo ou de pause (double progression, INT-18). */
const RESTART = ' Même poids, plus d’effort. Repars du bas de la fourchette de répétitions.';

/**
 * INT-20 (décision de l'utilisateur du 30/11/2026, table du coach, PROVISOIRE, choix par schéma NON SOURCÉ) : phase lente et position de
 * la pause par schéma de fiche. Charnière : aucune pause (avis kine §8) ; squat / fente avec barre : aucune pause (noPauseTags).
 */
export const SCHEMA_CONSIGNES: Readonly<Record<string, SchemaConsigne>> = {
  poussee_h: { phase: 'descente', tempo: 'Descends en comptant 3 secondes, puis pousse normalement.', pause: 'bas', pauseText: 'Arrête-toi 1 à 2 secondes en bas, juste avant de toucher, en continuant à respirer, puis pousse.' },
  poussee_v: { phase: 'descente', tempo: 'Redescends en comptant 3 secondes, puis pousse normalement vers le haut.', pause: 'bas', pauseText: 'Arrête-toi 1 à 2 secondes en bas, mains à hauteur des épaules, en continuant à respirer, puis pousse.' },
  tirage_h: { phase: 'retour', tempo: 'Tire normalement, puis laisse revenir en comptant 3 secondes.', pause: 'haut', pauseText: 'Garde 1 à 2 secondes le coude en arrière, omoplates serrées, en continuant à respirer, puis relâche lentement.' },
  tirage_v: { phase: 'descente', tempo: 'Tire normalement, puis redescends en comptant 3 secondes jusqu’aux bras presque tendus.', pause: 'haut', pauseText: 'Garde 1 à 2 secondes le haut du mouvement (menton près de la barre ou poignée près de la poitrine), en continuant à respirer, puis redescends lentement.' },
  charniere: { phase: 'descente', tempo: 'Descends en comptant 3 secondes en gardant le dos droit, puis remonte normalement.', pause: null },
  squat: { phase: 'descente', tempo: 'Descends en comptant 3 secondes, puis remonte normalement.', pause: 'bas', pauseText: 'Arrête-toi 1 à 2 secondes en bas, sans te relâcher, en continuant à respirer, puis remonte.' },
  fente: { phase: 'descente', tempo: 'Descends en comptant 3 secondes, puis remonte normalement.', pause: 'bas', pauseText: 'Arrête-toi 1 à 2 secondes en bas, genou arrière sans toucher le sol, en continuant à respirer, puis remonte.' },
  hanche_laterale: { phase: 'retour', tempo: 'Écarte normalement, puis reviens en comptant 3 secondes.', pause: 'haut', pauseText: 'Garde la jambe écartée 1 à 2 secondes, en continuant à respirer, puis reviens lentement.' },
  cheville_mollet: { phase: 'descente', tempo: 'Monte normalement, puis redescends en comptant 3 secondes.', pause: 'haut', pauseText: 'Reste 1 à 2 secondes sur la pointe des pieds, en continuant à respirer, puis redescends lentement.' },
  rotation: { phase: 'effort', tempo: 'Tourne en comptant 3 secondes, sans élan, puis reviens en contrôle.', pause: null },
  anti_rotation: { phase: 'montee', tempo: 'Pousse les mains devant toi en comptant 3 secondes, sans laisser le buste tourner.', pause: 'haut', pauseText: 'Garde les bras tendus devant toi 1 à 2 secondes, buste face à l’avant, en continuant à respirer, puis ramène.' },
};
/** INT-20 : schéma inconnu (pas de pause). */
const DEFAULT_CONSIGNE: SchemaConsigne = { phase: 'effort', tempo: 'Fais la phase de l’effort lentement, en comptant 3 secondes.', pause: null };
/** INT-20 : schémas sans option (maintiens, portés, mobilité, cardio, sauts). */
const NO_OPTION_SCHEMAS: readonly string[] = ['gainage', 'porte', 'mobilite', 'cardio', 'saut'];

/** INT-14 : toutes les séries sans douleur, au haut de la fourchette ou au-dessus, à réserve 4+ (le côté faible décide). */
export function intensSignal(sets: readonly Pick<SetLog, 'reps' | 'rir' | 'pain'>[], repsMax: number): boolean {
  return sets.length > 0 && sets.every((s) => !s.pain && s.reps !== null && s.reps >= repsMax && s.rir !== null && s.rir !== undefined && s.rir >= INTENSIFY.minRir);
}

/** Options proposées, dans l'ordre INT-16 / INT-16b (tempo, pause, dégressive) ; liste vide = rien à proposer. */
export function intensifyOptions(i: IntensInput): IntensOption[] {
  if (i.technical || i.adapted || i.superset || i.jump || KETTLEBELL_TECHNIQUE_FICHES.includes(i.movementId)) return [];
  if (i.schema !== undefined && NO_OPTION_SCHEMAS.includes(i.schema)) return [];
  const c = (i.schema !== undefined ? SCHEMA_CONSIGNES[i.schema] : undefined) ?? DEFAULT_CONSIGNE;
  const has = (tags: readonly string[]) => i.tags.some((t) => tags.includes(t));
  // [kine 30/11] poids libres (haltères, kettlebell) : au-dessus de la tête, charnière, squat, fente, rowing penché -> pas de dégressive ;
  // charnière -> pas de pause non plus (position étirée qui charge le dos). Schéma inconnu : lecture prudente.
  const free = has(INTENSIFY.freeWeightTags);
  const riskySchema = free && (i.schema === undefined || INTENSIFY.noDropFreeSchemas.includes(i.schema));
  const out: IntensOption[] = [{ kind: 'tempo', label: TEMPO_LABEL[c.phase], text: c.tempo + RESTART }];
  if (c.pause && c.pauseText && !has(INTENSIFY.noPauseTags)) out.push({ kind: 'pause', label: PAUSE_LABEL[c.pause], text: c.pauseText + RESTART });
  // INT-8 : jamais débutant ; INT-9 : matériel simple, jamais unilatéral chargé ni barre / traction / suspension ; INT-10 : cran inférieur utile.
  if (i.level === 'debutant' || i.inSession || i.perSide || riskySchema || has(INTENSIFY.noDropTags)) return out;
  if (i.loadKg !== null) {
    const cur = i.loadKg;
    const lower = [...i.loads].filter((l) => l < cur).sort((a, b) => b - a)[0];
    const ok = cur > 0 && lower !== undefined && lower >= cur * INTENSIFY.dropMinRatio - 1e-9 && lower <= cur * INTENSIFY.dropMaxRatio + 1e-9;
    if (ok && has(INTENSIFY.dropTags)) out.push({ kind: 'degressive', label: INTENS_TEXT.degressive.label, text: INTENS_TEXT.degressive.text });
  } else if (i.easierVersion) out.push({ kind: 'degressive', label: INTENS_TEXT.degressive.label, text: INTENS_TEXT.degressive.textVersion });
  return out;
}
