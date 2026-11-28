// Emplacements d'une séance (V-EMP §2.2), classement (V-CLASSE §6.7), replis (V-IMPOS §7.1), rotation A/C (V-ROT §2.3).
import { CORE_NOT_CORE_IDS, GYM_RANK_TAGS, HASAN_LATE_MUSCLES, ISOLATION, MAIN_EXERCISE_SLOTS, MANUAL_ONLY_FICHES, PILLAR_EXCLUDED_FICHES } from './config';
import { levelIdx, isChargeable, isUnilateral, type Ctx } from './context';
import { allowedVariants, resolveFiche, type Candidate } from './safety';
import { templateOf, typeOf } from './split';
import { isHeavyShoulderTrapExercise } from './zones-check';
import type { Fiche, SlotKey, Tier } from './types';

export const SLOT_ORDER: readonly SlotKey[] = [
  'jambes_genou', 'poussee_1', 'tirage_1', 'charniere', 'tronc', 'poussee_2', 'tirage_2', 'jambes_2', 'fonctionnel',
];
export const CORE_SLOTS: readonly SlotKey[] = ['jambes_genou', 'poussee_1', 'tirage_1', 'charniere', 'tronc'];
export const PILLAR_SLOTS: readonly SlotKey[] = ['jambes_genou', 'poussee_1'];
export const isCore = (s: SlotKey) => CORE_SLOTS.includes(s);
/** Tous les emplacements (corps entier puis emplacements de volume D25), pour les parcours d'exercices. */
export const ALL_SLOTS: readonly SlotKey[] = [
  ...SLOT_ORDER, 'poussee_3', 'tirage_3', 'jambes_3', 'poussee_4', 'tirage_4', 'jambes_4', 'iso_biceps', 'iso_deltoide_lateral', 'iso_deltoide_posterieur', 'iso_triceps', 'iso_mollets',
];

interface SchemaReq {
  schema: string;
  /** Muscle principal exigé pour une fiche « pleine » (au moins un) ; null = aucun. */
  required: string[] | null;
  /** Repli « exercice utile » (lot cohérence 5 a) : fiche pleine seulement (aucun substitut), jamais ces muscles en principal. */
  strict?: boolean;
  excludedPrincipal?: string[];
}

/**
 * Lot cohérence, point 5 a (décision de l'utilisateur du 06/11/2026) : jamais deux fiches « jumelles » dans une séance, c'est-à-dire de
 * même schéma ET de mêmes muscles principaux et secondaires (ex. tirage-vertical-elastique-haut et tirage-vertical-un-bras-elastique :
 * le même exercice deux fois). `used` = fiches déjà placées dans la séance.
 */
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
export function isTwinOfUsed(f: Fiche, used: ReadonlySet<string>, ctx: Pick<Ctx, 'fichesById'>): boolean {
  for (const id of used) {
    const g = ctx.fichesById.get(id);
    if (g && g.id !== f.id && g.schema === f.schema && sameSet(g.musclesPrincipaux, f.musclesPrincipaux) && sameSet(g.musclesSecondaires, f.musclesSecondaires)) return true;
  }
  return false;
}
/**
 * Lot cohérence 5 a : tirage_3 / tirage_4 d'un plan vertical sans autre fiche sûre du même plan : un exercice utile (arrière d'épaule,
 * biceps, avant-bras, trapèzes), en tirage horizontal sans grand dorsal ni rhomboïdes en principal (pas un 2e rowing).
 */
const PULL_ACCESSORY: SchemaReq = {
  schema: 'tirage_h', required: ['deltoides_posterieurs', 'biceps', 'avant_bras', 'trapezes'], strict: true, excludedPrincipal: ['grand_dorsal'],
};
/**
 * Push B (28/11/2026, avis coach) : dans une séance PUSH, l'accessoire du plan vertical (poussee_3 en gabarit B, poussee_4 en gabarit A : un 2e
 * développé d'épaules) cherche d'abord un exercice de triceps (poussée horizontale, triceps en principal, jamais les deltoïdes en principal) : une
 * séance de poussée complète (pectoraux, épaules, triceps) sans 2e développé d'épaules, qui dépassait le plafond hebdomadaire protégé des
 * épaules (20, inchangé) et laissait la séance à 2 ou 3 exercices. Le plan vertical reste le repli.
 */
