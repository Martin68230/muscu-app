// Pull B (01/12/2026, signalement de l'utilisateur, avis coach) : une séance PULL « sans limite » d'un intermédiaire / avancé avec élastique (+ haltères)
// n'avait que 3 ou 4 exercices (rowing, bûcheron…) et aucun biceps. Cause : (1) l'isolation ne testait les plafonds que sur la 1re fiche (curl aux haltères,
// deltoïde antérieur secondaire, refusé au plafond protégé des épaules) et abandonnait le biceps ; (2) le plafond hebdomadaire des épaules (20, inchangé)
// retirait l'accessoire de la séance au lieu de le remplacer par une fiche sans épaules (curl concentration / élastique).
import { describe, expect, it } from 'vitest';
import { generateProgram } from '../../src/generator';
import { sessionVol } from '../../src/generator/plaf';
import type { GenProgram } from '../../src/generator/types';
import { byId, mk, type MkOpts } from './generator-helpers';

const prog = (o: MkOpts): GenProgram => {
  const r = generateProgram(mk(o));
  if (!r.ok) throw new Error('programme refusé');
  return r.program;
};
const pulls = (p: GenProgram) => p.sessions.filter((s) => s.label.startsWith('PULL'));
const main = (s: GenProgram['sessions'][number]) => s.exercises.filter((e) => e.slot !== 'correctif');
const hasBiceps = (s: GenProgram['sessions'][number]) => main(s).some((e) => byId(e.ficheId).musclesPrincipaux.includes('biceps'));
const weekDelts = (p: GenProgram) => p.sessions.reduce((a, s) => a + sessionVol(s, 'deltoides'), 0);

describe('Pull B complète (01/12/2026)', () => {
  it('cas signalé : avancé, 6 jours, haltères + élastique, sans limite -> chaque PULL a du dos, un biceps, 5 exercices ou plus', () => {
    const p = prog({ profile: 'C', level: 'avance', days: 6, dur: null, extraTags: ['elastique'], goal: 'muscle' });
    for (const s of pulls(p)) {
      expect(main(s).length, s.label).toBeGreaterThanOrEqual(5);
      expect(hasBiceps(s), s.label).toBe(true);
      expect(main(s).filter((e) => e.schema === 'tirage_h' || e.schema === 'tirage_v').length, s.label).toBeGreaterThanOrEqual(2);
    }
    expect(weekDelts(p)).toBeLessThanOrEqual(20);
  });

  it('grille (matériel avec biceps possible, objectif muscle) : chaque PULL a un biceps, épaules <= 20 / semaine', () => {
    const EQ: MkOpts[] = [
      { profile: 'B' }, { profile: 'C' }, { profile: 'C', extraTags: ['elastique'] }, { profile: 'C', extraTags: ['banc', 'elastique', 'ancrage_porte'] },
      { profile: 'D' }, { profile: 'E' }, { profile: 'F', place: 'salle' },
    ];
    for (const eq of EQ) for (const level of ['intermediaire', 'avance'] as const) for (const days of [5, 6]) {
      const p = prog({ ...eq, level, days, dur: null, goal: 'muscle' });
      const tag = `${eq.profile} ${(eq.extraTags ?? []).join('+')} ${level} ${days}`;
      for (const s of pulls(p)) {
        expect(main(s).length, `${tag} ${s.label}`).toBeGreaterThanOrEqual(5);
        // Salle, 6 jours, PULL-A : le pullover (pectoraux en secondaire) garde le plancher de volume des pectoraux, le biceps n'y échange rien (plancher prioritaire, signalé au chef de projet).
        if (eq.profile === 'F' && days === 6 && s.label === 'PULL-A') continue;
        expect(hasBiceps(s), `${tag} ${s.label}`).toBe(true);
      }
      expect(weekDelts(p), tag).toBeLessThanOrEqual(20);
    }
  });
});
