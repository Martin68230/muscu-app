// D30 : isolation (knowledge/structure-programmes.md §2.4, STR-ISO-0 à 5). Emplacements `iso_biceps`, `iso_deltoide_lateral`,
// `iso_mollets` ajoutés APRÈS tous les autres (piliers, noyau, accessoires), seulement s'il reste du temps, jamais au-delà du plafond
// d'emplacements, coupés en premier (ils ne sont ajoutés qu'à la fin). Valeurs : ISOLATION (config.ts), NON SOURCÉ.
import { ISOLATION } from './config';
import { isChargeable, levelIdx, type Ctx } from './context';
import { buildExercise } from './dose';
import { resolveFiche } from './safety';
import type { Fiche, GenExercise, GenProgram } from './types';
import { gymRank, isTwinOfUsed } from './slots';
import { rotationStart } from './variety';

/**
 * STR-ISO-2 (conditions, appliquées à tous les niveaux par lecture prudente) : objectif « prise de muscle » de rang 1 (pas la perte de
 * gras ramenée à muscle), au moins 3 jours, corps entier ou haut / bas, hors grossesse et post-partum ; débutant : exception ouverte
 * (STR-ISO-1, calculée par session/program.ts).
 */
export function isoEligible(ctx: Ctx, split: GenProgram['split'], nDays: number): boolean {
  if (ctx.goalKey !== ISOLATION.goal || ctx.pregnant || !ctx.isoOpen) return false;
  if (ctx.repriseActive || ctx.lightWeek) return false; // reprise douce et semaine allégée : aucune isolation (comme le remplissage PPL), les piliers ne changent pas
  if (nDays < ISOLATION.minDays) return false;
  // D24 (CAL-1 / CAL-8, 07/11/2026) : séparations PUSH / PULL / LEGS admises (PV3-ISO-2) ; l'emplacement de chaque séance est filtré par isoSlotFitsType
  // (une séance PUSH / PULL / LEGS ne reçoit que l'isolation de son type, T-D25-02). CAL-20 (13/11/2026) : ouvert aux 5 et 6 jours (haut_bas_ppl, push_pull_legs),
  // pour le même objectif (prise de muscle) et les mêmes plafonds qu'avant : aucune dose nouvelle.
  return split === 'corps_entier' || split === 'haut_bas' || split === 'haut_bas_ppl' || split === 'push_pull_legs';
}

/** D24 : emplacement d'isolation admis selon le type de séance (CE : tous ; HAUT : biceps, latéraux ; BAS : mollets ; PUSH : latéraux ; PULL : biceps ; LEGS : mollets). */
export function isoSlotFitsType(slot: IsoDef['slot'], t: string): boolean {
  if (t === 'CE') return true;
  if (slot === 'iso_mollets') return t === 'BAS' || t === 'LEGS';
  if (slot === 'iso_biceps' || slot === 'iso_deltoide_posterieur') return t === 'HAUT' || t === 'PULL';
  return t === 'HAUT' || t === 'PUSH'; // iso_deltoide_lateral, iso_triceps
}

export type IsoDef = (typeof ISOLATION.slots)[number];

/**
 * Fiche acceptable pour un emplacement d'isolation : schéma, muscle principal exigé ; D33 (PV3-ISO-6) : liste fermée d'identifiants
 * (élévation ou curl), jamais une fiche à deltoïdes antérieurs ou triceps principaux (développé au-dessus de la tête, PV3-ISO-3).
 * Aucune fiche : emplacement vide, sans erreur.
 */
export function isoFicheFits(f: Fiche, def: IsoDef): boolean {
  if (f.schema !== def.schema || !f.musclesPrincipaux.includes(def.muscle)) return false;
  if (!def.ids.includes(f.id)) return false;
  // iso_triceps (CAL-9 levé sous conditions) : le triceps est le muscle visé de son propre emplacement, pas une exclusion.
  return !f.musclesPrincipaux.some((m) => m !== def.muscle && ISOLATION.excludedPrincipal.includes(m));
}

/**
 * Exercice d'isolation d'un groupe : fiche du schéma dont le muscle principal est le groupe visé, sûre pour le profil (resolveFiche :
 * matériel, niveau, lignes de zone, exercice technique exclu), jamais déjà dans la séance. Retiré dès le niveau 1 d'une zone qu'il
 * sollicite (STR-ISO-2). Débutant : fiche de niveau « débutant » seulement (STR-ISO-3) ; élévation latérale : charge la plus légère,
 * jamais augmentée (STR-ISO-3bis, `capped`).
 */