const PUSH_TRICEPS: SchemaReq = { schema: 'poussee_h', required: ['triceps'], strict: true, excludedPrincipal: ['deltoides_anterieurs', 'deltoides_lateraux'] };
/** Coach 28/11/2026 : dips au banc (épaule en extension forcée) jamais pris par cet accessoire triceps (lecture prudente de « en dernier, exclus si une case épaule »). */
const PUSH_TRICEPS_EXCLUDED: readonly string[] = ['dips-banc-triceps'];
interface SlotDef {
  /** Repli a : schémas du même plan, dans l'ordre de préférence. */
  a: SchemaReq[];
  /** Repli b : autre plan du même groupe. */
  b: SchemaReq[];
  /** Les replis b et d (autre plan) et c (substitut) sont-ils permis ? */
  allowB: boolean;
  allowSubst: boolean;
}

const REQ: Record<string, string[] | null> = {
  squat: ['quadriceps'],
  fente: ['quadriceps'],
  poussee_h: ['pectoraux'],
  poussee_v: ['deltoides_anterieurs'],
  tirage_h: ['grand_dorsal', 'rhomboides'],
  tirage_v: ['grand_dorsal', 'rhomboides'],
  charniere: ['ischios', 'fessiers'],
};
const req = (schema: string): SchemaReq => ({ schema, required: REQ[schema] ?? null });
const other = (s: string): string =>
  ({ squat: 'fente', fente: 'squat', poussee_h: 'poussee_v', poussee_v: 'poussee_h', tirage_h: 'tirage_v', tirage_v: 'tirage_h' })[s] ?? s;

export interface SessionState {
  /** Séance : 'A' | 'B' | 'C' (corps entier) ou '<TYPE>-<gabarit>' (D25) ; le gabarit A / B / C décide des plans. */
  label: string;
  /** Schéma réellement placé par emplacement (pour poussee_2, tirage_2, jambes_2). */
  placedSchema: Partial<Record<SlotKey, string>>;
  /** D25 (§2.2, chaîne de repli de `jambes_3`) : sans charnière quand elle dépasserait V-PLAF. */
  noHinge?: boolean;
}

