import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import { platesPerSide } from '../lib/plates';
import { exportCsv, exportJson, importCsv, importJson, parseCsv } from './io';
import { addExercises, finishWorkout, getActiveWorkout, startWorkout, toggleSetDone, updateSet } from './ops';
import { mutateRoutine, newRoutine, routineItem } from './routines';
import { currentBests } from './records';
import { LB } from '../lib/units';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const logWorkout = async (weightsLb: number[], note?: string) => {
  const id = await startWorkout();
  await addExercises(id, ['bench-press']);
  const w = (await getActiveWorkout())!;
  const it = w.items[0];
  for (let i = 0; i < weightsLb.length; i++) {
    await updateSet(id, it.id, it.sets[i].id, { weight: weightsLb[i] * LB, reps: 5, type: i === 0 ? 'warmup' : 'working' });
    await toggleSetDone(id, it.id, it.sets[i].id);
  }
  if (note) await db.workouts.update(id, { notes: note });
  await finishWorkout(id);
  return id;
};

describe('plate calculator', () => {
  it('loads greedily per side', () => {
    expect(platesPerSide(225, 45, [45, 35, 25, 10, 5, 2.5]).plates).toEqual([45, 45]);
    expect(platesPerSide(185, 45, [45, 35, 25, 10, 5, 2.5]).plates).toEqual([45, 25]);
    expect(platesPerSide(100, 20, [25, 20, 15, 10, 5, 2.5, 1.25]).plates).toEqual([25, 15]);
  });
  it('reports what cannot be made', () => {
    const r = platesPerSide(136, 45, [45, 25, 10, 5, 2.5]);
    expect(r.achieved).toBe(135);
    expect(r.remainder).toBe(1);
  });
  it('handles an empty bar or less', () => expect(platesPerSide(45, 45, [45]).plates).toEqual([]));
});

describe('JSON backup', () => {
  it('round-trips everything and rebuilds records', async () => {
    await logWorkout([95, 185, 185], 'felt "great", honestly');
    await logWorkout([95, 195]);
    const rid = await newRoutine('Upper');
    await mutateRoutine(rid, (r) => { r.items = [routineItem('bench-press')]; });
    await db.exercises.add({ id: 'custom-x', name: 'Zottman Curl', primaryMuscle: 'biceps', secondaryMuscles: [], equipment: 'dumbbell', isCustom: true });
    await db.settings.update('app', { unit: 'kg' });
    const backup = JSON.parse(JSON.stringify(await exportJson()));

    await db.delete();
    await db.open();
    const r = await importJson(backup);
    expect(r).toEqual({ workouts: 2, routines: 1, exercises: 1 });
    expect(await db.workouts.count()).toBe(2);
    expect((await db.settings.get('app'))?.unit).toBe('kg');
    expect((await db.exercises.get('custom-x'))?.name).toBe('Zottman Curl');
    expect((await currentBests('bench-press')).weight?.value).toBeCloseTo(195 * LB, 1);
    // importing again replaces by id, no duplicates
    await importJson(backup);
    expect(await db.workouts.count()).toBe(2);
  });
  it('rejects other files', async () => {
    await expect(importJson({ foo: 1 })).rejects.toThrow('not a Heft backup');
  });
});

describe('CSV', () => {
  it('exports one row per set and imports back', async () => {
    await logWorkout([95, 185, 185], 'felt "great", honestly');
    const csv = await exportCsv('lb');
    const rows = parseCsv(csv);
    expect(rows[0]).toContain('set_type');
    expect(rows).toHaveLength(4);
    expect(rows[1][rows[0].indexOf('set_type')]).toBe('warmup');
    expect(rows[2][rows[0].indexOf('weight')]).toBe('185');
    expect(rows[1][rows[0].indexOf('workout_notes')]).toBe('felt "great", honestly');

    await db.delete();
    await db.open();
    const r = await importCsv(csv);
    expect(r).toMatchObject({ workouts: 1, sets: 3, newExercises: [] });
    const w = (await db.workouts.toArray())[0];
    expect(w.items[0].exerciseId).toBe('bench-press');
    expect(w.items[0].sets.map((s) => s.type)).toEqual(['warmup', 'working', 'working']);
    expect(w.items[0].sets[1].weight).toBeCloseTo(185 * LB, 3);
    expect(w.notes).toBe('felt "great", honestly');
  });
  it('creates unknown exercises as custom and accepts kg', async () => {
    const csv = 'date,exercise,weight,unit,reps\n2026-01-05 18:00,Landmine Press,40,kg,8\n2026-01-05 18:00,Landmine Press,40,kg,7\n';
    const r = await importCsv(csv);
    expect(r).toMatchObject({ workouts: 1, sets: 2, newExercises: ['Landmine Press'] });
    const w = (await db.workouts.toArray())[0];
    expect(w.items[0].sets[0].weight).toBe(40);
  });
});
