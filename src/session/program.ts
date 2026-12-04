// Programme actif et séance du jour (F5). Appelle le générateur v1 (pur), enregistre le résultat dans la table `programs`
// (un seul programme actif) et le régénère seulement quand les entrées changent (empreinte `inputsHash`).
import { list, create, update, get, softDelete, listTrusted } from '../data/repo';
import { resolveEquipment } from '../data/place-presets';
import type { Injury, PlannedExercise, Program, ProgramDay, SetLog, WorkoutSession, NewRow } from '../data/model';
import { BLOCK_WEEKS, ISOLATION, LIGHT_SPLIT_MAX_FORCE, MIN_GAP_DAYS } from '../generator/config';
import { conflicts, generateProgram, isCardioDay, toLightDays, toProgramDays } from '../generator';
import type { Fiche, GeneratorInput, GenerateResult, GenMessage, GenProgram, HistorySet } from '../generator/types';
import { d4OpenVariants } from './adaptation';
import { recentPain } from '../generator/context';

/** À changer quand les règles du générateur changent : force la régénération chez tout le monde. */
export const GENERATOR_VERSION = 'v1.9'; // v1.9 (CAL-11 / CAL-12) : compléments PUSH / HAUT, critère du cou durci; v1.8 (D34) : variété (attribution des fiches à l'échelle de la semaine, PV3-VAR-1, 2, 6), rotation des accessoires sur deux jeux (semaines impaires / paires, PV3-VAR-4), supersets par jeu, indicateur penurieVariete ; v1.7 (D33) : plafond 12, cardio par défaut en perte de gras, filtre salle, isolation par liste fermée ; v1.6 (D32) : limites de dose des fiches (réserve, séries, haltères légers), surfaces instables en réserve >= 2, paires retentées après l'ajout d'emplacements, message de cardio corrigé ; v1.5 (D30 / D31) : plafonds de cardio par objectif, option « Ajouter une séance de cardio ? », séance de sport, sauts (5.2), extérieur, accès à une salle, isolation (STR-ISO), cardio doux du jour léger ; v1.4 (D25) : 1 à 6 jours (haut / bas, push / pull / legs, jours légers), cardio par rang, SUP-10, option « gagner du temps » ; v1.3 (D26) : core (plancher, familles, CORE-ORD-4) et supersets (SUP-0 à SUP-9) ; v1.2 (B4) : cardio
export const PROGRAM_TEMPLATE_KEY = 'generateur-v1';
const DAY_MS = 24 * 3600 * 1000;