/** Gabarit A/B/C (V-ROT, NON SOURCÉ, decrit dans config par l'ordre ; ici la structure de §2.2). */
export function slotDef(slot: SlotKey, st: SessionState): SlotDef {
  const tpl = templateOf(st.label);
  const B = tpl === 'B';
  switch (slot) {
    case 'jambes_genou': {
      const s = B ? 'fente' : 'squat';
      return { a: [req(s)], b: [req(other(s))], allowB: true, allowSubst: true };
    }
    case 'poussee_1': {
      const s = B ? 'poussee_v' : 'poussee_h';
      return { a: [req(s)], b: [req(other(s))], allowB: true, allowSubst: true };
    }
    case 'tirage_1': {
      const s = B ? 'tirage_v' : 'tirage_h';
      return { a: [req(s)], b: [req(other(s))], allowB: true, allowSubst: true };
    }
    case 'charniere':
      return { a: [req('charniere')], b: [], allowB: false, allowSubst: true };
    case 'tronc': {
      // A : gainage ; B : anti_rotation ; C : rotation puis anti_rotation ; si vide : les autres (comptent en entier).
      const order = tpl === 'A' ? ['gainage', 'anti_rotation', 'rotation'] : B ? ['anti_rotation', 'gainage', 'rotation'] : ['rotation', 'anti_rotation', 'gainage'];
      return { a: order.map(req), b: [], allowB: false, allowSubst: true };
    }
    case 'poussee_2': {
      const p1 = st.placedSchema.poussee_1 ?? (B ? 'poussee_v' : 'poussee_h');
      return { a: [req(other(p1))], b: [], allowB: false, allowSubst: true };
    }
    case 'tirage_2': {
      const t1 = st.placedSchema.tirage_1 ?? (B ? 'tirage_v' : 'tirage_h');
      return { a: [req(other(t1))], b: [], allowB: false, allowSubst: true };
    }
    case 'jambes_2': {
      const j1 = st.placedSchema.jambes_genou ?? (B ? 'fente' : 'squat');
      return { a: [req(other(j1)), req('hanche_laterale'), req('cheville_mollet')], b: [], allowB: false, allowSubst: true };
    }
    case 'fonctionnel':
      return { a: [req('porte'), req('anti_rotation')], b: [], allowB: false, allowSubst: false };
    // D25 (§2.2, STR-REP-3) : poussee_3 / tirage_3 = même plan que l'emplacement 1, poussee_4 / tirage_4 = même plan que
    // l'emplacement 2 ; toujours une fiche différente (la même fiche n'occupe jamais deux emplacements d'une séance).
    case 'poussee_3':
      return { a: [req(st.placedSchema.poussee_1 ?? (B ? 'poussee_v' : 'poussee_h'))], b: [], allowB: false, allowSubst: true };
    case 'poussee_4':
      return { a: [req(st.placedSchema.poussee_2 ?? other(st.placedSchema.poussee_1 ?? (B ? 'poussee_v' : 'poussee_h')))], b: [], allowB: false, allowSubst: true };
    case 'tirage_3':
    case 'tirage_4': {
      const t = slot === 'tirage_3'
        ? st.placedSchema.tirage_1 ?? (B ? 'tirage_v' : 'tirage_h')
        : st.placedSchema.tirage_2 ?? other(st.placedSchema.tirage_1 ?? (B ? 'tirage_v' : 'tirage_h'));
      // Plan horizontal : les fiches utiles (face pull, curl) sont déjà du même schéma (pleines ou substituts).
      const acc = t === 'tirage_v' ? [PULL_ACCESSORY] : [];
      return { a: [req(t)], b: acc, allowB: acc.length > 0, allowSubst: true };
    }
    // jambes_3 : un seul exercice, chaîne de repli charnière (si V-PLAF le permet, vérifié à la construction) -> cheville_mollet ->
    // hanche_laterale ; jambes_4 : cheville_mollet -> hanche_laterale. Aucun substitut (schémas sans muscle exigé).
    case 'jambes_3':
      return { a: [...(st.noHinge ? [] : [req('charniere')]), req('cheville_mollet'), req('hanche_laterale')], b: [], allowB: false, allowSubst: false };
    case 'jambes_4':
      return { a: [req('cheville_mollet'), req('hanche_laterale')], b: [], allowB: false, allowSubst: false };
    default: {
      // STR-ISO-0 : emplacements d'isolation (un schéma, muscle principal exigé, aucun repli ni substitut).
      const iso = ISOLATION.slots.find((x) => x.slot === slot)!;
      return { a: [{ schema: iso.schema, required: [iso.muscle] }], b: [], allowB: false, allowSubst: false };
    }
  }
}

export interface SlotFill {
  slot: SlotKey;
  tier: Tier;
  cand: Candidate | null;
  /** Rang du schéma dans la liste du repli (0 = préféré). */
  schemaRank: number;
}

interface Ranked {
  cand: Candidate;
  tier: Tier;
  key: (number | string)[];
}

const TIER_ORDER: Tier[] = ['a', 'b', 'c', 'd', 'e'];
export const tierRank = (t: Tier) => TIER_ORDER.indexOf(t);

