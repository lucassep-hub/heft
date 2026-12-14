import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { Settings, Workout } from '../types';
import { fmtDuration, workingSetCount, workoutVolume } from '../lib/workout';
import { fmtVolume } from '../lib/units';
import { useExerciseMap } from '../hooks';
import { WorkoutDetail } from './WorkoutDetail';

const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

export function HistoryScreen({ settings }: { settings: Settings }) {
  const workouts = useLiveQuery(() => db.workouts.where('status').equals('done').reverse().sortBy('startedAt'), []) ?? [];
  const prCounts = useLiveQuery(async () => {
    const m = new Map<string, number>();
    for (const r of await db.records.toArray()) if (r.prev != null) m.set(r.workoutId, (m.get(r.workoutId) ?? 0) + 1);
    return m;
  }, []) ?? new Map<string, number>();
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [open, setOpen] = useState<string | null>(null);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [day, setDay] = useState<string | null>(null);

  const byDay = useMemo(() => {
    const m = new Map<string, Workout[]>();
    for (const w of workouts) m.set(dayKey(w.startedAt), [...(m.get(dayKey(w.startedAt)) ?? []), w]);
    return m;
  }, [workouts]);

  if (open) return <WorkoutDetail id={open} settings={settings} onClose={() => setOpen(null)} />;

  // group list by month
  const groups: { label: string; items: Workout[] }[] = [];
  for (const w of workouts) {
    const label = new Date(w.startedAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (groups[groups.length - 1]?.label !== label) groups.push({ label, items: [] });
    groups[groups.length - 1].items.push(w);
  }

  const card = (w: Workout) => <HistoryCard key={w.id} w={w} unit={settings.unit} prs={prCounts.get(w.id) ?? 0} onOpen={() => setOpen(w.id)} />;

  return (
    <div className="page">
      <header className="page-head row between">
        <h1>History</h1>
        <div className="seg compact">
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>List</button>
          <button className={view === 'calendar' ? 'on' : ''} onClick={() => setView('calendar')}>Calendar</button>
        </div>
      </header>
      {workouts.length === 0 && <div className="empty-state"><p>Finished workouts show up here.</p></div>}

      {view === 'list' && groups.map((g) => (
        <section key={g.label} className="section">
          <h3 className="section-title">{g.label} · {g.items.length}</h3>
          {g.items.map(card)}
        </section>
      ))}

      {view === 'calendar' && (
        <>
          <Calendar month={month} setMonth={setMonth} byDay={byDay} selected={day} onSelect={setDay} />
          {day && (
            <section className="section">
              <h3 className="section-title">
                {(() => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m, d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); })()}
              </h3>
              {(byDay.get(day) ?? []).map(card)}
              {!byDay.get(day) && <p className="muted">Rest day.</p>}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function HistoryCard({ w, unit, prs, onOpen }: { w: Workout; unit: Settings['unit']; prs: number; onOpen: () => void }) {
  const exMap = useExerciseMap();
  const names = w.items.map((i) => exMap.get(i.exerciseId)?.name).filter(Boolean);
  return (
    <button className="hist-card" onClick={onOpen}>
      <div className="row between">
        <span className="routine-name">{w.name}</span>
        {prs > 0 && <span className="pr-badge">{prs} PR{prs > 1 ? 's' : ''}</span>}
      </div>
      <span className="muted small">
        {new Date(w.startedAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · {fmtDuration((w.endedAt ?? w.startedAt) - w.startedAt)} · {workingSetCount(w)} {workingSetCount(w) === 1 ? "set" : "sets"} · {fmtVolume(workoutVolume(w), unit)} {unit}
      </span>
      <span className="routine-sub">{names.join(', ') || 'No exercises'}</span>
    </button>
  );
}

function Calendar({
  month, setMonth, byDay, selected, onSelect,
}: {
  month: Date;
  setMonth: (d: Date) => void;
  byDay: Map<string, Workout[]>;
  selected: string | null;
  onSelect: (k: string) => void;
}) {
  const y = month.getFullYear();
  const m = month.getMonth();
  const first = new Date(y, m, 1);
  const offset = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(y, m + 1, 0).getDate();
  const today = dayKey(Date.now());
  const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const count = [...byDay.keys()].filter((k) => k.startsWith(`${y}-${m}-`)).length;
  return (
    <div className="cal">
      <div className="row between cal-nav">
        <button className="icon-btn" onClick={() => setMonth(new Date(y, m - 1, 1))} aria-label="Previous month">‹</button>
        <div className="cal-title">
          {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          <span className="muted small"> · {count} {count === 1 ? 'day' : 'days'}</span>
        </div>
        <button className="icon-btn" onClick={() => setMonth(new Date(y, m + 1, 1))} aria-label="Next month">›</button>
      </div>
      <div className="cal-grid">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="cal-dow">{d}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={i} />;
          const k = `${y}-${m}-${d}`;
          const has = byDay.has(k);
          return (
            <button
              key={i}
              className={`cal-day ${has ? 'has' : ''} ${k === today ? 'today' : ''} ${k === selected ? 'sel' : ''}`}
              onClick={() => onSelect(k)}
              aria-label={`${d}${has ? ', workout' : ''}`}
            >
              <span className="num">{d}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
