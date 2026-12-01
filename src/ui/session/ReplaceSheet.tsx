// Feuille « Remplacer cet exercice » du lecteur : 3 propositions au plus (src/session/replace.ts), un appui = remplacement.
import { useEffect, useState } from 'preact/hooks';
import type { ReplaceOption } from '../../session/replace';

/** Avis kiné du 30/11/2026 : texte de prudence sous la liste. */
export const REPLACE_CAUTION = 'Commence léger avec ce nouvel exercice ; s’il fait mal, arrête-le et touche « Ça fait mal ».';
export const REPLACE_NONE = 'Aucun exercice équivalent sûr avec ton matériel du jour. Tu peux passer cet exercice.';

export interface ReplaceSheetProps {
  /** Nom de l'exercice à remplacer. */
  current: string;
  load: () => Promise<ReplaceOption[]>;
  nameOf: (o: ReplaceOption) => string;
  /** Ligne courte sous le nom (séries, répétitions). */
  lineOf: (o: ReplaceOption) => string;
  onPick: (o: ReplaceOption) => void;
  onSkip: () => void;
  onClose: () => void;
}

export function ReplaceSheet({ current, load, nameOf, lineOf, onPick, onSkip, onClose }: ReplaceSheetProps) {
  const [opts, setOpts] = useState<ReplaceOption[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let off = false;
    load().then((o) => { if (!off) setOpts(o); }, () => { if (!off) { setFailed(true); setOpts([]); } });
    return () => { off = true; };
  }, []);
  return (
    <div class="sheet-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Remplacer cet exercice">
        <h2>Remplacer cet exercice</h2>
        <p class="dim small">À la place de {current}. Même muscle, matériel du jour.</p>
        {opts === null && <p class="dim" role="status">Recherche…</p>}
        {opts !== null && opts.length === 0 && (
          <>
            <p>{failed ? 'Lecture impossible. Tu peux passer cet exercice.' : REPLACE_NONE}</p>
            <button type="button" class="btn" onClick={onSkip}>Passer cet exercice</button>
          </>
        )}
        {opts !== null && opts.length > 0 && (
          <>
            <ul class="replace-list">
              {opts.map((o) => (
                <li key={o.ficheId}>
                  <button type="button" class="btn replace-opt" onClick={() => onPick(o)}>
                    <strong>{nameOf(o)}</strong>
                    <span class="dim small">{lineOf(o)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p class="dim small">{REPLACE_CAUTION}</p>
          </>
        )}
        <button type="button" class="btn btn-primary" onClick={onClose}>Annuler</button>
      </div>
    </div>
  );
}
