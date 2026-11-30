// Contexte de génération : profil normalisé, matériel disponible (V-MAT), zones actives, historique.
import type { InjuryZone, Level } from '../data/model';
import { zoneLevel } from '../data/injury-rules';
import tagsJson from '../../knowledge/materiel-tags.json';
import {
  CAL11, CHARGEABLE_TAGS, DEFAULT_FAMILY, FIXED_LOAD_TAGS, DEFAULT_LEVEL, GOAL_FAMILY, GOALS_WITH_FONCTIONNEL, IMPLICIT_TAGS, NATIVE_GOALS,
  MACHINE_TAGS, OUTDOOR_TAGS, PREGNANCY, PREGNANCY_CASE_PRIORITY, PER_SIDE_VARIANT_IDS, UNILATERAL_MARKERS, UNILATERAL_WORDS, type Family,
} from './config';
import { dominantPlace, validDayPlaces } from './day-places';
import type { Fiche, FicheVariant, GeneratorInput, HistorySet } from './types';

export const LEVELS: readonly Level[] = ['debutant', 'intermediaire', 'avance'];
export const levelIdx = (l: Level): number => LEVELS.indexOf(l);
export const ZONES: readonly InjuryZone[] = ['cou', 'epaule', 'coude', 'poignet', 'dos', 'hanche', 'genou', 'cheville', 'cuisse', 'aine'];

/** Une « zone » active : vraie zone (niveau effectif 1-3) ou ligne Grossesse (V-GROS : traitée comme une zone de plus). */
export interface ZoneEntry {
  key: InjuryZone | 'grossesse';
  level: number;
  isG: boolean;
}

export interface HistoryInfo {
  /** Dernière charge faite sans douleur (null au poids du corps). */
  lastPainFreeLoadKg: number | null;
  lastAt: string;
}

export interface Ctx {
  level: Level;
  levelI: number;
  /** Famille de la dose (P-GROS : sante si grossesse). */
  family: Family;
  /** Famille de l'objectif, avant P-GROS. */
  goalFamily: Family;
  goalKey: string | null;
  ramene: boolean;
  pregnant: boolean;
  postPartum: boolean;
  place: 'maison' | 'salle' | 'dehors';
  available: Set<string>;
  specialiseForbidden: boolean;
  zones: ZoneEntry[];
  neckLevel: 0 | 1 | 2 | 3;
  neckShock: boolean;
  fichesById: Map<string, Fiche>;
  variantOwner: Map<string, Fiche>;
  /** Fiches admissibles pour les emplacements (V-ADM 1, 4, 5, 6 + filterByNeck). */
  history: Map<string, HistoryInfo>;
  dumbbells: number[];
  kettlebells: number[];
  habitual: Record<string, number>;
  favoris: Set<string>;
  masques: Set<string>;
  fonctionnelEnabled: boolean;
  gagnerDuTemps: boolean;
  /** D30 : accès à une salle (lieu « salle » ou réglage « j'ai accès à une salle ») : ouvre les tags de MACHINE_TAGS. */
  gym: boolean;
  /**
   * D33 (PV3-SALLE-1, T-D33-26a / 26d) : filtre « salle » actif seulement avec le réglage « j'ai accès à une salle » (le lieu « salle »
   * seul ne change rien, T-D33-26d) ; jamais en grossesse / post-partum (lecture prudente : on ne retire pas d'options douces).
   */
  salleFilter: boolean;
  /** D33 (PV3-PLAF-1, G4) : semaine allégée (3.5) : point d'extension, aucune semaine allégée de force n'existe dans le générateur. */
  lightWeek: boolean;
  /** D30 (§5.4) : « je peux sortir dehors ». */
  exterieur: boolean;
  /** Dépistage du cou répondu « Non, rien » (seule réponse qui autorise l'exercice de cou). */
  neckScreenOk: boolean;
  /** Plafonds relevés (13/11/2026) : séance du bas du corps réservée au cou ; le classement des emplacements y écarte les fiches lourdes d’épaules / trapèzes (CAL-12). */
  neckSafeLabels?: ReadonlySet<string>;
  /** Sports déclarés. */
  sports: string[];
  /** STR-ISO-0 / 1 : isolation possible pour ce profil (intermédiaire, avancé, ou débutant après l'exception). */
  isoOpen: boolean;
  /** STR-ISO-0 : débutant avant l'exception : le repli de jambes_3 / jambes_4 vers cheville_mollet est interdit. */
  calfFallbackForbidden: boolean;
  /** §5.1 (3) : reprise après une pause : ni saut ni course. */
  repriseActive: boolean;
  /** [kine 05/11/2026] Garde-fou D4 : ids de variantes D4 ouvertes par l'historique. */
  d4Open: Set<string>;
  /** CAL-11 : zones de blessure avec une gêne (même passée) mise à jour dans les 7 derniers jours, ou passée sans date connue (prudence). */
  recentPainZones: Set<InjuryZone>;
  /** Mémo de resolveFiche (dépend du contexte). */
  memo: Map<string, unknown>;
  /** Surcharges avec lesquelles ce contexte a été construit (pour le refaire avec un autre lieu : lieu par jour). */
  ov: CtxOverrides;
}

