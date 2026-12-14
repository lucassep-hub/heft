import { db } from '../db';
import type { PersonalRecord, RecordKind, Workout } from '../types';
import { countsForStats, epley, newId } from '../lib/workout';

/** Weights are compared at 0.01 kg resolution so lb conversions don't create fake records. */
const r2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Walks every finished workout containing the exercise in date order and returns each time a
 * record was set. `prev` is the value it beat (undefined for the first-ever value, which is a
 * baseline, not a celebrated PR). Warm-ups never count.
 */
export const recordEvents = (exerciseId: string, workouts: Workout[]): PersonalRecord[] => {
  const events: PersonalRecord[] = [];
  const best: Partial<Record<RecordKind, number>> = {};
  const repsAt = new Map<number, number>();
  const sorted = workouts.filter((w) => w.status === 'done').sort((a, b) => a.startedAt - b.startedAt);
  for (const w of sorted) {
    const sets = w.items.filter((i) => i.exerciseId === exerciseId).flatMap((i) => i.sets).filter(countsForStats);
    if (!sets.length) continue;
    // per-workout bests
    let topW = sets[0], topE = sets[0];
    let vol = 0;
    for (const s of sets) {
      if (s.weight! > topW.weight! || (s.weight === topW.weight && s.reps! > topW.reps!)) topW = s;
      if (epley(s.weight!, s.reps!) > epley(topE.weight!, topE.reps!)) topE = s;
      vol += s.weight! * s.reps!;
    }
    const push = (kind: RecordKind, value: number, setId?: string, weight?: number, reps?: number, prev?: number) =>
      events.push({ id: newId(), exerciseId, kind, value: r2(value), weight, reps, workoutId: w.id, setId, date: w.startedAt, prev });
    const check = (kind: RecordKind, value: number, setId?: string, weight?: number, reps?: number) => {
      const v = r2(value);
      if (v <= 0) return;
      const old = best[kind];
      if (old == null || v > old) {
        push(kind, v, setId, weight, reps, old);
        best[kind] = v;
      }
    };
    check('weight', topW.weight!, topW.id, topW.weight!, topW.reps!);
    check('e1rm', epley(topE.weight!, topE.reps!), topE.id, topE.weight!, topE.reps!);
    check('volume', vol);
    // best reps at a given weight
    const seen = new Map<number, typeof sets[number]>();
    for (const s of sets) {
      const k = r2(s.weight!);
      const cur = seen.get(k);
      if (!cur || s.reps! > cur.reps!) seen.set(k, s);
    }
    for (const [k, s] of seen) {
      const old = repsAt.get(k);
      if (old == null || s.reps! > old) {
        if (old != null) push('reps', s.reps!, s.id, s.weight!, s.reps!, old);
        repsAt.set(k, s.reps!);
      }
    }
  }
  return events;
};

export const rebuildRecords = async (exerciseIds: string[]) => {
  const ids = [...new Set(exerciseIds)];
  await db.transaction('rw', db.workouts, db.records, async () => {
    for (const id of ids) {
      const ws = await db.workouts.where('exerciseIds').equals(id).toArray();
      await db.records.where('exerciseId').equals(id).delete();
      await db.records.bulkAdd(recordEvents(id, ws));
    }
  });
};

export const rebuildAllRecords = async () => {
  const ids = (await db.workouts.toArray()).flatMap((w) => w.exerciseIds);
  await db.records.clear();
  await rebuildRecords(ids);
};

/** Records this workout set that beat an earlier value (the ones worth celebrating). */
export const prsForWorkout = async (workoutId: string): Promise<PersonalRecord[]> =>
  (await db.records.where('workoutId').equals(workoutId).toArray()).filter((r) => r.prev != null);

/** Current best per kind for an exercise. */
export const currentBests = async (exerciseId: string): Promise<Partial<Record<RecordKind, PersonalRecord>>> => {
  const all = await db.records.where('exerciseId').equals(exerciseId).toArray();
  const out: Partial<Record<RecordKind, PersonalRecord>> = {};
  for (const r of all) if (r.kind !== 'reps' && (!out[r.kind] || r.value >= out[r.kind]!.value)) out[r.kind] = r;
  return out;
};

export const KIND_LABEL: Record<RecordKind, string> = {
  weight: 'Heaviest weight',
  e1rm: 'Best est. 1RM',
  volume: 'Best session volume',
  reps: 'Most reps at weight',
};
