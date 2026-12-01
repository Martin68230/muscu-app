// @vitest-environment jsdom
// « Toute la semaine : [lieu] » : un même lieu pour tous les jours d'entraînement, repos conservés, jour modifiable ensuite.
import { useState } from 'preact/hooks';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { ensureLocalUser } from '../../src/data/bootstrap';
import type { Profile } from '../../src/data/model';
import { list, update } from '../../src/data/repo';
import { setWeekChoice, weekChoice } from '../../src/data/place-presets';
import { DayPlacesCard } from '../../src/ui/screens/DayPlaces';

afterEach(cleanup);
const Host = ({ initial }: { initial: Profile }) => { const [p, setP] = useState(initial); return <DayPlacesCard profile={p} onChange={setP} />; };
const PRE = { id: 'p1', name: 'Chez Paul', kind: 'maison' as const, tags: ['halteres'] };

describe('Toute la semaine', () => {
  it('fonction pure : repos gardés, lieu perso, mélange détecté', () => {
    const base = { dayPlaces: ['salle', 'maison', 'repos', 'maison', 'salle', 'repos', 'dehors'] as never, placePresets: [PRE], dayPresets: [] as (string | null)[], place: 'maison' as const };
    const s = setWeekChoice(base, 'salle');
    expect(s.dayPlaces).toEqual(['salle', 'salle', 'repos', 'salle', 'salle', 'repos', 'dehors']);
    const c = setWeekChoice(base, 'p1');
    expect(c.dayPlaces).toEqual(['maison', 'maison', 'repos', 'maison', 'maison', 'repos', 'dehors']);
    expect(c.dayPresets).toEqual(['p1', 'p1', null, 'p1', 'p1', null, null]);
    expect(setWeekChoice(base, 'inconnu')).toEqual({});
    expect(weekChoice(base)).toBeNull();
    expect(weekChoice({ ...base, ...c })).toBeNull(); // le dimanche « dehors » reste
    expect(weekChoice({ dayPlaces: ['salle', 'salle', 'repos', 'salle', 'salle', 'repos', 'salle'] as never, place: 'salle' })).toBe('salle');
    expect(setWeekChoice({ place: 'salle' }, 'maison').dayPlaces).toEqual(Array(7).fill('maison'));
  });
  it('écran : lieu unique -> semaine en salle, repos conservé, puis un jour modifié', async () => {
    await ensureLocalUser();
    const prof = (await list('profile'))[0];
    const p0 = await update('profile', prof.id, { placePresets: [PRE], dayPlaces: ['maison', 'maison', 'repos', 'maison', 'maison', 'maison', 'maison'] as never, dayPresets: [] });
    render(<Host initial={p0} />);
    const sel = screen.getByRole('combobox', { name: 'Toute la semaine' }) as HTMLSelectElement;
    expect(sel.value).toBe('maison');
    fireEvent.change(sel, { target: { value: 'p1' } });
    await waitFor(async () => expect((await list('profile'))[0].dayPresets).toEqual(['p1', 'p1', null, 'p1', 'p1', 'p1', 'p1']));
    expect((await list('profile'))[0].dayPlaces![2]).toBe('repos');
    fireEvent.change(sel, { target: { value: 'salle' } });
    await waitFor(async () => expect((await list('profile'))[0].dayPlaces).toEqual(['salle', 'salle', 'repos', 'salle', 'salle', 'salle', 'salle']));
    expect((await list('profile'))[0].place).toBe('salle');
    fireEvent.change(screen.getByRole('combobox', { name: 'Lieu du jeudi' }), { target: { value: 'maison' } });
    await waitFor(async () => expect((await list('profile'))[0].dayPlaces![3]).toBe('maison'));
    expect((screen.getByRole('combobox', { name: 'Toute la semaine' }) as HTMLSelectElement).value).toBe('');
  });
});