const ALL_TAGS: string[] = (tagsJson as { tags: { id: string }[] }).tags.map((t) => t.id);

/** V-MAT : implicites non décochés + tags cochés ; preset F non modifié = salle complète. */
/** Lieu par jour : ce qu'il y a chez la personne (preset salle : seulement les implicites et ses cases). */
export function homeTags(eq: GeneratorInput['equipment']): Set<string> {
  const implicit = IMPLICIT_TAGS.filter((t) => !eq.disabledImplicit.includes(t));
  return new Set([...implicit, ...eq.tags]);
}
/** Lieu par jour : jour de salle = salle complète (toutes les étiquettes) moins ce que la personne a décoché (`gymOff`). */
export function gymTags(eq: GeneratorInput['equipment']): Set<string> {
  const off = new Set(eq.gymOff ?? []);
  return new Set([...ALL_TAGS.filter((t) => !off.has(t)), ...homeTags(eq)]);
}

export function availableTags(eq: GeneratorInput['equipment']): Set<string> {
  if (eq.preset === 'F') return new Set(ALL_TAGS);
  const implicit = IMPLICIT_TAGS.filter((t) => !eq.disabledImplicit.includes(t));
  return new Set([...implicit, ...eq.tags]);
}

export const isChargeable = (v: FicheVariant): boolean => v.tags.some((t) => CHARGEABLE_TAGS.includes(t));
/** Porte une charge, chargeable ou fixe (gilet lesté, FIXED_LOAD_TAGS) : pour les restrictions « sans charge » et la réserve. */
export const carriesLoad = (v: FicheVariant): boolean => isChargeable(v) || v.tags.some((t) => FIXED_LOAD_TAGS.includes(t));
export function isUnilateral(v: Pick<FicheVariant, 'id' | 'nom'>): boolean {
  const s = ` ${v.id} ${v.nom} `.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[-,;:()'’]/g, ' ');
  return UNILATERAL_MARKERS.some((m) => s.includes(m)) || UNILATERAL_WORDS.some((w) => s.includes(` ${w} `));
}

/** Se fait un côté à la fois (une série = gauche puis droite) : unilatéral au sens du générateur, ou variante de PER_SIDE_VARIANT_IDS. */
export const isPerSideVariant = (v: Pick<FicheVariant, 'id' | 'nom'>): boolean => isUnilateral(v) || PER_SIDE_VARIANT_IDS.includes(v.id);

function buildHistory(h: HistorySet[] | undefined): Map<string, HistoryInfo> {
  const out = new Map<string, HistoryInfo>();
  const done = (h ?? []).filter((s) => s.completedAt).sort((a, b) => (a.completedAt! < b.completedAt! ? -1 : a.completedAt! > b.completedAt! ? 1 : 0));
  for (const s of done) {
    const prev = out.get(s.variantId);
    out.set(s.variantId, {
      lastAt: s.completedAt!,
      lastPainFreeLoadKg: s.pain ? (prev?.lastPainFreeLoadKg ?? null) : s.loadKg,
    });
  }
  return out;
}

/** CAL-11 : gêne non supprimée avec niveau >= 1 mise à jour il y a moins de 7 jours ; gêne passée sans date lisible : comptée (prudence). */
export function recentPain(injuries: readonly { zone: InjuryZone; level: number; active: boolean; deletedAt: string | null; updatedAt?: string }[], nowIso?: string): Set<InjuryZone> {
  const out = new Set<InjuryZone>();
  const now = nowIso ? Date.parse(nowIso) : Date.now();
  for (const i of injuries) {
    if (i.deletedAt || i.level < 1) continue;
    const t = i.updatedAt ? Date.parse(i.updatedAt) : NaN;
    if (Number.isNaN(t) || Number.isNaN(now)) {
      if (!i.active) out.add(i.zone);
    } else if (now - t < CAL11.painDays * 86400000) out.add(i.zone);
  }
  return out;
}

export interface CtxOverrides {
  zones?: ZoneEntry[];
  pregnant?: boolean;
  extraTags?: string[];
  /** Lieu d'un jour précis (lieu par jour) : remplace le lieu du profil pour construire les séances de ce jour. */
  place?: 'maison' | 'salle' | 'dehors';
}

export function buildCtx(input: GeneratorInput, ov: CtxOverrides = {}): Ctx {
  const p = input.profile;
  const level: Level = p.level ?? DEFAULT_LEVEL;
  const mainGoal = [...(input.goals ?? [])].sort((a, b) => a.rank - b.rank)[0]?.goalKey ?? null;
  // Objectif inconnu : famille sante (la plus douce), lecture prudente (docs/generateur-notes-dev.md).
  const goalFamily: Family = mainGoal ? (GOAL_FAMILY[mainGoal] ?? DEFAULT_FAMILY) : DEFAULT_FAMILY;
  const pregnantReal = p.pregnancy === 'enceinte' || p.pregnancy === 'post_partum';
  const pregnant = ov.pregnant ?? pregnantReal;
  // Lieu par jour : sans lieu imposé (progression, bibliothèque, création de séance), le contexte est « large » : le matériel de la salle s'il y a un jour de salle (une variante
  // possible un jour quelconque reste possible) ; le générateur impose le lieu de chaque jour (ov.place).
  const dp = validDayPlaces(p.dayPlaces);
  const dayMode = !!dp;
  const anyGym = !!dp?.includes('salle');
  const wide = dayMode && !ov.place;
  const place = ov.place ?? (dayMode ? dominantPlace(dp) : null) ?? p.place ?? (input.equipment.preset === 'F' ? 'salle' : 'maison');
  // Lieu par jour : le matériel du lieu du jour (salle complète moins les cases décochées ; maison = ce que la personne a chez elle).
  const available = dayMode
    ? (wide ? (anyGym ? new Set([...gymTags(input.equipment), ...homeTags(input.equipment)]) : homeTags(input.equipment)) : place === 'salle' ? gymTags(input.equipment) : homeTags(input.equipment))
    : availableTags(input.equipment);
  // Dehors : seulement ce qui se porte (poids du corps, élastique, charge légère) : ni machine, ni banc, ni barre.
  if (place === 'dehors') for (const t of [...available]) if (!OUTDOOR_TAGS.includes(t)) available.delete(t);
  for (const t of ov.extraTags ?? []) available.add(t);
  // machines-etiquettes.md §2 : machine guidée, poulie et machine de cardio masquées sans le lieu « salle » ni l'accès à une salle ;
  // retirées par défaut en grossesse / post-partum (G9, point 4 ; lecture prudente : les trois étiquettes).
  const gym = dayMode ? (wide ? anyGym : place === 'salle') : place === 'salle' || (place !== 'dehors' && !!p.salleAccess);
  // Lieu « maison » perso avec machines cochées (Mes lieux, avis kiné du 28/11/2026) : ces machines restent les jours de maison (jamais en grossesse /
  // post-partum) ; la règle 23 reste liée à la nature du lieu (specialiseForbidden ci-dessous inchangé).
  const homeMachines = dayMode && (wide || place === 'maison') ? new Set(input.equipment.homeMachines ?? []) : new Set<string>();
  if (!gym || pregnant) for (const t of MACHINE_TAGS) if (pregnant || !homeMachines.has(t)) available.delete(t);

  const injuries = (input.injuries ?? []).map((i) => ({ ...i, deletedAt: i.deletedAt ?? null, afterShock: i.afterShock ?? false }));
  let zones: ZoneEntry[] = [];
  for (const z of ZONES) {
    const l = zoneLevel(injuries, z);
    if (l > 0) zones.push({ key: z, level: l, isG: false });
  }
  let neckLevel = zoneLevel(injuries, 'cou');
  let neckShock = injuries.some((i) => i.zone === 'cou' && i.active && !i.deletedAt && i.afterShock);
  if (ov.zones) {
    zones = ov.zones.filter((z) => !z.isG);
    const cou = zones.find((z) => z.key === 'cou');
    neckLevel = (cou?.level ?? 0) as 0 | 1 | 2 | 3;
    neckShock = neckShock && !!cou;
  }
  if (pregnant) zones.push({ key: 'grossesse', level: PREGNANCY_CASE_PRIORITY, isG: true });

  const fichesById = new Map<string, Fiche>();
  const variantOwner = new Map<string, Fiche>();
  for (const f of input.fiches) {
    fichesById.set(f.id, f);
    for (const v of f.variantes) variantOwner.set(v.id, f);
  }
  const opts = input.options ?? {};
  return {
    level,
    levelI: levelIdx(level),
    family: pregnant ? PREGNANCY.family : goalFamily,
    goalFamily,
    goalKey: mainGoal,
    ramene: !!mainGoal && !NATIVE_GOALS.includes(mainGoal),
    pregnant,
    postPartum: p.pregnancy === 'post_partum',
    place,
    available,
    // Règle 23 (V-ADM 5) : jamais de matériel spécialisé à la maison ni pour un débutant.
    // Contexte « large » (sans lieu imposé : progression, création de séance) : matériel spécialisé jamais ouvert (règle 23, lecture prudente) ; seul le générateur l'ouvre un jour de salle.
    specialiseForbidden: wide || place !== 'salle' || level === 'debutant',
    zones,
    neckLevel,
    neckShock,
    fichesById,
    variantOwner,
    history: buildHistory(input.history),
    dumbbells: [...(input.equipment.dumbbellWeightsKg ?? [])].sort((a, b) => a - b),
    kettlebells: [...(input.equipment.kettlebellWeightsKg ?? [])].sort((a, b) => a - b),
    habitual: opts.habitualLoadsKg ?? {},
    favoris: new Set(opts.favoris ?? []),
    masques: new Set(opts.masques ?? []),
    fonctionnelEnabled: !!opts.ajouterFonctionnel || (goalFamily === 'sante' && !!mainGoal && GOALS_WITH_FONCTIONNEL.includes(mainGoal)),
    gagnerDuTemps: !!opts.gagnerDuTemps,
    gym,
    // 24/11/2026 : un jour en salle filtre aussi (plus de sac, d'élastique ni de bosu à la place d'une machine, d'une barre ou de haltères sur banc) ; décision du retour utilisateur « en salle, des exercices de salle ».
    salleFilter: (dayMode ? !wide && place === 'salle' : !!p.salleAccess || place === 'salle') && !pregnant,
    lightWeek: false,
    exterieur: !!p.exterieur,
    neckScreenOk: p.neckScreen === 'non',
    sports: [...(p.sports ?? [])],
    isoOpen: level !== 'debutant' || !!opts.isoDebutantOuverte,
    calfFallbackForbidden: level === 'debutant' && !opts.isoDebutantOuverte,
    repriseActive: !!opts.repriseActive,
    d4Open: new Set(opts.d4Open ?? []),
    recentPainZones: recentPain(injuries, opts.nowIso),
    memo: new Map(),
    ov,
  };
}
