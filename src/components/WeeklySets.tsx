import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { useExerciseMap } from '../hooks';
import { weeklyMuscleSets, weekStart } from '../lib/stats';
import type { Muscle } from '../types';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const WEEK = 7 * 86_400_000;
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** Horizontal bars: sets per muscle this week, with last week's count as a tick for comparison. */
export function WeeklySets() {
  const [offset, setOffset] = useState(0);
  const from = weekStart(Date.now()) - offset * WEEK;
  const exMap = useExerciseMap();
  const workouts = useLiveQuery(() => db.workouts.where('startedAt').between(from - WEEK, from + WEEK, true, false).toArray(), [from]) ?? [];
  const done = workouts.filter((w) => w.status === 'done');
  const cur = useMemo(() => weeklyMuscleSets(done, exMap, from), [done, exMap, from]);
  const prev = useMemo(() => weeklyMuscleSets(done, exMap, from - WEEK), [done, exMap, from]);
  const muscles = [...new Set<Muscle>([...cur.keys(), ...prev.keys()])].sort((a, b) => (cur.get(b) ?? 0) - (cur.get(a) ?? 0) || (prev.get(b) ?? 0) - (prev.get(a) ?? 0));
  const max = Math.max(1, ...cur.values(), ...prev.values());
  const label = offset === 0 ? 'This week' : offset === 1 ? 'Last week' : new Date(from).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const total = [...done].filter((w) => w.startedAt >= from && w.startedAt < from + WEEK)
    .reduce((a, w) => a + w.items.reduce((b, it) => b + it.sets.filter((s) => s.done && s.type !== 'warmup').length, 0), 0);

  return (
    <section className="section weekly" aria-label="Weekly sets per muscle">
      <div className="row between">
        <h3 className="section-title">Sets per muscle · {label}</h3>
        <div className="row">
          <button className="btn-ghost" onClick={() => setOffset(offset + 1)} aria-label="Previous week">‹</button>
          <button className="btn-ghost" onClick={() => setOffset(Math.max(0, offset - 1))} disabled={offset === 0} aria-label="Next week">›</button>
        </div>
      </div>
      {muscles.length === 0 ? (
        <p className="muted small">No work sets logged {offset === 0 ? 'yet this week' : 'that week'}.</p>
      ) : (
        <>
          <p className="muted small">{total} work sets. Secondary muscles count as half a set. The thin mark is the week before.</p>
          <ul className="bars">
            {muscles.map((m) => {
              const v = cur.get(m) ?? 0;
              const p = prev.get(m) ?? 0;
              return (
                <li key={m} className="bar-row" title={`${cap(m)}: ${fmt(v)} sets (week before: ${fmt(p)})`}>
                  <span className="bar-label">{cap(m)}</span>
                  <span className="bar-track">
                    {v > 0 && <span className="bar-fill" style={{ width: `${(v / max) * 100}%` }} />}
                    {p > 0 && <span className="bar-prev" style={{ left: `calc(${(p / max) * 100}% - 1px)` }} />}
                  </span>
                  <span className="bar-val num">{fmt(v)}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
