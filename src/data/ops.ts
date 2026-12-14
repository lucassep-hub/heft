import { db, DEFAULT_SETTINGS } from '../db';
import { rebuildRecords } from './records';
import type { Exercise, Settings, Workout, WorkoutItem, WorkoutSet } from '../types';
import {
  afterComplete, attachPrev, defaultWorkoutName, newId, nextSet, setsFromHistory,
} from '../lib/workout';

export const getSettings = async (): Promise<Settings> => (await db.settings.get('app')) ?? DEFAULT_SETTINGS;

export const saveSettings = (patch: Partial<Settings>) =>
  db.transaction('rw', db.settings, async () => {
    const cur = await getSettings();
    await db.settings.put({ ...cur, ...patch, id: 'app' });
  });

export const getActiveWorkout = async (): Promise<Workout | undefined> =>
  db.workouts.where('status').equals('active').first();

/** Sets from the most recent finished workout containing this exercise. */
export const lastSetsFor = async (exerciseId: string, excludeId?: string): Promise<WorkoutSet[] | undefined> => {
  const ws = await db.workouts.where('exerciseIds').equals(exerciseId).toArray();
  const done = ws
    .filter((w) => w.status === 'done' && w.id !== excludeId)
    .sort((a, b) => b.startedAt - a.startedAt);
  for (const w of done) {
    const it = w.items.find((i) => i.exerciseId === exerciseId && i.sets.some((s) => s.done));
    if (it) return it.sets.filter((s) => s.done);
  }
  return undefined;
};

const syncIds = (w: Workout): Workout => ({ ...w, exerciseIds: [...new Set(w.items.map((i) => i.exerciseId))] });

/** Read-modify-write a workout atomically. */
export const mutate = (id: string, fn: (w: Workout) => Workout | void) =>
  db.transaction('rw', db.workouts, async () => {
    const w = await db.workouts.get(id);
    if (!w) return;
    const copy: Workout = structuredClone(w);
    const res = fn(copy) ?? copy;
    await db.workouts.put(syncIds(res));
  });

export const startWorkout = async (init?: Partial<Workout>): Promise<string> => {
  const existing = await getActiveWorkout();
  if (existing) return existing.id;
  const w: Workout = {
    id: newId(),
    name: defaultWorkoutName(),
    status: 'active',
    startedAt: Date.now(),
    items: [],
    exerciseIds: [],
    rest: null,
    ...init,
  };
  // attach last-time values for items coming from a routine
  for (const it of w.items) it.sets = attachPrev(it.sets, await lastSetsFor(it.exerciseId));
  await db.workouts.add(syncIds(w));
  return w.id;
};

export const buildItem = async (exerciseId: string, excludeId?: string, group?: string): Promise<WorkoutItem> => {
  const prev = await lastSetsFor(exerciseId, excludeId);
  const ex = await db.exercises.get(exerciseId);
  return {
    id: newId(),
    exerciseId,
    supersetGroup: group,
    restSec: ex?.restSec,
    notes: undefined,
    sets: setsFromHistory(prev),
  };
};

export const addExercises = async (workoutId: string, exerciseIds: string[], asSuperset = false) => {
  const group = asSuperset && exerciseIds.length > 1 ? newId() : undefined;
  const items = await Promise.all(exerciseIds.map((id) => buildItem(id, workoutId, group)));
  await mutate(workoutId, (w) => {
    w.items.push(...items);
  });
};

export const replaceExercise = async (workoutId: string, itemId: string, exerciseId: string) => {
  const fresh = await buildItem(exerciseId, workoutId);
  await mutate(workoutId, (w) => {
    const i = w.items.findIndex((x) => x.id === itemId);
    if (i < 0) return;
    w.items[i] = { ...fresh, id: w.items[i].id, supersetGroup: w.items[i].supersetGroup };
  });
};

export const addSet = async (workoutId: string, itemId: string) => {
  const w = await db.workouts.get(workoutId);
  const it = w?.items.find((x) => x.id === itemId);
  if (!w || !it) return;
  const prev = await lastSetsFor(it.exerciseId, workoutId);
  const s = nextSet(it, prev);
  await mutate(workoutId, (w2) => {
    w2.items.find((x) => x.id === itemId)?.sets.push(s);
  });
};

export const updateSet = (workoutId: string, itemId: string, setId: string, patch: Partial<WorkoutSet>) =>
  mutate(workoutId, (w) => {
    const s = w.items.find((x) => x.id === itemId)?.sets.find((x) => x.id === setId);
    if (s) Object.assign(s, patch);
  });

/** Changing a set's type changes which set it matches last time. */
export const setSetType = async (workoutId: string, itemId: string, setId: string, type: WorkoutSet['type']) => {
  const w = await db.workouts.get(workoutId);
  const it = w?.items.find((x) => x.id === itemId);
  if (!it) return;
  const prev = await lastSetsFor(it.exerciseId, workoutId);
  await mutate(workoutId, (w2) => {
    const it2 = w2.items.find((x) => x.id === itemId)!;
    const s = it2.sets.find((x) => x.id === setId);
    if (!s) return;
    s.type = type;
    it2.sets = attachPrev(it2.sets, prev);
  });
};

export const removeSet = (workoutId: string, itemId: string, setId: string) =>
  mutate(workoutId, (w) => {
    const it = w.items.find((x) => x.id === itemId);
    if (it) it.sets = it.sets.filter((s) => s.id !== setId);
  });

export const restFor = (it: WorkoutItem, ex: Exercise | undefined, settings: Settings): number =>
  it.restSec ?? ex?.restSec ?? settings.defaultRestSec;

