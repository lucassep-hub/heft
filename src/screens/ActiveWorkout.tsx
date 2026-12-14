import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Exercise, Settings, Workout, WorkoutItem } from '../types';
import { db } from '../db';
import {
  addExercises, addSet, adjustRest, clearRest, discardWorkout, finishWorkout, moveItem, mutate,
  removeItem, removeSet, replaceExercise, restFor, setSetType, toggleSetDone, toggleSupersetWithNext, updateSet,
} from '../data/ops';
import { blocks, cycleType, fmtClock, fmtDuration, setLabels, workoutVolume } from '../lib/workout';
import { fmtVolume, fmtWeight, fromDisplay, weightStep } from '../lib/units';
import { restDoneAlert, setLoggedTick, unlockAudio } from '../lib/feedback';
import { useExerciseMap, useNow } from '../hooks';
import { applyKey, Keypad, type Field, type Key } from '../components/Keypad';
import { SetRow } from '../components/SetRow';
import { ExercisePicker } from '../components/ExercisePicker';
import { Sheet } from '../components/Sheet';
import { ExerciseDetail } from './ExerciseDetail';
import { PlateCalc } from '../components/PlateCalc';

interface Edit {
  itemId: string;
  setId: string;
  field: Field;
  buf: string;
  fresh: boolean;
}

type Modal =
  | { kind: 'add' }
  | { kind: 'replace'; itemId: string }
  | { kind: 'menu'; itemId: string }
  | { kind: 'reorder' }
  | { kind: 'finish' }
  | { kind: 'workoutMenu' }
  | { kind: 'detail'; exerciseId: string }
  | { kind: 'plates'; weight?: number }
  | null;

