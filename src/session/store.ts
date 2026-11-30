// Séance en cours : machine à états (engine.ts) + enregistrement dans IndexedDB à CHAQUE action (reprise après fermeture).
// Tout est local : aucun accès réseau (CLAUDE.md A6). L'heure vient d'une horloge injectable (`now`, en ms).
import { getDB } from '../data/db';
import { create, get, list, update, listTrusted } from '../data/repo';
import type { CreatedMeta, InjuryZone, PlannedExercise, Program, ProgramDay, SetLog, WorkoutSession, NewRow } from '../data/model';
import {
  abandonSession, adjustRest, completeSet, currentView, endWarmup, finishSession, markPain, pairsForSession, reportSymptom, skipExercise, skipRest, startSession, withPerSide,
  replaceExerciseState, restTaken, SessionError, type EngineContext, type EngineState, type Outcome, type SessionView, type SetEntry, type SetInput, type SetResult,
} from './engine';
import { PROGRESSION } from './progression-config';
import { patchProgramVariant } from './progression-store';
import { R5_STOP_TEXT, U1_TEXT, U1_TEL } from './messages';
import { onForeground as timerOnForeground, realNow, REST_ADJUST_STEP_SEC, remainingMs, type ForegroundResult, type NowFn } from './timer';
import { painCheck, type PainCheck } from './history';
import { repriseAtEnd } from './missed';
import { repriseOf } from './missed-config';
import { dateKey } from './calendar';
import { applyReplacement } from './replace';
import { dayWithNeckStage } from './neck-stage';
import { programWeek, rotationFreeze, veilleMuscles, withProgramWeek } from './program';

/** Au-delà de 12 h, une séance « en cours » n'est plus reprise automatiquement : on propose de la terminer ou de l'abandonner. */
export const RESUME_MAX_MS = 12 * 3600 * 1000;

const iso = (ms: number): string => new Date(ms).toISOString();

function statusOf(o: Outcome): WorkoutSession['status'] {
  return o === 'en_cours' ? 'en_cours' : o === 'terminee' ? 'faite' : 'sautee';
}

function toPatch(state: EngineState, day: ProgramDay, now: number): Partial<NewRow<'sessions'>> {
  const view = currentView(day, state);
  return {
    status: statusOf(state.outcome),
    phase: state.phase,
    cursor: view.cursor ?? { exercise: view.exerciseIndex ?? 0, set: 0, face: 0, step: state.step },
    restEndsAt: state.rest?.endsAt ?? null,
    restTotalMs: state.rest?.totalMs ?? null,
    restKind: state.rest?.kind ?? null,
    skippedExercises: [...state.skipped],
    painExercises: [...state.painExercises],
    loadsKg: Object.fromEntries(Object.entries(state.loads)),
    lastActionAt: iso(now),
    endedAt: state.endedAt === null ? null : iso(state.endedAt),
    endReason: state.outcome === 'en_cours' ? null : state.outcome === 'terminee' ? 'terminee' : state.outcome === 'symptome' ? 'symptome' : 'abandon',
    echelonSwitches: Object.fromEntries(Object.entries(state.echelonSwitches).map(([k, v]) => [k, { ...v }])),
    calibDecided: [...state.calibDecided],
    calibDrops: [...(state.calibDrops ?? [])],
    calibClean: [...(state.calibClean ?? [])],
    calibRaises: [...(state.calibRaises ?? [])],
  };
}

function stateFromRow(row: WorkoutSession, day: ProgramDay, workSetsDone: number): EngineState {
  const fresh = startSession(day, row.startedAt ? Date.parse(row.startedAt) : Date.parse(row.createdAt));
  const loads = { ...fresh.loads };
  for (const [k, v] of Object.entries(row.loadsKg ?? {})) loads[Number(k)] = v;
  const rest =
    row.restEndsAt !== null && row.restEndsAt !== undefined
      ? { endsAt: row.restEndsAt, totalMs: row.restTotalMs ?? 0, kind: (row.restKind ?? 'repos') as 'repos' | 'transition' }
      : null;
  return {
    ...fresh,
    phase: row.phase ?? fresh.phase,
    step: row.cursor?.step ?? 0,
    skipped: [...(row.skippedExercises ?? [])],
    painExercises: [...(row.painExercises ?? [])],
    rest,
    endedAt: row.endedAt ? Date.parse(row.endedAt) : null,
    outcome: row.status === 'en_cours' ? 'en_cours' : row.status === 'faite' ? 'terminee' : row.endReason === 'symptome' ? 'symptome' : 'abandon',
    loads,
    workSetsDone,
    echelonSwitches: Object.fromEntries(Object.entries(row.echelonSwitches ?? {}).map(([k, v]) => [Number(k), { ...v }])),
    calibDecided: [...(row.calibDecided ?? [])],
    calibDrops: [...(row.calibDrops ?? [])],
    calibClean: [...(row.calibClean ?? [])],
    calibRaises: [...(row.calibRaises ?? [])],
  };
}