// ----- Empreinte stable des entrées -----
/** Hachage 53 bits (cyrb53) : rapide, sans dépendance. Sert à détecter un changement, pas à protéger quoi que ce soit. */
export function hashString(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

const sortedNums = (a: readonly number[] | undefined): number[] => [...(a ?? [])].sort((x, y) => x - y);
const sortedStrs = (a: readonly string[] | undefined): string[] => [...(a ?? [])].sort();

/** Représentation canonique des entrées qui décident du programme (ni l'historique, ni les fiches elles-mêmes). */
const recentPainList = (input: GeneratorInput): string[] =>
  [...recentPain((input.injuries ?? []).map((i) => ({ ...i, deletedAt: i.deletedAt ?? null })), input.options?.nowIso)].sort();

const sportSig = (plan: NonNullable<GeneratorInput['profile']['sportPlan']>): string[] =>
  plan.map((e) => [e.sport, e.perWeek ?? '', sortedNums(e.weekdays).join(''), e.matchWeekday ?? '', e.jumps ? 1 : 0, e.overhead ? 1 : 0, e.habitualEffort ?? ''].join(':')).sort();

function canonical(input: GeneratorInput, fichesSig: string): unknown {
  const p = input.profile;
  const eq = input.equipment;
  return {
    gen: GENERATOR_VERSION,
    fiches: fichesSig,
    profile: [
      p.level ?? null, p.daysPerWeek ?? null, sortedNums(p.blockedWeekdays), p.sessionDurationMin ?? null, p.place ?? null, p.pregnancy ?? null,
      !!p.salleAccess, !!p.exterieur, p.neckScreen ?? null, sortedStrs(p.sports),
    ],
    // Lieu par jour : seulement s'il est choisi (les programmes existants ne sont pas régénérés pour rien).
    ...(p.dayPlaces?.length === 7 ? { dayPlaces: p.dayPlaces } : {}),
    // Lieu par jour : seulement s'il est choisi (les programmes existants ne sont pas régénérés pour rien).
    ...(p.dayPlaces?.length === 7 ? { dayPlaces: p.dayPlaces } : {}),
    // « Mon sport » : seulement si un sport est déclaré (les programmes existants ne sont pas régénérés pour rien).
    ...(p.sportPlan?.length ? { sport: sportSig(p.sportPlan) } : {}),
    equipment: [eq.preset, sortedStrs(eq.tags), sortedStrs(eq.disabledImplicit), sortedNums(eq.dumbbellWeightsKg), sortedNums(eq.kettlebellWeightsKg), sortedNums(eq.platesKg)],
    // Salle : matériel décoché (seulement s'il y en a ; les programmes existants ne sont pas régénérés pour rien).
    ...(eq.gymOff?.length ? { gymOff: sortedStrs(eq.gymOff) } : {}),
    // Mes lieux : machines d'un lieu maison (seulement s'il y en a).
    ...(eq.homeMachines?.length ? { homeMachines: sortedStrs(eq.homeMachines) } : {}),
    // CAL-11 : zones à douleur récente (7 jours, même passée) ; vide dans la plupart des cas, l'empreinte ne change alors que si l'ensemble change.
    ...(recentPainList(input).length ? { recentPain: recentPainList(input) } : {}),
    injuries: (input.injuries ?? [])
      .filter((i) => i.active && !i.deletedAt)
      .map((i) => `${i.zone}:${i.level}:${i.afterShock ? 1 : 0}`)
      .sort(),
    goals: (input.goals ?? []).map((g) => `${g.rank}:${g.goalKey}`).sort(),
    options: input.options
      ? [
          !!input.options.gagnerDuTemps, !!input.options.ajouterFonctionnel, Object.entries(input.options.habitualLoadsKg ?? {}).sort(), sortedStrs(input.options.favoris),
          sortedStrs(input.options.masques), input.options.seanceCardio ?? null, !!input.options.isoDebutantOuverte, !!input.options.repriseActive,
          // Ajouté seulement s'il est non vide : les programmes existants ne sont pas régénérés pour rien.
          ...(input.options.d4Open?.length ? [sortedStrs(input.options.d4Open)] : []),
        ]
      : null,
  };
}

/** Signature légère des fiches : nombre, ids, statuts (un changement de la base de fiches régénère le programme). */
export function fichesSignature(fiches: readonly Fiche[]): string {
  return `${fiches.length}:${hashString(fiches.map((f) => `${f.id}/${f.statut}/${f.variantes.length}`).sort().join('|'))}`;
}

export function computeInputsHash(input: GeneratorInput): string {
  return hashString(JSON.stringify(canonical(input, fichesSignature(input.fiches))));
}

export function computeEquipmentHash(input: GeneratorInput): string {
  return hashString(JSON.stringify((canonical(input, '') as { equipment: unknown }).equipment));
}

// ----- Lecture des entrées dans IndexedDB -----
/** Séries de travail terminées -> historique du générateur (charge de départ, étalonnage). */
export function historyFromSets(sets: readonly SetLog[]): HistorySet[] {
  return sets
    .filter((s) => s.completedAt && !s.isWarmup)
    .map((s) => ({ variantId: s.variantId, loadKg: s.loadKg, completedAt: s.completedAt, pain: s.pain, echelon: s.echelon ?? null }));
}

export interface LoadedInput {
  input: GeneratorInput;
  profileComplete: boolean;
}

export async function loadGeneratorInput(fiches: Fiche[]): Promise<LoadedInput | null> {
  const [profile] = await list('profile');
  const [equipment] = await list('equipment');
  if (!profile || !equipment) return null;
  // Préréglages de lieu (28/11/2026) : résolus en matériel maison / salle déjà lu par le générateur (matériel commun si plusieurs lieux de même nature).
  const eqR = resolveEquipment(profile, equipment);
  const [injuries, goals, sets, sessions] = await Promise.all([list('injuries'), list('goals'), listTrusted('sets'), listTrusted('sessions')]);
  const input: GeneratorInput = {
    profile: {
      level: profile.level,
      daysPerWeek: profile.daysPerWeek,
      blockedWeekdays: profile.blockedWeekdays,
      sessionDurationMin: profile.sessionDurationMin,
      place: profile.place ?? null,
      ...(profile.dayPlaces?.length === 7 ? { dayPlaces: profile.dayPlaces } : {}),
      pregnancy: profile.pregnancy ?? null,
      salleAccess: !!profile.salleAccess,
      exterieur: !!profile.exterieur,
      neckScreen: profile.neckScreen,
      sports: profile.sports ?? [],
      ...(profile.sportPlan?.length ? { sportPlan: profile.sportPlan } : {}),
    },
    equipment: {
      preset: equipment.preset,
      tags: eqR.tags,
      disabledImplicit: eqR.disabledImplicit,
      dumbbellWeightsKg: equipment.dumbbellWeightsKg,
      kettlebellWeightsKg: equipment.kettlebellWeightsKg,
      platesKg: equipment.platesKg ?? [],
      ...(eqR.gymOff?.length ? { gymOff: eqR.gymOff } : {}),
      ...(eqR.homeMachines?.length ? { homeMachines: eqR.homeMachines } : {}),
    },
    injuries: injuries.map((i) => ({ zone: i.zone, level: i.level, active: i.active, deletedAt: i.deletedAt, afterShock: i.afterShock, updatedAt: i.updatedAt })),
    goals: goals.map((g) => ({ goalKey: g.goalKey, rank: g.rank })),
    fiches,
    history: historyFromSets(sets),
    // Option « Gagner du temps » (core-et-supersets.md §12) : réglage du profil, éteint par défaut.
    options: {
      gagnerDuTemps: !!profile.gagnerDuTemps,
      ...(profile.seanceCardio !== undefined ? { seanceCardio: profile.seanceCardio } : {}),
      isoDebutantOuverte: profile.level === 'debutant' && isoBeginnerOpen(sessions, sets, profile.daysPerWeek ?? 0, Date.now()),
      repriseActive: !!profile.reprise?.actif,
      // [kine 05/11/2026] Garde-fou D4 : variantes ouvertes par 2 séances au haut du D3 voisin (sinon aucune D4).
      d4Open: d4OpenVariants({
        fiches, sets, sessions,
        allowed: profile.level === 'avance' && !profile.pregnancy && !profile.reprise?.actif,
      }),
    },
  };
  return { input, profileComplete: !!profile.profileCompletedAt };
}

/**
 * STR-ISO-1 (structure-programmes.md §2.4, lecture prudente de `dev`) : exception du débutant en prise de muscle. Ouverte seulement si
 * (1) la première séance de force terminée date d'au moins 8 semaines, (2) au moins 80 % des séances de force prévues sur les 8 dernières
 * semaines sont faites (prévues = jours par semaine x 8, sans les séances de cardio), (3) aucune série avec douleur dans les 7 derniers
 * jours, (4) aucune pause de plus de 4 semaines (STR-ISO-5) : au moins une séance de force dans les 28 derniers jours.
 */
export function isoBeginnerOpen(sessions: readonly WorkoutSession[], sets: readonly SetLog[], daysPerWeek: number, nowMs: number): boolean {
  if (daysPerWeek < ISOLATION.minDays) return false;
  const force = sessions.filter((s) => s.status === 'faite' && s.endedAt && !s.deletedAt && !(s.plan && isCardioDay(s.plan)));
  if (!force.length) return false;
  const ends = force.map((s) => Date.parse(s.endedAt!)).filter(Number.isFinite);
  const base = ISOLATION.beginnerBaseWeeks * 7 * DAY_MS;
  if (nowMs - Math.min(...ends) < base) return false;
  if (!ends.some((t) => nowMs - t <= ISOLATION.pauseWeeks * 7 * DAY_MS)) return false;
  const done = ends.filter((t) => nowMs - t <= base).length;
  // STR-REP-6 : un débutant fait au plus 4 séances de force par semaine (jours légers au-delà).
  if (done < ISOLATION.beginnerDoneRatio * Math.min(daysPerWeek, LIGHT_SPLIT_MAX_FORCE) * ISOLATION.beginnerBaseWeeks) return false;
  return !sets.some((x) => x.pain && x.completedAt && nowMs - Date.parse(x.completedAt) <= 7 * DAY_MS);
}

// ----- Programme actif -----
export async function getActiveProgram(): Promise<Program | undefined> {
  const programs = (await list('programs')).filter((p) => p.active);
  // En cas d'anomalie (deux actifs), le plus récent gagne.
  return programs.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
}

const PROGRAM_NAME: Record<string, string> = {
  corps_entier: 'Programme corps entier',
  haut_bas: 'Programme haut / bas',
  haut_bas_ppl: 'Programme haut / bas et poussée, tirage, jambes',
  push_pull_legs: 'Programme poussée, tirage, jambes',
};

function toStoredProgram(gen: GenProgram, hash: string, todayIso: string): NewRow<'programs'> {
  const days: ProgramDay[] = toProgramDays(gen);
  return {
    templateKey: PROGRAM_TEMPLATE_KEY,
    name: PROGRAM_NAME[gen.split] ?? 'Programme corps entier',
    split: gen.split,
    startDate: todayIso,
    weeks: gen.weeks ?? BLOCK_WEEKS,
    active: true,
    days,
    inputsHash: hash,
    generatorVersion: GENERATOR_VERSION,
    explanation: [...gen.explanation],
    messages: gen.messages.map((m: GenMessage) => ({ id: m.id, text: m.text, ...(m.session ? { session: m.session } : {}) })),
    durationMin: gen.targetMin,
    family: gen.family,
    lightDays: toLightDays(gen),
    cardioOption: gen.cardioOption ?? null,
  };
}

export type EnsureResult =
  | { ok: true; program: Program; regenerated: boolean }
  | { ok: false; code: 'PROFIL' | 'HORS' | 'JOURS2' | 'PRO' | 'IMPOS'; messages: GenMessage[] };

/**
 * Programme à jour pour le profil actuel. Si l'empreinte des entrées n'a pas changé, le programme enregistré est rendu tel quel
 * (aucun calcul). Sinon : régénération, ancien programme désactivé (gardé : l'historique s'y réfère). Si le générateur refuse
 * (1 ou 4-6 jours, jours libres trop proches…), l'ancien programme est désactivé aussi : pas de programme périmé.
 */
export async function ensureActiveProgram(fiches: Fiche[], opts: { force?: boolean; todayIso?: string } = {}): Promise<EnsureResult> {
  const loaded = await loadGeneratorInput(fiches);
  if (!loaded || !loaded.profileComplete) return { ok: false, code: 'PROFIL', messages: [] };
  const hash = computeInputsHash(loaded.input);
  const active = await getActiveProgram();
  if (active && !opts.force && active.inputsHash === hash) return { ok: true, program: active, regenerated: false };

  const result: GenerateResult = generateProgram(loaded.input);
  for (const p of (await list('programs')).filter((x) => x.active)) await update('programs', p.id, { active: false });
  if (!result.ok) return { ok: false, code: result.code, messages: result.messages };
  const today = opts.todayIso ?? new Date().toISOString().slice(0, 10);
  const equipmentHash = computeEquipmentHash(loaded.input);
  // Le matériel a changé depuis le programme précédent (seulement si celui-ci connaissait son matériel) : message à l'accueil.
  const equipmentChanged = !!active?.equipmentHash && active.equipmentHash !== equipmentHash;
  const program = await create('programs', { ...toStoredProgram(result.program, hash, today), equipmentHash, equipmentChanged });
  // SM-21 : les jours décalés en attente de l'ancien programme disparaissent ; reportée, sautée et faite restent à l'historique.
  for (const s of await listTrusted('sessions')) {
    if (s.status === 'prevue' && s.dejaDecalee && s.programId !== program.id) await softDelete('sessions', s.id);
  }
  return { ok: true, program, regenerated: true };
}

// ----- Rampe du cardio du débutant (cardio-regles.md §3.4 f) -----
/** Semaine du programme (1 = la semaine du début), comptée en jours calendaires depuis `startDate`. */
export function programWeek(program: Pick<Program, 'startDate'>, nowMs: number): number {
  const [y, m, d] = (program.startDate ?? '').slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return 1;
  const now = new Date(nowMs);
  const days = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, d)) / DAY_MS);
  return days < 0 ? 1 : Math.floor(days / 7) + 1;
}
/** D34 (PV3-VAR-5 (d), avis du kiné du 31/10/2026) : durée du gel de la rotation après une douleur ou une zone passée au niveau >= 1 (NON SOURCÉ). */
export const ROTATION_FREEZE_DAYS = 14;
/** Gel de la rotation : dernière douleur (ms) par fiche dans les 14 derniers jours ; `all` : une zone est passée au niveau >= 1 depuis moins de 14 jours. */
export interface RotationFreeze {
  painAt: Map<string, number>;
  all: boolean;
}
export function rotationFreeze(sets: readonly SetLog[], injuries: readonly Injury[], nowMs: number): RotationFreeze {
  const within = (t: number) => Number.isFinite(t) && nowMs - t <= ROTATION_FREEZE_DAYS * DAY_MS;
  const painAt = new Map<string, number>();
  for (const s of sets) {
    if (!s.pain || s.deletedAt) continue;
    const t = Date.parse(s.completedAt ?? s.updatedAt ?? s.createdAt);
    if (within(t)) painAt.set(s.movementId, Math.max(painAt.get(s.movementId) ?? -Infinity, t));
  }
  // Lecture restrictive : toute zone active au niveau >= 1 modifiée depuis moins de 14 jours gèle TOUTES les rotations (pas seulement
  // les emplacements de cette zone) ; le programme est de toute façon régénéré quand le profil de blessures change.
  const all = injuries.some((i) => !i.deletedAt && i.active && i.level >= 1 && within(Date.parse(i.updatedAt)));
  return { painAt, all };
}