/** V-CLASSE §6.7 (clés 1 à 5 et 7 ; la clé 6, rotation, est appliquée par fillSlot). */
/** Clé « salle » (24/11/2026) : en lieu « salle », 0 = machine, poulie, barre, haltères, banc, traction ; 1 = le reste (poids du corps, chaise, tapis). Hors salle : toujours 0 (aucun changement). */
export function gymRank(c: Candidate, ctx: Pick<Ctx, 'place' | 'pregnant' | 'postPartum'>): number {
  // Sous plafond (case de sécurité, grossesse, post-partum) : l'ordre de prudence V-PRIO reste seul (aucune préférence « salle »).
  if (c.capped || ctx.pregnant || ctx.postPartum) return 0;
  return ctx.place === 'salle' && !c.variant.tags.some((t) => GYM_RANK_TAGS.includes(t)) ? 1 : 0;
}

function rankKey(c: Candidate, slot: SlotKey, schemaRank: number, ctx: Ctx): (number | string)[] {
  const f = c.fiche;
  // Index 3 de la clé finale (après le niveau de repli) : exercice de salle d'abord (salle seulement), avant la charge et le niveau.
  const key: (number | string)[] = [schemaRank, c.adapted ? 1 : 0, gymRank(c, ctx)];
  // Clé « jeu en retrait » (27/11/2026, activation du dos large) : une fiche du jeu hasaneyldrm dont un muscle principal est dans HASAN_LATE_MUSCLES passe après TOUTES les fiches validées
  // à la main du même plan et du même niveau de repli (pas seulement à rang égal, clé 6 bis) : traction-barre reste le choix par défaut en salle (T-D33-26b) ; le jeu sert à la rotation. Toujours 0 ailleurs.
  key.push(Array.isArray(f.images) && f.images.length === 0 && f.musclesPrincipaux.some((m) => HASAN_LATE_MUSCLES.includes(m)) ? 1 : 0);
  // Clé 3 : familles force/muscle, fiche de type force : variante chargeable ; puis variante au niveau de la personne.
  const underCap = c.capped || ctx.pregnant;
  if ((ctx.family === 'force' || ctx.family === 'muscle') && f.type === 'force') {
    const compat = allowedVariants(f, ctx);
    key.push(compat.some(isChargeable) ? 0 : 1);
    key.push(!underCap && ctx.level !== 'debutant' && !compat.some((v) => v.niveau === ctx.level) ? 1 : 0);
  } else key.push(0, 0);
  // Sous plafond : la sous-clé « niveau de la personne » est désactivée, on préfère le niveau_min le plus bas (V-PRIO).
  key.push(underCap ? levelIdx(f.niveauMin) : 0);
  // Clé 4 (piliers) : polyarticulaire (>= 2 muscles principaux), puis variante bilatérale (SRC2).
  if (slot === 'jambes_genou' || slot === 'poussee_1') {
    key.push(f.musclesPrincipaux.length >= 2 ? 0 : 1, isUnilateral(c.variant) ? 1 : 0);
  }
  // Clé 5 : favoris d'abord (les fiches masquées sont exclues en amont).
  key.push(ctx.favoris.has(f.id) ? 0 : 1);
  // Clé 6 bis (15/11/2026) : à rang égal, une fiche du jeu hasaneyldrm (GIF importé, aucune image dans le dépôt) passe APRÈS les fiches validées à la main ; elle sert aux rotations et à la
  // variété, sans déloger les choix par défaut (sinon l'ordre alphabétique de ses ids ferait changer tous les programmes, ex. bascule-du-bassin avant gainage-creux).
  key.push(Array.isArray(f.images) && f.images.length === 0 ? 1 : 0);
  // Clé 7 : id alphabétique.
  key.push(f.id, c.variant.id);
  return key;
}

const cmp = (a: (number | string)[], b: (number | string)[]): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x === y) continue;
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    return typeof x === 'number' && typeof y === 'number' ? x - y : String(x) < String(y) ? -1 : 1;
  }
  return 0;
};

function isPleine(f: Fiche, r: SchemaReq): boolean {
  if (f.couverture) return false;
  if (r.excludedPrincipal?.some((m) => f.musclesPrincipaux.includes(m))) return false;
  return !r.required || r.required.some((m) => f.musclesPrincipaux.includes(m));
}