async function setsOfSession(sessionId: string): Promise<SetLog[]> {
  const db = await getDB();
  return (await db.getAllFromIndex('sets', 'sessionId', sessionId)).filter((s) => !s.deletedAt);
}

export interface SymptomOutcome {
  /** U1 en premier quand le cas est urgent (U2 : jamais derrière une autre question). */
  messages: string[];
  urgent: boolean;
  /** Numéro à composer (bouton d'appel) quand urgent. */
  tel: string | null;
}

/**
 * SUP-10 pour une séance créée : muscles principaux de la veille = séance du programme actif (veilleMuscles) + toute séance commencée
 * la veille. Doute (muscles illisibles) : null, aucune paire.
 */
export async function createdVeille(sessions: readonly WorkoutSession[], todayKey: string, mainMusclesOf: (ex: ProgramDay['exercises'][number]) => string[] | null): Promise<string[] | null> {
  const programs = await list('programs');
  const active = programs.find((p) => p.active && !p.deletedAt) ?? null;
  const fromProgram = active ? veilleMuscles(active, sessions, todayKey, mainMusclesOf) : [];
  if (fromProgram === null) return null;
  const [y, m, d] = todayKey.split('-').map(Number);
  const prevKey = dateKey(new Date(y, m - 1, d - 1));
  const out = new Set(fromProgram);
  for (const s of sessions) {
    // Toute séance commencée la veille (créée, ou d'un programme même plus actif : relecteur 27/11/2026) ; celles du programme actif
    // sont déjà lues par veilleMuscles (doublon sans effet : ensemble).
    if (s.deletedAt || !s.plan || s.status === 'prevue') continue;
    const when = s.startedAt ? dateKey(new Date(s.startedAt)) : s.plannedDate.slice(0, 10);
    if (when !== prevKey) continue;
    for (const ex of s.plan.exercises) {
      if (ex.role === 'cardio' || ex.jump) continue;
      const ms = mainMusclesOf(ex);
      if (ms === null) return null;
      ms.forEach((x) => out.add(x));
    }
  }
  return [...out];
}

export class SessionController {
  private lastSeenAt: number | null = null;

  private constructor(
    readonly sessionId: string,
    public day: ProgramDay,
    readonly programId: string | null,
    public state: EngineState,
    private ctx: EngineContext,
    private now: NowFn,
    /** D28 : séance créée à la demande (hors programme) : ne touche ni la rotation, ni la reprise, ni le programme actif. */
    readonly created: boolean = false,
  ) {}

  /**
   * Commence une séance. Refuse s'il en reste une « en cours » : la personne doit d'abord la reprendre, la terminer ou l'abandonner.
   * `opts.day` : copie du jour adaptée à la reprise douce (seance-manquee-v1.md SM-12), à la place du jour du programme.
   * Une ligne N (jour décalé `prevue`, SM-D2) de cette séance est réutilisée : elle passe `en_cours` puis `faite`, sa date prévue ne change pas.
   */
  static async start(program: Program, dayIndex: number, ctx: EngineContext, now: NowFn = realNow, opts: { day?: ProgramDay } = {}): Promise<SessionController> {
    const base = opts.day ?? program.days[dayIndex];
    if (!base) throw new SessionError('Séance introuvable.');
    const sessions = await listTrusted('sessions');
    const t0 = now();
    // Rampe du débutant (cardio-regles.md §3.4 f) : un bloc prévu « à partir de la semaine 3 » n'est pas joué avant.
    // D34 (PV3-VAR-4, 5 d) : jeu 1 ou jeu 2 selon la semaine, rotation gelée 2 semaines après une douleur ou une zone passée au niveau >= 1.
    const [allSets, injuries] = await Promise.all([listTrusted('sets'), list('injuries')]);
    const planned = await dayWithNeckStage(withProgramWeek(base, programWeek(program, t0), rotationFreeze(allSets, injuries, t0)), t0);
    // D26 (SUP-2 point 7) : paires non appliquées si un exercice est en étalonnage ou en retour après gêne (plan enregistré tel quel) ;
    // SUP-10 : ni si la séance de musculation de la veille (date réellement jouée) a travaillé un même muscle principal.
    const veille = ctx.mainMusclesOf ? veilleMuscles(program, sessions, dateKey(new Date(t0)), (ex) => ctx.mainMusclesOf!(ex)) : undefined;
    const day = withPerSide(pairsForSession(planned, ctx, { veille }), ctx);
    if (sessions.some((s) => s.status === 'en_cours')) throw new SessionError('Une séance est déjà en cours.');
    const t = now();
    const state = startSession(day, t);
    const fields = {
      status: 'en_cours' as const,
      startedAt: iso(t),
      endedAt: null,
      plan: day,
      ...toPatch(state, day, t),
    };
    const shifted = sessions.find((s) => s.programId === program.id && s.programDayIndex === dayIndex && s.status === 'prevue' && s.dejaDecalee);
    const row = shifted
      ? await update('sessions', shifted.id, fields)
      : await create('sessions', { programId: program.id, programDayIndex: dayIndex, plannedDate: dateKey(new Date(t)), note: '', ...fields } as NewRow<'sessions'>);
    return new SessionController(row.id, day, program.id, state, ctx, now);
  }