/**
 * Copie jouable du jour pour la semaine `week` du programme : sans les exercices prévus « à partir de la semaine N » quand la semaine
 * est plus petite ; D34 (PV3-VAR-4) : semaines paires = jeu 2 (`alt`), semaines impaires = jeu 1 (semaine 3 = semaine 1). Gel (PV3-VAR-5 d) :
 * un emplacement dont une des deux fiches a été douloureuse depuis moins de 14 jours garde la fiche signalée en dernier (retour par la
 * version plus douce de la même fiche, jamais une fiche neuve) ; `freeze.all` : jeu 1 partout. Une paire n'est gardée que si ses deux
 * membres viennent du même jeu. La copie n'a plus de champ `alt` (rien à refaire ; une reprise douce s'applique ensuite sur elle).
 */
export function withProgramWeek(day: ProgramDay, week: number, freeze?: RotationFreeze | null): ProgramDay {
  if (!day.exercises.some((e) => (e.fromWeek && e.fromWeek > week) || e.alt)) return day;
  const even = week % 2 === 0;
  const src: number[] = [];
  const exercises: PlannedExercise[] = [];
  for (const e of day.exercises) {
    if (e.fromWeek && e.fromWeek > week) continue;
    const { alt, ...base } = e;
    if (!alt) {
      exercises.push(base);
      src.push(0);
      continue;
    }
    let useAlt = even;
    if (alt.movementId !== base.movementId) {
      if (freeze?.all) useAlt = false;
      else {
        const pa = freeze?.painAt.get(alt.movementId) ?? -Infinity;
        const pb = freeze?.painAt.get(base.movementId) ?? -Infinity;
        if (pa > -Infinity || pb > -Infinity) useAlt = pa > pb;
      }
    }
    const { alt: _drop, ...a } = alt;
    void _drop;
    exercises.push(useAlt ? a : base);
    src.push(useAlt ? 2 : 1);
  }
  const groups = new Map<string, number[]>();
  exercises.forEach((e, i) => e.supersetGroup && groups.set(e.supersetGroup, [...(groups.get(e.supersetGroup) ?? []), i]));
  for (const idx of groups.values()) {
    const kinds = new Set(idx.map((i) => src[i]).filter((k) => k !== 0));
    if (idx.length >= 2 && kinds.size <= 1) continue;
    for (const i of idx) exercises[i] = { ...exercises[i], supersetGroup: null };
  }
  return { ...day, exercises };
}