const bySchemaCache = new WeakMap<Fiche[], Map<string, Fiche[]>>();
function bySchema(pool: Fiche[]): Map<string, Fiche[]> {
  let m = bySchemaCache.get(pool);
  if (!m) {
    m = new Map();
    for (const f of pool) m.set(f.schema, [...(m.get(f.schema) ?? []), f]);
    bySchemaCache.set(pool, m);
  }
  return m;
}

/** Tous les candidats classés d'un emplacement (pour le repli et la rotation). */
export function rankSlot(slot: SlotKey, st: SessionState, used: Set<string>, ctx: Ctx, pool: Fiche[]): Ranked[] {
  let def = slotDef(slot, st);
  // Salle, famille muscle (25/11/2026, décision du chef de projet, option A) : l'emplacement poussee_2 d'une séance HAUT / PUSH de gabarit A (1re poussée horizontale) reste en poussée horizontale
  // (développé couché / incliné, chest press) : le développé d'épaules en poussee_2 consommait le plafond hebdomadaire des épaules (protégé) et les pectoraux restaient sous le plancher de 9 séries.
  if (slot === 'poussee_2' && ctx.place === 'salle' && ctx.family === 'muscle' && ctx.level !== 'debutant' && !ctx.pregnant && ['HAUT', 'PUSH'].includes(typeOf(st.label)) && templateOf(st.label) === 'A' && st.placedSchema.poussee_1 === 'poussee_h') def = { ...def, a: [req('poussee_h')] };
  if ((slot === 'poussee_3' || slot === 'poussee_4') && typeOf(st.label) === 'PUSH' && def.a[0]?.schema === 'poussee_v') def = { ...def, a: [PUSH_TRICEPS, ...def.a] };
  const schemas = new Map<string, { tierFull: Tier; tierSub: Tier; r: SchemaReq; rank: number }>();
  def.a.forEach((r, i) => schemas.set(r.schema, { tierFull: 'a', tierSub: 'c', r, rank: i }));
  if (def.allowB) def.b.forEach((r, i) => !schemas.has(r.schema) && schemas.set(r.schema, { tierFull: 'b', tierSub: 'd', r, rank: i }));
  const best = new Map<string, Ranked>();
  const groups = bySchema(pool);
  for (const X of [...schemas.keys()].flatMap((k) => groups.get(k) ?? [])) {
    for (const c of resolveFiche(X, ctx).candidates) {
      const s = schemas.get(c.fiche.schema);
      if (!s || used.has(c.fiche.id)) continue;
      if (MANUAL_ONLY_FICHES.includes(c.fiche.id)) continue; // lot 5 : choix à la main seulement
      if (isTwinOfUsed(c.fiche, used, ctx)) continue; // lot cohérence 5 a : jamais le même exercice deux fois sous deux noms
      // Cou réservé (13/11/2026, CAL-12 inchangé) : dans la séance du bas du corps réservée au cou, aucune fiche lourde d’épaules / trapèzes (squat à la barre compris).
      if (ctx.neckSafeLabels?.has(st.label) && isHeavyShoulderTrapExercise({ ficheId: c.fiche.id, tags: c.variant.tags, schema: c.fiche.schema }, ctx)) continue;
      if (MAIN_EXERCISE_SLOTS.includes(slot) && PILLAR_EXCLUDED_FICHES.includes(c.fiche.id)) continue; // lancers : jamais exercice principal
      if (slot === 'tronc' && CORE_NOT_CORE_IDS.includes(c.fiche.id)) continue; // D26 : copenhague-court hors famille core (inventaire, kiné)
      // STR-ISO-0 : le repli de jambes_3 / jambes_4 vers cheville_mollet compte comme isolation « mollets » : interdit au débutant avant l'exception.
      if (ctx.calfFallbackForbidden && (slot === 'jambes_3' || slot === 'jambes_4') && c.fiche.schema === 'cheville_mollet') continue;
      // jambes_2 / fonctionnel : un schéma sans muscle exigé ne peut pas être « substitut »
      const full = isPleine(c.fiche, s.r);
      if (!full && (!def.allowSubst || s.r.strict)) continue;
      if (s.r === PUSH_TRICEPS && PUSH_TRICEPS_EXCLUDED.includes(c.fiche.id)) continue;
      const tier = full ? s.tierFull : s.tierSub;
      const r: Ranked = { cand: c, tier, key: [tierRank(tier), ...rankKey(c, slot, s.rank, ctx)] };
      const prev = best.get(c.fiche.id);
      if (!prev || cmp(r.key, prev.key) < 0) best.set(c.fiche.id, r);
    }
  }
  return [...best.values()].sort((x, y) => cmp(x.key, y.key));
}

