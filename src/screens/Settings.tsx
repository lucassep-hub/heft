import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { Settings } from '../types';
import { saveSettings } from '../data/ops';
import { eraseAll, exportCsv, exportJson, importCsv, importJson, saveFile } from '../data/io';
import { fmtClock } from '../lib/workout';
import { fmtWeight, fromDisplay } from '../lib/units';
import { COMMON_PLATES } from '../lib/plates';
import { PlateCalc } from '../components/PlateCalc';

const stamp = () => new Date().toISOString().slice(0, 10);

export function SettingsScreen({ settings }: { settings: Settings }) {
  const unit = settings.unit;
  const [calc, setCalc] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [erase, setErase] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  const counts = useLiveQuery(async () => ({ w: await db.workouts.where('status').equals('done').count(), r: await db.routines.count() }), []);
  const persisted = useLiveQuery(async () => (await navigator.storage?.persisted?.()) ?? false, []);
  const plates = unit === 'lb' ? settings.platesLb : settings.platesKg;

  const togglePlate = (p: number) => {
    const next = plates.includes(p) ? plates.filter((x) => x !== p) : [...plates, p].sort((a, b) => b - a);
    void saveSettings(unit === 'lb' ? { platesLb: next } : { platesKg: next });
  };

  const onImport = async (f: File) => {
    setMsg(null);
    try {
      const text = await f.text();
      if (f.name.toLowerCase().endsWith('.csv') || f.type.includes('csv')) {
        const r = await importCsv(text);
        setMsg({ text: `Imported ${r.workouts} workouts (${r.sets} sets).${r.newExercises.length ? ` New exercises: ${r.newExercises.join(', ')}. Tag their muscles in Exercises.` : ''}` });
      } else {
        const r = await importJson(JSON.parse(text));
        setMsg({ text: `Restored ${r.workouts} workouts, ${r.routines} routines and ${r.exercises} custom exercises.` });
      }
    } catch (e) {
      setMsg({ text: `Couldn't import that file: ${(e as Error).message}`, bad: true });
    }
  };

  return (
    <div className="page">
      <header className="page-head"><h1>Settings</h1></header>

      <h3 className="section-title">Units and equipment</h3>
      <div className="field">
        <span>Units</span>
        <div className="seg">
          {(['lb', 'kg'] as const).map((u) => (
            <button key={u} className={unit === u ? 'on' : ''} onClick={() => saveSettings({ unit: u })}>{u}</button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Bar weight ({unit})</span>
        <input
          inputMode="decimal"
          defaultValue={fmtWeight(settings.barWeight, unit)}
          key={`${unit}-${settings.barWeight}`}
          onBlur={(e) => {
            const v = parseFloat(e.target.value);
            if (Number.isFinite(v) && v >= 0) void saveSettings({ barWeight: fromDisplay(v, unit) });
          }}
        />
      </label>
      <div className="field">
        <span>Plates you have ({unit})</span>
        <div className="chips wrap">
          {COMMON_PLATES[unit].map((p) => (
            <button key={p} className={`chip ${plates.includes(p) ? 'on' : ''}`} onClick={() => togglePlate(p)} aria-pressed={plates.includes(p)}>{p}</button>
          ))}
        </div>
      </div>
      <button className="btn btn-secondary wide" onClick={() => setCalc(true)}>Open plate calculator</button>
      <p className="muted small">Tip: press and hold any weight during a workout to see its plates.</p>

      <h3 className="section-title" style={{ marginTop: 28 }}>Workout</h3>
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
      <div className="field">
        <span>Theme</span>
        <div className="seg">
          <button className={settings.theme === 'dark' ? 'on' : ''} onClick={() => saveSettings({ theme: 'dark' })}>Dark</button>
          <button className={settings.theme === 'light' ? 'on' : ''} onClick={() => saveSettings({ theme: 'light' })}>Light</button>
        </div>
      </div>

      <h3 className="section-title" style={{ marginTop: 28 }}>Your data</h3>
      <p className="muted small">
        {counts ? `${counts.w} ${counts.w === 1 ? 'workout' : 'workouts'} and ${counts.r} ${counts.r === 1 ? 'routine' : 'routines'}, stored only on this phone.` : ''}
        {persisted === false ? ' Add Heft to your home screen so the browser never clears it.' : ''}
      </p>
      <div className="menu-list">
        <button className="menu-item" onClick={async () => saveFile(`heft-backup-${stamp()}.json`, 'application/json', JSON.stringify(await exportJson()))}>
          Export everything (JSON backup)
        </button>
        <button className="menu-item" onClick={async () => saveFile(`heft-sets-${stamp()}.csv`, 'text/csv', await exportCsv(unit))}>
          Export sets for spreadsheets (CSV)
        </button>
        <button className="menu-item" onClick={() => file.current?.click()}>Import JSON backup or CSV</button>
        <input
          ref={file}
          type="file"
          accept=".json,.csv,application/json,text/csv"
          hidden
          data-testid="import-file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImport(f); e.target.value = ''; }}
        />
      </div>
      {msg && <p className={`hint ${msg.bad ? 'bad' : 'good'}`} role="status">{msg.text}</p>}
      <p className="muted small">Importing adds to what's here. Workouts with the same ID are replaced, so restoring a backup twice is safe.</p>

      <div className="menu-list" style={{ marginTop: 20 }}>
        {erase === 0 && <button className="menu-item danger" onClick={() => setErase(1)}>Erase all data…</button>}
        {erase === 1 && <button className="menu-item danger" onClick={() => setErase(2)}>This deletes every workout and routine. Continue?</button>}
        {erase === 2 && <button className="menu-item danger strong" onClick={eraseAll}>Erase everything now</button>}
      </div>
      <p className="muted small center" style={{ marginTop: 24 }}>Heft · works offline · no account, no server</p>

      {calc && <PlateCalc settings={settings} onClose={() => setCalc(false)} />}
    </div>
  );
}
