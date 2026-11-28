import { useEffect, useRef, useState } from 'preact/hooks';
import type { Profile as ProfileRow } from '../../data/model';
import { update } from '../../data/repo';
import { MAX_IMPORT_BYTES } from '../../data/validate';
import { exportData, importData, wipeAllData } from '../../data/backup';
import { Injuries } from './Injuries';
import { ImportCsv } from './ImportCsv';
import { ImagesImport } from '../../images/ImagesImport';
import { Equipment } from './Equipment';
import { Credits } from './Credits';
import { MySportCard } from './MySport';
import {
  DURATIONS, NIVEAUX, PLACES, PREGNANCY_CHOICES, WEEKDAYS, getGoals, goalsSummary, labelOf, type ProfileStep,
} from '../../data/profile-setup';
import type { MainGoalKey } from '../../data/model';
import { ReportsExport } from '../ReportsExport';
import { HealthNoticeText } from '../HealthNotice';
import { GainToggle, gainDisabledReason } from '../GainToggle';
import { SwitchRow } from '../SwitchRow';
import { DayPlacesCard } from './DayPlaces';
import { PlacePresetsCard } from './PlacePresets';
import { validDayPlaces } from '../../generator/day-places';
import { D30_TEXT } from '../../session/messages';
import { CORRECTIF_COU } from '../../generator/config';
import { getActiveProgram } from '../../session/program';
import type { Program } from '../../data/model';
import { applyTheme, getThemePref, type ThemePref } from '../theme';
import { checkForUpdate, clearCachesAndReload, UPDATE_TEXT } from '../update';

const THEMES: [ThemePref, string][] = [
  ['dark', 'Sombre'],
  ['light', 'Clair'],
  ['system', 'Auto'],
];

