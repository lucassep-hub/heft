import { useRef, useState } from 'react';
import type { Unit, WorkoutSet } from '../types';
import { fmtWeight } from '../lib/units';
import type { Field } from './Keypad';

export function SetRow({
  set, label, unit, editField, editBuf, highlight, onField, onCheck, onCycleType, onDelete, onPlates,
}: {
  set: WorkoutSet;
  label: string;
  unit: Unit;
  editField: Field | null;
  editBuf: string;
  highlight: boolean;
  onField: (f: Field) => void;
  onCheck: () => void;
  onCycleType: () => void;
  onDelete: () => void;
  onPlates?: () => void;
}) {
  const [dx, setDx] = useState(0);
  // press and hold the weight to see plates
  const hold = useRef<{ t: ReturnType<typeof setTimeout>; fired: boolean } | null>(null);
  const holdStart = () => {
    if (!onPlates) return;
    const h = { fired: false, t: setTimeout(() => { h.fired = true; onPlates(); }, 450) };
    hold.current = h;
  };
  const holdEnd = () => { if (hold.current) clearTimeout(hold.current.t); };
  const start = useRef<{ x: number; y: number; dx: number; lock?: 'x' | 'y' } | null>(null);

  const prev = set.prevReps != null
    ? `${set.prevWeight != null ? fmtWeight(set.prevWeight, unit) : 'BW'} × ${set.prevReps}`
    : '—';

  const shown = (f: Field): string => {
    if (editField === f) return editBuf;
    if (f === 'weight') return fmtWeight(set.weight, unit);
    if (f === 'reps') return set.reps == null ? '' : String(set.reps);
    return set.rpe == null ? '' : String(set.rpe);
  };
  const ph = (f: Field): string =>
    f === 'weight' ? fmtWeight(set.prevWeight, unit) || unit : f === 'reps' ? (set.prevReps == null ? 'reps' : String(set.prevReps)) : '';

  const cls = [
    'set-row',
    set.done ? 'done' : '',
    highlight ? 'active' : '',
    editField ? 'editing' : '',
    `t-${set.type}`,
  ].join(' ');

  return (
    <div className="set-wrap" data-set-id={set.id}>
      {dx !== 0 && <button className="set-delete" onClick={() => { setDx(0); onDelete(); }}>Delete</button>}
      <div
        className={cls}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          start.current = { x: t.clientX, y: t.clientY, dx };
        }}
        onTouchMove={(e) => {
          const s = start.current;
          if (!s) return;
          const t = e.touches[0];
          const mx = t.clientX - s.x;
          const my = t.clientY - s.y;
          if (!s.lock && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.lock = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
          if (s.lock === 'x') setDx(Math.max(-96, Math.min(0, s.dx + mx)));
        }}
        onTouchEnd={() => {
          if (start.current?.lock === 'x') setDx((d) => (d < -48 ? -96 : 0));
          start.current = null;
        }}
      >
        <button
          className="set-chip"
          onClick={onCycleType}
          aria-label={`Set ${label}, ${set.type}. Tap to change type`}
        >
          {label}
        </button>
        <div className="set-prev num" aria-label="Last time">{prev}</div>
        <button
          className={`set-field w ${editField === 'weight' ? 'focus' : ''} ${shown('weight') ? '' : 'empty'}`}
          onClick={() => { if (hold.current?.fired) { hold.current = null; return; } onField('weight'); }}
          onPointerDown={holdStart}
          onPointerUp={holdEnd}
          onPointerLeave={holdEnd}
          onPointerCancel={holdEnd}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Weight"
        >
          <span className="num">{shown('weight') || ph('weight')}</span>
        </button>
        <button
          className={`set-field r ${editField === 'reps' ? 'focus' : ''} ${shown('reps') ? '' : 'empty'}`}
          onClick={() => onField('reps')}
          aria-label="Reps"
        >
          <span className="num">{shown('reps') || ph('reps')}</span>
          {(set.rpe != null || editField === 'rpe') && <span className="set-rpe num">@{shown('rpe') || '–'}</span>}
        </button>
        <button
          className="set-check"
          onClick={onCheck}
          aria-label={set.done ? 'Undo set' : 'Log set'}
          aria-pressed={set.done}
        >
          <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
