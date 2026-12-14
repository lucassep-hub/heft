import { db } from '../db';
import type { Exercise, Folder, Routine, RoutineItem, RoutineSet, Workout, WorkoutSet } from '../types';
import { newId } from '../lib/workout';
import { lastSetsFor, startWorkout } from './ops';

export const newRoutine = async (name = 'New routine', folderId?: string): Promise<string> => {
  const count = await db.routines.count();
  const r: Routine = { id: newId(), name, folderId, order: count, items: [], updatedAt: Date.now() };
  await db.routines.add(r);
  return r.id;
};

export const saveRoutine = (r: Routine) => db.routines.put({ ...r, updatedAt: Date.now() });

export const mutateRoutine = (id: string, fn: (r: Routine) => void) =>
  db.transaction('rw', db.routines, async () => {
    const r = await db.routines.get(id);
    if (!r) return;
    const c = structuredClone(r);
    fn(c);
    await db.routines.put({ ...c, updatedAt: Date.now() });
  });

export const duplicateRoutine = async (id: string): Promise<string | undefined> => {
  const r = await db.routines.get(id);
  if (!r) return;
  const all = await db.routines.toArray();
  const copy: Routine = {
    ...structuredClone(r),
    id: newId(),
    name: `${r.name} (copy)`,
    order: Math.max(0, ...all.map((x) => x.order)) + 1,
    updatedAt: Date.now(),
  };
  // keep superset groupings but give them fresh ids
  const map = new Map<string, string>();
  copy.items = copy.items.map((it) => ({
    ...it,
    id: newId(),
    supersetGroup: it.supersetGroup ? (map.get(it.supersetGroup) ?? map.set(it.supersetGroup, newId()).get(it.supersetGroup)) : undefined,
  }));
  await db.routines.add(copy);
  return copy.id;
};

export const deleteRoutine = (id: string) => db.routines.delete(id);

export const moveRoutine = async (id: string, dir: -1 | 1) => {
  const r = await db.routines.get(id);
  if (!r) return;
  const sibs = (await db.routines.toArray())
    .filter((x) => (x.folderId ?? '') === (r.folderId ?? ''))
    .sort((a, b) => a.order - b.order);
  const i = sibs.findIndex((x) => x.id === id);
  const j = i + dir;
  if (j < 0 || j >= sibs.length) return;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  await db.transaction('rw', db.routines, async () => {
    for (let k = 0; k < sibs.length; k++) await db.routines.update(sibs[k].id, { order: k });
  });
};

export const newFolder = async (name: string): Promise<string> => {
  const count = await db.folders.count();
  const f: Folder = { id: newId(), name, order: count };
  await db.folders.add(f);
  return f.id;
};

export const renameFolder = (id: string, name: string) => db.folders.update(id, { name });

/** Deleting a folder keeps its routines (they move to "No folder"). */
export const deleteFolder = (id: string) =>
  db.transaction('rw', db.folders, db.routines, async () => {
    await db.routines.where('folderId').equals(id).modify({ folderId: undefined });
    await db.folders.delete(id);
  });

export const routineItem = (exerciseId: string, ex?: Exercise, group?: string): RoutineItem => ({
  id: newId(),
  exerciseId,
  supersetGroup: group,
  restSec: ex?.restSec,
  sets: [
    { type: 'working', weight: null, reps: null },
    { type: 'working', weight: null, reps: null },
    { type: 'working', weight: null, reps: null },
  ],
});

/** Planned set → workout set. Last time wins for the numbers; the plan fills any gaps. */
const planned = (rs: RoutineSet): WorkoutSet => ({
  id: newId(),
  type: rs.type,
  weight: rs.weight,
  reps: rs.reps,
  rpe: null,
  done: false,
});