// ----- SUP-10 : séance de musculation planifiée la veille -----
const keyOfDate = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/**
 * SUP-10 (core-et-supersets.md §13, définition de « la veille ») : muscles principaux de la (ou des) séance(s) de musculation planifiée(s)
 * le jour calendaire précédent `todayKey`, après replanification. Lecture prudente : la séance du jour de la semaine type ET toute séance
 * de ce programme datée de la veille (faite, en cours, décalée…) comptent ensemble. Séance de cardio dédié : ne compte pas. Veille avant le
 * début du programme : [] (première séance, aucune contrainte). Un exercice dont les muscles sont illisibles : null (doute, pas de paire).
 */
export function veilleMuscles(
  program: Program, sessions: readonly WorkoutSession[], todayKey: string, mainMusclesOf: (ex: ProgramDay['exercises'][number]) => string[] | null,
): string[] | null {
  const [y, m, d] = todayKey.split('-').map(Number);
  if (!y || !m || !d) return null;
  const prev = new Date(y, m - 1, d - 1);
  const prevKey = keyOfDate(prev);
  if (prevKey < (program.startDate ?? '').slice(0, 10)) return [];
  const weekday = (prev.getDay() + 6) % 7;
  const daysYesterday: ProgramDay[] = program.days.filter((x) => x.weekday === weekday);
  for (const s of sessions) {
    if (s.deletedAt || s.programId !== program.id) continue;
    const when = (s.startedAt ? keyOfDate(new Date(s.startedAt)) : null) ?? s.plannedDate?.slice(0, 10);
    if (when !== prevKey && s.plannedDate?.slice(0, 10) !== prevKey) continue;
    const day = s.plan ?? (s.programDayIndex !== null ? program.days[s.programDayIndex] : undefined);
    if (!day) return null;
    daysYesterday.push(day);
  }
  const out = new Set<string>();
  for (const day of daysYesterday) {
    if (isCardioDay(day)) continue;
    for (const ex of day.exercises) {
      if (ex.role === 'cardio') continue;
      const ms = mainMusclesOf(ex);
      if (ms === null) return null;
      ms.forEach((x) => out.add(x));
    }
  }
  return [...out];
}

