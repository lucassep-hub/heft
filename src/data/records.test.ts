import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import type { Workout, WorkoutSet } from '../types';
import { blankSet } from '../lib/workout';
import { recordEvents, rebuildAllRecords, prsForWorkout, currentBests } from './records';
import { deleteWorkout, editDoneWorkout } from './ops';

const set = (type: WorkoutSet['type'], weight: number, reps: number, done = true): WorkoutSet => ({ ...blankSet(type), weight, reps, done });
const wk = (id: string, day: number, sets: WorkoutSet[], ex = 'bench-press'): Workout => ({
  id, name: id, status: 'done', startedAt: day * 86_400_000, endedAt: day * 86_400_000 + 3_600_000,
  items: [{ id: `${id}-i`, exerciseId: ex, sets }], exerciseIds: [ex],
});

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('record detection', () => {
  it('treats the first session as a baseline, not a PR', () => {
    const ev = recordEvents('bench-press', [wk('a', 1, [set('working', 100, 5)])]);
    expect(ev.every((e) => e.prev == null)).toBe(true);
    expect(ev.map((e) => e.kind).sort()).toEqual(['e1rm', 'volume', 'weight']);
  });

  it('flags heavier weight, better e1RM, more volume and more reps at a weight', () => {
    const ev = recordEvents('bench-press', [
      wk('a', 1, [set('working', 100, 5), set('working', 100, 5)]),
      wk('b', 2, [set('working', 100, 6), set('working', 100, 5)]),
      wk('c', 3, [set('working', 105, 3)]),
    ]);
    const b = ev.filter((e) => e.workoutId === 'b' && e.prev != null).map((e) => e.kind).sort();
    expect(b).toEqual(['e1rm', 'reps', 'volume']);
    const c = ev.filter((e) => e.workoutId === 'c' && e.prev != null).map((e) => e.kind).sort();
    expect(c).toEqual(['weight']); // 105x3 e1RM 115.5 < 100x6 e1RM 120
  });

  it('ignores warm-ups and unlogged sets', () => {
    const ev = recordEvents('bench-press', [
      wk('a', 1, [set('working', 100, 5)]),
      wk('b', 2, [set('warmup', 140, 5), set('working', 150, 5, false), set('working', 90, 5)]),
    ]);
    expect(ev.filter((e) => e.workoutId === 'b')).toHaveLength(0);
  });

  it('counts drop and failure sets', () => {
    const ev = recordEvents('bench-press', [
      wk('a', 1, [set('working', 100, 5)]),
      wk('b', 2, [set('failure', 102.5, 5)]),
    ]);
    expect(ev.some((e) => e.workoutId === 'b' && e.kind === 'weight' && e.prev === 100)).toBe(true);
  });

  it('uses dates, not insertion order', () => {
    const ev = recordEvents('bench-press', [
      wk('late', 5, [set('working', 110, 5)]),
      wk('early', 1, [set('working', 100, 5)]),
    ]);
    expect(ev.find((e) => e.workoutId === 'late' && e.kind === 'weight')?.prev).toBe(100);
  });
});

describe('records follow edits', () => {
  it('re-detects when a past workout is edited or deleted', async () => {
    await db.workouts.bulkAdd([wk('a', 1, [set('working', 100, 5)]), wk('b', 2, [set('working', 110, 5)])]);
    await rebuildAllRecords();
    expect((await prsForWorkout('b')).map((r) => r.kind)).toContain('weight');

    // make the older workout heavier: b is no longer a PR
    await editDoneWorkout('a', (w) => { w.items[0].sets[0].weight = 120; });
    expect((await prsForWorkout('b')).find((r) => r.kind === 'weight')).toBeUndefined();
    expect((await currentBests('bench-press')).weight?.value).toBe(120);

    await deleteWorkout('a');
    expect((await currentBests('bench-press')).weight?.value).toBe(110);
  });
});