/**
 * Toggle a set done. Completing fills empty fields from last time, starts the rest timer
 * (superset-aware) and returns where focus should move.
 */
export const toggleSetDone = async (workoutId: string, itemId: string, setId: string) => {
  const settings = await getSettings();
  let next: { itemId: string; setId: string } | undefined;
  let completed = false;
  const w0 = await db.workouts.get(workoutId);
  const it0 = w0?.items.find((x) => x.id === itemId);
  const ex = it0 ? await db.exercises.get(it0.exerciseId) : undefined;
  await mutate(workoutId, (w) => {
    const it = w.items.find((x) => x.id === itemId);
    const s = it?.sets.find((x) => x.id === setId);
    if (!it || !s) return;
    if (s.done) {
      s.done = false;
      s.completedAt = undefined;
      return;
    }
    if (s.weight == null) s.weight = s.prevWeight ?? null;
    if (s.reps == null) s.reps = s.prevReps ?? null;
    if (s.reps == null) return; // nothing to log
    s.done = true;
    s.completedAt = Date.now();
    completed = true;
    const r = afterComplete(w.items, itemId);
    next = r.next;
    if (r.startRest) {
      const sec = restFor(it, ex, settings);
      if (sec > 0) {
        const now = Date.now();
        w.rest = { startAt: now, endAt: now + sec * 1000, itemId };
      }
    }
  });
  return { completed, next };
};

export const adjustRest = (workoutId: string, deltaSec: number) =>
  mutate(workoutId, (w) => {
    if (!w.rest) return;
    w.rest.endAt = Math.max(Date.now(), w.rest.endAt + deltaSec * 1000);
  });

export const clearRest = (workoutId: string) =>
  mutate(workoutId, (w) => {
    w.rest = null;
  });

export const finishWorkout = async (workoutId: string) => {
  await mutate(workoutId, (w) => {
    w.items = w.items
      .map((it) => ({ ...it, sets: it.sets.filter((s) => s.done) }))
      .filter((it) => it.sets.length > 0);
    w.status = 'done';
    w.endedAt = Date.now();
    w.rest = null;
  });
  const w = await db.workouts.get(workoutId);
  if (w) await rebuildRecords(w.exerciseIds);
};

/** Edit a finished workout; records for every exercise it touches (before and after) are rebuilt. */
export const editDoneWorkout = async (id: string, fn: (w: Workout) => Workout | void) => {
  const before = await db.workouts.get(id);
  await mutate(id, fn);
  const after = await db.workouts.get(id);
  await rebuildRecords([...(before?.exerciseIds ?? []), ...(after?.exerciseIds ?? [])]);
};

export const deleteWorkout = async (id: string) => {
  const w = await db.workouts.get(id);
  await db.workouts.delete(id);
  if (w) await rebuildRecords(w.exerciseIds);
};

export const discardWorkout = (workoutId: string) => db.workouts.delete(workoutId);

export const moveItem = (workoutId: string, itemId: string, dir: -1 | 1) =>
  mutate(workoutId, (w) => {
    const i = w.items.findIndex((x) => x.id === itemId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= w.items.length) return;
    [w.items[i], w.items[j]] = [w.items[j], w.items[i]];
    normaliseGroups(w);
  });

export const removeItem = (workoutId: string, itemId: string) =>
  mutate(workoutId, (w) => {
    w.items = w.items.filter((x) => x.id !== itemId);
    normaliseGroups(w);
  });

/** Link an item with the one below it into a superset, or unlink it. */
export const toggleSupersetWithNext = (workoutId: string, itemId: string) =>
  mutate(workoutId, (w) => {
    const i = w.items.findIndex((x) => x.id === itemId);
    const a = w.items[i];
    const b = w.items[i + 1];
    if (!a || !b) return;
    if (a.supersetGroup && a.supersetGroup === b.supersetGroup) {
      // split the group between a and b
      const g = newId();
      for (let k = i + 1; k < w.items.length && w.items[k].supersetGroup === a.supersetGroup; k++) w.items[k].supersetGroup = g;
    } else {
      const g = a.supersetGroup ?? b.supersetGroup ?? newId();
      const old = b.supersetGroup;
      a.supersetGroup = g;
      for (let k = i + 1; k < w.items.length && (w.items[k] === b || (old && w.items[k].supersetGroup === old)); k++) w.items[k].supersetGroup = g;
    }
    normaliseGroups(w);
  });

export const unlinkItem = (workoutId: string, itemId: string) =>
  mutate(workoutId, (w) => {
    const it = w.items.find((x) => x.id === itemId);
    if (it) it.supersetGroup = undefined;
    normaliseGroups(w);
  });

/** Groups must be contiguous and have at least two members. */
export const normaliseGroups = (w: { items: { supersetGroup?: string }[] }) => {
  const items = w.items;
  // split non-contiguous groups
  const seen = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    const g = items[i].supersetGroup;
    if (!g) continue;
    const prevSame = i > 0 && items[i - 1].supersetGroup === g;
    if (!prevSame && seen.has(g)) {
      const ng = newId();
      for (let k = i; k < items.length && items[k].supersetGroup === g; k++) items[k].supersetGroup = ng;
      seen.add(ng);
    } else seen.add(g);
  }
  // drop singleton groups
  for (let i = 0; i < items.length; i++) {
    const g = items[i].supersetGroup;
    if (!g) continue;
    const n = items.filter((x) => x.supersetGroup === g).length;
    if (n < 2) items[i].supersetGroup = undefined;
  }
};

export const createCustomExercise = async (e: Omit<Exercise, 'id' | 'isCustom'>): Promise<string> => {
  const id = `custom-${newId()}`;
  await db.exercises.add({ ...e, id, isCustom: true });
  return id;
};
