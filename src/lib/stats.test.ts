import { describe, expect, it } from 'vitest';
import type { Exercise, Workout } from '../types';
import { blankSet } from './workout';
import { exerciseSeries, niceTicks, weekStart, weeklyMuscleSets } from './stats';

const s = (type: 'warmup' | 'working', weight: number, reps: number, done = true) => ({ ...blankSet(type), weight, reps, done });
const w = (id: string, t: number, ex: string, sets: ReturnType<typeof s>[]): Workout => ({
  id, name: id, status: 'done', startedAt: t, items: [{ id: `${id}i`, exerciseId: ex, sets }], exerciseIds: [ex],
});

describe('exercise series', () => {
  it('computes top weight, Epley e1RM and volume per session, excluding warm-ups', () => {
    const pts = exerciseSeries([
      w('b', 2000, 'bench', [s('warmup', 200, 10), s('working', 100, 10), s('working', 110, 1)]),
      w('a', 1000, 'bench', [s('working', 90, 5)]),
    ], 'bench');
    expect(pts.map((p) => p.workoutId)).toEqual(['a', 'b']);
    expect(pts[1].top).toBe(110);
    expect(pts[1].e1rm).toBeCloseTo(133.33, 2); // 100 x 10 beats 110 x 1
    expect(pts[1].volume).toBe(1110);
  });
  it('skips sessions with only warm-ups', () => {
    expect(exerciseSeries([w('a', 1, 'x', [s('warmup', 50, 5)])], 'x')).toHaveLength(0);
  });
});

describe('weekly sets per muscle', () => {
  const ex = new Map<string, Exercise>([
    ['bench', { id: 'bench', name: 'Bench', primaryMuscle: 'chest', secondaryMuscles: ['triceps', 'shoulders'], equipment: 'barbell', isCustom: false }],
  ]);
  it('counts primary as 1 and secondary as 0.5, ignoring warm-ups and other weeks', () => {
    const monday = weekStart(new Date(2026, 11, 16).getTime());
    expect(new Date(monday).getDay()).toBe(1);
    const m = weeklyMuscleSets([
      w('a', monday + 3600_000, 'bench', [s('warmup', 40, 10), s('working', 100, 5), s('working', 100, 5), s('working', 100, 5, false)]),
      w('old', monday - 3600_000, 'bench', [s('working', 100, 5)]),
    ], ex, monday);
    expect(m.get('chest')).toBe(2);
    expect(m.get('triceps')).toBe(1);
    expect(m.get('shoulders')).toBe(1);
  });
});

describe('nice ticks', () => {
  it('covers the range with round steps', () => {
    const t = niceTicks(183, 227, 3);
    expect(t[0]).toBeLessThanOrEqual(183);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(227);
    expect(t).toEqual([180, 200, 220, 240]);
  });
  it('handles a flat series', () => expect(niceTicks(100, 100).length).toBeGreaterThan(1));
});
