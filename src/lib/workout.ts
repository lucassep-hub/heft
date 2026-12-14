import type { SetType, Workout, WorkoutItem, WorkoutSet } from '../types';

export const newId = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);

/** Epley estimated one-rep max. A single counts as its own weight. */
export const epley = (weight: number, reps: number): number =>
  reps <= 0 ? 0 : reps === 1 ? weight : weight * (1 + reps / 30);

export const countsForStats = (s: WorkoutSet): boolean =>
  s.done && s.type !== 'warmup' && s.weight != null && s.reps != null && s.reps > 0;

export const setVolume = (s: WorkoutSet): number =>
  countsForStats(s) ? (s.weight ?? 0) * (s.reps ?? 0) : 0;

export const itemVolume = (it: WorkoutItem): number => it.sets.reduce((a, s) => a + setVolume(s), 0);

export const workoutVolume = (w: Workout): number => w.items.reduce((a, it) => a + itemVolume(it), 0);

export const workingSetCount = (w: Workout): number =>
  w.items.reduce((a, it) => a + it.sets.filter((s) => s.done && s.type !== 'warmup').length, 0);

/** Index of a set among sets of the same type in its list (0-based). */
export const indexAmongType = (sets: WorkoutSet[], i: number): number => {
  const t = sets[i].type;
  let n = 0;
  for (let j = 0; j < i; j++) if (sets[j].type === t) n++;
  return n;
};

/** Find the set that matches "set N of this type" in last time's sets. */
export const matchPrev = (prev: WorkoutSet[] | undefined, type: SetType, n: number): WorkoutSet | undefined => {
  if (!prev?.length) return undefined;
  const same = prev.filter((s) => s.type === type);
  if (same[n]) return same[n];
  // more sets than last time: repeat the last one of that type
  if (same.length) return same[same.length - 1];
  return undefined;
};

export const blankSet = (type: SetType = 'working'): WorkoutSet => ({
  id: newId(),
  type,
  weight: null,
  reps: null,
  rpe: null,
  done: false,
});

/** Sets for a newly added exercise: mirror last time's structure, pre-filled. */
export const setsFromHistory = (prev: WorkoutSet[] | undefined, fallbackCount = 3): WorkoutSet[] => {
  const src = prev?.filter((s) => s.done) ?? [];
  if (!src.length) return Array.from({ length: fallbackCount }, () => blankSet());
  return src.map((p) => ({
    ...blankSet(p.type),
    weight: p.weight,
    reps: p.reps,
    prevWeight: p.weight,
    prevReps: p.reps,
  }));
};

/** Re-attach last-time values to a list of sets (after type changes, or when starting from a routine). */
export const attachPrev = (sets: WorkoutSet[], prev: WorkoutSet[] | undefined): WorkoutSet[] => {
  const done = prev?.filter((s) => s.done);
  return sets.map((s, i) => {
    const m = matchPrev(done, s.type, indexAmongType(sets, i));
    return { ...s, prevWeight: m?.weight ?? null, prevReps: m?.reps ?? null };
  });
};

/** A new set appended to an item: copy the previous set's numbers. */
export const nextSet = (it: WorkoutItem, prev: WorkoutSet[] | undefined): WorkoutSet => {
  const last = it.sets[it.sets.length - 1];
  const type: SetType = last && last.type !== 'warmup' ? last.type : 'working';
  const s = blankSet(type);
  const all = [...it.sets, s];
  const m = matchPrev(prev?.filter((p) => p.done), type, indexAmongType(all, all.length - 1));
  s.prevWeight = m?.weight ?? null;
  s.prevReps = m?.reps ?? null;
  s.weight = last?.weight ?? m?.weight ?? null;
  s.reps = last?.reps ?? m?.reps ?? null;
  return s;
};

export const SET_TYPE_CYCLE: SetType[] = ['working', 'warmup', 'drop', 'failure'];
export const cycleType = (t: SetType): SetType => SET_TYPE_CYCLE[(SET_TYPE_CYCLE.indexOf(t) + 1) % SET_TYPE_CYCLE.length];

/** Chip labels: warm-ups 'W', drop 'D', failure 'F', working sets numbered. */
export const setLabels = (sets: WorkoutSet[]): string[] => {
  let n = 0;
  return sets.map((s) => {
    if (s.type === 'warmup') return 'W';
    if (s.type === 'drop') return 'D';
    if (s.type === 'failure') return 'F';
    return String(++n);
  });
};

/** Groups consecutive items into blocks; superset members sharing a group id become one block. */
export const blocks = <T extends { supersetGroup?: string }>(items: T[]): T[][] => {
  const out: T[][] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (it.supersetGroup && last && last[0].supersetGroup === it.supersetGroup) last.push(it);
    else out.push([it]);
  }
  return out;
};

/**
 * After completing a set in item `itemId`, decide where focus goes next and whether rest starts.
 * Superset: move to the next exercise in the group that still has an open set at this round;
 * rest only after the last exercise of the round.
 */
export const afterComplete = (
  items: WorkoutItem[],
  itemId: string,
): { startRest: boolean; next?: { itemId: string; setId: string } } => {
  const idx = items.findIndex((i) => i.id === itemId);
  const it = items[idx];
  if (!it) return { startRest: false };
  const firstOpen = (x: WorkoutItem) => x.sets.find((s) => !s.done);
  if (it.supersetGroup) {
    const group = items.filter((x) => x.supersetGroup === it.supersetGroup);
    const pos = group.findIndex((x) => x.id === itemId);
    // look forward in the group, then wrap to the start (next round)
    for (let k = 1; k <= group.length; k++) {
      const cand = group[(pos + k) % group.length];
      const open = firstOpen(cand);
      if (open) {
        const wrapped = pos + k >= group.length;
        return { startRest: wrapped, next: { itemId: cand.id, setId: open.id } };
      }
    }
    return { startRest: true, next: nextOutside(items, group[group.length - 1]) };
  }
  const open = firstOpen(it);
  if (open) return { startRest: true, next: { itemId: it.id, setId: open.id } };
  return { startRest: true, next: nextOutside(items, it) };
};

const nextOutside = (items: WorkoutItem[], after: WorkoutItem) => {
  const idx = items.findIndex((i) => i.id === after.id);
  for (let j = idx + 1; j < items.length; j++) {
    const open = items[j].sets.find((s) => !s.done);
    if (open) return { itemId: items[j].id, setId: open.id };
  }
  return undefined;
};

export const fmtDuration = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};

export const fmtClock = (sec: number): string => {
  const neg = sec < 0;
  const a = Math.abs(Math.round(sec));
  return `${neg ? '+' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
};

export const defaultWorkoutName = (d = new Date()): string => {
  const h = d.getHours();
  const part = h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
  return `${part} workout`;
};