  /**
   * D28 « Créer une séance » : commence une séance ponctuelle (jour composé par createSession), SANS programme : programId et programDayIndex
   * sont null, le programme actif n'est pas lu ni modifié. `existingId` : ligne `prevue` ajoutée au calendrier, qui passe `en_cours` puis `faite`.
   * Refuse s'il reste une séance « en cours ».
   */
  static async startCreated(day: ProgramDay, meta: CreatedMeta, ctx: EngineContext, now: NowFn = realNow, existingId: string | null = null): Promise<SessionController> {
    const sessions = await listTrusted('sessions');
    if (sessions.some((s) => s.status === 'en_cours')) throw new SessionError('Une séance est déjà en cours.');
    const t = now();
    // Les paires décidées par le composeur ne sont appliquées que hors étalonnage ou retour après gêne (comme pour un programme).
    // Choix manuel compris ; SUP-10 : ni si la veille (programme actif OU séance créée la veille) a travaillé un même muscle principal.
    const veille = ctx.mainMusclesOf ? await createdVeille(sessions, dateKey(new Date(t)), (ex) => ctx.mainMusclesOf!(ex)) : undefined;
    const played = withPerSide(pairsForSession(day, ctx, { veille }), ctx);
    const state = startSession(played, t);
    const fields = { status: 'en_cours' as const, startedAt: iso(t), endedAt: null, plan: played, created: meta, ...toPatch(state, played, t) };
    const planned = existingId ? sessions.find((s) => s.id === existingId && s.status === 'prevue' && !s.deletedAt) : undefined;
    const row = planned
      ? await update('sessions', planned.id, fields)
      : await create('sessions', { programId: null, programDayIndex: null, plannedDate: dateKey(new Date(t)), note: '', ...fields } as NewRow<'sessions'>);
    return new SessionController(row.id, played, null, state, ctx, now, true);
  }

  /** Reprend une séance « en cours » (après fermeture de l'app). Le plan suivi est celui enregistré avec la séance. */
  static async resume(sessionId: string, ctx: EngineContext, now: NowFn = realNow): Promise<SessionController> {
    const row = await get('sessions', sessionId);
    if (!row || row.status !== 'en_cours' || !row.plan) throw new SessionError('Aucune séance à reprendre.');
    const sets = await setsOfSession(row.id);
    const state = stateFromRow(row, row.plan, sets.filter((s) => !s.isWarmup && s.completedAt).length);
    return new SessionController(row.id, row.plan, row.programId, state, ctx, now, !!row.created);
  }

  view(): SessionView {
    return currentView(this.day, this.state);
  }

  restRemainingMs(): number {
    return remainingMs(this.state.rest, this.now());
  }

  // ----- Actions (chacune est enregistrée) -----
  async endWarmup(): Promise<void> {
    await this.commit(endWarmup(this.day, this.state));
  }

  async completeSet(input: SetInput): Promise<SetResult> {
    const t = this.now();
    await this.closeRest(t); // repos encore ouvert (rare) : sa durée réelle est gardée avant la série suivante
    return this.applySet(completeSet(this.day, this.state, input, this.ctx, t));
  }

