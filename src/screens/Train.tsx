import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { Settings, Workout } from '../types';
import { startWorkout } from '../data/ops';
import { fmtDuration, workingSetCount, workoutVolume } from '../lib/workout';
import { fmtVolume } from '../lib/units';
import { unlockAudio } from '../lib/feedback';
import { ActiveWorkout } from './ActiveWorkout';

export function Train({ settings, active }: { settings: Settings; active: Workout | undefined }) {
  const [justFinished, setJustFinished] = useState<string | null>(null);
  const finished = useLiveQuery(() => (justFinished ? db.workouts.get(justFinished) : undefined), [justFinished]);
  const recent = useLiveQuery(
    () => db.workouts.where('status').equals('done').reverse().sortBy('startedAt').then((l) => l.slice(0, 3)),
    [],
  );

  if (active) return <ActiveWorkout workout={active} settings={settings} onFinished={setJustFinished} />;

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="brand">heft</h1>
      </header>

      {finished && (
        <section className="card summary" aria-label="Workout saved">
          <div className="card-kicker">Workout saved</div>
          <h2>{finished.name}</h2>
          <div className="stats">
            <div><b className="num">{fmtDuration((finished.endedAt ?? finished.startedAt) - finished.startedAt)}</b><span>Time</span></div>
            <div><b className="num">{workingSetCount(finished)}</b><span>Work sets</span></div>
            <div><b className="num">{fmtVolume(workoutVolume(finished), settings.unit)}</b><span>Volume ({settings.unit})</span></div>
          </div>
          <button className="btn btn-ghost" onClick={() => setJustFinished(null)}>Done</button>
        </section>
      )}

      <button
        className="btn btn-primary btn-xl wide"
        onClick={() => {
          unlockAudio();
          setJustFinished(null);
          void startWorkout();
        }}
      >
        Start empty workout
      </button>

      <section className="section">
        <h3 className="section-title">Routines</h3>
        <p className="muted">Routines arrive in the next stage.</p>
      </section>

      {recent && recent.length > 0 && (
        <section className="section">
          <h3 className="section-title">Recent</h3>
          <ul className="plain-list">
            {recent.map((w) => (
              <li key={w.id} className="recent-row">
                <span>{w.name}</span>
                <span className="muted num">{new Date(w.startedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {workingSetCount(w)} sets</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