export const startFromRoutine = async (routineId: string): Promise<string | undefined> => {
  const r = await db.routines.get(routineId);
  if (!r) return;
  const groupMap = new Map<string, string>();
  const items = [];
  for (const it of r.items) {
    const prev = (await lastSetsFor(it.exerciseId))?.filter((s) => s.done);
    const sets = it.sets.map(planned);
    // pre-fill from last time where a matching set exists
    const counters: Record<string, number> = {};
    for (const s of sets) {
      const n = counters[s.type] ?? 0;
      counters[s.type] = n + 1;
      const same = prev?.filter((p) => p.type === s.type) ?? [];
      const m = same[n] ?? same[same.length - 1];
      if (m) {
        s.weight = m.weight;
        s.reps = m.reps;
      }
    }
    let g: string | undefined;
    if (it.supersetGroup) {
      g = groupMap.get(it.supersetGroup);
      if (!g) groupMap.set(it.supersetGroup, (g = newId()));
    }
    items.push({ id: newId(), exerciseId: it.exerciseId, supersetGroup: g, restSec: it.restSec, notes: it.notes, sets });
  }
  return startWorkout({ name: r.name, routineId: r.id, items, exerciseIds: items.map((i) => i.exerciseId) });
};

// ---------------------------------------------------------------- post-workout diff

export interface RoutineDiff {
  lines: string[];
  updated: Routine;
}

/**
 * Compares a finished workout to its routine. Returns human-readable changes and the routine
 * as it would look updated, or null when nothing changed.
 * Only structural changes (exercises, order, supersets, set count and types, rest) trigger the
 * offer: weights and reps are pre-filled from last time anyway, so asking after every workout
 * would be noise. When accepted, the numbers lifted are saved as the new targets too.
 */
export const diffRoutine = (
  routine: Routine, workout: Workout, names: Map<string, string>,
): RoutineDiff | null => {
  const name = (id: string) => names.get(id) ?? 'Exercise';
  const lines: string[] = [];
  const oldIds = routine.items.map((i) => i.exerciseId);
  const newIds = workout.items.map((i) => i.exerciseId);
  for (const id of newIds) if (!oldIds.includes(id)) lines.push(`Add ${name(id)}`);
  for (const id of oldIds) if (!newIds.includes(id)) lines.push(`Remove ${name(id)}`);
  const commonOld = oldIds.filter((id) => newIds.includes(id));
  const commonNew = newIds.filter((id) => oldIds.includes(id));
  if (commonOld.join() !== commonNew.join()) lines.push('Change exercise order');

  const groupsOf = (items: { exerciseId: string; supersetGroup?: string }[]) => {
    const m = new Map<string, string[]>();
    for (const it of items) if (it.supersetGroup) m.set(it.supersetGroup, [...(m.get(it.supersetGroup) ?? []), it.exerciseId]);
    return [...m.values()].map((g) => g.join('+')).sort().join(',');
  };
  if (groupsOf(routine.items) !== groupsOf(workout.items)) lines.push('Change supersets');

  const updatedItems: RoutineItem[] = workout.items.map((wi) => {
    const old = routine.items.find((ri) => ri.exerciseId === wi.exerciseId);
    const sets: RoutineSet[] = wi.sets.map((s) => ({ type: s.type, weight: s.weight, reps: s.reps }));
    if (old) {
      const n = name(wi.exerciseId);
      if (old.sets.length !== sets.length) lines.push(`${n}: ${old.sets.length} → ${sets.length} sets`);
      else if (old.sets.map((s) => s.type).join() !== sets.map((s) => s.type).join()) lines.push(`${n}: set types changed`);
      if ((old.restSec ?? null) !== (wi.restSec ?? null) && wi.restSec != null) lines.push(`${n}: rest ${wi.restSec}s`);
    }
    return {
      id: old?.id ?? newId(),
      exerciseId: wi.exerciseId,
      supersetGroup: wi.supersetGroup,
      restSec: wi.restSec ?? old?.restSec,
      notes: wi.notes ?? old?.notes,
      sets,
    };
  });

  if (!lines.length) return null;
  return { lines, updated: { ...routine, items: updatedItems, updatedAt: Date.now() } };
};
