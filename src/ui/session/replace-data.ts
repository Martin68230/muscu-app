// Données de « Remplacer cet exercice » : lues dans IndexedDB à l'ouverture de la feuille (aucun réseau, utilisable hors-ligne).
import { get, list, listTrusted } from '../../data/repo';
import type { PlannedExercise, ProgramDay } from '../../data/model';
import { buildCtx } from '../../generator/context';
import { painFrozen } from '../../session/adaptation';
import { programWeek, rotationFreeze, withProgramWeek } from '../../session/program';
import { replacementOptions, type ReplaceOption } from '../../session/replace';
import type { PlayerData } from './launch';

export interface ReplaceTarget {
  sessionId: string;
  programId: string | null;
  day: ProgramDay;
  index: number;
  painExercises: readonly number[];
}

/** Propositions pour l'exercice `t.index` de la séance en cours ; [] si rien de sûr ou profil incomplet. */
export async function loadReplaceOptions(data: PlayerData, t: ReplaceTarget, nowMs: number = Date.now()): Promise<ReplaceOption[]> {
  if (!data.input) return [];
  const [row, sets] = await Promise.all([get('sessions', t.sessionId), listTrusted('sets')]);
  const cur = t.day.exercises[t.index];
  if (!cur) return [];
  // Séries de travail déjà faites dans CETTE séance sur l'exercice ou son partenaire de superset.
  const group = cur.supersetGroup;
  const members = new Set(t.day.exercises.map((e, j) => (j === t.index || (group && e.supersetGroup === group) ? j : -1)).filter((j) => j >= 0));
  const mine = sets.filter((s) => s.sessionId === t.sessionId && !s.deletedAt && s.completedAt);
  const workSetsDone = mine.filter((s) => !s.isWarmup && members.has(s.exerciseIndex)).length;
  const sessionPainZones = mine.filter((s) => s.pain).map((s) => s.painZone ?? 'inconnu');
  // Relecteur 30/11/2026 : exercices douloureux = arrêtés par « Ça fait mal » OU portant une série douloureuse (zones « inconnu » étendues à leurs fiches).
  const painIdx = [...new Set([...t.painExercises, ...mine.filter((s) => s.pain).map((s) => s.exerciseIndex)])];
  // Semaine type du programme (jeu de la semaine) avec la séance du jour telle qu'elle est jouée.
  let week: { days: ProgramDay[]; dayIndex: number } | null = null;
  if (t.programId && row?.programDayIndex != null) {
    const program = (await list('programs')).find((p) => p.id === t.programId);
    if (program && program.days[row.programDayIndex]) {
      const pw = programWeek(program, nowMs);
      const freeze = rotationFreeze(sets, data.injuries, nowMs);
      week = { days: program.days.map((d, i) => (i === row.programDayIndex ? t.day : withProgramWeek(d, pw, freeze))), dayIndex: row.programDayIndex };
    }
  }
  const ctx = buildCtx(data.input, t.day.place ? { place: t.day.place } : {});
  const zonesOfMovement = (id: string): readonly string[] => Object.keys(data.fiches.find((f) => f.id === id)?.securite.zones ?? {});
  return replacementOptions({
    day: t.day, index: t.index, original: cur.replacedFrom ?? null, ctx, pool: data.input.fiches, week, workSetsDone,
    painExercises: painIdx, sessionPainZones, symptomFrozen: data.frozen,
    painFrozen: (ex: PlannedExercise) => painFrozen({ movementId: ex.movementId, zones: zonesOfMovement(ex.movementId), sets, sessions: data.sessions, zonesOfMovement }),
  });
}
