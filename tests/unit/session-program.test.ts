import { describe, expect, it } from 'vitest';
import { ensureLocalUser } from '../../src/data/bootstrap';
import { create, list, update } from '../../src/data/repo';
import { importData, exportData, wipeAllData } from '../../src/data/backup';
import type { Program, WorkoutSession } from '../../src/data/model';
import { computeInputsHash, ensureActiveProgram, GENERATOR_VERSION, getActiveProgram, nextSession, programPreview, projectedDaysFor } from '../../src/session/program';
import { isCardioDay } from '../../src/generator';
import { FICHES, mk, PROFILES } from './generator-helpers';

const MON = Date.parse('2026-10-26T08:00:00.000Z'); // lundi

async function seedProfile(over: { days?: number; level?: 'debutant' | 'intermediaire' | 'avance'; complete?: boolean } = {}) {
  const profile = await ensureLocalUser();
  await update('profile', profile.id, {
    level: over.level ?? 'intermediaire', daysPerWeek: over.days ?? 3, sessionDurationMin: 45, place: 'maison',
    profileCompletedAt: over.complete === false ? null : '2026-10-20T10:00:00.000Z',
  });
  const [eq] = await list('equipment');
  await update('equipment', eq.id, { preset: 'perso', tags: PROFILES.C.tags, dumbbellWeightsKg: [2, 4, 6, 8, 10] });
  await create('goals', { goalKey: 'muscle', rank: 1 });
  return { profile, eqId: eq.id };
}

