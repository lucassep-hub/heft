import Dexie, { type Table } from 'dexie';
import type { Exercise, Folder, PersonalRecord, Routine, Settings, Workout } from './types';
import { SEED_EXERCISES } from './seed/exercises';
import { LB } from './lib/units';

export class HeftDB extends Dexie {
  exercises!: Table<Exercise, string>;
  routines!: Table<Routine, string>;
  folders!: Table<Folder, string>;
  workouts!: Table<Workout, string>;
  records!: Table<PersonalRecord, string>;
  settings!: Table<Settings, string>;

  constructor(name = 'heft') {
    super(name);
    this.version(1).stores({
      exercises: 'id, name, primaryMuscle, equipment, isCustom',
      routines: 'id, folderId, order',
      folders: 'id, order',
      workouts: 'id, status, startedAt, *exerciseIds',
      records: 'id, exerciseId, [exerciseId+kind], workoutId',
      settings: 'id',
    });
    this.on('populate', (tx) => {
      tx.table('exercises').bulkAdd(SEED_EXERCISES);
      tx.table('settings').add(DEFAULT_SETTINGS);
    });
  }
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'app',
  unit: 'lb',
  barWeight: 45 * LB,
  platesLb: [45, 35, 25, 10, 5, 2.5],
  platesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
  defaultRestSec: 120,
  theme: 'dark',
  handedness: 'right',
};

export const db = new HeftDB();

export const uid = (): string =>
  (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