  /** « Ça fait mal » : série enregistrée avec pain = true, exercice arrêté, aucune hausse. Zone facultative. */
  async markPain(input: Omit<SetInput, 'pain'> & { zone?: InjuryZone | 'inconnu' | null } = {}): Promise<SetResult> {
    return this.applySet(markPain(this.day, this.state, input, this.ctx, this.now()));
  }

  async skipRest(): Promise<void> {
    await this.closeRest(this.now());
    await this.commit(skipRest(this.state));
  }

  async adjustRest(deltaSec: number): Promise<void> {
    if (Math.abs(deltaSec) !== REST_ADJUST_STEP_SEC) throw new SessionError('Réglage du repos : 15 s à la fois.');
    await this.commit(adjustRest(this.state, deltaSec, this.now()));
  }

  /** La confirmation (« Sauter cet exercice ? ») est demandée par l'interface avant l'appel. */
  async skipExercise(): Promise<void> {
    await this.commit(skipExercise(this.day, this.state));
  }

  /**
   * « Remplacer cet exercice » : remplace l'exercice `index` par `next` (propositions de replace.ts), défait son superset et enregistre le
   * nouveau plan dans la séance (reprise, historique, calendrier, bilan). `replacedFrom` garde l'exercice d'origine (re-choix possible).
   */
  async replaceExercise(index: number, next: PlannedExercise): Promise<void> {
    const prev = this.day;
    const cur = prev.exercises[index];
    if (!cur) throw new SessionError('Exercice introuvable.');
    const { replacedFrom: _r, ...original } = cur.replacedFrom ?? cur;
    const day = applyReplacement(prev, index, { ...next, replacedFrom: original as PlannedExercise });
    const state = replaceExerciseState(prev, day, this.state, index);
    this.day = day;
    await update('sessions', this.sessionId, { plan: day });
    await this.commit(state);
  }

  async finishSession(): Promise<WorkoutSession> {
    return this.afterEnd(await this.commit(finishSession(this.state, this.now())));
  }

  async abandonSession(): Promise<WorkoutSession> {
    return this.afterEnd(await this.commit(abandonSession(this.state, this.now())));
  }

  /** « J'ai un symptôme » : interrompt la séance, garde les séries déjà faites, expose U1 (15 ou 112) si urgent. */
  async reportSymptom(urgent = false): Promise<SymptomOutcome> {
    const r = reportSymptom(this.state, this.now(), urgent);
    await this.afterEnd(await this.commit(r.state));
    return {
      urgent,
      tel: urgent ? U1_TEL : null,
      messages: urgent ? [U1_TEXT, R5_STOP_TEXT] : [R5_STOP_TEXT],
    };
  }

  // ----- Arrière-plan -----
  onBackground(): void {
    this.lastSeenAt = this.now();
  }

  /** Retour au premier plan : le repos est recalculé depuis l'heure réelle. */
  onForeground(): ForegroundResult {
    const r = timerOnForeground(this.state.rest, this.now(), this.lastSeenAt);
    this.lastSeenAt = null;
    return r;
  }

  // ----- Interne -----
  /** R-FIN (seance-manquee-v1.md) : compteurs de reprise et plancher après un symptôme. Un échec ici ne bloque jamais la fin de séance. */
  private async afterEnd(row: WorkoutSession): Promise<WorkoutSession> {
    try {
      // D28 : une séance créée ne compte pas pour la reprise douce (sauf un symptôme, qui pose le plancher et le message de sécurité).
      if (this.created && row.endReason !== 'symptome') return row;
      const [profile] = await list('profile');
      if (!profile) return row;
      const [sets, programs] = await Promise.all([setsOfSession(row.id), list('programs')]);
      await update('profile', profile.id, { reprise: repriseAtEnd(repriseOf(profile), row, sets, programs) });
    } catch {
      /* l'état de reprise reste celui d'avant : prudent (aucune montée de palier ni fin de reprise) */
    }
    return row;
  }

  /**
   * Quand la personne quitte l'écran de repos : durée réellement prise, écrite sur la série qui précède (`restTakenSec`, bilan §3.1 point 2).
   * Rien n'est écrit si le repos a été sauté avant la fin, si c'est une transition de superset ou un repos d'échauffement.
   */
  private async closeRest(now: number): Promise<boolean> {
    if (!this.state.rest) return false;
    const sets = (await setsOfSession(this.sessionId)).filter((s) => s.completedAt).sort((a, b) => (a.completedAt! < b.completedAt! ? 1 : -1));
    const prev = sets[0];
    if (!prev) return true;
    const sec = restTaken(this.day, this.state, { completedAt: Date.parse(prev.completedAt!), isWarmup: !!prev.isWarmup }, now, PROGRESSION.bilan.maxRestTakenSec);
    if (sec !== null) await update('sets', prev.id, { restTakenSec: sec });
    return true;
  }

