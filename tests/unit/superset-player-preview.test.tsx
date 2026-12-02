// @vitest-environment jsdom
// Superset : l'aperçu n'annonce que ce que le lecteur applique ; le lecteur enchaîne A puis B sans repos long, repos de la paire après B.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import type { Program } from '../../src/data/model';
import type { NextSession } from '../../src/session/program';
import { PreviewView } from '../../src/ui/screens/Preview';
import { FicheImages } from '../../src/ui/screens/Fiche';
import { completeSet, currentView, endWarmup, NEUTRAL_CONTEXT, pairsForSession, startSession, type EngineContext } from '../../src/session/engine';
import { PAIR_DEFERRED_TEXT, pairChainText } from '../../src/session/messages';
import { remainingMs } from '../../src/session/timer';
import { day, ex } from './session-helpers';

afterEach(cleanup);
const T0 = Date.parse('2026-12-02T10:00:00.000Z');
const ok = { reps: 10, loadKg: 10, rir: 2 };

const pair = () => day([
  ex({ variantId: 'a', movementId: 'ma', sets: 2, restSec: 90, supersetGroup: 'g1' }),
  ex({ variantId: 'b', movementId: 'mb', sets: 2, restSec: 60, supersetGroup: 'g1' }),
]);

describe('lecteur : le superset enchaîne vraiment', () => {
  it('A1 -> B1 (transition courte, « enchaîne ») -> repos de la paire (le plus long) -> A2 -> B2', () => {
    const d = pair();
    let s = startSession(d, T0);
    if (currentView(d, s).phase === 'echauffement') s = endWarmup(d, s);
    expect(currentView(d, s).exerciseIndex).toBe(0);
    let r = completeSet(d, s, ok, NEUTRAL_CONTEXT, T0 + 1000);
    s = r.state;
    // juste après A1 : B tout de suite, transition courte (pas le repos de 90 s)
    expect(currentView(d, s).exerciseIndex).toBe(1);
    expect(s.rest?.kind).toBe('transition');
    expect(remainingMs(s.rest, T0 + 1000)).toBeLessThan(30_000);
    expect(pairChainText('Rowing')).toBe('Enchaîne avec Rowing');
    r = completeSet(d, s, ok, NEUTRAL_CONTEXT, T0 + 40_000);
    s = r.state;
    // après B1 : repos de la paire = le plus long des deux (90 s), puis A série 2
    expect(s.rest?.kind).toBe('repos');
    expect(remainingMs(s.rest, T0 + 40_000)).toBe(90_000);
    expect(currentView(d, s).exerciseIndex).toBe(0);
    expect(currentView(d, s).setNumber).toBe(2);
    // chaque exercice garde sa propre saisie
    expect(r.entry.exercise).toBe(1);
  });
});

describe('aperçu : n’annonce que la paire réellement appliquée', () => {
  const d = pair();
  const program = { days: [d], explanation: [], messages: [] } as unknown as Program;
  const next = { dayIndex: 0, day: d, tooSoon: false, availableAtMs: null, scheduledToday: true } as NextSession;

  it('paire appliquée : « Superset avec … »', () => {
    render(<PreviewView program={program} next={next} fiches={[]} onBegin={() => undefined} />);
    expect(screen.getAllByText(/Superset avec/).length).toBe(2);
    expect(screen.queryByText(PAIR_DEFERRED_TEXT)).toBeNull();
  });

  it('paire non appliquée au démarrage (débutant, gêne, veille, étalonnage) : pas de « Superset », message clair', () => {
    render(<PreviewView program={program} next={next} fiches={[]} onBegin={() => undefined} deferredPairs={['ma', 'mb']} />);
    expect(screen.queryByText(/Superset avec/)).toBeNull();
    expect(screen.getAllByText(PAIR_DEFERRED_TEXT).length).toBe(2);
  });

  it('le moteur (même décision que l’aperçu) défait la paire d’un débutant et marque pairDeferred', () => {
    const ctx: EngineContext = { ...NEUTRAL_CONTEXT, pairNotReady: () => true };
    const played = pairsForSession(pair(), ctx);
    expect(played.exercises.every((e) => !e.supersetGroup && e.pairDeferred === 'debutant')).toBe(true);
  });
});

describe('lecteur : aperçu aussi sans image (pictogramme du matériel)', () => {
  const base = { id: 'f1', nom: 'Bascule du bassin', variantes: [{ id: 'v', nom: 'v', echelon: 0, tags: [] as string[] }], images: [] as { src: string; type: string }[] };
  it('avec image : l’image, pas le pictogramme ; sans image : le pictogramme à la place', () => {
    const fb = <span data-testid="fb">picto</span>;
    const { container } = render(<FicheImages fiche={{ ...base, images: [{ src: 'a.webp', type: 'illustration' }] } as never} compact fallback={fb} />);
    expect(container.querySelector('img.fiche-img')).not.toBeNull();
    expect(screen.queryByTestId('fb')).toBeNull();
    cleanup();
    render(<FicheImages fiche={base as never} compact fallback={fb} />);
    expect(screen.getByTestId('fb')).toBeTruthy();
  });
});
