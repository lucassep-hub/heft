import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import {
  addExercises, addSet, finishWorkout, getActiveWorkout, lastSetsFor, removeItem, startWorkout,
  toggleSetDone, toggleSupersetWithNext, updateSet,
} from './ops';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const active = async () => (await getActiveWorkout())!;

describe('workout lifecycle', () => {
  it('seeds about 100 exercises and default settings', async () => {
    const n = await db.exercises.count();
    expect(n).toBeGreaterThanOrEqual(95);
    expect((await db.settings.get('app'))?.unit).toBe('lb');
  });

  it('only allows one active workout', async () => {
    const a = await startWorkout();
    const b = await startWorkout();
    expect(a).toBe(b);
  });

  it('pre-fills from last time and logs with one call', async () => {
    // first session
    const w1 = await startWorkout();
    await addExercises(w1, ['bench-press']);
    let w = await active();
    const [s0, s1] = w.items[0].sets;
    await updateSet(w1, w.items[0].id, s0.id, { weight: 100, reps: 5 });
    await updateSet(w1, w.items[0].id, s1.id, { weight: 100, reps: 4 });
    await toggleSetDone(w1, w.items[0].id, s0.id);
    await toggleSetDone(w1, w.items[0].id, s1.id);
    await finishWorkout(w1);
    const saved = await db.workouts.get(w1);
    expect(saved?.status).toBe('done');
    expect(saved?.items[0].sets).toHaveLength(2); // the unlogged third set was dropped

    // second session: sets mirror last time
    const w2 = await startWorkout();
    await addExercises(w2, ['bench-press']);
    w = await active();
    const sets = w.items[0].sets;
    expect(sets).toHaveLength(2);
    expect(sets[1]).toMatchObject({ weight: 100, reps: 4, prevWeight: 100, prevReps: 4, done: false });
    const r = await toggleSetDone(w2, w.items[0].id, sets[0].id);
    expect(r.completed).toBe(true);
    w = await active();
    expect(w.items[0].sets[0].done).toBe(true);
    expect(w.rest).toBeTruthy();
    expect(w.rest!.endAt - w.rest!.startAt).toBe(120_000);
    expect(r.next?.setId).toBe(sets[1].id);
  });

  it('refuses to log a set with no reps and nothing to copy', async () => {
    const id = await startWorkout();
    await addExercises(id, ['deadlift']);
    const w = await active();
    const r = await toggleSetDone(id, w.items[0].id, w.items[0].sets[0].id);
    expect(r.completed).toBe(false);
  });

  it('adds supersets, links and unlinks', async () => {
    const id = await startWorkout();
    await addExercises(id, ['barbell-curl', 'triceps-pushdown'], true);
    await addExercises(id, ['lateral-raise']);
    let w = await active();
    expect(w.items[0].supersetGroup).toBeTruthy();
    expect(w.items[0].supersetGroup).toBe(w.items[1].supersetGroup);
    expect(w.items[2].supersetGroup).toBeUndefined();
    await toggleSupersetWithNext(id, w.items[1].id); // join lateral raise
    w = await active();
    expect(new Set(w.items.map((i) => i.supersetGroup)).size).toBe(1);
    await removeItem(id, w.items[0].id);
    await removeItem(id, w.items[1].id);
    w = await active();
    expect(w.items).toHaveLength(1);
    expect(w.items[0].supersetGroup).toBeUndefined(); // a group of one is not a superset
  });

  it('adds a set copying the previous one', async () => {
    const id = await startWorkout();
    await addExercises(id, ['back-squat']);
    let w = await active();
    const it0 = w.items[0];
    await updateSet(id, it0.id, it0.sets[2].id, { weight: 140, reps: 3 });
    await addSet(id, it0.id);
    w = await active();
    expect(w.items[0].sets[3]).toMatchObject({ weight: 140, reps: 3 });
  });

  it('finds history across workouts, newest first', async () => {
    for (const reps of [5, 6]) {
      const id = await startWorkout();
      await addExercises(id, ['overhead-press']);
      const w = await active();
      const s = w.items[0].sets[0];
      await updateSet(id, w.items[0].id, s.id, { weight: 50, reps });
      await toggleSetDone(id, w.items[0].id, s.id);
      await db.workouts.update(id, { startedAt: Date.now() + reps }); // ensure order
      await finishWorkout(id);
    }
    expect((await lastSetsFor('overhead-press'))?.[0].reps).toBe(6);
  });
});