export function ActiveWorkout({ workout, settings, onFinished }: { workout: Workout; settings: Settings; onFinished: (id: string) => void }) {
  const exMap = useExerciseMap();
  const unit = settings.unit;
  const [edit, setEditState] = useState<Edit | null>(null);
  // A ref mirrors the keypad state so fast taps never read a stale value.
  const editRef = useRef<Edit | null>(null);
  const setEdit = (e: Edit | null) => {
    editRef.current = e;
    setEditState(e);
  };
  const [focus, setFocus] = useState<{ itemId: string; setId: string } | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const now = useNow(250);
  const wid = workout.id;

  // ----- default focus: first open set
  const activeSetId = useMemo(() => {
    if (focus) {
      const s = workout.items.find((i) => i.id === focus.itemId)?.sets.find((x) => x.id === focus.setId);
      if (s && !s.done) return s.id;
    }
    for (const it of workout.items) for (const s of it.sets) if (!s.done) return s.id;
    return null;
  }, [workout, focus]);

  // ----- keypad open: hide tab bar, keep row visible
  useEffect(() => {
    document.body.classList.toggle('kp-open', !!edit);
    return () => document.body.classList.remove('kp-open');
  }, [edit]);
  useEffect(() => {
    if (!edit) return;
    const el = document.querySelector(`[data-set-id="${edit.setId}"]`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [edit?.setId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ----- rest timer alert (only while the app is on screen)
  const alerted = useRef<number | null>(null);
  const rest = workout.rest;
  const remaining = rest ? (rest.endAt - now) / 1000 : 0;
  useEffect(() => {
    if (!rest) return;
    if (remaining <= 0 && alerted.current !== rest.endAt) {
      alerted.current = rest.endAt;
      if (remaining > -3 && document.visibilityState === 'visible') restDoneAlert();
    }
  }, [rest, remaining]);

  const findSet = (itemId: string, setId: string) =>
    workout.items.find((i) => i.id === itemId)?.sets.find((s) => s.id === setId);

  const valueStr = (itemId: string, setId: string, f: Field): string => {
    const s = findSet(itemId, setId);
    if (!s) return '';
    if (f === 'weight') return fmtWeight(s.weight ?? s.prevWeight, unit);
    if (f === 'reps') return s.reps != null ? String(s.reps) : s.prevReps != null ? String(s.prevReps) : '';
    return s.rpe != null ? String(s.rpe) : '';
  };

  const pending = useRef(new Map<string, string>());
  const openField = (itemId: string, setId: string, field: Field) => {
    unlockAudio();
    pending.current.clear();
    setEdit({ itemId, setId, field, buf: valueStr(itemId, setId, field), fresh: true });
  };

  const write = useCallback((e: Edit) => {
    const raw = e.buf.trim();
    const n = raw === '' || raw === '.' ? null : Number(raw);
    const v = n != null && Number.isFinite(n) ? n : null;
    const patch =
      e.field === 'weight' ? { weight: v == null ? null : fromDisplay(v, unit) }
        : e.field === 'reps' ? { reps: v == null ? null : Math.round(v) }
          : { rpe: v };
    return updateSet(wid, e.itemId, e.setId, patch);
  }, [wid, unit]);

  const onKey = (k: Key) => {
    const edit = editRef.current;
    if (!edit) return;
    const r = applyKey(edit.buf, edit.fresh, k, edit.field, weightStep(unit));
    const next = { ...edit, ...r };
    setEdit(next);
    void write(next);
  };

  const switchField = (f: Field) => {
    const edit = editRef.current;
    if (!edit) return;
    // values still being typed live in the ref; others come from the saved set
    const cur = edit.field === f ? edit.buf : (pending.current.get(`${edit.setId}:${f}`) ?? valueStr(edit.itemId, edit.setId, f));
    pending.current.set(`${edit.setId}:${edit.field}`, edit.buf);
    setEdit({ ...edit, field: f, buf: cur, fresh: true });
  };

  const onNext = () => {
    const edit = editRef.current;
    if (!edit) return;
    switchField(edit.field === 'weight' ? 'reps' : edit.field === 'reps' ? 'rpe' : 'weight');
  };

  const logSet = async (itemId: string, setId: string) => {
    unlockAudio();
    const r = await toggleSetDone(wid, itemId, setId);
    if (!r.completed) {
      // nothing to confirm yet: ask for numbers
      const fresh = (await db.workouts.get(wid))?.items.find((i) => i.id === itemId)?.sets.find((x) => x.id === setId);
      if (fresh && !fresh.done) openField(itemId, setId, fresh.weight == null && fresh.prevWeight == null ? 'weight' : 'reps');
      return;
    }
    {
      setLoggedTick();
      if (r.next) {
        setFocus(r.next);
        requestAnimationFrame(() => {
          document.querySelector(`[data-set-id="${r.next!.setId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
      }
    }
  };

  const onLog = async () => {
    const edit = editRef.current;
    if (!edit) return;
    setEdit(null);
    pending.current.clear();
    await write(edit);
    const s = (await db.workouts.get(wid))?.items.find((i) => i.id === edit.itemId)?.sets.find((x) => x.id === edit.setId);
    if (s && !s.done) await logSet(edit.itemId, edit.setId);
  };

  const editingSet = edit ? findSet(edit.itemId, edit.setId) : undefined;
  const kpValues = edit
    ? {
      weight: edit.field === 'weight' ? edit.buf : (pending.current.get(`${edit.setId}:weight`) ?? valueStr(edit.itemId, edit.setId, 'weight')),
      reps: edit.field === 'reps' ? edit.buf : (pending.current.get(`${edit.setId}:reps`) ?? valueStr(edit.itemId, edit.setId, 'reps')),
      rpe: edit.field === 'rpe' ? edit.buf : (pending.current.get(`${edit.setId}:rpe`) ?? valueStr(edit.itemId, edit.setId, 'rpe')),
    }
    : { weight: '', reps: '', rpe: '' };

  const elapsed = fmtDuration(now - workout.startedAt);
  const doneSets = workout.items.reduce((a, it) => a + it.sets.filter((s) => s.done).length, 0);

  return (
    <div className={`workout ${settings.handedness === 'left' ? 'lefty' : ''}`}>
      <header className="wk-head">
        <button className="wk-title" onClick={() => setModal({ kind: 'workoutMenu' })}>
          <span className="wk-name">{workout.name}</span>
          <span className="wk-sub num">{elapsed} · {doneSets} {doneSets === 1 ? "set" : "sets"}</span>
        </button>
        <button className="btn btn-primary btn-sm" onClick={() => setModal({ kind: 'finish' })}>Finish</button>
      </header>

      <div className="wk-body">
        {workout.items.length === 0 && (
          <div className="empty-state">
            <p>No exercises yet.</p>
          </div>
        )}
        {blocks(workout.items).map((blk) => (
          <section key={blk[0].id} className={`block ${blk.length > 1 ? 'superset' : ''}`}>
            {blk.length > 1 && <div className="ss-label">Superset</div>}
            {blk.map((it) => (
              <ExerciseCard
                key={it.id}
                item={it}
                ex={exMap.get(it.exerciseId)}
                settings={settings}
                edit={edit}
                activeSetId={activeSetId}
                onMenu={() => setModal({ kind: 'menu', itemId: it.id })}
                onField={(setId, f) => openField(it.id, setId, f)}
                onCheck={(setId) => { setEdit(null); void logSet(it.id, setId); }}
                onCycle={(setId, t) => setSetType(wid, it.id, setId, t)}
                onDelete={(setId) => { if (edit?.setId === setId) setEdit(null); void removeSet(wid, it.id, setId); }}
                onAddSet={() => addSet(wid, it.id)}
                onPlates={(kg) => { setEdit(null); setModal({ kind: 'plates', weight: kg == null ? undefined : Number(fmtWeight(kg, unit)) }); }}
              />
            ))}
          </section>
        ))}

        <button className="btn btn-secondary wide add-ex" onClick={() => setModal({ kind: 'add' })}>+ Add exercise</button>
        {workout.items.length > 1 && (
          <button className="btn btn-ghost wide" onClick={() => setModal({ kind: 'reorder' })}>Reorder and supersets</button>
        )}
        <label className="field notes">
          <span>Workout notes</span>
          <textarea
            defaultValue={workout.notes ?? ''}
            placeholder="How did it feel?"
            rows={2}
            onBlur={(e) => mutate(wid, (w) => { w.notes = e.target.value || undefined; })}
          />
        </label>
        <div className="dock-spacer" />
      </div>

      <div className="dock">
        {rest && (
          <RestBar
            remaining={remaining}
            total={(rest.endAt - rest.startAt) / 1000}
            onAdjust={(d) => adjustRest(wid, d)}
            onSkip={() => clearRest(wid)}
          />
        )}
        {edit && editingSet && (
          <Keypad
            field={edit.field}
            values={kpValues}
            unit={unit}
            step={weightStep(unit)}
            onKey={onKey}
            onField={switchField}
            onNext={onNext}
            onLog={onLog}
            onClose={() => setEdit(null)}
            canLog={editingSet.done || kpValues.reps !== ''}
            logLabel={editingSet.done ? 'Save' : 'Log'}
          />
        )}
      </div>

      {modal?.kind === 'add' && (
        <ExercisePicker
          onClose={() => setModal(null)}
          onPick={async (ids, ss) => {
            setModal(null);
            await addExercises(wid, ids, ss);
          }}
        />
      )}
      {modal?.kind === 'replace' && (
        <ExercisePicker
          single
          title="Replace with"
          onClose={() => setModal(null)}
          onPick={async ([id]) => {
            const itemId = modal.itemId;
            setModal(null);
            await replaceExercise(wid, itemId, id);
          }}
        />
      )}
      {modal?.kind === 'menu' && (
        <ExerciseMenu
          workout={workout}
          itemId={modal.itemId}
          ex={exMap.get(workout.items.find((i) => i.id === modal.itemId)?.exerciseId ?? '')}
          settings={settings}
          onClose={() => setModal(null)}
          onReplace={() => setModal({ kind: 'replace', itemId: modal.itemId })}
          onDetail={(exerciseId) => setModal({ kind: 'detail', exerciseId })}
        />
      )}
      {modal?.kind === 'reorder' && <ReorderSheet workout={workout} exMap={exMap} onClose={() => setModal(null)} />}
      {modal?.kind === 'finish' && (
        <FinishSheet
          workout={workout}
          settings={settings}
          onClose={() => setModal(null)}
          onFinish={async () => {
            setModal(null);
            await finishWorkout(wid);
            onFinished(wid);
          }}
        />
      )}
      {modal?.kind === 'plates' && <PlateCalc settings={settings} initial={modal.weight} onClose={() => setModal(null)} />}
      {modal?.kind === 'detail' && (
        <div className="overlay-screen">
          <ExerciseDetail exerciseId={modal.exerciseId} settings={settings} onClose={() => setModal(null)} />
        </div>
      )}
      {modal?.kind === 'workoutMenu' && (
        <WorkoutMenu workout={workout} onClose={() => setModal(null)} />
      )}
    </div>
  );
}

function ExerciseCard({
  item, ex, settings, edit, activeSetId, onMenu, onField, onCheck, onCycle, onDelete, onAddSet, onPlates,
}: {
  item: WorkoutItem;
  ex?: Exercise;
  settings: Settings;
  edit: Edit | null;
  activeSetId: string | null;
  onMenu: () => void;
  onField: (setId: string, f: Field) => void;
  onCheck: (setId: string) => void;
  onCycle: (setId: string, t: ReturnType<typeof cycleType>) => void;
  onDelete: (setId: string) => void;
  onAddSet: () => void;
  onPlates: (kg: number | null | undefined) => void;
}) {
  const labels = setLabels(item.sets);
  const rest = restFor(item, ex, settings);
  return (
    <article className="ex-card" data-item-id={item.id}>
      <button className="ex-head" onClick={onMenu} aria-label={`${ex?.name ?? 'Exercise'} options`}>
        <span className="ex-title">{ex?.name ?? 'Unknown exercise'}</span>
        <span className="ex-sub">
          Rest {fmtClock(rest)}{item.notes ? ' · ' : ''}{item.notes && <span className="ex-note-inline">{item.notes}</span>}
        </span>
        <span className="ex-more" aria-hidden="true">•••</span>
      </button>
      <div className="set-head">
        <span>Set</span><span>Last</span><span>{settings.unit}</span><span>Reps</span><span />
      </div>
      {item.sets.map((s, i) => (
        <SetRow
          key={s.id}
          set={s}
          label={labels[i]}
          unit={settings.unit}
          editField={edit?.setId === s.id ? edit.field : null}
          editBuf={edit?.setId === s.id ? edit.buf : ''}
          highlight={activeSetId === s.id}
          onField={(f) => onField(s.id, f)}
          onCheck={() => onCheck(s.id)}
          onCycleType={() => onCycle(s.id, cycleType(s.type))}
          onDelete={() => onDelete(s.id)}
          onPlates={() => onPlates(s.weight ?? s.prevWeight)}
        />
      ))}
      <button className="add-set" onClick={onAddSet}>+ Add set</button>
    </article>
  );
}

function RestBar({ remaining, total, onAdjust, onSkip }: { remaining: number; total: number; onAdjust: (d: number) => void; onSkip: () => void }) {
  const over = remaining <= 0;
  const pct = total > 0 ? Math.max(0, Math.min(1, remaining / total)) : 0;
  return (
    <div className={`rest-bar ${over ? 'over' : ''}`} role="timer" aria-live="off" data-testid="rest-bar">
      <div className="rest-fill" style={{ transform: `scaleX(${pct})` }} />
      <button className="rest-btn" onClick={() => onAdjust(-15)} disabled={over} aria-label="Rest 15 seconds less">&minus;15</button>
      <div className="rest-time num">
        <span className="rest-label">{over ? 'Rest over' : 'Rest'}</span>
        {fmtClock(over ? Math.floor(remaining) : Math.min(total, Math.ceil(remaining)))}
      </div>
      <button className="rest-btn" onClick={() => onAdjust(15)} aria-label="Rest 15 seconds more">+15</button>
      <button className="rest-btn" onClick={onSkip}>{over ? 'Dismiss' : 'Skip'}</button>
    </div>
  );
}

function ExerciseMenu({
  workout, itemId, ex, settings, onClose, onReplace, onDetail,
}: { workout: Workout; itemId: string; ex?: Exercise; settings: Settings; onClose: () => void; onReplace: () => void; onDetail: (id: string) => void }) {
  const idx = workout.items.findIndex((i) => i.id === itemId);
  const it = workout.items[idx];
  if (!it) return null;
  const wid = workout.id;
  const rest = restFor(it, ex, settings);
  const linked = idx + 1 < workout.items.length && !!it.supersetGroup && workout.items[idx + 1].supersetGroup === it.supersetGroup;
  const setRest = async (sec: number) => {
    const v = Math.max(0, Math.min(600, sec));
    await mutate(wid, (w) => {
      const x = w.items.find((i) => i.id === itemId);
      if (x) x.restSec = v;
    });
    if (ex) await db.exercises.update(ex.id, { restSec: v }); // remember for next time
  };
  return (
    <Sheet title={ex?.name ?? 'Exercise'} onClose={onClose}>
      <label className="field">
        <span>Exercise notes</span>
        <textarea
          defaultValue={it.notes ?? ''}
          rows={2}
          placeholder="Seat height, grip, cues…"
          onBlur={(e) => mutate(wid, (w) => {
            const x = w.items.find((i) => i.id === itemId);
            if (x) x.notes = e.target.value || undefined;
          })}
        />
      </label>
      <div className="field">
        <span>Rest timer for this exercise</span>
        <div className="stepper">
          <button className="btn btn-secondary" onClick={() => setRest(rest - 15)}>&minus;15s</button>
          <span className="stepper-val num">{rest === 0 ? 'Off' : fmtClock(rest)}</span>
          <button className="btn btn-secondary" onClick={() => setRest(rest + 15)}>+15s</button>
        </div>
      </div>
      <div className="menu-list">
        <button className="menu-item" onClick={() => onDetail(it.exerciseId)}>History and charts</button>
        <button className="menu-item" onClick={onReplace}>Replace exercise</button>
        {idx + 1 < workout.items.length && (
          <button className="menu-item" onClick={async () => { await toggleSupersetWithNext(wid, itemId); onClose(); }}>
            {linked ? 'Unlink from superset below' : 'Superset with next exercise'}
          </button>
        )}
        <button className="menu-item" disabled={idx === 0} onClick={() => moveItem(wid, itemId, -1)}>Move up</button>
        <button className="menu-item" disabled={idx === workout.items.length - 1} onClick={() => moveItem(wid, itemId, 1)}>Move down</button>
        <button className="menu-item danger" onClick={async () => { onClose(); await removeItem(wid, itemId); }}>Remove exercise</button>
      </div>
    </Sheet>
  );
}

function ReorderSheet({ workout, exMap, onClose }: { workout: Workout; exMap: Map<string, Exercise>; onClose: () => void }) {
  const wid = workout.id;
  return (
    <Sheet title="Reorder" onClose={onClose} full>
      <p className="hint">Use the arrows to move. The link button between two exercises joins them into a superset.</p>
      <ol className="reorder">
        {workout.items.map((it, i) => {
          const next = workout.items[i + 1];
          const linked = !!next && !!it.supersetGroup && it.supersetGroup === next.supersetGroup;
          return (
            <li key={it.id}>
              <div className={`ro-row ${it.supersetGroup ? 'in-ss' : ''}`}>
                <span className="ro-name">{exMap.get(it.exerciseId)?.name}</span>
                <button className="icon-btn" disabled={i === 0} onClick={() => moveItem(wid, it.id, -1)} aria-label="Move up">▲</button>
                <button className="icon-btn" disabled={i === workout.items.length - 1} onClick={() => moveItem(wid, it.id, 1)} aria-label="Move down">▼</button>
              </div>
              {next && (
                <button className={`ro-link ${linked ? 'on' : ''}`} onClick={() => toggleSupersetWithNext(wid, it.id)}>
                  {linked ? 'Superset ✓ (tap to unlink)' : 'Link as superset'}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}

function FinishSheet({ workout, settings, onClose, onFinish }: { workout: Workout; settings: Settings; onClose: () => void; onFinish: () => void }) {
  const open = workout.items.reduce((a, it) => a + it.sets.filter((s) => !s.done).length, 0);
  const done = workout.items.reduce((a, it) => a + it.sets.filter((s) => s.done).length, 0);
  return (
    <Sheet title="Finish workout?" onClose={onClose}>
      <div className="stats">
        <div><b className="num">{fmtDuration(Date.now() - workout.startedAt)}</b><span>Time</span></div>
        <div><b className="num">{done}</b><span>Sets</span></div>
        <div><b className="num">{fmtVolume(workoutVolume(workout), settings.unit)}</b><span>Volume ({settings.unit})</span></div>
      </div>
      {open > 0 && <p className="hint">{open} unlogged {open === 1 ? 'set' : 'sets'} will be left out.</p>}
      {done === 0 && <p className="hint">Nothing is logged yet. Finishing will save an empty workout.</p>}
      <div className="row gap">
        <button className="btn btn-secondary grow" onClick={onClose}>Keep going</button>
        <button className="btn btn-primary grow" onClick={onFinish}>Finish</button>
      </div>
    </Sheet>
  );
}

function WorkoutMenu({ workout, onClose }: { workout: Workout; onClose: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <Sheet title="Workout" onClose={onClose}>
      <label className="field">
        <span>Name</span>
        <input
          defaultValue={workout.name}
          onBlur={(e) => mutate(workout.id, (w) => { w.name = e.target.value.trim() || w.name; })}
        />
      </label>
      <div className="menu-list">
        {!confirm
          ? <button className="menu-item danger" onClick={() => setConfirm(true)}>Discard workout</button>
          : <button className="menu-item danger strong" onClick={async () => { onClose(); await discardWorkout(workout.id); }}>Tap again to delete this workout for good</button>}
      </div>
    </Sheet>
  );
}