/**
 * Remplit un emplacement : meilleur candidat ; rotation (V-ROT) : si une séance précédente a déjà placé ce candidat dans
 * cet emplacement, on prend le suivant non utilisé, à condition qu'il soit au même niveau de repli et sans adaptation
 * de plus (la rotation ne dégrade jamais la sécurité).
 */
export function fillSlot(slot: SlotKey, st: SessionState, used: Set<string>, prevUsed: Set<string>, ctx: Ctx, pool: Fiche[]): SlotFill {
  const ranked = rankSlot(slot, st, used, ctx, pool);
  if (!ranked.length) return { slot, tier: 'e', cand: null, schemaRank: 0 };
  let pick = ranked[0];
  if (prevUsed.has(pick.cand.fiche.id)) {
    // Sous plafond (zone au niveau 2, grossesse), la rotation ne monte jamais vers une fiche de niveau_min plus haut (V-PRIO, T45).
    const underCap = pick.cand.capped || ctx.pregnant;
    const alt = ranked.find(
      (r) =>
        !prevUsed.has(r.cand.fiche.id) && r.tier === pick.tier && r.cand.adapted === pick.cand.adapted && r.key[1] === pick.key[1] &&
        (!underCap || levelIdx(r.cand.fiche.niveauMin) <= levelIdx(pick.cand.fiche.niveauMin)),
    );
    if (alt) pick = alt;
  }
  return { slot, tier: pick.tier, cand: pick.cand, schemaRank: pick.key[1] as number };
}

/** D26 : remplissage particulier d'un emplacement (pool réduit, choix du tronc par famille). */
export interface FillOpts {
  /** Pool propre à un emplacement (ex. charnière sans extension-dorsale-ballon après une charge lourde). */
  poolFor?: (slot: SlotKey) => Fiche[] | null;
  /** Choix de l'emplacement `tronc` (rotation des familles de core, CORE-ALT-1). */
  fillTronc?: (st: SessionState, used: Set<string>, prevUsed: Set<string>) => SlotFill;
}

/** Remplit tous les emplacements d'une séance, dans l'ordre de priorité (la même fiche n'occupe jamais deux emplacements). */
export function fillSession(
  label: string,
  slots: readonly SlotKey[],
  ctx: Ctx,
  pool: Fiche[],
  prevBySlot: Map<SlotKey, Set<string>>,
  opts: FillOpts = {},
): Map<SlotKey, SlotFill> {
  const st: SessionState = { label, placedSchema: {} };
  const used = new Set<string>();
  const out = new Map<SlotKey, SlotFill>();
  for (const slot of slots) {
    const prevUsed = prevBySlot.get(slot) ?? new Set<string>();
    const fill =
      slot === 'tronc' && opts.fillTronc ? opts.fillTronc(st, used, prevUsed) : fillSlot(slot, st, used, prevUsed, ctx, opts.poolFor?.(slot) ?? pool);
    out.set(slot, fill);
    if (fill.cand) {
      used.add(fill.cand.fiche.id);
      st.placedSchema[slot] = fill.cand.fiche.schema;
    }
  }
  return out;
}
