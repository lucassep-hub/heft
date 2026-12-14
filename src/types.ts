export type Muscle =
  | 'chest' | 'back' | 'lats' | 'traps' | 'shoulders' | 'rear delts'
  | 'biceps' | 'triceps' | 'forearms' | 'abs' | 'obliques' | 'lower back'
  | 'quads' | 'hamstrings' | 'glutes' | 'adductors' | 'abductors' | 'calves' | 'other';

export type Equipment =
  | 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight'
  | 'kettlebell' | 'ez bar' | 'smith machine' | 'band' | 'other';

export interface Exercise {
  id: string;
  name: string;
  primaryMuscle: Muscle;
  secondaryMuscles: Muscle[];
  equipment: Equipment;
  isCustom: boolean;
  hidden?: boolean;
  /** Per-exercise rest default, seconds. Undefined = use settings default. */
  restSec?: number;
  notes?: string;
}

export type SetType = 'warmup' | 'working' | 'drop' | 'failure';

export interface WorkoutSet {
  id: string;
  type: SetType;
  /** kg, canonical. null = empty */
  weight: number | null;
  reps: number | null;
  rpe: number | null;
  done: boolean;
  completedAt?: number;
  /** What was done last time for the matching set (kg / reps), snapshot when the set was created. */
  prevWeight?: number | null;
  prevReps?: number | null;
}

export interface WorkoutItem {
  id: string;
  exerciseId: string;
  /** Items sharing a non-empty group id form a superset. */
  supersetGroup?: string;
  restSec?: number;
  notes?: string;
  sets: WorkoutSet[];
}

export interface RestTimer {
  startAt: number;
  endAt: number;
  itemId: string;
}

export interface Workout {
  id: string;
  name: string;
  routineId?: string;
  status: 'active' | 'done';
  startedAt: number;
  endedAt?: number;
  notes?: string;
  items: WorkoutItem[];
  /** Denormalised for indexed lookups. */
  exerciseIds: string[];
  rest?: RestTimer | null;
}

export interface RoutineSet {
  type: SetType;
  weight: number | null;
  reps: number | null;
  rpe?: number | null;
}

export interface RoutineItem {
  id: string;
  exerciseId: string;
  supersetGroup?: string;
  restSec?: number;
  notes?: string;
  sets: RoutineSet[];
}

export interface Routine {
  id: string;
  name: string;
  folderId?: string;
  order: number;
  notes?: string;
  items: RoutineItem[];
  updatedAt: number;
}

export interface Folder {
  id: string;
  name: string;
  order: number;
}

export type RecordKind = 'weight' | 'e1rm' | 'volume' | 'reps';

export interface PersonalRecord {
  id: string;
  exerciseId: string;
  kind: RecordKind;
  value: number;
  /** for kind 'reps': the weight (kg) at which reps were achieved */
  weight?: number;
  reps?: number;
  workoutId: string;
  setId?: string;
  date: number;
  /** The value this record beat; undefined for a first-ever baseline. */
  prev?: number;
}

export type Unit = 'lb' | 'kg';

export interface Settings {
  id: 'app';
  unit: Unit;
  /** stored in kg */
  barWeight: number;
  /** plate sizes in the current unit */
  platesLb: number[];
  platesKg: number[];
  defaultRestSec: number;
  theme: 'dark' | 'light';
  handedness: 'right' | 'left';
}