  private async applySet(result: SetResult): Promise<SetResult> {
    const replaced = await this.writeSet(result.entry);
    // Série rejouée (plantage entre l'enregistrement de la série et celui du curseur) : déjà comptée.
    if (replaced && !result.entry.isWarmup) result.state.workSetsDone = Math.max(0, result.state.workSetsDone - 1);
    await this.commit(result.state);
    // Échelon changé pendant la séance (étalonnage) : la prochaine séance démarre à cette variante (progression-et-bilan-v1.md §2 point 3).
    if (result.echelonChange && !this.created) await patchProgramVariant(this.programId, this.day.exercises[result.echelonChange.exercise].movementId, result.echelonChange.variantId);
    return result;
  }

  /** Une série = une ligne, retrouvée par sa clé : rejouer la même action après un plantage ne crée pas de doublon. */
  private async writeSet(e: SetEntry): Promise<boolean> {
    const ex = this.day.exercises[e.exercise];
    const data: NewRow<'sets'> = {
      sessionId: this.sessionId,
      movementId: ex.movementId,
      variantId: e.variantId,
      exerciseIndex: e.exercise,
      setIndex: e.set,
      targetRepsMin: e.targetRepsMin,
      targetRepsMax: e.targetRepsMax,
      reps: e.reps,
      loadKg: e.loadKg,
      rir: e.rir,
      felt: e.felt,
      pain: e.pain,
      comment: e.comment,
      completedAt: iso(e.completedAt),
      targetRir: e.targetRir,
      isCalibration: e.isCalibration,
      isWarmup: e.isWarmup,
      echelon: e.echelon,
      bandResistance: null,
      holdSec: e.holdSec,
      side: e.side,
      capped: e.capped,
      painZone: e.painZone,
      restTakenSec: null,
    };
    const existing = (await setsOfSession(this.sessionId)).find(
      (s) => s.exerciseIndex === e.exercise && s.setIndex === e.set && !!s.isWarmup === e.isWarmup && (s.side ?? null) === e.side,
    );
    if (existing) await update('sets', existing.id, data);
    else await create('sets', data);
    return !!existing;
  }

  private async commit(next: EngineState): Promise<WorkoutSession> {
    this.state = next;
    return update('sessions', this.sessionId, toPatch(next, this.day, this.now()));
  }
}

// ----- Au lancement de l'app -----
export interface Resumable {
  session: WorkoutSession;
  ageMs: number;
  /** `reprendre` : moins de 12 h ; sinon la personne choisit de terminer ou d'abandonner. */
  proposal: 'reprendre' | 'terminer_ou_abandonner';
}

export async function findResumable(nowMs: number = Date.now()): Promise<Resumable | null> {
  const open = (await listTrusted('sessions')).filter((s) => s.status === 'en_cours' && s.plan);
  if (!open.length) return null;
  const last = (s: WorkoutSession) => Date.parse(s.lastActionAt ?? s.startedAt ?? s.createdAt);
  const session = open.sort((a, b) => last(b) - last(a))[0];
  const ageMs = Math.max(0, nowMs - last(session));
  return { session, ageMs, proposal: ageMs < RESUME_MAX_MS ? 'reprendre' : 'terminer_ou_abandonner' };
}

/** Séance ancienne : « terminer » compte les séries faites (faite si au moins une série de travail, sinon abandonnée) ; « abandonner » garde les séries. */
export async function closeStaleSession(sessionId: string, how: 'terminer' | 'abandonner', ctx: EngineContext, nowMs: number = Date.now()): Promise<WorkoutSession> {
  const row = await get('sessions', sessionId);
  if (!row || row.status !== 'en_cours' || !row.plan) throw new SessionError('Aucune séance à clore.');
  const ctl = await SessionController.resume(sessionId, ctx, () => nowMs);
  return how === 'terminer' ? ctl.finishSession() : ctl.abandonSession();
}

/** Douleur sur plusieurs séances : propositions niveau 2 ou 3 et signe S1 (jamais appliqués sans confirmation). */
export async function currentPainCheck(): Promise<PainCheck> {
  const [sets, sessions, injuries] = await Promise.all([listTrusted('sets'), listTrusted('sessions'), list('injuries')]);
  return painCheck(sets, sessions, injuries);
}

