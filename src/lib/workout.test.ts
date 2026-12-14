import { describe, expect, it } from 'vitest';
import { applyKey } from '../components/Keypad';
import {
  afterComplete, attachPrev, blankSet, epley, matchPrev, nextSet, setLabels, setsFromHistory, workoutVolume,
} from './workout';
import { fmtWeight, fromDisplay, toDisplay } from './units';
import type { Workout, WorkoutItem, WorkoutSet } from '../types';

const done = (type: WorkoutSet['type'], weight: number, reps: number): WorkoutSet => ({ ...blankSet(type), weight, reps, done: true });

describe('epley', () => {
  it('counts a single as its own weight', () => expect(epley(100, 1)).toBe(100));
  it('applies weight x (1 + reps/30)', () => expect(epley(100, 10)).toBeCloseTo(133.33, 2));
});

describe('units', () => {
  it('round-trips pounds without drift', () => {
    for (const lb of [45, 135, 185, 225, 2.5, 312.5]) expect(fmtWeight(fromDisplay(lb, 'lb'), 'lb')).toBe(String(lb));
  });
  it('converts kg', () => expect(toDisplay(100, 'lb')).toBeCloseTo(220.46, 2));
});

describe('last time matching', () => {
  const prev = [done('warmup', 40, 10), done('warmup', 60, 5), done('working', 100, 8), done('working', 100, 7), done('drop', 70, 12)];
  it('matches by set type and position', () => {
    expect(matchPrev(prev, 'working', 1)?.reps).toBe(7);
    expect(matchPrev(prev, 'warmup', 0)?.weight).toBe(40);
    expect(matchPrev(prev, 'drop', 0)?.reps).toBe(12);
  });
  it('repeats the last set of a type when doing more sets than last time', () => {
    expect(matchPrev(prev, 'working', 5)?.reps).toBe(7);
  });
  it('builds pre-filled sets that mirror last time', () => {
    const sets = setsFromHistory(prev);
    expect(sets.map((s) => s.type)).toEqual(['warmup', 'warmup', 'working', 'working', 'drop']);
    expect(sets[2]).toMatchObject({ weight: 100, reps: 8, prevWeight: 100, prevReps: 8, done: false });
  });
  it('gives three empty working sets with no history', () => {
    const sets = setsFromHistory(undefined);
    expect(sets).toHaveLength(3);
    expect(sets.every((s) => s.weight == null && s.type === 'working')).toBe(true);
  });
  it('re-matches after a type change', () => {
    const sets = setsFromHistory(prev);
    sets[0].type = 'working';
    const re = attachPrev(sets, prev);
    expect(re[0].prevReps).toBe(8); // now the first working set
    expect(re[1].prevWeight).toBe(40); // now the first warm-up
  });
  it('copies the previous set when adding a set', () => {
    const it: WorkoutItem = { id: 'i', exerciseId: 'e', sets: [{ ...done('working', 90, 5) }] };
    const s = nextSet(it, prev);
    expect(s).toMatchObject({ type: 'working', weight: 90, reps: 5, prevReps: 7 });
  });
});

describe('labels', () => {
  it('numbers working sets only', () => {
    const l = setLabels([blankSet('warmup'), blankSet(), blankSet(), blankSet('drop'), blankSet('failure')]);
    expect(l).toEqual(['W', '1', '2', 'D', 'F']);
  });
});

describe('volume', () => {
  it('excludes warm-ups and unlogged sets', () => {
    const w = {
      items: [{ id: 'a', exerciseId: 'x', sets: [done('warmup', 50, 10), done('working', 100, 5), { ...blankSet(), weight: 100, reps: 5 }] }],
    } as unknown as Workout;
    expect(workoutVolume(w)).toBe(500);
  });
});

describe('superset flow', () => {
  const mk = (id: string, group: string | undefined, doneCount: number, total = 3): WorkoutItem => ({
    id, exerciseId: id, supersetGroup: group,
    sets: Array.from({ length: total }, (_, i) => ({ ...blankSet(), id: `${id}${i}`, done: i < doneCount })),
  });
  it('moves to the partner exercise without resting', () => {
    const items = [mk('a', 'g', 1), mk('b', 'g', 0)];
    expect(afterComplete(items, 'a')).toEqual({ startRest: false, next: { itemId: 'b', setId: 'b0' } });
  });
  it('rests after the last exercise of the round', () => {
    const items = [mk('a', 'g', 1), mk('b', 'g', 1)];
    expect(afterComplete(items, 'b')).toEqual({ startRest: true, next: { itemId: 'a', setId: 'a1' } });
  });
  it('rests between straight sets', () => {
    const items = [mk('a', undefined, 1)];
    expect(afterComplete(items, 'a')).toEqual({ startRest: true, next: { itemId: 'a', setId: 'a1' } });
  });
});

describe('keypad', () => {
  it('replaces the pre-filled value on the first digit', () => {
    expect(applyKey('185', true, '9', 'reps', 5)).toEqual({ buf: '9', fresh: false });
  });
  it('steps weight by the plate step', () => {
    expect(applyKey('185', true, 'plus', 'weight', 5).buf).toBe('190');
    expect(applyKey('2.5', true, 'minus', 'weight', 5).buf).toBe('0');
  });
  it('allows decimals for weight but not reps', () => {
    expect(applyKey('102', false, '.', 'weight', 2.5).buf).toBe('102.');
    expect(applyKey('8', false, '.', 'reps', 5).buf).toBe('8');
  });
  it('caps RPE at 10', () => {
    expect(applyKey('9.5', true, 'plus', 'rpe', 5).buf).toBe('10');
    expect(applyKey('10', true, 'plus', 'rpe', 5).buf).toBe('10');
  });
});
