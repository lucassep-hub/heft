import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { Settings, Workout, WorkoutItem } from '../types';
import { buildItem, deleteWorkout, editDoneWorkout, normaliseGroups } from '../data/ops';
import { KIND_LABEL } from '../data/records';
import { blocks, cycleType, fmtDuration, newId, setLabels, workingSetCount, workoutVolume } from '../lib/workout';
import { fmtVolume, fmtWeight, fromDisplay } from '../lib/units';
import { useExerciseMap } from '../hooks';
import { ExercisePicker } from '../components/ExercisePicker';
import { Sheet } from '../components/Sheet';

const toLocalInput = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function WorkoutDetail({ id, settings, onClose }: { id: string; settings: Settings; onClose: () => void }) {
  const w = useLiveQuery(() => db.workouts.get(id), [id]);
  const prs = useLiveQuery(() => db.records.where('workoutId').equals(id).toArray(), [id]) ?? [];
  const exMap = useExerciseMap();
  const [picking, setPicking] = useState<false | 'add' | { replace: string }>(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const unit = settings.unit;
  if (!w) return null;

  const edit = (fn: (x: Workout) => void) => editDoneWorkout(id, fn);
  const editItem = (itemId: string, fn: (it: WorkoutItem) => void) =>
    edit((x) => {
      const it = x.items.find((i) => i.id === itemId);
      if (it) fn(it);
    });
  const realPrs = prs.filter((p) => p.prev != null);
  const prSets = new Set(realPrs.map((p) => p.setId));
  const menuIdx = w.items.findIndex((i) => i.id === menu);
  const menuItem = w.items[menuIdx];
  const duration = (w.endedAt ?? w.startedAt) - w.startedAt;

  return (
    <div className="fullscreen">
      <header className="wk-head">
        <button className="btn-ghost" onClick={onClose}>‹ Back</button>
        <input
          className="title-input"
          defaultValue={w.name}
          key={w.name}
          aria-label="Workout name"
          onBlur={(e) => edit((x) => { x.name = e.target.value.trim() || x.name; })}
        />
      </header>
      <div className="wk-body">
        <div className="stats">
          <div><b className="num">{fmtDuration(duration)}</b><span>Time</span></div>
          <div><b className="num">{workingSetCount(w)}</b><span>Work sets</span></div>
          <div><b className="num">{fmtVolume(workoutVolume(w), unit)}</b><span>Volume ({unit})</span></div>
        </div>
        {realPrs.length > 0 && (
          <div className="pr-box">
            <div className="card-kicker">Personal records</div>
            <ul>
              {realPrs.map((p) => (
                <li key={p.id}>
                  <b>{exMap.get(p.exerciseId)?.name}</b>: {KIND_LABEL[p.kind]}{' '}
                  <span className="num">
                    {p.kind === 'reps' ? `${p.value} reps at ${fmtWeight(p.weight, unit)} ${unit}` : `${p.kind === 'volume' ? fmtVolume(p.value, unit) : fmtWeight(p.value, unit)} ${unit}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="row gap">
          <label className="field grow">
            <span>Started</span>
            <input
              type="datetime-local"
              defaultValue={toLocalInput(w.startedAt)}
              key={w.startedAt}
              onBlur={(e) => {
                const t = new Date(e.target.value).getTime();
                if (Number.isFinite(t)) edit((x) => { const d = (x.endedAt ?? x.startedAt) - x.startedAt; x.startedAt = t; x.endedAt = t + d; });
              }}
            />
          </label>
          <label className="field" style={{ width: 110 }}>
            <span>Minutes</span>
            <input
              inputMode="numeric"
              defaultValue={Math.round(duration / 60000)}
              key={duration}
              onBlur={(e) => {
                const m = parseInt(e.target.value, 10);
                if (Number.isFinite(m) && m >= 0) edit((x) => { x.endedAt = x.startedAt + m * 60000; });
              }}
            />
          </label>
        </div>
        <label className="field">
          <span>Workout notes</span>
          <textarea rows={2} defaultValue={w.notes ?? ''} onBlur={(e) => edit((x) => { x.notes = e.target.value || undefined; })} />
        </label>

        {blocks(w.items).map((blk) => (
          <section key={blk[0].id} className={`block ${blk.length > 1 ? 'superset' : ''}`}>
            {blk.length > 1 && <div className="ss-label">Superset</div>}
            {blk.map((it) => {
              const labels = setLabels(it.sets);
              return (
                <article key={it.id} className="ex-card">
                  <button className="ex-head" onClick={() => setMenu(it.id)}>
                    <span className="ex-title">{exMap.get(it.exerciseId)?.name ?? 'Unknown'}</span>
                    <span className="ex-sub">{it.notes ?? ''}</span>
                    <span className="ex-more" aria-hidden="true">•••</span>
                  </button>
                  <div className="hist-head"><span>Set</span><span>{unit}</span><span>Reps</span><span>RPE</span><span /></div>
                  {it.sets.map((s, si) => (
                    <div key={s.id} className={`hist-row t-${s.type}`}>
                      <button className="set-chip" onClick={() => editItem(it.id, (x) => { x.sets[si].type = cycleType(x.sets[si].type); })}>
                        {labels[si]}
                      </button>
                      <input
                        className="plan-input num" inputMode="decimal" placeholder="–" key={`w${s.weight}`}
                        defaultValue={fmtWeight(s.weight, unit)} aria-label={`Set ${labels[si]} weight`}
                        onBlur={(e) => { const v = parseFloat(e.target.value); editItem(it.id, (x) => { x.sets[si].weight = Number.isFinite(v) ? fromDisplay(v, unit) : null; }); }}
                      />
                      <input
                        className="plan-input num" inputMode="numeric" pattern="[0-9]*" placeholder="–" key={`r${s.reps}`}
                        defaultValue={s.reps ?? ''} aria-label={`Set ${labels[si]} reps`}
                        onBlur={(e) => { const v = parseInt(e.target.value, 10); editItem(it.id, (x) => { x.sets[si].reps = Number.isFinite(v) ? v : null; }); }}
                      />
                      <input
                        className="plan-input num small-num" inputMode="decimal" placeholder="–" key={`p${s.rpe}`}
                        defaultValue={s.rpe ?? ''} aria-label={`Set ${labels[si]} RPE`}
                        onBlur={(e) => { const v = parseFloat(e.target.value); editItem(it.id, (x) => { x.sets[si].rpe = Number.isFinite(v) ? Math.min(10, v) : null; }); }}
                      />
                      {prSets.has(s.id)
                        ? <span className="pr-badge" title="Personal record">PR</span>
                        : <button className="icon-btn" aria-label="Remove set" onClick={() => editItem(it.id, (x) => { x.sets.splice(si, 1); })}>✕</button>}
                    </div>
                  ))}
                  <button
                    className="add-set"
                    onClick={() => editItem(it.id, (x) => {
                      const last = x.sets[x.sets.length - 1];
                      x.sets.push({ id: newId(), type: last?.type === 'warmup' ? 'working' : (last?.type ?? 'working'), weight: last?.weight ?? null, reps: last?.reps ?? null, rpe: null, done: true, completedAt: w.startedAt });
                    })}
                  >+ Add set</button>
                </article>
              );
            })}
          </section>
        ))}
        <button className="btn btn-secondary wide add-ex" onClick={() => setPicking('add')}>+ Add exercise</button>
        <div className="menu-list">
          {!confirmDel
            ? <button className="menu-item danger" onClick={() => setConfirmDel(true)}>Delete workout</button>
            : <button className="menu-item danger strong" onClick={async () => { await deleteWorkout(id); onClose(); }}>Tap again to delete for good</button>}
        </div>
        <div style={{ height: 40 }} />
      </div>

      {picking && (
        <ExercisePicker
          single={typeof picking === 'object'}
          title={typeof picking === 'object' ? 'Replace with' : 'Add exercises'}
          onClose={() => setPicking(false)}
          onPick={async (ids, ss) => {
            const p = picking;
            setPicking(false);
            if (typeof p === 'object') {
              await editItem(p.replace, (x) => { x.exerciseId = ids[0]; });
            } else {
              const g = ss && ids.length > 1 ? newId() : undefined;
              const items = await Promise.all(ids.map((eid) => buildItem(eid, id, g)));
              for (const it of items) it.sets = it.sets.map((s) => ({ ...s, done: true, completedAt: w.startedAt }));
              await edit((x) => { x.items.push(...items); });
            }
          }}
        />
      )}
      {menuItem && (
        <Sheet title={exMap.get(menuItem.exerciseId)?.name ?? 'Exercise'} onClose={() => setMenu(null)}>
          <label className="field">
            <span>Exercise notes</span>
            <textarea rows={2} defaultValue={menuItem.notes ?? ''} onBlur={(e) => editItem(menuItem.id, (x) => { x.notes = e.target.value || undefined; })} />
          </label>
          <div className="menu-list">
            <button className="menu-item" onClick={() => { setMenu(null); setPicking({ replace: menuItem.id }); }}>Replace exercise</button>
            <button className="menu-item" disabled={menuIdx === 0} onClick={() => edit((x) => { [x.items[menuIdx - 1], x.items[menuIdx]] = [x.items[menuIdx], x.items[menuIdx - 1]]; normaliseGroups(x); })}>Move up</button>
            <button className="menu-item" disabled={menuIdx === w.items.length - 1} onClick={() => edit((x) => { [x.items[menuIdx + 1], x.items[menuIdx]] = [x.items[menuIdx], x.items[menuIdx + 1]]; normaliseGroups(x); })}>Move down</button>
            <button className="menu-item danger" onClick={() => { setMenu(null); void edit((x) => { x.items.splice(menuIdx, 1); normaliseGroups(x); }); }}>Remove exercise</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
