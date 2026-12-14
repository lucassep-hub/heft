import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { ExerciseDetail } from './ExerciseDetail';
import { useSettings } from '../hooks';
import { CustomExerciseForm, ExerciseFilters, ExerciseRow, useExerciseSearch } from '../components/ExercisePicker';

export function Library() {
  const s = useExerciseSearch();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const settings = useSettings();
  const existing = useLiveQuery(() => (editing && editing !== 'new' ? db.exercises.get(editing) : undefined), [editing]);
  if (viewing && !editing) {
    return (
      <ExerciseDetail
        exerciseId={viewing}
        settings={settings}
        onClose={() => setViewing(null)}
        onEdit={s.list.find((e) => e.id === viewing)?.isCustom ? () => setEditing(viewing) : undefined}
      />
    );
  }
  return (
    <div className="page">
      <header className="page-head row between">
        <h1>Exercises</h1>
        <button className="btn btn-secondary btn-sm" onClick={() => setEditing('new')}>+ New</button>
      </header>
      <ExerciseFilters s={s} />
      <p className="muted small">{s.list.length} exercises. Tap one for charts and records.</p>
      <ul className="ex-list">
        {s.list.map((e) => (
          <ExerciseRow key={e.id} e={e} onClick={() => setViewing(e.id)} />
        ))}
      </ul>
      {editing === 'new' && <CustomExerciseForm initialName={s.q} onCancel={() => setEditing(null)} onSave={() => setEditing(null)} />}
      {editing && editing !== 'new' && existing && (
        <CustomExerciseForm existing={existing} onCancel={() => setEditing(null)} onSave={() => setEditing(null)} />
      )}
    </div>
  );
}