// ----- Séance du jour -----
const localKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export interface NextSession {
  dayIndex: number;
  day: ProgramDay;
  /** Moins de 48 h depuis la fin de la dernière séance : avertissement (la personne reste libre). */
  tooSoon: boolean;
  /** Heure (ms) à partir de laquelle 48 h sont passées, ou null. */
  availableAtMs: number | null;
  /** Le jour de la semaine prévu pour cette séance est aujourd'hui. */
  scheduledToday: boolean;
}

/**
 * Prochaine séance : la suivante dans l'ordre A, B, C après la dernière séance FAITE ou SAUTÉE par choix (« Sauter », « Je ne me
 * sens pas bien » : seance-manquee-v1.md SM-18) de ce programme (rotation V-ROT : même semaine type tout le bloc, pas de séance
 * double). Clé de tri : `decidedAt ?? endedAt ?? startedAt ?? plannedDate`. Une séance abandonnée, interrompue ou reportée
 * n'avance pas la rotation. Les 48 h ne comptent que les séances faites.
 */
export function nextSession(program: Program, sessions: readonly WorkoutSession[], nowMs: number): NextSession | null {
  const n = program.days.length;
  if (!n) return null;
  // Rotation et 48 h sur les séances de TOUS les programmes (un programme régénéré ne remet pas la rotation à zéro).
  const mine = sessions.filter((s) => !s.deletedAt);
  const dayOf = (s: WorkoutSession): ProgramDay | undefined =>
    s.plan ?? (s.programId === program.id && s.programDayIndex !== null ? program.days[s.programDayIndex] : undefined);
  const dayKey = (d: ProgramDay | undefined) => (d ? `${d.sessionType ?? 'CE'}|${d.label}` : '');
  const sortKey = (s: WorkoutSession) => s.decidedAt ?? s.endedAt ?? s.startedAt ?? s.plannedDate;
  const byKey = (a: WorkoutSession, b: WorkoutSession) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0);
  const rotation = mine
    // D28 : une séance créée à la demande (hors programme) n'avance jamais la rotation A, B, C.
    .filter((s) => !s.created && (s.status === 'faite' || (s.status === 'sautee' && (s.endReason === 'renonce' || s.endReason === 'pas_bien'))))
    .sort(byKey);
  const done = mine.filter((s) => s.status === 'faite').sort(byKey);
  const last = rotation[rotation.length - 1];
  let dayIndex = 0;
  if (last && last.programDayIndex !== null) {
    if (last.programId === program.id) dayIndex = (last.programDayIndex + 1) % n;
    else {
      // Programme régénéré : on retrouve le même type de séance dans le programme actif, puis on prend la suivante.
      const key = dayKey(last.plan ?? undefined);
      const at = key ? program.days.findIndex((d) => dayKey(d) === key) : -1;
      dayIndex = at >= 0 ? (at + 1) % n : (last.programDayIndex + 1) % n;
      // Jamais la séance qui vient d'être faite deux fois de suite.
      if (n > 1 && key && dayKey(program.days[dayIndex]) === key) dayIndex = (dayIndex + 1) % n;
    }
  }
  const day = program.days[dayIndex];
  // 48 h entre deux séances de musculation (V-JOURS) ; une séance de cardio dédiée (B4, effort modéré) n'attend pas et ne
  // compte pas comme séance de musculation (cardio-regles.md §3.6 : le cardio modéré reste permis).
  const isMuscu = (s: WorkoutSession) => {
    const d = dayOf(s);
    return !d || !isCardioDay(d);
  };
  const lastMuscu = [...done].reverse().find(isMuscu);
  const endedMs = lastMuscu ? Date.parse(lastMuscu.endedAt ?? lastMuscu.startedAt ?? lastMuscu.plannedDate) : NaN;
  // D25 (STR-REP-8) : les 48 h ne valent qu'entre deux séances qui chargent un même grand groupe (haut puis bas le lendemain : permis).
  // Séance précédente illisible (sans type ni plan) : comme le corps entier (lecture prudente).
  const lastDay = lastMuscu ? dayOf(lastMuscu) : undefined;
  const typeLabel = (d: ProgramDay | undefined) => (d?.sessionType && d.sessionType !== 'CE' ? `${d.sessionType}-A` : 'A');
  const shares = conflicts(typeLabel(lastDay), typeLabel(day));
  const availableAtMs = !isCardioDay(day) && shares && Number.isFinite(endedMs) ? endedMs + MIN_GAP_DAYS * DAY_MS : null;
  const now = new Date(nowMs);
  const weekdayToday = (now.getDay() + 6) % 7;
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  // SM-D2 : un jour décalé (ligne N `prevue`) pour cette séance aujourd'hui compte comme « prévue aujourd'hui ».
  const shiftedToday = mine.some((s) => s.programId === program.id && s.status === 'prevue' && s.dejaDecalee && s.programDayIndex === dayIndex && s.plannedDate === todayKey);
  return {
    dayIndex,
    day,
    tooSoon: availableAtMs !== null && nowMs < availableAtMs,
    availableAtMs,
    // Jour de séance du calendrier (rotation : la prochaine séance prend le prochain jour prévu, voir projectedDaysFor) : prévue
    // aujourd'hui si aujourd'hui est un jour de séance du programme et qu'aucune séance n'est déjà faite aujourd'hui.
    scheduledToday: day.weekday === weekdayToday || shiftedToday || (!done.some((s) => !s.created && localKey(new Date(s.endedAt ?? s.startedAt ?? s.plannedDate)) === todayKey) &&program.days.some((d) => d.weekday === weekdayToday)),
  };
}

