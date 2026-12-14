import type { Exercise, Muscle, SetType, Workout } from '../types';
import { countsForStats, epley } from './workout';

export interface SessionPoint {
  date: number;
  workoutId: string;
  /** heaviest weight lifted (kg) */
  top: number;
  /** best Epley estimate (kg) */
  e1rm: number;
  /** weight x reps over work sets (kg) */
  volume: number;
  sets: { weight: number; reps: number; type: SetType }[];
}

/** One point per finished workout that has at least one counted set of the exercise. */
export const exerciseSeries = (workouts: Workout[], exerciseId: string): SessionPoint[] =>
  workouts
    .filter((w) => w.status === 'done')
    .map((w): SessionPoint | null => {
      const sets = w.items.filter((i) => i.exerciseId === exerciseId).flatMap((i) => i.sets);
      const work = sets.filter(countsForStats);
      if (!work.length) return null;
      return {
        date: w.startedAt,
        workoutId: w.id,
        top: Math.max(...work.map((s) => s.weight!)),
        e1rm: Math.max(...work.map((s) => epley(s.weight!, s.reps!))),
        volume: work.reduce((a, s) => a + s.weight! * s.reps!, 0),
        sets: sets.filter((s) => s.done && s.reps != null).map((s) => ({ weight: s.weight ?? 0, reps: s.reps!, type: s.type })),
      };
    })
    .filter((p): p is SessionPoint => p !== null)
    .sort((a, b) => a.date - b.date);

/** Monday 00:00 local time of the week containing t. */
export const weekStart = (t: number): number => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};

/**
 * Completed non-warm-up sets per muscle in [from, from + 7 days).
 * The primary muscle gets 1 per set, each secondary muscle 0.5.
 */
export const weeklyMuscleSets = (workouts: Workout[], exercises: Map<string, Exercise>, from: number): Map<Muscle, number> => {
  const to = from + 7 * 86_400_000;
  const out = new Map<Muscle, number>();
  const add = (m: Muscle, v: number) => out.set(m, (out.get(m) ?? 0) + v);
  for (const w of workouts) {
    if (w.startedAt < from || w.startedAt >= to) continue;
    for (const it of w.items) {
      const ex = exercises.get(it.exerciseId);
      if (!ex) continue;
      const n = it.sets.filter((s) => s.done && s.type !== 'warmup').length;
      if (!n) continue;
      add(ex.primaryMuscle, n);
      for (const m of ex.secondaryMuscles) if (m !== ex.primaryMuscle) add(m, n * 0.5);
    }
  }
  return out;
};

/** Round "nice" tick values covering [min, max]. */
export const niceTicks = (min: number, max: number, count = 4): number[] => {
  if (!(max > min)) {
    const pad = Math.max(1, Math.abs(max) * 0.1);
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
};
