// Mes lieux (28/11/2026) : créer, nommer, modifier, supprimer des préréglages de lieu (« Chez Paul », « Salle du boulot »), de nature maison ou salle,
// avec tout le matériel cochable. Ils se choisissent ensuite jour par jour (« Lieu de chaque jour »). Privé, local. Mobile d'abord : une colonne, zones >= 44 px.
import { useState } from 'preact/hooks';
import type { PlacePreset, Profile } from '../../data/model';
import { list, newId, update } from '../../data/repo';
import { EQUIPMENT_GROUPS } from '../../data/equipment-options';
import { addPreset, deletePreset, MAX_PLACE_PRESETS, PLACE_NAME_MAX, presetsOf, startTags, updatePreset } from '../../data/place-presets';

export const PRESET_TEXT = {
  title: 'Mes lieux',
  intro: 'En plus de « Maison » et « Salle », crée tes lieux (chez un ami, la salle du boulot) avec leur matériel. Tu les choisis ensuite jour par jour dans « Lieu de chaque jour ».',
  add: 'Ajouter un lieu',
  name: 'Nom du lieu',
  kind: 'C’est plutôt',
  kindHome: 'Une maison',
  kindGym: 'Une salle',
  kindHomeHint: 'Maison : les exercices techniques (matériel spécialisé) ne sont jamais proposés, même avec des machines.',
  kindGymHint: 'Salle : mêmes règles que ta salle, avec seulement le matériel coché.',
  // knowledge/machines-etiquettes.md §6 (kine, 28/11/2026, PROVISOIRE).
  machinesHome: 'Machine ou poulie à la maison : vérifie que l’appareil est stable et que le câble et les réglages sont en bon état. Seul, garde 2 répétitions en réserve, pas d’échec.',
  save: 'Enregistrer',
  cancel: 'Annuler',
  edit: 'Modifier',
  del: 'Supprimer ce lieu',
  confirmDel: 'Confirmer la suppression',
  delHint: 'Les jours qui utilisent ce lieu reviennent à « Maison » ou « Salle ».',
  nameMissing: 'Donne un nom à ce lieu.',
  nameTaken: 'Ce nom est déjà pris.',
  full: `${MAX_PLACE_PRESETS} lieux au plus.`,
} as const;

const kindLabel = (k: PlacePreset['kind']) => (k === 'salle' ? 'salle' : 'maison');
/** Groupes cochables : tout le matériel, quelle que soit la nature du lieu. */
const GROUPS = EQUIPMENT_GROUPS.map((g) => ({ ...g, title: g.id === 'implicite' ? 'De base' : g.title, hint: undefined }));
const MACHINE_TAGS = ['machine', 'poulie', 'machine_cardio'];