async function saveFile(name: string, text: string): Promise<void> {
  const file = new File([text], name, { type: 'application/json' });
  // Sur iPhone, la feuille de partage permet « Enregistrer dans Fichiers ».
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Profile({ profile, onChange, onWiped, onEditStep, onNoteSport }: {
  profile: ProfileRow;
  onChange: (p: ProfileRow) => void;
  onWiped: () => void;
  /** Ouvre une carte du parcours (undefined = tout le parcours). */
  onEditStep: (step?: ProfileStep) => void;
  /** Mon sport : ouvre « Noter une séance de sport ». */
  onNoteSport?: () => void;
}) {
  const [goal, setGoal] = useState<MainGoalKey | null>(null);
  const [others, setOthers] = useState<MainGoalKey[]>([]);
  useEffect(() => {
    getGoals().then((g) => {
      setGoal(g.main);
      setOthers(g.others);
    });
  }, []);
  // D31 : état de l'option de cardio, lu dans le programme actif (recalculé à chaque changement du profil).
  const [cardioOpt, setCardioOpt] = useState<Program['cardioOption']>(null);
  useEffect(() => {
    getActiveProgram().then((p) => setCardioOpt(p?.cardioOption ?? null), () => setCardioOpt(null));
  }, [profile.updatedAt]);
  const [theme, setTheme] = useState<ThemePref>(getThemePref());
  const [updating, setUpdating] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const doUpdate = async () => {
    setUpdating(true);
    setUpdateMsg(null);
    setUpdateMsg(UPDATE_TEXT[await checkForUpdate()]);
    setUpdating(false);
  };
  const [name, setName] = useState(profile.displayName);
  const [message, setMessage] = useState<string | null>(null);
  const [showCredits, setShowCredits] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const confirmDialog = useRef<HTMLDialogElement>(null);
  const noticeDialog = useRef<HTMLDialogElement>(null);

  const chooseTheme = (t: ThemePref) => {
    setTheme(t);
    applyTheme(t);
  };

  const saveName = async () => {
    const trimmed = name.trim();
    if (trimmed !== profile.displayName) onChange(await update('profile', profile.id, { displayName: trimmed }));
  };

  const doExport = async () => {
    const data = await exportData();
    const day = new Date().toISOString().slice(0, 10);
    await saveFile(`muscu-sauvegarde-${day}.json`, JSON.stringify(data, null, 2));
    setMessage('Sauvegarde créée. Garde ce fichier en lieu sûr : il contient tes données de santé.');
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setMessage('Import refusé : ce fichier est trop gros (20 Mo au maximum).');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setMessage("Ce fichier n'est pas lisible.");
      return;
    }
    const result = await importData(parsed);
    if (!result.ok) {
      setMessage(`Import refusé : ${result.errors[0]}`);
      return;
    }
    const total = Object.values(result.applied).reduce((a, b) => a + (b ?? 0), 0);
    setMessage(`Import terminé : ${total} élément(s) mis à jour.`);
    onWiped(); // recharge le profil depuis la base
  };

  const doWipe = async () => {
    confirmDialog.current?.close();
    await wipeAllData();
    onWiped();
  };

  if (showCredits) return <Credits onBack={() => setShowCredits(false)} />;

  return (
    <>
      <h1>Profil</h1>

      <div class="card">
        <label for="name" class="small dim">Prénom ou surnom</label>
        <input
          id="name"
          class="field"
          type="text"
          autocomplete="nickname"
          enterkeyhint="done"
          value={name}
          onInput={(e) => setName(e.currentTarget.value)}
          onBlur={saveName}
        />
      </div>

      <h2>Mon entraînement</h2>
      <div class="card">
        {([
          ['jours', 'Jours par semaine', profile.daysPerWeek === null ? '—' : String(profile.daysPerWeek)],
          ['bloques', 'Jours impossibles', profile.blockedWeekdays.length ? profile.blockedWeekdays.map((i) => WEEKDAYS[i]?.long.slice(0, 3)).join(', ') : 'aucun'],
          ['duree', 'Durée de séance', profile.sessionDurationMin === null && !profile.profileCompletedAt ? '—' : labelOf(DURATIONS, profile.sessionDurationMin)],
          ['lieu', 'Lieu', validDayPlaces(profile.dayPlaces) ? 'Un lieu par jour' : labelOf(PLACES, profile.place ?? null)],
          ['niveau', 'Niveau', labelOf(NIVEAUX, profile.level)],
          ['objectif', 'Objectifs', goalsSummary(goal, others)],
          ['grossesse', 'Grossesse', labelOf(PREGNANCY_CHOICES, profile.pregnancy ?? null)],
        ] as [ProfileStep, string, string][]).map(([step, label, value]) => (
          <button key={step} class="row" onClick={() => onEditStep(step)}>
            <span>{label}</span>
            <span class="dim">{value}</span>
          </button>
        ))}
      </div>
      <button class="btn" onClick={() => onEditStep()}>Refaire le parcours</button>
      <h2>Mes séances</h2>
      <div class="card">
        <GainToggle
          on={!!profile.gagnerDuTemps}
          disabledReason={gainDisabledReason(profile)}
          onToggle={async (on) => onChange(await update('profile', profile.id, { gagnerDuTemps: on }))}
        />
        {cardioOpt?.offered && (
          <SwitchRow
            id="profil-cardio-opt"
            label={cardioOpt.kind === 'sport' ? D30_TEXT.sportLabel : D30_TEXT.optionLabel}
            on={profile.seanceCardio ?? cardioOpt.accepted}
            help={cardioOpt.kind === 'sport' ? D30_TEXT.sportExplain : D30_TEXT.optionExplain}
            disabledReason={cardioOpt.disabledReason}
            onToggle={async (on) => onChange(await update('profile', profile.id, { seanceCardio: on }))}
          />
        )}
        <SwitchRow
          id="profil-salle"
          label={D30_TEXT.gymLabel}
          on={!!profile.salleAccess || profile.place === 'salle'}
          help={profile.place === 'salle' ? 'Ton lieu est déjà la salle.' : D30_TEXT.gymHelp}
          busy={profile.place === 'salle'}
          onToggle={async (on) => onChange(await update('profile', profile.id, { salleAccess: on }))}
        />
        <SwitchRow
          id="profil-dehors"
          label={D30_TEXT.outdoorLabel}
          on={!!profile.exterieur}
          help={D30_TEXT.outdoorHelp}
          onToggle={async (on) => onChange(await update('profile', profile.id, { exterieur: on }))}
        />
      </div>

      <DayPlacesCard profile={profile} onChange={onChange} />

      <PlacePresetsCard profile={profile} onChange={onChange} />

      <MySportCard profile={profile} onChange={onChange} onNote={() => onNoteSport?.()} />

      {CORRECTIF_COU.enabled && <h2>{D30_TEXT.neckTitle}</h2>}
      {CORRECTIF_COU.enabled && <>
      <p>{D30_TEXT.neckQuestion}</p>
      <div class="segmented" role="group" aria-label={D30_TEXT.neckTitle}>
        {D30_TEXT.neckChoices.map(([value, label]) => (
          <button key={value} aria-pressed={profile.neckScreen === value} onClick={async () => onChange(await update('profile', profile.id, { neckScreen: value as 'non' | 'oui' | 'refus' }))}>
            {label}
          </button>
        ))}
      </div>
      <p class="muted">{D30_TEXT.neckHelp}</p>
      </>}

      <h2>Affichage</h2>
      <div class="segmented" role="group" aria-label="Thème">
        {THEMES.map(([value, label]) => (
          <button key={value} aria-pressed={theme === value} onClick={() => chooseTheme(value)}>
            {label}
          </button>
        ))}
      </div>

      <h2>Mes données</h2>
      <p class="dim small">Tes données restent sur ton téléphone, rien n'est envoyé en ligne.</p>
      <p class="dim small">Sans compte, tes données ne sont que sur ce téléphone : fais une sauvegarde de temps en temps.</p>
      {message && <div class="toast" role="status">{message}</div>}
      <button class="btn" onClick={doExport}>Exporter une sauvegarde</button>
      <button class="btn" onClick={() => fileInput.current?.click()}>Importer une sauvegarde</button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          doImport(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
      <button class="btn btn-danger" onClick={() => confirmDialog.current?.showModal()}>
        Supprimer toutes mes données
      </button>

      <ImportCsv />

      <ImagesImport />

      <Equipment key={'eq' + (message ?? profile.id)} />

      <Injuries key={profile.id} />

      <ReportsExport key={message ?? 'r'} />

      <h2>Santé</h2>
      <button class="btn" onClick={() => noticeDialog.current?.showModal()}>Relire l'avertissement santé</button>

      <h2>À propos</h2>
      <button class="btn" onClick={() => setShowCredits(true)}>Crédits et licences</button>

      <p class="dim small version">Version {__APP_VERSION__}</p>
      <button class="btn" disabled={updating} onClick={doUpdate}>{updating ? 'Recherche…' : 'Mettre à jour l’app'}</button>
      {updateMsg && <div class="toast" role="status">{updateMsg}</div>}
      <button class="btn" disabled={updating} onClick={async () => { setUpdating(true); setUpdateMsg(UPDATE_TEXT[await clearCachesAndReload()]); setUpdating(false); }}>Recharger l’app en vidant son cache</button>
      <p class="dim small">Utile si l’app ne montre pas la dernière version. Ton profil et ton historique sont gardés.</p>

      <dialog ref={confirmDialog} aria-labelledby="wipe-title">
        <h2 id="wipe-title">Tout supprimer ?</h2>
        <p>Profil, séances, poids et réglages seront effacés de ce téléphone. Impossible de revenir en arrière.</p>
        <p class="dim small">Pense à exporter une sauvegarde avant.</p>
        <button class="btn btn-danger" onClick={doWipe}>Oui, tout supprimer</button>
        {/* Le focus va sur « Annuler », jamais sur l'action irréversible. */}
        <button class="btn" autofocus onClick={() => confirmDialog.current?.close()}>Annuler</button>
      </dialog>

      <dialog ref={noticeDialog} aria-label="Avertissement santé">
        <HealthNoticeText />
        <button class="btn btn-primary" onClick={() => noticeDialog.current?.close()}>J'ai compris</button>
      </dialog>
    </>
  );
}
