import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { Settings } from '../types';
import { exerciseSeries } from '../lib/stats';
import { fmtVolume, fmtWeight, toDisplay } from '../lib/units';
import { LineChart } from '../components/LineChart';

type Range = '3M' | '1Y' | 'All';
const RANGE_MS: Record<Range, number> = { '3M': 92 * 86_400_000, '1Y': 366 * 86_400_000, All: Infinity };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function ExerciseDetail({ exerciseId, settings, onClose, onEdit }: { exerciseId: string; settings: Settings; onClose: () => void; onEdit?: () => void }) {
  const ex = useLiveQuery(() => db.exercises.get(exerciseId), [exerciseId]);
  const workouts = useLiveQuery(() => db.workouts.where('exerciseIds').equals(exerciseId).toArray(), [exerciseId]) ?? [];
  const [range, setRange] = useState<Range>('3M');
  const unit = settings.unit;
  const series = useMemo(() => exerciseSeries(workouts, exerciseId), [workouts, exerciseId]);
  const cutoff = Date.now() - RANGE_MS[range];
  const shown = series.filter((p) => p.date >= cutoff);
  const best = (k: 'top' | 'e1rm' | 'volume') => (series.length ? Math.max(...series.map((p) => p[k])) : null);
  const short = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const wfmt = (v: number) => String(Math.round(v));

  if (!ex) return null;
  return (
    <div className="fullscreen">
      <header className="wk-head">
        <button className="btn-ghost" onClick={onClose}>‹ Back</button>
        <div className="wk-title"><span className="wk-name">{ex.name}</span><span className="muted small">{cap(ex.primaryMuscle)} · {cap(ex.equipment)}</span></div>
        {onEdit && <button className="btn-ghost" onClick={onEdit}>Edit</button>}
      </header>
      <div className="wk-body">
        <div className="stats">
          <div><b className="num">{best('top') != null ? fmtWeight(best('top'), unit) : '–'}</b><span>Heaviest ({unit})</span></div>
          <div><b className="num">{best('e1rm') != null ? fmtWeight(best('e1rm'), unit) : '–'}</b><span>Best e1RM ({unit})</span></div>
          <div><b className="num">{best('volume') != null ? fmtVolume(best('volume')!, unit) : '–'}</b><span>Best volume</span></div>
        </div>
        {series.length === 0 ? (
          <div className="empty-state"><p>Log this exercise to see charts here.</p></div>
        ) : (
          <>
            <div className="seg range" role="group" aria-label="Time range">
              {(['3M', '1Y', 'All'] as Range[]).map((r) => (
                <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{r}</button>
              ))}
            </div>
            <section className="chart-card">
              <h3 className="section-title">Top weight ({unit})</h3>
              <LineChart label="Top weight" points={shown.map((p) => ({ x: p.date, y: toDisplay(p.top, unit) }))} format={(v) => `${wfmt(v)}`} dateFmt={short} />
            </section>
            <section className="chart-card">
              <h3 className="section-title">Estimated 1RM, Epley ({unit})</h3>
              <LineChart label="Estimated one-rep max" points={shown.map((p) => ({ x: p.date, y: toDisplay(p.e1rm, unit) }))} format={(v) => `${wfmt(v)}`} dateFmt={short} />
            </section>
            <section className="chart-card">
              <h3 className="section-title">Volume ({unit})</h3>
              <LineChart label="Volume" points={shown.map((p) => ({ x: p.date, y: toDisplay(p.volume, unit) }))} format={(v) => (v >= 10000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)))} dateFmt={short} />
            </section>
            <section className="section">
              <h3 className="section-title">Sessions</h3>
              <ul className="plain-list">
                {[...series].reverse().slice(0, 30).map((p) => (
                  <li key={p.workoutId} className="session-row">
                    <span className="muted small">{new Date(p.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: '2-digit' })}</span>
                    <span className="num session-sets">
                      {p.sets.map((s, i) => (
                        <span key={i} className={s.type === 'warmup' ? 'dim' : ''}>{fmtWeight(s.weight, unit)}×{s.reps}{i < p.sets.length - 1 ? ', ' : ''}</span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
        {ex.notes && <p className="muted">{ex.notes}</p>}
        <div style={{ height: 40 }} />
      </div>
    </div>
  );
}
