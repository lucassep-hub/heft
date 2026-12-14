import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import { addExercises, finishWorkout, getActiveWorkout, removeItem, toggleSetDone, updateSet } from './ops';
import {
  deleteFolder, diffRoutine, duplicateRoutine, mutateRoutine, newFolder, newRoutine, routineItem, startFromRoutine,
} from './routines';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const names = new Map([['bench-press', 'Bench Press'], ['barbell-row', 'Barbell Row'], ['lateral-raise', 'Lateral Raise']]);

const makeRoutine = async () => {
  const id = await newRoutine('Upper A');
  await mutateRoutine(id, (r) => {
    r.items = [routineItem('bench-press'), routineItem('barbell-row')];
    r.items[0].sets = [{ type: 'warmup', weight: 40, reps: 10 }, { type: 'working', weight: 80, reps: 5 }, { type: 'working', weight: 80, reps: 5 }];
  });
  return id;
};

describe('routines', () => {
  it('starts a workout that mirrors the routine', async () => {
    const rid = await makeRoutine();
    await startFromRoutine(rid);
    const w = (await getActiveWorkout())!;
    expect(w.name).toBe('Upper A');
    expect(w.routineId).toBe(rid);
    expect(w.items.map((i) => i.exerciseId)).toEqual(['bench-press', 'barbell-row']);
    expect(w.items[0].sets.map((s) => [s.type, s.weight, s.reps])).toEqual([['warmup', 40, 10], ['working', 80, 5], ['working', 80, 5]]);
  });

  it('pre-fills from last time over the plan', async () => {
    const rid = await makeRoutine();
    await startFromRoutine(rid);
    let w = (await getActiveWorkout())!;
    const it = w.items[0];
    await updateSet(w.id, it.id, it.sets[1].id, { weight: 85 });
    for (const s of it.sets) await toggleSetDone(w.id, it.id, s.id);
    await finishWorkout(w.id);

    await startFromRoutine(rid);
    w = (await getActiveWorkout())!;
    expect(w.items[0].sets[1]).toMatchObject({ weight: 85, reps: 5, prevWeight: 85, prevReps: 5 });
    expect(w.items[0].sets[2]).toMatchObject({ weight: 80, prevWeight: 80 });
  });

  it('only offers an update when the structure changed', async () => {
    const rid = await makeRoutine();
    await startFromRoutine(rid);
    let w = (await getActiveWorkout())!;
    for (const it of w.items) for (const s of it.sets) {
      await updateSet(w.id, it.id, s.id, { weight: 50, reps: 8 });
      await toggleSetDone(w.id, it.id, s.id);
    }
    await finishWorkout(w.id);
    const r = (await db.routines.get(rid))!;
    expect(diffRoutine(r, (await db.workouts.get(w.id))!, names)).toBeNull();

    // second time: drop the row, add lateral raises
    await startFromRoutine(rid);
    w = (await getActiveWorkout())!;
    await removeItem(w.id, w.items[1].id);
    await addExercises(w.id, ['lateral-raise']);
    w = (await getActiveWorkout())!;
    for (const it of w.items) for (const s of it.sets) {
      if (s.reps == null) await updateSet(w.id, it.id, s.id, { weight: 10, reps: 15 });
      await toggleSetDone(w.id, it.id, s.id);
    }
    await finishWorkout(w.id);
    const d = diffRoutine(r, (await db.workouts.get(w.id))!, names)!;
    expect(d.lines).toEqual(['Add Lateral Raise', 'Remove Barbell Row']);
    expect(d.updated.items.map((i) => i.exerciseId)).toEqual(['bench-press', 'lateral-raise']);
    expect(d.updated.items[0].sets[1]).toMatchObject({ weight: 50, reps: 8 });
  });

  it('duplicates with fresh ids and keeps supersets', async () => {
    const rid = await makeRoutine();
    await mutateRoutine(rid, (r) => { r.items[0].supersetGroup = 'g'; r.items[1].supersetGroup = 'g'; });
    const copy = (await db.routines.get((await duplicateRoutine(rid))!))!;
    expect(copy.name).toBe('Upper A (copy)');
    expect(copy.items[0].id).not.toBe((await db.routines.get(rid))!.items[0].id);
    expect(copy.items[0].supersetGroup).toBeTruthy();
    expect(copy.items[0].supersetGroup).toBe(copy.items[1].supersetGroup);
    expect(copy.items[0].supersetGroup).not.toBe('g');
  });

  it('keeps routines when their folder is deleted', async () => {
    const fid = await newFolder('PPL');
    const rid = await newRoutine('Push', fid);
    await deleteFolder(fid);
    expect((await db.routines.get(rid))?.folderId).toBeUndefined();
  });
});
