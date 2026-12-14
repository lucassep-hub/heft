import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { Routine, RoutineItem, Settings } from '../types';
import { mutateRoutine, routineItem } from '../data/routines';
import { normaliseGroups } from '../data/ops';
import { blocks, cycleType, fmtClock, newId } from '../lib/workout';
import { fmtWeight, fromDisplay } from '../lib/units';
import { useExerciseMap } from '../hooks';
import { ExercisePicker } from '../components/ExercisePicker';
import { Sheet } from '../components/Sheet';

const labelsFor = (sets: { type: string }[]) => {
  let n = 0;
  return sets.map((s) => (s.type === 'warmup' ? 'W' : s.type === 'drop' ? 'D' : s.type === 'failure' ? 'F' : String(++n)));
};

export function RoutineEditor({ routineId, settings, onClose }: { routineId: string; settings: Settings; onClose: () => void }) {
  const r = useLiveQuery(() => db.routines.get(routineId), [routineId]);
  const folders = useLiveQuery(() => db.folders.orderBy('order').toArray(), []) ?? [];
  const exMap = useExerciseMap();
  const [picking, setPicking] = useState<false | 'add' | { replace: string }>(false);
  const [menu, setMenu] = useState<string | null>(null);
  const unit = settings.unit;
  if (!r) return null;

  const edit = (fn: (x: Routine) => void) => mutateRoutine(routineId, fn);
  const editItem = (itemId: string, fn: (it: RoutineItem) => void) =>
    edit((x) => {
      const it = x.items.find((i) => i.id === itemId);
      if (it) fn(it);
    });
  const menuItem = r.items.find((i) => i.id === menu);
  const menuIdx = r.items.findIndex((i) => i.id === menu);

  return (
    <div className="fullscreen">
      <header className="wk-head">
        <button className="btn-ghost" onClick={onClose} aria-label="Back">‹ Back</button>
        <input
          className="title-input"
          defaultValue={r.name}
          aria-label="Routine name"
          onBlur={(e) => edit((x) => { x.name = e.target.value.trim() || x.name; })}
        />
        <button className="btn btn-primary btn-sm" onClick={onClose}>Done</button>
      </header>
      <div className="wk-body">
        <div className="row gap">
          <label className="field grow">
            <span>Folder</span>
            <select value={r.folderId ?? ''} onChange={(e) => edit((x) => { x.folderId = e.target.value || undefined; })}>
              <option value="">No folder</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Routine notes</span>
          <textarea rows={2} defaultValue={r.notes ?? ''} onBlur={(e) => edit((x) => { x.notes = e.target.value || undefined; })} />
        </label>

        {blocks(r.items).map((blk) => (
          <section key={blk[0].id} className={`block ${blk.length > 1 ? 'superset' : ''}`}>
            {blk.length > 1 && <div className="ss-label">Superset</div>}
            {blk.map((it) => {
              const ex = exMap.get(it.exerciseId);
              const labels = labelsFor(it.sets);
              return (
                <article key={it.id} className="ex-card">
                  <button className="ex-head" onClick={() => setMenu(it.id)}>
                    <span className="ex-title">{ex?.name ?? 'Unknown'}</span>
                    <span className="ex-sub">Rest {fmtClock(it.restSec ?? ex?.restSec ?? settings.defaultRestSec)}{it.notes ? ` · ${it.notes}` : ''}</span>
                    <span className="ex-more" aria-hidden="true">•••</span>
                  </button>
                  <div className="plan-head"><span>Set</span><span>{unit}</span><span>Reps</span><span /></div>
                  {it.sets.map((s, si) => (
                    <div key={si} className={`plan-row t-${s.type}`}>
                      <button className="set-chip" onClick={() => editItem(it.id, (x) => { x.sets[si].type = cycleType(x.sets[si].type); })}>{labels[si]}</button>
                      <input
                        className="plan-input num"
                        inputMode="decimal"
                        placeholder="–"
                        defaultValue={fmtWeight(s.weight, unit)}
                        key={`w${si}-${s.weight}`}
                        aria-label={`Set ${labels[si]} weight`}
                        onBlur={(e) => {
                          const v = parseFloat(e.target.value);
                          editItem(it.id, (x) => {
                            const val = Number.isFinite(v) ? fromDisplay(v, unit) : null;
                            x.sets[si].weight = val;
                            // fill the empty sets below with the same value
                            for (let k = si + 1; k < x.sets.length; k++) if (x.sets[k].weight == null && x.sets[k].type === x.sets[si].type) x.sets[k].weight = val;
                          });
                        }}
                      />
                      <input
                        className="plan-input num"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        placeholder="–"
                        defaultValue={s.reps ?? ''}
                        key={`r${si}-${s.reps}`}
                        aria-label={`Set ${labels[si]} reps`}
                        onBlur={(e) => {
                          const v = parseInt(e.target.value, 10);
                          editItem(it.id, (x) => {
                            const val = Number.isFinite(v) ? v : null;
                            x.sets[si].reps = val;
                            for (let k = si + 1; k < x.sets.length; k++) if (x.sets[k].reps == null && x.sets[k].type === x.sets[si].type) x.sets[k].reps = val;
                          });
                        }}
                      />
                      <button className="icon-btn" aria-label="Remove set" onClick={() => editItem(it.id, (x) => { x.sets.splice(si, 1); })}>✕</button>
                    </div>
                  ))}
                  <button
                    className="add-set"
                    onClick={() => editItem(it.id, (x) => {
                      const last = x.sets[x.sets.length - 1];
                      x.sets.push({ type: last && last.type !== 'warmup' ? last.type : 'working', weight: last?.weight ?? null, reps: last?.reps ?? null });
                    })}
                  >+ Add set</button>
                </article>
              );
            })}
          </section>
        ))}
        <button className="btn btn-secondary wide add-ex" onClick={() => setPicking('add')}>+ Add exercise</button>
        <div style={{ height: 40 }} />
      </div>

      {picking && (
        <ExercisePicker
          single={typeof picking === 'object'}
          title={typeof picking === 'object' ? 'Replace with' : 'Add exercises'}
          onClose={() => setPicking(false)}
          onPick={(ids, ss) => {
            const p = picking;
            setPicking(false);
            if (typeof p === 'object') {
              void editItem(p.replace, (x) => { x.exerciseId = ids[0]; });
            } else {
              const g = ss && ids.length > 1 ? newId() : undefined;
              void edit((x) => { x.items.push(...ids.map((id) => routineItem(id, exMap.get(id), g))); });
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
          <div className="field">
            <span>Rest timer</span>
            <div className="stepper">
              <button className="btn btn-secondary" onClick={() => editItem(menuItem.id, (x) => { x.restSec = Math.max(0, (x.restSec ?? exMap.get(x.exerciseId)?.restSec ?? settings.defaultRestSec) - 15); })}>&minus;15s</button>
              <span className="stepper-val num">{fmtClock(menuItem.restSec ?? exMap.get(menuItem.exerciseId)?.restSec ?? settings.defaultRestSec)}</span>
              <button className="btn btn-secondary" onClick={() => editItem(menuItem.id, (x) => { x.restSec = Math.min(600, (x.restSec ?? exMap.get(x.exerciseId)?.restSec ?? settings.defaultRestSec) + 15); })}>+15s</button>
            </div>
          </div>
          <div className="menu-list">
            <button className="menu-item" onClick={() => { setMenu(null); setPicking({ replace: menuItem.id }); }}>Replace exercise</button>
            {menuIdx + 1 < r.items.length && (
              <button
                className="menu-item"
                onClick={() => edit((x) => {
                  const a = x.items[menuIdx];
                  const b = x.items[menuIdx + 1];
                  if (a.supersetGroup && a.supersetGroup === b.supersetGroup) {
                    const g = newId();
                    for (let k = menuIdx + 1; k < x.items.length && x.items[k].supersetGroup === a.supersetGroup; k++) x.items[k].supersetGroup = g;
                  } else {
                    const g = a.supersetGroup ?? b.supersetGroup ?? newId();
                    const old = b.supersetGroup;
                    a.supersetGroup = g;
                    for (let k = menuIdx + 1; k < x.items.length && (x.items[k] === b || (old && x.items[k].supersetGroup === old)); k++) x.items[k].supersetGroup = g;
                  }
                  normaliseGroups(x);
                })}
              >
                {menuItem.supersetGroup && r.items[menuIdx + 1]?.supersetGroup === menuItem.supersetGroup ? 'Unlink from superset below' : 'Superset with next exercise'}
              </button>
            )}
            <button className="menu-item" disabled={menuIdx === 0} onClick={() => edit((x) => { [x.items[menuIdx - 1], x.items[menuIdx]] = [x.items[menuIdx], x.items[menuIdx - 1]]; normaliseGroups(x); })}>Move up</button>
            <button className="menu-item" disabled={menuIdx === r.items.length - 1} onClick={() => edit((x) => { [x.items[menuIdx + 1], x.items[menuIdx]] = [x.items[menuIdx], x.items[menuIdx + 1]]; normaliseGroups(x); })}>Move down</button>
            <button className="menu-item danger" onClick={() => { setMenu(null); void edit((x) => { x.items.splice(menuIdx, 1); normaliseGroups(x); }); }}>Remove exercise</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