/**
 * Séances prévues un jour donné, à partir d'aujourd'hui, DANS L'ORDRE DE LA ROTATION (même source que l'accueil : `nextSession`).
 * Cause du décalage accueil / calendrier : l'accueil suit la rotation (la prochaine séance non faite), le calendrier plaçait chaque
 * séance sur son jour de semaine d'origine. Ici, les jours de séance à venir (aujourd'hui compris, sauf si une séance est déjà faite
 * aujourd'hui) reçoivent les séances dans l'ordre : le premier jour prévu = la séance de l'accueil, le suivant = celle d'après, etc.
 * `null` : date passée ou aujourd'hui déjà fait (le calendrier garde alors le jour de semaine d'origine).
 */
export function projectedDaysFor(program: Program, sessions: readonly WorkoutSession[], nowMs: number, date: string): ProgramDay[] | null {
  const n = program.days.length;
  const next = nextSession(program, sessions, nowMs);
  if (!n || !next) return null;
  const key = localKey;
  const now = new Date(nowMs);
  const todayKey = key(now);
  if (date < todayKey) return null;
  const doneToday = sessions.some((s) => !s.deletedAt && s.status === 'faite' && !s.created && key(new Date(s.endedAt ?? s.startedAt ?? s.plannedDate)) === todayKey);
  if (date === todayKey && doneToday) return null;
  const [y, m, d0] = todayKey.split('-').map(Number);
  let k = 0;
  for (let i = doneToday ? 1 : 0; ; i++) {
    const cur = new Date(y, m - 1, d0 + i);
    const ck = key(cur);
    if (ck > date || i > 400) return [];
    const wd = (cur.getDay() + 6) % 7;
    const count = program.days.filter((x) => x.weekday === wd).length;
    if (ck === date) return Array.from({ length: count }, (_, j) => program.days[(next.dayIndex + k + j) % n]);
    k += count;
  }
}

export async function getNextSession(nowMs: number): Promise<NextSession | null> {
  const program = await getActiveProgram();
  if (!program) return null;
  return nextSession(program, await listTrusted('sessions'), nowMs);
}

/** Aperçu avant de commencer : explication de 2 lignes, durée estimée, messages V-MSG-*. */
export interface ProgramPreview {
  explanation: string[];
  messages: NonNullable<Program['messages']>;
  days: { dayIndex: number; label: string; estimatedMin: number | null; exerciseCount: number }[];
}
export function programPreview(program: Program): ProgramPreview {
  return {
    explanation: program.explanation ?? [],
    messages: program.messages ?? [],
    days: program.days.map((d) => ({ dayIndex: d.dayIndex, label: d.label, estimatedMin: d.estimatedMin ?? null, exerciseCount: d.exercises.length })),
  };
}

export async function getProgram(id: string): Promise<Program | undefined> {
  return get('programs', id);
}
