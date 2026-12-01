// @vitest-environment jsdom
// Feuille « Remplacer cet exercice » du lecteur (src/ui/session/ReplaceSheet.tsx).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { REPLACE_CAUTION, REPLACE_NONE, ReplaceSheet } from '../../src/ui/session/ReplaceSheet';
import type { ReplaceOption } from '../../src/session/replace';

afterEach(cleanup);

const opt = (id: string): ReplaceOption => ({ ficheId: id, inWeek: false, gain: 0, sameMove: true, exercise: { movementId: id, sets: 3, repsMin: 8, repsMax: 12 } as never });
const props = (load: () => Promise<ReplaceOption[]>, o: Partial<Parameters<typeof ReplaceSheet>[0]> = {}) => ({
  current: 'Presse à cuisses', load, nameOf: (x: ReplaceOption) => `Nom ${x.ficheId}`, lineOf: () => '3 séries de 8 à 12',
  onPick: vi.fn(), onSkip: vi.fn(), onClose: vi.fn(), ...o,
});

describe('ReplaceSheet', () => {
  it('affiche les propositions, la prudence, et remplace en un appui', async () => {
    const p = props(async () => [opt('a'), opt('b')]);
    render(<ReplaceSheet {...p} />);
    expect(screen.getByRole('dialog', { name: 'Remplacer cet exercice' })).toBeTruthy();
    expect(screen.getByText(/À la place de Presse à cuisses/)).toBeTruthy();
    const b = await screen.findByRole('button', { name: /Nom b/ });
    expect(screen.getByText(REPLACE_CAUTION)).toBeTruthy();
    fireEvent.click(b);
    expect(p.onPick).toHaveBeenCalledWith(expect.objectContaining({ ficheId: 'b' }));
  });

  it('rien de sûr : le dit et propose de passer l\'exercice', async () => {
    const p = props(async () => []);
    render(<ReplaceSheet {...p} />);
    expect(await screen.findByText(REPLACE_NONE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Passer cet exercice' }));
    expect(p.onSkip).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(p.onClose).toHaveBeenCalled();
  });

  it('lecture impossible : message prudent, aucune proposition', async () => {
    render(<ReplaceSheet {...props(() => Promise.reject(new Error('x')))} />);
    expect(await screen.findByText(/Lecture impossible/)).toBeTruthy();
  });
});
