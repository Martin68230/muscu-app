// @vitest-environment jsdom
// Mes lieux (préréglages) : résolution en matériel du générateur (matériel commun), migration (profil sans préréglage inchangé), import, écrans.
import { useState } from 'preact/hooks';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { ensureLocalUser } from '../../src/data/bootstrap';
import type { DayPlace, PlacePreset, Profile } from '../../src/data/model';
import { list, update } from '../../src/data/repo';
import { validateRow } from '../../src/data/validate';
import { deletePreset, resolveEquipment, setDayChoice, updatePreset, validDayPresets } from '../../src/data/place-presets';
import { DayPlacesCard } from '../../src/ui/screens/DayPlaces';
import { PlacePresetsCard } from '../../src/ui/screens/PlacePresets';
import { loadGeneratorInput } from '../../src/session/program';

afterEach(cleanup);

const paul: PlacePreset = { id: 'p1', name: 'Chez Paul', kind: 'maison', tags: ['halteres', 'poulie', 'banc', 'tapis'] };
const boulot: PlacePreset = { id: 'p2', name: 'Salle du boulot', kind: 'salle', tags: ['machine', 'poulie', 'halteres', 'banc'] };
const week: DayPlace[] = ['maison', 'maison', 'salle', 'repos', 'maison', 'dehors', 'repos'];
const eq = { tags: ['halteres', 'elastique'], disabledImplicit: ['chaise'], gymOff: ['rack'] };

describe('préréglages de lieu : résolution', () => {
  it('sans préréglage utilisé : matériel inchangé (profils existants)', () => {
    const r = resolveEquipment({ dayPlaces: week, placePresets: [paul] }, eq);
    expect(r).toMatchObject({ tags: eq.tags, disabledImplicit: eq.disabledImplicit, gymOff: eq.gymOff });
    expect(resolveEquipment({}, eq).tags).toBe(eq.tags);
  });
  it('maison + Chez Paul : matériel commun ; salle perso seule : seulement son matériel', () => {
    const p = { dayPlaces: week, placePresets: [paul, boulot], dayPresets: [null, 'p1', 'p2', null, null, null, null] };
    const r = resolveEquipment(p, eq);
    expect(r.tags).toEqual(['halteres']); // élastique absent chez Paul, poulie absente à la maison
    expect(r.disabledImplicit).toEqual(expect.arrayContaining(['chaise', 'marche_escalier']));
    expect(r.disabledImplicit).not.toContain('tapis');
    expect(r.gymOff).toContain('rack');
    expect(r.gymOff).not.toContain('machine');
    expect(r.gymOff).not.toContain('materiel_specialise'); // salle perso = mêmes règles que la salle (avis kiné)
    expect(r.common).toEqual({ maison: ['Maison', 'Chez Paul'], salle: [] });
  });
  it('tous les jours maison chez Paul : son matériel, machines comprises (données)', () => {
    const p = { dayPlaces: week, placePresets: [paul], dayPresets: ['p1', 'p1', null, null, 'p1', null, null] };
    expect(resolveEquipment(p, eq).tags).toEqual(['banc', 'halteres', 'poulie']);
    expect(resolveEquipment(p, eq).homeMachines).toEqual(['poulie']); // ouvertes par le générateur les jours de maison
  });
  it('choisir, changer la nature, supprimer', () => {
    let p: Pick<Profile, 'dayPlaces' | 'placePresets' | 'dayPresets'> = { dayPlaces: week, placePresets: [paul] };
    p = { ...p, ...setDayChoice(p, 5, 'p1') };
    expect(p.dayPlaces![5]).toBe('maison');
    expect(validDayPresets(p)![5]).toBe('p1');
    p = { ...p, ...updatePreset(p, 'p1', { kind: 'salle' }) };
    expect(p.dayPlaces![5]).toBe('salle');
    p = { ...p, ...deletePreset(p, 'p1') };
    expect(p.placePresets).toEqual([]);
    expect(p.dayPresets![5]).toBeNull();
    expect(p.dayPlaces![5]).toBe('salle');
  });
});