function Editor({ draft, isNew, onSave, onCancel, onDelete, taken }: {
  draft: PlacePreset; isNew: boolean; onSave: (p: PlacePreset) => void; onCancel: () => void; onDelete: () => void; taken: (name: string) => boolean;
}) {
  const [p, setP] = useState(draft);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const toggle = (tag: string, on: boolean) => setP({ ...p, tags: on ? [...p.tags.filter((t) => t !== tag), tag] : p.tags.filter((t) => t !== tag) });
  const submit = () => {
    const name = p.name.trim();
    if (!name) return setErr(PRESET_TEXT.nameMissing);
    if (taken(name)) return setErr(PRESET_TEXT.nameTaken);
    onSave({ ...p, name });
  };
  return (
    <div class="card" role="group" aria-label={isNew ? PRESET_TEXT.add : `Modifier ${draft.name}`}>
      <label for="preset-name" class="small dim">{PRESET_TEXT.name}</label>
      <input id="preset-name" class="field" type="text" maxLength={PLACE_NAME_MAX} enterkeyhint="done" placeholder="Ex. Chez Paul"
        value={p.name} onInput={(e) => { setP({ ...p, name: e.currentTarget.value }); setErr(''); }} />
      {err && <p class="small" role="alert">{err}</p>}
      <p class="small dim">{PRESET_TEXT.kind}</p>
      <div class="segmented" role="group" aria-label="Nature du lieu">
        <button type="button" aria-pressed={p.kind === 'maison'} onClick={() => setP({ ...p, kind: 'maison' })}>{PRESET_TEXT.kindHome}</button>
        <button type="button" aria-pressed={p.kind === 'salle'} onClick={() => setP({ ...p, kind: 'salle' })}>{PRESET_TEXT.kindGym}</button>
      </div>
      <p class="dim small">{p.kind === 'salle' ? PRESET_TEXT.kindGymHint : PRESET_TEXT.kindHomeHint}</p>
      {GROUPS.map((g) => (
        <div key={g.id} role="group" aria-label={g.title}>
          <h3 class="eq-title">{g.title}</h3>
          {g.options.map((o) => (
            <label class="check" key={o.tag}>
              <input type="checkbox" checked={p.tags.includes(o.tag)} onChange={(e) => toggle(o.tag, e.currentTarget.checked)} />
              <span>{o.label}</span>
            </label>
          ))}
          {g.id === 'salle' && p.kind === 'maison' && p.tags.some((t) => MACHINE_TAGS.includes(t)) && <p class="dim small">{PRESET_TEXT.machinesHome}</p>}
        </div>
      ))}
      <button type="button" class="btn btn-primary" onClick={submit}>{PRESET_TEXT.save}</button>
      <button type="button" class="btn" onClick={onCancel}>{PRESET_TEXT.cancel}</button>
      {!isNew && (
        <>
          <button type="button" class="btn" onClick={() => (confirm ? onDelete() : setConfirm(true))}>{confirm ? PRESET_TEXT.confirmDel : PRESET_TEXT.del}</button>
          {confirm && <p class="dim small">{PRESET_TEXT.delHint}</p>}
        </>
      )}
    </div>
  );
}

export function PlacePresetsCard({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }) {
  const [editing, setEditing] = useState<{ draft: PlacePreset; isNew: boolean } | null>(null);
  const presets = presetsOf(profile);
  const save = async (patch: Partial<Profile>) => { onChange(await update('profile', profile.id, patch)); setEditing(null); };
  const startNew = async () => {
    const [eq] = await list('equipment');
    setEditing({ isNew: true, draft: { id: newId(), name: '', kind: 'maison', tags: eq ? startTags('maison', eq) : [] } });
  };
  if (editing) {
    const { draft, isNew } = editing;
    return (
      <Editor key={draft.id} draft={draft} isNew={isNew} onCancel={() => setEditing(null)}
        taken={(n) => ['maison', 'salle', 'dehors', 'repos'].includes(n.toLowerCase()) || presets.some((x) => x.id !== draft.id && x.name.toLowerCase() === n.toLowerCase())}
        onSave={(p) => save(isNew ? addPreset(profile, p) : updatePreset(profile, p.id, { name: p.name, kind: p.kind, tags: p.tags }))}
        onDelete={() => save(deletePreset(profile, draft.id))} />
    );
  }
  return (
    <div class="card" role="group" aria-label={PRESET_TEXT.title}>
      <h3 class="eq-title">{PRESET_TEXT.title}</h3>
      <p class="dim small">{PRESET_TEXT.intro}</p>
      {presets.map((x) => (
        <div key={x.id} class="preset-row">
          <p class="preset-name"><strong>{x.name}</strong> <span class="dim small">({kindLabel(x.kind)}, {x.tags.length} matériel{x.tags.length > 1 ? 's' : ''})</span></p>
          <button type="button" class="btn" aria-label={`${PRESET_TEXT.edit} ${x.name}`} onClick={() => setEditing({ isNew: false, draft: x })}>{PRESET_TEXT.edit}</button>
        </div>
      ))}
      {presets.length < MAX_PLACE_PRESETS
        ? <button type="button" class="btn" onClick={startNew}>{PRESET_TEXT.add}</button>
        : <p class="dim small">{PRESET_TEXT.full}</p>}
    </div>
  );
}
