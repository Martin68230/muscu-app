// Préréglages de lieu (28/11/2026) : en plus de « Maison » et « Salle », la personne crée ses lieux (« Chez Paul », « Salle du boulot »), de nature
// maison ou salle, avec n'importe quel matériel coché, et les choisit jour par jour. Le générateur n'est pas modifié : un préréglage se résout en
// lieu de base (dayPlaces) + étiquettes de matériel (tags, disabledImplicit, gymOff) déjà lus par le générateur. Privé, local, jamais partagé.
import tagsJson from '../../knowledge/materiel-tags.json';
import { IMPLICIT_TAGS } from '../generator/config';
import { validDayPlaces } from '../generator/day-places';
import type { DayPlace, EquipmentProfile, PlacePreset, Profile } from './model';
import { ownedTags } from './equipment-options';

export const MAX_PLACE_PRESETS = 20;
export const PLACE_NAME_MAX = 40;

const MACHINES = ['machine', 'poulie', 'machine_cardio'];
const ALL_TAGS: string[] = (tagsJson as { tags: { id: string }[] }).tags.map((t) => t.id);
/** Toujours là, partout (non cochables) : comme les implicites non décochables du profil matériel. */
const ALWAYS = ['poids_du_corps', 'mur', 'serviette', 'porte'];

type PresetFields = Pick<Profile, 'placePresets' | 'dayPresets' | 'dayPlaces'>;
type Eq = Pick<EquipmentProfile, 'tags' | 'disabledImplicit' | 'gymOff'>;

export const presetsOf = (p: PresetFields): PlacePreset[] => p.placePresets ?? [];

/** Préréglage de chaque jour (7 valeurs, id existant ou null), seulement si le lieu par jour est réglé ; sinon null. */
export function validDayPresets(p: PresetFields): (string | null)[] | null {
  const dp = validDayPlaces(p.dayPlaces);
  const d = p.dayPresets;
  if (!dp || !d || d.length !== 7) return null;
  const ids = new Set(presetsOf(p).map((x) => x.id));
  return d.map((x, i) => (x && ids.has(x) && dp[i] !== 'repos' && dp[i] !== 'dehors' ? x : null));
}

export function presetOfDay(p: PresetFields, day: number): PlacePreset | null {
  const id = validDayPresets(p)?.[day];
  return id ? (presetsOf(p).find((x) => x.id === id) ?? null) : null;
}

/** Matériel du préréglage, tel que le générateur le lit (implicites toujours là, salle perso : matériel spécialisé comme la salle actuelle). */
export function presetTagSet(pr: PlacePreset): Set<string> {
  return new Set([...ALWAYS, ...pr.tags, ...(pr.kind === 'salle' ? ['materiel_specialise'] : [])]);
}

/** Matériel de départ d'un nouveau préréglage : copie de « Maison » ou de « Salle ». */
export function startTags(kind: PlacePreset['kind'], eq: Eq): string[] {
  const base = kind === 'salle' ? ALL_TAGS.filter((t) => !(eq.gymOff ?? []).includes(t)) : [...ownedTags(eq as EquipmentProfile)];
  return base.filter((t) => !ALWAYS.includes(t) && t !== 'materiel_specialise');
}

export function addPreset(p: PresetFields, preset: PlacePreset): Partial<Profile> {
  return { placePresets: [...presetsOf(p), preset].slice(0, MAX_PLACE_PRESETS) };
}

/** Modifier un préréglage ; si sa nature change, les jours qui l'utilisent changent de lieu de base. */
export function updatePreset(p: PresetFields, id: string, patch: Partial<Omit<PlacePreset, 'id'>>): Partial<Profile> {
  const placePresets = presetsOf(p).map((x) => (x.id === id ? { ...x, ...patch } : x));
  const out: Partial<Profile> = { placePresets };
  const d = validDayPresets(p);
  if (patch.kind && d && p.dayPlaces) out.dayPlaces = p.dayPlaces.map((x, i) => (d[i] === id ? patch.kind! : x));
  return out;
}

/** Supprimer un préréglage : les jours qui l'utilisaient reviennent au lieu de base de même nature (« Maison » ou « Salle »). */
export function deletePreset(p: PresetFields, id: string): Partial<Profile> {
  const out: Partial<Profile> = { placePresets: presetsOf(p).filter((x) => x.id !== id) };
  if (p.dayPresets?.length === 7) out.dayPresets = p.dayPresets.map((x) => (x === id ? null : x));
  return out;
}

/** Choix d'un jour : un lieu de base (salle, maison, dehors, repos) ou l'id d'un préréglage. */
export function setDayChoice(p: PresetFields, day: number, choice: DayPlace | string): Partial<Profile> {
  const dp = validDayPlaces(p.dayPlaces);
  if (!dp) return {};
  const pre = presetsOf(p).find((x) => x.id === choice);
  const d = validDayPresets(p) ?? [null, null, null, null, null, null, null];
  return {
    dayPlaces: dp.map((x, i) => (i === day ? (pre ? pre.kind : (choice as DayPlace)) : x)),
    dayPresets: d.map((x, i) => (i === day ? (pre ? pre.id : null) : x)),
  };
}

