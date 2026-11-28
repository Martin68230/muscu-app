// Push B (28/11/2026, signalement de l'utilisateur, avis coach) : une séance PUSH « sans limite » d'un intermédiaire / avancé avec haltères + banc
// avait 3 exercices (2 pectoraux, 1 épaule, aucun triceps) et l'écarté sortait à l'élastique (échelon le plus haut) alors que les haltères étaient là.
// Correctifs : accessoire vertical d'une séance PUSH -> triceps d'abord (slots.ts, PUSH_TRICEPS) ; variante à charge externe avant l'élastique à échelon
// <= celui retenu (safety.ts, chooseVariant) ; même préférence dans l'isolation (isolation.ts). Plafond protégé des épaules (20 / semaine) inchangé.
import { describe, expect, it } from 'vitest';
import { generateProgram } from '../../src/generator';
import { buildCtx, isChargeable } from '../../src/generator/context';
import { allowedVariants } from '../../src/generator/safety';
import { sessionVol } from '../../src/generator/plaf';
import type { GenProgram } from '../../src/generator/types';
import { byId, mk, type MkOpts } from './generator-helpers';

const prog = (o: MkOpts): GenProgram => {
  const r = generateProgram(mk(o));
  if (!r.ok) throw new Error('programme refusé');
  return r.program;
};
const pushB = (p: GenProgram) => p.sessions.find((s) => s.label === 'PUSH-B')!;
const main = (p: GenProgram) => pushB(p).exercises.filter((e) => e.slot !== 'correctif');
const isTriceps = (id: string) => byId(id).musclesPrincipaux.includes('triceps') && !byId(id).musclesPrincipaux.some((m) => m.startsWith('deltoides'));
const weekDelts = (p: GenProgram) => p.sessions.reduce((a, s) => a + sessionVol(s, 'deltoides'), 0);

describe('Push B complète (28/11/2026)', () => {
  it('cas signalé : avancé, 5 jours, haltères + banc + élastique + porte, sans limite -> développé, épaules, triceps ; écarté jamais à l’élastique', () => {
    const p = prog({ profile: 'C', level: 'avance', days: 5, dur: null, extraTags: ['banc', 'elastique', 'ancrage_porte'] });
    const ex = main(p);
    expect(ex.length).toBeGreaterThanOrEqual(4);
    expect(ex.some((e) => e.schema === 'poussee_v' && e.musclesPrincipaux.some((m) => m.startsWith('deltoides')))).toBe(true);
    expect(ex.some((e) => e.schema === 'poussee_h' && e.musclesPrincipaux.includes('pectoraux'))).toBe(true);
    expect(ex.some((e) => isTriceps(e.ficheId))).toBe(true);
    for (const e of ex.filter((x) => x.ficheId.startsWith('ecarte'))) expect(e.variantId).not.toMatch(/elastique/);
    expect(weekDelts(p)).toBeLessThanOrEqual(20);
  });

  const EQ: MkOpts[] = [
    { profile: 'C', extraTags: ['banc'] },
    { profile: 'C', extraTags: ['banc', 'elastique', 'ancrage_porte'] },
    { profile: 'D', extraTags: ['banc', 'banc_inclinable', 'ancrage_porte'] },
    { profile: 'F', place: 'salle' },
  ];
  it('grille : chaque Push B a un développé et un triceps, épaules <= 20 / semaine, variante chargée avant l’élastique à échelon <= retenu', () => {
    for (const eq of EQ) for (const level of ['intermediaire', 'avance'] as const) for (const days of [5, 6]) for (const goal of ['muscle', 'force']) {
      const p = prog({ ...eq, level, days, dur: null, goal });
      const ex = main(p);
      const tag = `${eq.profile} ${level} ${days} ${goal}`;
      expect(ex.some((e) => e.musclesPrincipaux.includes('pectoraux') || e.schema === 'poussee_v'), tag).toBe(true);
      expect(ex.some((e) => isTriceps(e.ficheId)), tag).toBe(true);
      expect(weekDelts(p), tag).toBeLessThanOrEqual(20);
      for (const e of ex) {
        const f = byId(e.ficheId);
        const v = f.variantes.find((x) => x.id === e.variantId)!;
        if (f.type !== 'force' || isChargeable(v) || e.capped) continue;
        // Aucune variante chargée de même échelon ou plus facile n'était possible avec ce matériel (sinon elle aurait été choisie).
        const tags = new Set(mk({ ...eq }).equipment.tags);
        const easierLoaded = f.variantes.filter((x) => isChargeable(x) && x.echelon <= v.echelon && x.tags.every((t) => tags.has(t)));
        expect(easierLoaded.map((x) => x.id), `${tag} ${e.ficheId}/${e.variantId}`).toEqual([]);
      }
    }
  });

  // Règle générique (précision de l'utilisateur, 28/11/2026) : tous les exercices de force (écartés, élévations, rowing, curls, extensions…), pas seulement l'écarté.
  it('balayage : aucune variante élastique / poids du corps quand une variante chargée de la même fiche, d’échelon <= et permise, est disponible', () => {
    const HB: MkOpts[] = [
      { profile: 'C', extraTags: ['banc'] },
      { profile: 'C', extraTags: ['banc', 'elastique'] },
      { profile: 'C', extraTags: ['banc', 'banc_inclinable', 'elastique', 'ancrage_porte'] },
      { profile: 'D', extraTags: ['banc', 'ancrage_porte', 'mini_bande'] },
      { profile: 'E' },
    ];
    let checked = 0;
    for (const eq of HB) for (const level of ['debutant', 'intermediaire', 'avance'] as const) for (const days of [3, 4, 5, 6]) for (const goal of ['muscle', 'force']) {
      const input = mk({ ...eq, level, days, dur: null, goal });
      const r = generateProgram(input);
      if (!r.ok) continue;
      const ctx = buildCtx(input);
      for (const s of r.program.sessions) for (const e0 of s.exercises) for (const e of [e0, ...(e0.alt ? [e0.alt] : [])]) {
        const f = byId(e.ficheId);
        const v = f.variantes.find((x) => x.id === e.variantId)!;
        if (f.type !== 'force' || isChargeable(v) || e.capped) continue;
        checked++;
        const better = allowedVariants(f, ctx).filter((x) => isChargeable(x) && x.echelon <= v.echelon);
        expect(better.map((x) => x.id), `${eq.profile} ${level} ${days} ${goal} ${s.label} ${e.ficheId}/${e.variantId}`).toEqual([]);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