describe('préréglages de lieu : import et générateur', () => {
  it('validation d\'import : forme fermée, étiquettes connues, jours existants', async () => {
    await ensureLocalUser();
    const prof = (await list('profile'))[0];
    const ok = { ...prof, dayPlaces: week, placePresets: [paul], dayPresets: [null, 'p1', null, null, null, null, null] };
    expect(validateRow('profile', ok)).toEqual([]);
    expect(validateRow('profile', prof)).toEqual([]); // ancienne sauvegarde sans les champs
    expect(validateRow('profile', { ...ok, placePresets: [{ ...paul, tags: ['laser'] }] })).not.toEqual([]);
    expect(validateRow('profile', { ...ok, placePresets: [{ ...paul, kind: 'plage' }] })).not.toEqual([]);
    expect(validateRow('profile', { ...ok, placePresets: [{ ...paul, name: 'x'.repeat(41) }] })).not.toEqual([]);
    expect(validateRow('profile', { ...ok, dayPresets: [null, 'inconnu', null, null, null, null, null] })).not.toEqual([]);
  });
  it('loadGeneratorInput donne le matériel résolu', async () => {
    await ensureLocalUser();
    const prof = (await list('profile'))[0];
    const [e] = await list('equipment');
    await update('equipment', e.id, { tags: ['halteres', 'elastique'] });
    await update('profile', prof.id, { dayPlaces: week, placePresets: [paul], dayPresets: ['p1', null, null, null, null, null, null] });
    const loaded = await loadGeneratorInput([]);
    expect(loaded!.input.equipment.tags).toEqual(['halteres']);
    expect(loaded!.input.profile.dayPlaces).toEqual(week);
  });
});

function Host({ initial }: { initial: Profile }) {
  const [p, setP] = useState(initial);
  return <><DayPlacesCard profile={p} onChange={setP} /><PlacePresetsCard profile={p} onChange={setP} /></>;
}

describe('écrans Mes lieux et Lieu de chaque jour', () => {
  it('créer « Chez Paul » avec une poulie, le choisir le samedi, le renommer, le supprimer', async () => {
    await ensureLocalUser();
    const prof = (await list('profile'))[0];
    const start = await update('profile', prof.id, { dayPlaces: week, placePresets: [], dayPresets: [] });
    render(<Host initial={start} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un lieu' }));
    const name = await screen.findByLabelText('Nom du lieu');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toBeTruthy(); // nom obligatoire
    fireEvent.input(name, { target: { value: 'Chez Paul' } });
    fireEvent.click(screen.getByLabelText('Poulie'));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(async () => expect((await list('profile'))[0].placePresets?.[0]?.name).toBe('Chez Paul'));
    expect((await list('profile'))[0].placePresets![0].tags).toContain('poulie');
    // Le samedi : liste déroulante avec le nouveau lieu.
    const sam = await screen.findByRole('combobox', { name: 'Lieu du samedi' });
    const id = (await list('profile'))[0].placePresets![0].id;
    fireEvent.change(sam, { target: { value: id } });
    await waitFor(async () => expect((await list('profile'))[0].dayPresets?.[5]).toBe(id));
    expect((await list('profile'))[0].dayPlaces![5]).toBe('maison');
    // Renommer.
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Chez Paul' }));
    fireEvent.input(await screen.findByLabelText('Nom du lieu'), { target: { value: 'Chez Léa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(async () => expect((await list('profile'))[0].placePresets![0].name).toBe('Chez Léa'));
    // Supprimer (deux appuis) : le samedi revient à « Maison ».
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier Chez Léa' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer ce lieu' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmer la suppression' }));
    await waitFor(async () => expect((await list('profile'))[0].placePresets).toEqual([]));
    const after = (await list('profile'))[0];
    expect(after.dayPresets![5]).toBeNull();
    expect(after.dayPlaces![5]).toBe('maison');
    expect(validateRow('profile', after)).toEqual([]);
  });
});