describe('programme actif', () => {
  it('profil incomplet : pas de programme', async () => {
    await seedProfile({ complete: false });
    const r = await ensureActiveProgram(FICHES);
    expect(r).toMatchObject({ ok: false, code: 'PROFIL' });
  });

  it('génère et enregistre un seul programme actif, avec empreinte, explication de 2 lignes, durée et messages', async () => {
    await seedProfile();
    const r = await ensureActiveProgram(FICHES, { todayIso: '2026-10-26' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.regenerated).toBe(true);
    const p = r.program;
    expect(p.active).toBe(true);
    expect(p.days).toHaveLength(3);
    expect(p.inputsHash).toMatch(/^[0-9a-f]+$/);
    expect(p.explanation).toHaveLength(2);
    expect(p.days[0].estimatedMin).toBeGreaterThan(0);
    expect(p.days[0].warmup).toBeDefined();
    expect(Array.isArray(p.messages)).toBe(true);
    expect(programPreview(p).days).toHaveLength(3);
    expect(await list('programs')).toHaveLength(1);
  });

  it('mêmes entrées : le programme enregistré est rendu sans régénération', async () => {
    await seedProfile();
    const a = await ensureActiveProgram(FICHES);
    const b = await ensureActiveProgram(FICHES);
    expect(a.ok && b.ok && !b.regenerated && b.program.id === a.program.id).toBe(true);
    expect(await list('programs')).toHaveLength(1);
  });

  it('le profil change (niveau, matériel, blessure, jours) : régénération, l’ancien programme est gardé mais inactif', async () => {
    const { profile, eqId } = await seedProfile();
    const first = await ensureActiveProgram(FICHES);
    if (!first.ok) throw new Error('attendu ok');

    await update('profile', profile.id, { level: 'debutant' });
    const second = await ensureActiveProgram(FICHES);
    expect(second.ok && second.regenerated).toBe(true);

    await update('equipment', eqId, { tags: PROFILES.A.tags });
    const third = await ensureActiveProgram(FICHES);
    expect(third.ok && third.regenerated).toBe(true);

    await create('injuries', { zone: 'genou', side: null, level: 3, note: '', active: true });
    const fourth = await ensureActiveProgram(FICHES);
    expect(fourth.ok && fourth.regenerated).toBe(true);

    const all = await list('programs');
    expect(all).toHaveLength(4);
    expect(all.filter((p) => p.active)).toHaveLength(1);
    expect((await getActiveProgram())?.id).toBe(fourth.ok ? fourth.program.id : '');
    const hashes = new Set(all.map((p) => p.inputsHash));
    expect(hashes.size).toBe(4);
  });

  it('matériel coché ou décoché : nouveau programme et message ; séance en cours et historique intacts', async () => {
    const { eqId } = await seedProfile();
    const first = await ensureActiveProgram(FICHES);
    if (!first.ok) throw new Error('attendu ok');
    expect(first.program.equipmentChanged).toBe(false);
    const plan = first.program.days[0];
    const running = await create('sessions', {
      programId: first.program.id, programDayIndex: 0, plannedDate: '2026-10-26', status: 'en_cours',
      startedAt: '2026-10-26T08:00:00.000Z', endedAt: null, note: '', plan,
    } as never);

    await update('equipment', eqId, { tags: [...PROFILES.C.tags, 'roue_abdos'] });
    const withWheel = await ensureActiveProgram(FICHES);
    expect(withWheel.ok && withWheel.regenerated && withWheel.program.equipmentChanged).toBe(true);
    await update('equipment', eqId, { tags: PROFILES.C.tags });
    const without = await ensureActiveProgram(FICHES);
    expect(without.ok && without.regenerated && without.program.equipmentChanged).toBe(true);

    const [after] = (await list('sessions')).filter((x) => x.id === running.id);
    expect(after.programId).toBe(first.program.id);
    expect(after.plan).toEqual(plan);
    expect(after.status).toBe('en_cours');
    const programs = await list('programs');
    expect(programs.find((p) => p.id === first.program.id)?.active).toBe(false);
    expect(programs.filter((p) => p.active)).toHaveLength(1);
  });

  // D25 : 1 à 6 jours sont générés ; 7 jours reste hors périmètre.
  it('jours non gérés (7 par semaine) : aucun programme actif, message clair', async () => {
    const { profile } = await seedProfile();
    await ensureActiveProgram(FICHES);
    await update('profile', profile.id, { daysPerWeek: 7 });
    const r = await ensureActiveProgram(FICHES);
    expect(r).toMatchObject({ ok: false, code: 'HORS' });
    expect(r.ok ? [] : r.messages.map((m) => m.id)).toContain('V-MSG-HORS');
    expect(await getActiveProgram()).toBeUndefined();
  });

  it('empreinte stable : l’ordre des listes ne compte pas, un champ qui compte la change', () => {
    const a = mk({ profile: 'C', blocked: [5, 6] });
    const b = mk({ profile: 'C', blocked: [6, 5] });
    expect(computeInputsHash(a)).toBe(computeInputsHash(b));
    expect(computeInputsHash(mk({ profile: 'C', days: 2 }))).not.toBe(computeInputsHash(a));
    expect(computeInputsHash(mk({ profile: 'C', preg: 'enceinte' }))).not.toBe(computeInputsHash(a));
    expect(computeInputsHash(mk({ profile: 'C', injuries: [['genou', 1]] }))).not.toBe(computeInputsHash(a));
  });

  it('une sauvegarde avec programme (nouveaux champs) s’exporte et se réimporte ; une ancienne sans ces champs reste valide', async () => {
    await seedProfile();
    await ensureActiveProgram(FICHES);
    const file = await exportData();
    expect((await importData(file)).ok).toBe(true);
    const old = structuredClone(file);
    for (const p of old.data.programs) {
      delete (p as Partial<Program>).inputsHash;
      delete (p as Partial<Program>).explanation;
      delete (p as Partial<Program>).messages;
    }
    expect((await importData(old)).ok).toBe(true);
  });
});

describe('sauvegarde : export puis import (Profil)', () => {
  it('restitue profil, matériel, programme et historique (séances et séries)', async () => {
    const { profile, eqId } = await seedProfile();
    await update('equipment', eqId, { dumbbellWeightsKg: [2.5, 12.5] });
    const prog = await ensureActiveProgram(FICHES);
    if (!prog.ok) throw new Error('attendu ok');
    const sess = await create('sessions', {
      programId: prog.program.id, programDayIndex: 0, plannedDate: '2026-10-26', status: 'faite',
      startedAt: '2026-10-26T08:00:00.000Z', endedAt: '2026-10-26T08:45:00.000Z', note: '',
    } as never);
    await create('sets', {
      sessionId: sess.id, movementId: 'pompe', variantId: 'pompe-base', exerciseIndex: 0, setIndex: 0, targetRepsMin: 8, targetRepsMax: 12,
      reps: 10, loadKg: 12.5, rir: 2, pain: false, comment: '', completedAt: '2026-10-26T08:10:00.000Z',
    } as never);
    const file = JSON.parse(JSON.stringify(await exportData()));

    await wipeAllData();
    expect(await list('sessions')).toHaveLength(0);
    const res = await importData(file);
    expect(res.ok).toBe(true);
    expect((await list('profile'))[0]).toMatchObject({ id: profile.id, level: 'intermediaire', daysPerWeek: 3 });
    expect((await list('equipment'))[0]).toMatchObject({ id: eqId, dumbbellWeightsKg: [2.5, 12.5] });
    expect((await list('programs')).map((p) => p.id)).toEqual([prog.program.id]);
    expect((await list('sessions')).map((x) => x.id)).toEqual([sess.id]);
    expect(await list('sets')).toMatchObject([{ reps: 10, loadKg: 12.5 }]);
  });
});

describe('séance du jour (rotation A, B, C)', () => {
  const prog = (n = 3): Program => ({
    id: 'p1', days: Array.from({ length: n }, (_v, i) => ({ dayIndex: i, label: `Séance ${'ABC'[i]}`, exercises: [], weekday: [0, 2, 4][i] })),
  } as unknown as Program);
  const done = (dayIndex: number, endedAt: string, status: WorkoutSession['status'] = 'faite', programId = 'p1'): WorkoutSession =>
    ({ id: `s${dayIndex}${endedAt}`, programId, programDayIndex: dayIndex, status, endedAt, startedAt: endedAt, plannedDate: endedAt.slice(0, 10), deletedAt: null } as WorkoutSession);

  it('première séance : A ; puis B, C, A dans l’ordre', () => {
    expect(nextSession(prog(), [], MON)?.dayIndex).toBe(0);
    expect(nextSession(prog(), [done(0, '2026-10-19T09:00:00.000Z')], MON)?.dayIndex).toBe(1);
    expect(nextSession(prog(), [done(0, '2026-10-19T09:00:00.000Z'), done(1, '2026-10-21T09:00:00.000Z')], MON)?.dayIndex).toBe(2);
    expect(nextSession(prog(), [done(2, '2026-10-23T09:00:00.000Z')], MON)?.dayIndex).toBe(0);
  });

  it('2 jours : A, B, A…', () => {
    expect(nextSession(prog(2), [done(1, '2026-10-23T09:00:00.000Z')], MON)?.dayIndex).toBe(0);
  });

  it('une séance abandonnée, sautée ou d’un autre programme n’avance pas la rotation', () => {
    expect(nextSession(prog(), [done(0, '2026-10-19T09:00:00.000Z', 'sautee')], MON)?.dayIndex).toBe(0);
  });

  describe('rotation après régénération du programme (autre programId)', () => {
    const typed = (labels: string[], types: string[]): Program => ({
      id: 'p2', days: labels.map((label, i) => ({ dayIndex: i, label, sessionType: types[i], exercises: [], weekday: [0, 2, 4, 5][i] })),
    } as unknown as Program);
    const old = (label: string, type: string, idx: number, endedAt: string, status: WorkoutSession['status'] = 'faite', endReason?: string): WorkoutSession =>
      ({ ...done(idx, endedAt, status, 'p1'), plan: { dayIndex: idx, label, sessionType: type, exercises: [] }, endReason } as unknown as WorkoutSession);
    const p2 = typed(['Haut du corps A', 'Bas du corps A', 'Haut du corps B'], ['HAUT', 'BAS', 'HAUT']);

    it('même type retrouvé : la suivante dans le nouveau programme', () => {
      expect(nextSession(p2, [old('Haut du corps A', 'HAUT', 0, '2026-10-20T09:00:00.000Z')], MON)?.dayIndex).toBe(1);
      expect(nextSession(p2, [old('Bas du corps A', 'BAS', 1, '2026-10-20T09:00:00.000Z')], MON)?.dayIndex).toBe(2);
    });

    it('type absent : repli sur l’index suivant, sans répéter le même type', () => {
      expect(nextSession(p2, [old('Push B', 'PUSH', 1, '2026-10-20T09:00:00.000Z')], MON)?.dayIndex).toBe(2);
    });

    it('séance sautée par choix : avance ; sautée autrement : non', () => {
      expect(nextSession(p2, [old('Haut du corps A', 'HAUT', 0, '2026-10-20T09:00:00.000Z', 'sautee', 'renonce')], MON)?.dayIndex).toBe(1);
      expect(nextSession(p2, [old('Haut du corps A', 'HAUT', 0, '2026-10-20T09:00:00.000Z', 'sautee', 'autre')], MON)?.dayIndex).toBe(0);
    });

    it('la dernière séance, tous programmes confondus, décide ; 48 h sur celle-ci', () => {
      const a = old('Haut du corps A', 'HAUT', 0, '2026-10-19T09:00:00.000Z');
      const b = old('Bas du corps A', 'BAS', 1, '2026-10-20T09:00:00.000Z');
      const n = nextSession(p2, [a, b], MON)!;
      expect(n.dayIndex).toBe(2);
      expect(n.tooSoon).toBe(false); // bas puis haut : pas de groupe commun
    });

    it('cardio dédié : jour retrouvé par type, suivant normal', () => {
      const pc = typed(['Haut du corps A', 'Cardio', 'Bas du corps A'], ['HAUT', 'CE', 'BAS']);
      pc.days[1].exercises = [{ role: 'cardio' } as never];
      expect(nextSession(pc, [old('Haut du corps A', 'HAUT', 0, '2026-10-20T09:00:00.000Z')], MON)?.dayIndex).toBe(1);
      const cardioDone = old('Cardio', 'CE', 1, '2026-10-21T09:00:00.000Z');
      expect(nextSession(pc, [old('Haut du corps A', 'HAUT', 0, '2026-10-20T09:00:00.000Z'), cardioDone], MON)?.dayIndex).toBe(2);
    });
  });

  it('moins de 48 h après la dernière séance : avertissement « trop tôt » (jamais de séance double)', () => {
    const last = done(0, '2026-10-25T20:00:00.000Z');
    const soon = nextSession(prog(), [last], MON)!;
    expect(soon.tooSoon).toBe(true);
    expect(soon.availableAtMs).toBe(Date.parse('2026-10-27T20:00:00.000Z'));
    expect(nextSession(prog(), [last], Date.parse('2026-10-28T08:00:00.000Z'))!.tooSoon).toBe(false);
    expect(nextSession(prog(), [], MON)!.tooSoon).toBe(false);
  });

  it('indique si la séance est prévue aujourd’hui (jour de la semaine du programme)', () => {
    expect(nextSession(prog(), [], MON)!.scheduledToday).toBe(true); // A = lundi
    // B = mercredi, mais lundi est un jour de séance du programme : la séance suivante de la rotation est prévue aujourd'hui (même ordre que le calendrier)
    expect(nextSession(prog(), [done(0, '2026-10-19T09:00:00.000Z')], MON)!.scheduledToday).toBe(true);
    // jour de repos du programme (mardi) : « quand tu veux »
    expect(nextSession(prog(), [], MON + 24 * 3600 * 1000)!.scheduledToday).toBe(false);
  });

  it('calendrier = accueil : les jours à venir reçoivent les séances dans l’ordre de la rotation (même séance, même nom)', () => {
    const p = prog();
    const sessions = [done(0, '2026-10-19T09:00:00.000Z')]; // A faite : B est la prochaine
    const next = nextSession(p, sessions, MON)!;
    const key = (off: number) => { const d = new Date(MON + off * 24 * 3600 * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    expect(projectedDaysFor(p, sessions, MON, key(0))?.map((d) => d.label)).toEqual([next.day.label]); // aujourd'hui (lundi) = la prochaine de l'accueil
    expect(projectedDaysFor(p, sessions, MON, key(1))).toEqual([]); // mardi : repos
    expect(projectedDaysFor(p, sessions, MON, key(2))?.map((d) => d.label)).toEqual(['Séance C']); // mercredi : la suivante
    expect(projectedDaysFor(p, sessions, MON, key(4))?.map((d) => d.label)).toEqual(['Séance A']); // vendredi : on reboucle
    expect(projectedDaysFor(p, sessions, MON, key(-1))).toBeNull(); // passé : jour de semaine d'origine
  });

  it('faite un autre jour : le calendrier se met à jour sans contradiction', () => {
    const p = prog();
    const nowMon = MON;
    // B faite lundi (jour d'A) : aujourd'hui est fait, la suite part de demain
    const sessions = [done(0, '2026-10-19T09:00:00.000Z'), done(1, new Date(nowMon).toISOString())];
    const next = nextSession(p, sessions, nowMon)!;
    expect(next.day.label).toBe('Séance C');
    expect(next.scheduledToday).toBe(false);
    const key = (off: number) => { const d = new Date(nowMon + off * 24 * 3600 * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    expect(projectedDaysFor(p, sessions, nowMon, key(0))).toBeNull();
    expect(projectedDaysFor(p, sessions, nowMon, key(2))?.map((d) => d.label)).toEqual([next.day.label]); // mercredi = C, comme l'accueil
  });
});


describe('séance complète sur un vrai programme généré (avec supersets)', () => {
  it('enchaîne toutes les étapes jusqu’à la fin, échauffement compris, sans erreur', async () => {
    const { buildSteps, currentView, NEUTRAL_CONTEXT } = await import('../../src/session/engine');
    const { SessionController } = await import('../../src/session/store');
    const { generateProgram, toProgramDays } = await import('../../src/generator');
    // D26 : SUP-0 (haltères légers, élastique, jamais un niveau avancé) : profil D intermédiaire.
    const gen = generateProgram(mk({ profile: 'D', level: 'intermediaire', dur: 75, days: 2, options: { gagnerDuTemps: true } })) // 05/11 : 3 jours n'ont plus de paire (piliers chargés plafonnés à 3 séries, séances plus courtes);
    if (!gen.ok) throw new Error('attendu ok');
    const days = toProgramDays(gen.program);
    expect(days.some((d) => d.exercises.some((e) => e.supersetGroup))).toBe(true);
    const prog = await create('programs', {
      templateKey: 't', name: 'T', split: 'corps_entier', startDate: '2026-10-26', weeks: 4, active: true,
      days: days.map((d, i) => ({ ...d, warmup: { generalSec: 120, general: null, mobility: [{ ficheId: 'x', variantId: 'x', nom: 'x', sec: 45 }], cooldown: null }, weekday: i })),
    });
    let t = MON;
    const ctl = await SessionController.start(prog, 0, NEUTRAL_CONTEXT, () => t);
    expect(ctl.view().phase).toBe('echauffement');
    await ctl.endWarmup();
    const expected = buildSteps(days[0].exercises).filter((s) => s.kind === 'work').length;
    let n = 0;
    while (ctl.view().phase === 'exercices') {
      const ex = ctl.view().exercise!;
      const wasWarmup = ctl.view().isWarmupSet;
      await ctl.completeSet({ reps: ex.unit === 'sec' ? null : ex.repsMax, loadKg: ctl.view().loadKg, rir: 2, holdSec: ex.holdSec });
      if (ctl.state.rest) t += ctl.state.rest.totalMs;
      if (!wasWarmup) n++;
      if (n > 200) throw new Error('boucle');
    }
    expect(n).toBe(expected);
    const row = await ctl.finishSession();
    expect(row.status).toBe('faite');
    expect(currentView(days[0], ctl.state).progress.done).toBe(expected);
  });
});

describe('cardio (B4, knowledge/cardio-regles.md)', () => {
  it('l’objectif secondaire change (cardio ajouté, puis remplacé) : le programme est régénéré', async () => {
    await seedProfile();
    const first = await ensureActiveProgram(FICHES);
    const cardio = await create('goals', { goalKey: 'cardio', rank: 2 });
    const second = await ensureActiveProgram(FICHES);
    expect(second.ok && second.regenerated).toBe(true);
    await update('goals', cardio.id, { goalKey: 'force' });
    const third = await ensureActiveProgram(FICHES);
    expect(third.ok && third.regenerated).toBe(true);
    const hashes = [first, second, third].map((r) => (r.ok ? r.program.inputsHash : ''));
    expect(new Set(hashes).size).toBe(3);
    expect(third.ok && third.program.generatorVersion).toBe(GENERATOR_VERSION);
  });

  it('cardio principal à 4 jours : séances de cardio enregistrées dans l’ordre de la semaine ; pas d’attente de 48 h pour le cardio', async () => {
    const { profile } = await seedProfile({ days: 4 });
    const [g] = await list('goals');
    await update('goals', g.id, { goalKey: 'cardio' });
    void profile;
    const r = await ensureActiveProgram(FICHES, { todayIso: '2026-10-26' });
    if (!r.ok) throw new Error('attendu ok');
    const days = r.program.days;
    expect(days).toHaveLength(4);
    expect(days.map((d) => d.weekday)).toEqual([...days.map((d) => d.weekday!)].sort((a, b) => a - b));
    expect(days.filter(isCardioDay)).toHaveLength(2);
    expect(r.program.explanation![0]).toContain('cardio');
    expect((r.program.messages ?? []).some((m) => m.id === 'T1')).toBe(true);
    // Après une séance de musculation (jour 0), la séance suivante est du cardio : pas d’avertissement « trop tôt ».
    const muscu0 = days.findIndex((d) => !isCardioDay(d));
    const s = { id: 'x', programId: r.program.id, programDayIndex: muscu0, status: 'faite', endedAt: '2026-10-25T20:00:00.000Z', startedAt: '2026-10-25T19:00:00.000Z', plannedDate: '2026-10-25', deletedAt: null } as WorkoutSession;
    const next = nextSession(r.program, [s], MON)!;
    expect(isCardioDay(next.day)).toBe(true);
    expect(next.tooSoon).toBe(false);
    // Après le cardio, la musculation suivante compte 48 h depuis la dernière séance de MUSCULATION.
    const c = { ...s, id: 'y', programDayIndex: next.dayIndex, endedAt: '2026-10-26T07:00:00.000Z', startedAt: '2026-10-26T06:30:00.000Z' } as WorkoutSession;
    const after = nextSession(r.program, [s, c], MON)!;
    expect(isCardioDay(after.day)).toBe(false);
    expect(after.availableAtMs).toBe(Date.parse('2026-10-27T20:00:00.000Z'));
  });
});