/** Valeur affichée du jour : id du préréglage ou lieu de base. */
export const dayChoice = (p: PresetFields, day: number): string | null => presetOfDay(p, day)?.id ?? validDayPlaces(p.dayPlaces)?.[day] ?? null;

export interface ResolvedEquipment {
  tags: string[];
  disabledImplicit: string[];
  /** Absent = salle de base inchangée. */
  gymOff?: string[];
  /** Machines communes à tous les lieux « maison » de la semaine quand au moins un est perso ; absent sinon (générateur : homeMachines). */
  homeMachines?: string[];
  /** Noms des lieux mis en commun quand une même nature a plusieurs lieux dans la semaine (affichage). */
  common: { maison: string[]; salle: string[] };
}

const intersect = (sets: Set<string>[]): Set<string> => new Set([...sets[0]].filter((t) => sets.every((s) => s.has(t))));

/**
 * Matériel donné au générateur. Il ne connaît qu'un matériel « maison » et un matériel « salle » pour toute la semaine : quand une même nature
 * a plusieurs lieux (Maison + Chez Paul), on garde seulement le matériel COMMUN (jamais un exercice avec un matériel absent ce jour-là).
 * Sans préréglage perso utilisé : matériel inchangé (profils existants, aucune régénération).
 */
export function resolveEquipment(p: PresetFields, eq: Eq): ResolvedEquipment {
  const base: ResolvedEquipment = { tags: eq.tags, disabledImplicit: eq.disabledImplicit, ...(eq.gymOff?.length ? { gymOff: eq.gymOff } : {}), common: { maison: [], salle: [] } };
  const dp = validDayPlaces(p.dayPlaces);
  const d = validDayPresets(p);
  if (!dp || !d || d.every((x) => x === null)) return base;
  const byKind = { maison: new Map<string, { name: string; set: Set<string> }>(), salle: new Map<string, { name: string; set: Set<string> }>() };
  dp.forEach((place, i) => {
    if (place !== 'maison' && place !== 'salle') return;
    const pre = presetOfDay(p, i);
    if (pre) byKind[place].set(pre.id, { name: pre.name, set: presetTagSet(pre) });
    else if (place === 'maison') byKind.maison.set('', { name: 'Maison', set: ownedTags(eq as EquipmentProfile) });
    else byKind.salle.set('', { name: 'Salle', set: new Set(ALL_TAGS.filter((t) => !(eq.gymOff ?? []).includes(t))) });
  });
  const out = { ...base, common: { maison: byKind.maison.size > 1 ? [...byKind.maison.values()].map((x) => x.name) : [], salle: byKind.salle.size > 1 ? [...byKind.salle.values()].map((x) => x.name) : [] } };
  const homeCustom = d.some((x, i) => x && dp[i] === 'maison');
  if (homeCustom) {
    const h = intersect([...byKind.maison.values()].map((x) => x.set));
    out.tags = [...h].filter((t) => !IMPLICIT_TAGS.includes(t)).sort();
    out.disabledImplicit = IMPLICIT_TAGS.filter((t) => !h.has(t));
    const m = MACHINES.filter((t) => h.has(t));
    if (m.length) out.homeMachines = m;
  }
  if (d.some((x, i) => x && dp[i] === 'salle')) {
    const g = intersect([...byKind.salle.values()].map((x) => x.set));
    out.gymOff = ALL_TAGS.filter((t) => !g.has(t));
  }
  return out;
}

/**
 * « Toute la semaine » : applique un même lieu (Maison, Salle ou lieu perso) à tous les jours d'entraînement ; les jours de repos et de « dehors » ne changent pas.
 * Sans lieu par jour réglé, on part du lieu unique du profil (7 jours d'entraînement). Les jours restent modifiables ensuite un par un.
 */
export function setWeekChoice(p: PresetFields & { place?: string | null }, choice: 'maison' | 'salle' | string): Partial<Profile> {
  const base: DayPlace[] = validDayPlaces(p.dayPlaces) ?? Array<DayPlace>(7).fill(p.place === 'salle' ? 'salle' : 'maison');
  const pre = presetsOf(p).find((x) => x.id === choice);
  if (!pre && choice !== 'maison' && choice !== 'salle') return {};
  const d = validDayPresets(p) ?? Array<string | null>(7).fill(null);
  const apply = (x: DayPlace) => x !== 'repos' && x !== 'dehors';
  return {
    dayPlaces: base.map((x) => (apply(x) ? (pre ? pre.kind : (choice as DayPlace)) : x)),
    dayPresets: base.map((x, i) => (apply(x) ? (pre ? pre.id : null) : d[i])),
  };
}

/** Choix commun à tous les jours d'entraînement (id de lieu perso ou « maison » / « salle »), ou null si les jours sont mélangés. */
export function weekChoice(p: PresetFields & { place?: string | null }): string | null {
  const dp = validDayPlaces(p.dayPlaces);
  if (!dp) return p.place === 'salle' ? 'salle' : 'maison';
  const vals = dp.map((x, i) => (x === 'repos' ? null : dayChoice(p, i))).filter((x): x is string => x !== null);
  return vals.length && vals.every((v) => v === vals[0]) && (vals[0] === 'maison' || vals[0] === 'salle' || presetsOf(p).some((x) => x.id === vals[0])) ? vals[0] : null;
}
