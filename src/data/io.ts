import { db, DEFAULT_SETTINGS } from '../db';
import type { Exercise, Folder, Routine, Settings, SetType, Unit, Workout, WorkoutItem } from '../types';
import { fmtWeight, fromDisplay } from '../lib/units';
import { newId } from '../lib/workout';
import { rebuildAllRecords } from './records';
import { slug } from '../seed/exercises';

export interface Backup {
  app: 'heft';
  version: 1;
  exportedAt: string;
  settings: Settings;
  exercises: Exercise[];
  routines: Routine[];
  folders: Folder[];
  workouts: Workout[];
}

export const exportJson = async (): Promise<Backup> => ({
  app: 'heft',
  version: 1,
  exportedAt: new Date().toISOString(),
  settings: (await db.settings.get('app')) ?? DEFAULT_SETTINGS,
  exercises: await db.exercises.toArray(),
  routines: await db.routines.toArray(),
  folders: await db.folders.toArray(),
  workouts: await db.workouts.toArray(),
});

/** Merges a backup: records with the same id are replaced, everything else is kept. */
export const importJson = async (data: unknown): Promise<{ workouts: number; routines: number; exercises: number }> => {
  const b = data as Partial<Backup>;
  if (!b || b.app !== 'heft' || !Array.isArray(b.workouts)) throw new Error('This file is not a Heft backup.');
  await db.transaction('rw', [db.exercises, db.routines, db.folders, db.workouts, db.settings], async () => {
    if (b.exercises?.length) await db.exercises.bulkPut(b.exercises);
    if (b.folders?.length) await db.folders.bulkPut(b.folders);
    if (b.routines?.length) await db.routines.bulkPut(b.routines);
    // never import a second active workout on top of one in progress
    const active = await db.workouts.where('status').equals('active').count();
    const ws = (b.workouts ?? []).filter((w) => !(active && w.status === 'active'));
    await db.workouts.bulkPut(ws.map((w) => ({ ...w, exerciseIds: [...new Set(w.items.map((i) => i.exerciseId))] })));
    if (b.settings) await db.settings.put({ ...DEFAULT_SETTINGS, ...b.settings, id: 'app' });
  });
  await rebuildAllRecords();
  return { workouts: b.workouts.length, routines: b.routines?.length ?? 0, exercises: b.exercises?.filter((e) => e.isCustom).length ?? 0 };
};

// ------------------------------------------------------------------ CSV

export const CSV_COLUMNS = [
  'date', 'workout_id', 'workout_name', 'duration_min', 'exercise', 'set_number', 'set_type',
  'weight', 'unit', 'reps', 'rpe', 'superset', 'exercise_notes', 'workout_notes',
] as const;

const esc = (v: unknown): string => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const localIso = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** One row per logged set; weights in the chosen unit. Opens cleanly in any spreadsheet. */
export const exportCsv = async (unit: Unit): Promise<string> => {
  const ex = new Map((await db.exercises.toArray()).map((e) => [e.id, e.name]));
  const ws = (await db.workouts.where('status').equals('done').toArray()).sort((a, b) => a.startedAt - b.startedAt);
  const rows: string[] = [CSV_COLUMNS.join(',')];
  for (const w of ws) {
    const groups = new Map<string, string>();
    for (const it of w.items) {
      if (it.supersetGroup && !groups.has(it.supersetGroup)) groups.set(it.supersetGroup, String.fromCharCode(65 + groups.size));
      it.sets.forEach((s, i) => {
        rows.push([
          localIso(w.startedAt), w.id, w.name, Math.round(((w.endedAt ?? w.startedAt) - w.startedAt) / 60000),
          ex.get(it.exerciseId) ?? it.exerciseId, i + 1, s.type, fmtWeight(s.weight, unit), unit, s.reps ?? '', s.rpe ?? '',
          it.supersetGroup ? groups.get(it.supersetGroup) : '', it.notes ?? '', w.notes ?? '',
        ].map(esc).join(','));
      });
    }
  }
  return rows.join('\n') + '\n';
};

export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
};

