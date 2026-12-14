import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, DEFAULT_SETTINGS } from './db';
import type { Exercise, Settings } from './types';

export const useSettings = (): Settings => useLiveQuery(() => db.settings.get('app'), []) ?? DEFAULT_SETTINGS;

export const useExerciseMap = (): Map<string, Exercise> => {
  const list = useLiveQuery(() => db.exercises.toArray(), []);
  return useMemo(() => new Map((list ?? []).map((e) => [e.id, e])), [list]);
};

/** Re-renders every `ms` while enabled; also on returning to the app. */
export const useNow = (ms = 1000, enabled = true): number => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(Date.now());
    const t = setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [ms, enabled]);
  return now;
};
