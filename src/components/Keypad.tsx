export type Field = 'weight' | 'reps' | 'rpe';

export type Key = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'back' | 'minus' | 'plus';

export function Keypad({
  field, values, unit, step, onKey, onField, onNext, onLog, onClose, canLog, logLabel,
}: {
  field: Field;
  values: Record<Field, string>;
  unit: string;
  step: number;
  onKey: (k: Key) => void;
  onField: (f: Field) => void;
  onNext: () => void;
  onLog: () => void;
  onClose: () => void;
  canLog: boolean;
  logLabel: string;
}) {
  const press = (k: Key) => (e: React.PointerEvent) => {
    e.preventDefault();
    onKey(k);
  };
  const tab = (f: Field, label: string) => (
    <button
      className={`kp-field ${field === f ? 'on' : ''}`}
      onPointerDown={(e) => {
        e.preventDefault();
        onField(f);
      }}
      aria-pressed={field === f}
    >
      <span className="kp-field-label">{label}</span>
      <span className="kp-field-val num">{values[f] || '–'}</span>
    </button>
  );
  const stepLabel = field === 'weight' ? String(step) : field === 'rpe' ? '0.5' : '1';
  const digit = (d: Key) => (
    <button key={d} className="kp-key num" onPointerDown={press(d)}>{d}</button>
  );
  return (
    <div className="keypad" role="group" aria-label="Number pad" data-testid="keypad">
      <div className="kp-fields">
        {tab('weight', unit)}
        {tab('reps', 'reps')}
        {tab('rpe', 'RPE')}
        <button className="kp-close" onPointerDown={(e) => { e.preventDefault(); onClose(); }} aria-label="Hide keypad">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>
      <div className="kp-grid">
        {digit('1')}{digit('2')}{digit('3')}
        <button className="kp-key kp-op" onPointerDown={press('minus')} aria-label={`minus ${stepLabel}`}>&minus;{stepLabel}</button>
        {digit('4')}{digit('5')}{digit('6')}
        <button className="kp-key kp-op" onPointerDown={press('plus')} aria-label={`plus ${stepLabel}`}>+{stepLabel}</button>
        {digit('7')}{digit('8')}{digit('9')}
        <button className="kp-key kp-op" onPointerDown={press('back')} aria-label="Delete">
          <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h11v14H9l-6-7 6-7z M12.5 9.5l5 5 M17.5 9.5l-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /></svg>
        </button>
        <button className="kp-key num" onPointerDown={press('.')} disabled={field === 'reps'}>.</button>
        {digit('0')}
        <button className="kp-key kp-next" onPointerDown={(e) => { e.preventDefault(); onNext(); }}>Next</button>
        <button className="kp-key kp-log" onPointerDown={(e) => { e.preventDefault(); onLog(); }} disabled={!canLog}>
          {logLabel}
        </button>
      </div>
    </div>
  );
}

/** Apply a key press to a text buffer. `fresh` means the next digit replaces the value. */
export const applyKey = (
  buf: string, fresh: boolean, k: Key, field: Field, step: number,
): { buf: string; fresh: boolean } => {
  const num = parseFloat(buf);
  if (k === 'plus' || k === 'minus') {
    const d = field === 'weight' ? step : field === 'rpe' ? 0.5 : 1;
    let v = (Number.isFinite(num) ? num : field === 'rpe' ? 7.5 : 0) + (k === 'plus' ? d : -d);
    if (field === 'rpe') v = Math.min(10, Math.max(1, v));
    v = Math.max(0, Math.round(v * 100) / 100);
    return { buf: String(v), fresh: true };
  }
  if (k === 'back') return { buf: fresh ? '' : buf.slice(0, -1), fresh: false };
  const base = fresh ? '' : buf;
  if (k === '.') {
    if (field === 'reps' || base.includes('.')) return { buf: base || buf, fresh: false };
    return { buf: (base || '0') + '.', fresh: false };
  }
  let next = base === '0' ? k : base + k;
  const [int, dec] = next.split('.');
  if (dec && dec.length > 2) return { buf: base, fresh: false };
  if (int.length > (field === 'reps' ? 3 : 4)) return { buf: base, fresh: false };
  if (field === 'rpe' && parseFloat(next) > 10) next = k;
  return { buf: next, fresh: false };
};
