import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { Equipment, Exercise, Muscle } from '../types';
import { EQUIPMENT, MUSCLES } from '../seed/exercises';
import { createCustomExercise } from '../data/ops';
import { Sheet } from './Sheet';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function useExerciseSearch() {
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<Muscle | ''>('');
  const [equip, setEquip] = useState<Equipment | ''>('');
  const all = useLiveQuery(() => db.exercises.toArray(), []) ?? [];
  // recency: last time each exercise was done
  const recent = useLiveQuery(async () => {
    const ws = await db.workouts.orderBy('startedAt').reverse().limit(30).toArray();
    const m = new Map<string, number>();
    for (const w of ws) for (const id of w.exerciseIds) if (!m.has(id)) m.set(id, w.startedAt);
    return m;
  }, []);
  const list = useMemo(() => {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return all
      .filter((e) => !e.hidden)
      .filter((e) => !muscle || e.primaryMuscle === muscle || e.secondaryMuscles.includes(muscle))
      .filter((e) => !equip || e.equipment === equip)
      .filter((e) => {
        const hay = `${e.name} ${e.primaryMuscle} ${e.equipment}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      })
      .sort((a, b) => {
        const ra = recent?.get(a.id) ?? 0;
        const rb = recent?.get(b.id) ?? 0;
        if (!q && ra !== rb) return rb - ra;
        return a.name.localeCompare(b.name);
      });
  }, [all, q, muscle, equip, recent]);
  return { q, setQ, muscle, setMuscle, equip, setEquip, list, recent };
}

export function ExerciseFilters({ s }: { s: ReturnType<typeof useExerciseSearch> }) {
  return (
    <div className="picker-filters">
      <input
        className="search"
        type="search"
        placeholder="Search exercises"
        value={s.q}
        onChange={(e) => s.setQ(e.target.value)}
        autoComplete="off"
        enterKeyHint="search"
      />
      <div className="chips scroll-x">
        <button className={`chip ${!s.muscle ? 'on' : ''}`} onClick={() => s.setMuscle('')}>All</button>
        {MUSCLES.map((m) => (
          <button key={m} className={`chip ${s.muscle === m ? 'on' : ''}`} onClick={() => s.setMuscle(s.muscle === m ? '' : m)}>{cap(m)}</button>
        ))}
      </div>
      <div className="chips scroll-x">
        <button className={`chip small ${!s.equip ? 'on' : ''}`} onClick={() => s.setEquip('')}>Any equipment</button>
        {EQUIPMENT.map((m) => (
          <button key={m} className={`chip small ${s.equip === m ? 'on' : ''}`} onClick={() => s.setEquip(s.equip === m ? '' : m)}>{cap(m)}</button>
        ))}
      </div>
    </div>
  );
}

export function ExercisePicker({
  title = 'Add exercises', single = false, onPick, onClose,
}: {
  title?: string;
  single?: boolean;
  onPick: (ids: string[], asSuperset: boolean) => void;
  onClose: () => void;
}) {
  const s = useExerciseSearch();
  const [sel, setSel] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const toggle = (id: string) => {
    if (single) return onPick([id], false);
    setSel((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  if (creating) {
    return (
      <CustomExerciseForm
        initialName={s.q}
        onCancel={() => setCreating(false)}
        onSave={(id) => {
          setCreating(false);
          if (single) onPick([id], false);
          else setSel((c) => [...c, id]);
          s.setQ('');
        }}
      />
    );
  }

  return (
    <Sheet
      full
      title={title}
      onClose={onClose}
      footer={!single && sel.length > 0 ? (
        <div className="row gap">
          {sel.length > 1 && (
            <button className="btn btn-secondary grow" onClick={() => onPick(sel, true)}>Add as superset</button>
          )}
          <button className="btn btn-primary grow" onClick={() => onPick(sel, false)}>Add {sel.length}</button>
        </div>
      ) : undefined}
    >
      <ExerciseFilters s={s} />
      <ul className="ex-list">
        {s.list.map((e) => (
          <ExerciseRow key={e.id} e={e} selected={sel.indexOf(e.id) + 1} onClick={() => toggle(e.id)} recent={!!s.recent?.get(e.id)} />
        ))}
        <li>
          <button className="ex-row new" onClick={() => setCreating(true)}>
            <span className="ex-name">+ New exercise{s.q ? ` “${s.q}”` : ''}</span>
          </button>
        </li>
      </ul>
    </Sheet>
  );
}

export function ExerciseRow({ e, selected = 0, onClick, recent }: { e: Exercise; selected?: number; onClick: () => void; recent?: boolean }) {
  return (
    <li>
      <button className={`ex-row ${selected ? 'sel' : ''}`} onClick={onClick} aria-pressed={!!selected}>
        <span className="ex-main">
          <span className="ex-name">{e.name}</span>
          <span className="ex-meta">{cap(e.primaryMuscle)} · {cap(e.equipment)}{e.isCustom ? ' · Custom' : ''}{recent ? ' · Recent' : ''}</span>
        </span>
        {selected > 0 && <span className="ex-badge num">{selected}</span>}
      </button>
    </li>
  );
}

export function CustomExerciseForm({
  initialName = '', existing, onSave, onCancel,
}: {
  initialName?: string;
  existing?: Exercise;
  onSave: (id: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(existing?.name ?? initialName);
  const [primary, setPrimary] = useState<Muscle>(existing?.primaryMuscle ?? 'chest');
  const [secondary, setSecondary] = useState<Muscle[]>(existing?.secondaryMuscles ?? []);
  const [equip, setEquip] = useState<Equipment>(existing?.equipment ?? 'barbell');
  const save = async () => {
    const n = name.trim();
    if (!n) return;
    if (existing) {
      await db.exercises.update(existing.id, { name: n, primaryMuscle: primary, secondaryMuscles: secondary.filter((m) => m !== primary), equipment: equip });
      onSave(existing.id);
    } else {
      const id = await createCustomExercise({ name: n, primaryMuscle: primary, secondaryMuscles: secondary.filter((m) => m !== primary), equipment: equip });
      onSave(id);
    }
  };
  return (
    <Sheet
      full
      title={existing ? 'Edit exercise' : 'New exercise'}
      onClose={onCancel}
      footer={<button className="btn btn-primary grow" disabled={!name.trim()} onClick={save}>Save</button>}
    >
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Landmine Press" autoFocus />
      </label>
      <div className="field">
        <span>Main muscle</span>
        <div className="chips wrap">
          {MUSCLES.map((m) => (
            <button key={m} className={`chip ${primary === m ? 'on' : ''}`} onClick={() => setPrimary(m)}>{cap(m)}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Also works (counts as half a set)</span>
        <div className="chips wrap">
          {MUSCLES.filter((m) => m !== primary).map((m) => (
            <button
              key={m}
              className={`chip small ${secondary.includes(m) ? 'on' : ''}`}
              onClick={() => setSecondary((c) => (c.includes(m) ? c.filter((x) => x !== m) : [...c, m]))}
            >{cap(m)}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Equipment</span>
        <div className="chips wrap">
          {EQUIPMENT.map((m) => (
            <button key={m} className={`chip ${equip === m ? 'on' : ''}`} onClick={() => setEquip(m)}>{cap(m)}</button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
