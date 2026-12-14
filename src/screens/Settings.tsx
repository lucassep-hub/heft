import type { Settings } from '../types';
import { saveSettings } from '../data/ops';
import { fmtClock } from '../lib/workout';

export function SettingsScreen({ settings }: { settings: Settings }) {
  return (
    <div className="page">
      <header className="page-head"><h1>Settings</h1></header>
      <div className="field">
        <span>Units</span>
        <div className="seg">
          {(['lb', 'kg'] as const).map((u) => (
            <button key={u} className={settings.unit === u ? 'on' : ''} onClick={() => saveSettings({ unit: u })}>{u}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Default rest timer</span>
        <div className="stepper">
          <button className="btn btn-secondary" onClick={() => saveSettings({ defaultRestSec: Math.max(0, settings.defaultRestSec - 15) })}>&minus;15s</button>
          <span className="stepper-val num">{fmtClock(settings.defaultRestSec)}</span>
          <button className="btn btn-secondary" onClick={() => saveSettings({ defaultRestSec: Math.min(600, settings.defaultRestSec + 15) })}>+15s</button>
        </div>
      </div>
      <div className="field">
        <span>Log button side</span>
        <div className="seg">
          <button className={settings.handedness === 'right' ? 'on' : ''} onClick={() => saveSettings({ handedness: 'right' })}>Right thumb</button>
          <button className={settings.handedness === 'left' ? 'on' : ''} onClick={() => saveSettings({ handedness: 'left' })}>Left thumb</button>
        </div>
      </div>
      <p className="muted small">Bar weight, plates, plate calculator, theme and export arrive in stage 5.</p>
    </div>
  );
}