const TYPES: SetType[] = ['warmup', 'working', 'drop', 'failure'];

/**
 * Imports Heft's own CSV (columns above, any order). Workouts are grouped by workout_id, or by
 * date + name when there is no id. Exercise names are matched to the library ignoring case;
 * unknown names become custom exercises you can tag afterwards.
 */
export const importCsv = async (text: string): Promise<{ workouts: number; sets: number; newExercises: string[] }> => {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('The CSV file is empty.');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  for (const need of ['date', 'exercise', 'reps']) if (col(need) < 0) throw new Error(`The CSV needs a "${need}" column.`);
  const get = (r: string[], name: string) => (col(name) >= 0 ? (r[col(name)] ?? '').trim() : '');

  const library = await db.exercises.toArray();
  const byName = new Map(library.map((e) => [e.name.toLowerCase(), e.id]));
  const newExercises: Exercise[] = [];
  const exId = (name: string) => {
    const k = name.toLowerCase();
    let id = byName.get(k);
    if (!id) {
      id = `custom-${slug(name)}-${newId().slice(0, 6)}`;
      newExercises.push({ id, name, primaryMuscle: 'other', secondaryMuscles: [], equipment: 'other', isCustom: true });
      byName.set(k, id);
    }
    return id;
  };

  const workouts = new Map<string, Workout>();
  let sets = 0;
  for (const r of rows.slice(1)) {
    const dateStr = get(r, 'date');
    const t = new Date(dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T')).getTime();
    const exName = get(r, 'exercise');
    const reps = parseInt(get(r, 'reps'), 10);
    if (!Number.isFinite(t) || !exName) continue;
    const key = get(r, 'workout_id') || `${dateStr}|${get(r, 'workout_name')}`;
    let w = workouts.get(key);
    if (!w) {
      const mins = parseFloat(get(r, 'duration_min'));
      w = {
        id: get(r, 'workout_id') || newId(), name: get(r, 'workout_name') || 'Imported workout', status: 'done',
        startedAt: t, endedAt: t + (Number.isFinite(mins) ? mins : 60) * 60000, notes: get(r, 'workout_notes') || undefined,
        items: [], exerciseIds: [],
      };
      workouts.set(key, w);
    }
    const eid = exId(exName);
    const ss = get(r, 'superset');
    let item: WorkoutItem | undefined = w.items[w.items.length - 1];
    if (!item || item.exerciseId !== eid) {
      item = { id: newId(), exerciseId: eid, supersetGroup: ss ? `${w.id}-${ss}` : undefined, notes: get(r, 'exercise_notes') || undefined, sets: [] };
      w.items.push(item);
    }
    const unit = (get(r, 'unit') || 'lb').toLowerCase().startsWith('k') ? 'kg' : 'lb';
    const wv = parseFloat(get(r, 'weight'));
    const rpe = parseFloat(get(r, 'rpe'));
    const type = get(r, 'set_type').toLowerCase() as SetType;
    item.sets.push({
      id: newId(), type: TYPES.includes(type) ? type : 'working',
      weight: Number.isFinite(wv) ? fromDisplay(wv, unit) : null,
      reps: Number.isFinite(reps) ? reps : null,
      rpe: Number.isFinite(rpe) ? rpe : null,
      done: true, completedAt: t,
    });
    sets++;
  }
  await db.transaction('rw', db.exercises, db.workouts, async () => {
    if (newExercises.length) await db.exercises.bulkAdd(newExercises);
    await db.workouts.bulkPut([...workouts.values()].map((w) => ({ ...w, exerciseIds: [...new Set(w.items.map((i) => i.exerciseId))] })));
  });
  await rebuildAllRecords();
  return { workouts: workouts.size, sets, newExercises: newExercises.map((e) => e.name) };
};

export const eraseAll = async () => {
  await db.delete();
  location.reload();
};

/** Share sheet on phones (best for iOS home-screen apps), plain download elsewhere. */
export const saveFile = async (name: string, mime: string, content: string) => {
  const file = new File([content], name, { type: mime });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await nav.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
