import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { Settings, Workout } from '../types';
import { startWorkout } from '../data/ops';
import { fmtDuration, workingSetCount, workoutVolume } from '../lib/workout';
import { fmtVolume } from '../lib/units';
import { unlockAudio } from '../lib/feedback';
import { ActiveWorkout } from './ActiveWorkout';
import { RoutineCard, useRoutineGroups } from './Routines';
import { diffRoutine, newRoutine, saveRoutine, startFromRoutine } from '../data/routines';
import { useExerciseMap } from '../hooks';
import type { Routine } from '../types';

export function Train({ settings, active }: { settings: Settings; active: Workout | undefined }) {
  const [justFinished, setJustFinished] = useState<string | null>(null);
  const finished = useLiveQuery(() => (justFinished ? db.workouts.get(justFinished) : undefined), [justFinished]);
  const recent = useLiveQuery(
    () => db.workouts.where('status').equals('done').reverse().sortBy('startedAt').then((l) => l.slice(0, 3)),
    [],
  );

  const { groups } = useRoutineGroups();
  const exMap = useExerciseMap();
  const routine = useLiveQuery(() => (finished?.routineId ? db.routines.get(finished.routineId) : undefined), [finished?.routineId]);
  const [routineHandled, setRoutineHandled] = useState<string | null>(null);
  const [handledMsg, setHandledMsg] = useState('');
  const names = new Map([...exMap].map(([k, v]) => [k, v.name]));
  const diff = finished && routine && routineHandled !== finished.id ? diffRoutine(routine, finished, names) : null;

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
          {diff && (
            <div className="routine-diff">
              <div className="card-kicker">Update “{routine!.name}”?</div>
              <ul>{diff.lines.map((l) => <li key={l}>{l}</li>)}</ul>
              <div className="row gap">
                <button className="btn btn-secondary grow" onClick={() => { setRoutineHandled(finished.id); setHandledMsg(''); }}>Keep as is</button>
                <button className="btn btn-primary grow" onClick={async () => { await saveRoutine(diff.updated); setRoutineHandled(finished.id); setHandledMsg('Routine updated.'); }}>Update routine</button>
              </div>
            </div>
          )}
          {routineHandled === finished.id && handledMsg && <p className="hint">{handledMsg}</p>}
          {!finished.routineId && finished.items.length > 0 && routineHandled !== finished.id && (
            <button
              className="btn btn-secondary wide"
              onClick={async () => {
                const id = await newRoutine(finished.name);
                const r = (await db.routines.get(id))!;
                const fresh: Routine = { ...r, items: [] };
                const d = diffRoutine(fresh, finished, names);
                if (d) await saveRoutine({ ...d.updated, id });
                setRoutineHandled(finished.id);
                setHandledMsg('Saved as a routine.');
              }}
            >Save as routine</button>
          )}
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

      {groups.some((g) => g.routines.length) && (
        <section className="section">
          <h3 className="section-title">Start a routine</h3>
          {groups.flatMap((g) => g.routines).map((r) => (
            <RoutineCard key={r.id} r={r} onStart={() => { unlockAudio(); setJustFinished(null); void startFromRoutine(r.id); }} />
          ))}
        </section>
      )}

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