export function isoExercise(
  def: IsoDef, ctx: Ctx, pool: readonly Fiche[], used: ReadonlySet<string>,
  /** D34 (PV3-VAR-2, 4) : fiches déjà prises dans la semaine (mises en dernier) ; rotation (semaine, bloc, occurrences k du groupe). */
  variety: { weekUsed?: ReadonlySet<string>; week?: number; block?: number; k?: number; accept?: (ex: GenExercise) => boolean } = {},
): GenExercise | null {
  if (ctx.zones.some((z) => !z.isG && z.level >= 1 && def.zones.includes(z.key))) return null;
  // Lot cohérence 5 a : jamais une fiche jumelle (même schéma, mêmes muscles) d'un exercice de la séance.
  const ok = pool.filter((f) => isoFicheFits(f, def) && !used.has(f.id) && !isTwinOfUsed(f, used, ctx) && !(ctx.level === 'debutant' && levelIdx(f.niveauMin) > 0));
  const r0 = rotationStart(ok.length, variety.k ?? 1, variety.week ?? 1, variety.block ?? 1);
  const turned = ok.map((_, i) => ok[(r0 + i) % ok.length]);
  const wu = variety.weekUsed ?? new Set<string>();
  // Lieu « salle » (24/11/2026) : à rotation égale, la fiche dont la variante est un exercice de salle passe d'abord.
  const gymFirst = (l: Fiche[]): Fiche[] => {
    if (ctx.place !== 'salle') return l;
    const g = (x: Fiche): number => {
      const c = resolveFiche(x, ctx).candidates.find((k) => k.fiche.id === x.id && !k.replaces);
      return c ? gymRank(c, ctx) : 1;
    };
    return [...l].sort((a, b) => g(a) - g(b));
  };
  // Push B (28/11/2026, avis coach) : à fraîcheur égale dans la semaine, la fiche dont la variante retenue porte une charge externe réglable (haltères, barre,
  // machine, poulie) passe avant celle à l'élastique ou au poids du corps (ex. kickback aux haltères avant l'extension à l'élastique quand les haltères sont là).
  const loadedFirst = (l: Fiche[]): Fiche[] => {
    if (ctx.zones.length || ctx.pregnant || ctx.postPartum) return l; // lecture prudente (relecteur) : comme chooseVariant, aucune préférence de charge avec une zone déclarée
    const g = (x: Fiche): number => {
      const c = resolveFiche(x, ctx).candidates.find((k) => k.fiche.id === x.id && !k.replaces);
      return c && isChargeable(c.variant) ? 0 : 1;
    };
    return [...l].sort((a, b) => g(a) - g(b));
  };
  for (const f of gymFirst([...loadedFirst(turned.filter((x) => !wu.has(x.id))), ...loadedFirst(turned.filter((x) => wu.has(x.id)))])) {
    const cand = resolveFiche(f, ctx).candidates.find((c) => c.fiche.id === f.id && !c.replaces);
    if (!cand) continue;
    const ex = buildExercise(cand, def.slot, 'a', ctx);
    ex.sets = ISOLATION.setsPerExercise;
    ex.role = 'autre';
    ex.warmupSets = [];
    if (ctx.level === 'debutant' && def.slot === 'iso_deltoide_lateral') {
      ex.capped = true;
      ex.cappedLabel = 'Charge très légère : bras jusqu’à l’horizontale, jamais au-dessus, sans élan.';
    }
    // Pull B (01/12/2026) : une fiche refusée par les plafonds (durée, séance, semaine, zone) ne bloque plus l'emplacement : on essaie la suivante (ex. curl aux
    // haltères, deltoïde antérieur secondaire, refusé au plafond protégé des épaules 20 -> curl à l'élastique / concentration, sans deltoïde). Plafonds inchangés.
    if (variety.accept && !variety.accept(ex)) continue;
    return ex;
  }
  return null;
}

/** Séries d'isolation déjà comptées pour un groupe dans une séance (le repli `cheville_mollet` de jambes_3 / 4 compte « mollets », STR-ISO-0). */
export function isoSetsIn(exercises: readonly GenExercise[], def: IsoDef): number {
  return exercises
    .filter((e) => e.slot === def.slot || (def.slot === 'iso_mollets' && (e.slot === 'jambes_3' || e.slot === 'jambes_4') && e.schema === 'cheville_mollet'))
    .reduce((a, e) => a + e.sets, 0);
}

export const isIsoSlot = (slot: string): boolean => slot.startsWith('iso_');
