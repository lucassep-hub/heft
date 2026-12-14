import { useState } from 'react';
import type { Settings } from '../types';
import { platesPerSide, plateSize } from '../lib/plates';
import { fmtWeight, weightStep } from '../lib/units';
import { Sheet } from './Sheet';

export function PlateCalc({ settings, initial, onClose }: { settings: Settings; initial?: number; onClose: () => void }) {
  const unit = settings.unit;
  const bar = Number(fmtWeight(settings.barWeight, unit));
  const plates = unit === 'lb' ? settings.platesLb : settings.platesKg;
  const [target, setTarget] = useState<string>(initial != null ? String(initial) : String(unit === 'lb' ? 135 : 60));
  const t = parseFloat(target);
  const r = Number.isFinite(t) ? platesPerSide(t, bar, plates) : null;
  const step = weightStep(unit);
  return (
    <Sheet title="Plate calculator" onClose={onClose}>
      <div className="stepper">
        <button className="btn btn-secondary" onClick={() => setTarget(String(Math.max(bar, (Number.isFinite(t) ? t : bar) - step)))}>&minus;{step}</button>
        <input
          className="plan-input num plate-target"
          inputMode="decimal"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          aria-label={`Target weight in ${unit}`}
        />
        <button className="btn btn-secondary" onClick={() => setTarget(String((Number.isFinite(t) ? t : bar) + step))}>+{step}</button>
      </div>
      <p className="muted small center">Bar {bar} {unit} · each side:</p>
      {r && (
        <>
          <div className="plate-viz" aria-hidden="true">
            <span className="bar-sleeve" />
            {r.plates.map((p, i) => (
              <span key={i} className="plate" style={{ height: `${plateSize(p, unit) * 100}%` }}>{p}</span>
            ))}
          </div>
          <p className="plate-list num" data-testid="plate-list">
            {r.plates.length ? r.plates.join(' + ') : 'Empty bar'}
          </p>
          {r.remainder > 0 && (
            <p className="hint center">Closest you can load: {r.achieved} {unit} ({r.remainder} {unit} short).</p>
          )}
        </>
      )}
    </Sheet>
  );
}
