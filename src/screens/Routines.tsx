import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { Folder, Routine, Settings } from '../types';
import {
  deleteFolder, deleteRoutine, duplicateRoutine, moveRoutine, mutateRoutine, newFolder, newRoutine, renameFolder, startFromRoutine,
} from '../data/routines';
import { useExerciseMap } from '../hooks';
import { Sheet } from '../components/Sheet';
import { RoutineEditor } from './RoutineEditor';
import { unlockAudio } from '../lib/feedback';

export function useRoutineGroups() {
  const routines = useLiveQuery(() => db.routines.orderBy('order').toArray(), []) ?? [];
  const folders = useLiveQuery(() => db.folders.orderBy('order').toArray(), []) ?? [];
  const groups: { folder?: Folder; routines: Routine[] }[] = [
    ...folders.map((f) => ({ folder: f, routines: routines.filter((r) => r.folderId === f.id) })),
    { folder: undefined, routines: routines.filter((r) => !r.folderId || !folders.some((f) => f.id === r.folderId)) },
  ];
  return { routines, folders, groups };
}

export function RoutineCard({ r, onStart, onMenu, disabled }: { r: Routine; onStart: () => void; onMenu?: () => void; disabled?: boolean }) {
  const exMap = useExerciseMap();
  const names = r.items.map((i) => exMap.get(i.exerciseId)?.name).filter(Boolean);
  return (
    <div className="routine-card">
      <button className="routine-main" onClick={onMenu ?? onStart}>
        <span className="routine-name">{r.name}</span>
        <span className="routine-sub">{names.length ? names.slice(0, 4).join(', ') + (names.length > 4 ? ` +${names.length - 4}` : '') : 'No exercises yet'}</span>
      </button>
      <button className="btn btn-primary btn-sm" onClick={onStart} disabled={disabled || !r.items.length} aria-label={`Start ${r.name}`}>Start</button>
    </div>
  );
}

export function RoutinesScreen({ settings, hasActive, onStarted }: { settings: Settings; hasActive: boolean; onStarted: () => void }) {
  const { folders, groups } = useRoutineGroups();
  const [editing, setEditing] = useState<string | null>(null);
  const [menu, setMenu] = useState<Routine | null>(null);
  const [folderMenu, setFolderMenu] = useState<Folder | 'new' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (editing) return <RoutineEditor routineId={editing} settings={settings} onClose={() => setEditing(null)} />;

  const start = async (id: string) => {
    unlockAudio();
    await startFromRoutine(id);
    onStarted();
  };

  return (
    <div className="page">
      <header className="page-head row between">
        <h1>Routines</h1>
        <div className="row gap">
          <button className="btn btn-ghost" onClick={() => setFolderMenu('new')}>+ Folder</button>
          <button className="btn btn-secondary btn-sm" onClick={async () => setEditing(await newRoutine())}>+ New</button>
        </div>
      </header>
      {hasActive && <p className="hint">Finish your current workout to start a routine.</p>}
      {groups.map((g) => (g.folder || g.routines.length > 0) && (
        <section key={g.folder?.id ?? 'none'} className="section">
          <div className="row between">
            <h3 className="section-title">{g.folder?.name ?? (folders.length ? 'No folder' : 'My routines')}</h3>
            {g.folder && <button className="btn-ghost" onClick={() => setFolderMenu(g.folder!)} aria-label={`${g.folder.name} folder options`}>•••</button>}
          </div>
          {g.routines.length === 0 && <p className="muted small">Empty folder. Move a routine here from its menu.</p>}
          {g.routines.map((r) => (
            <RoutineCard key={r.id} r={r} disabled={hasActive} onStart={() => start(r.id)} onMenu={() => { setConfirmDelete(false); setMenu(r); }} />
          ))}
        </section>
      ))}
      {groups.every((g) => !g.routines.length) && (
        <div className="empty-state">
          <p>No routines yet. Create one, or finish a workout and save it as a routine.</p>
        </div>
      )}

      {menu && (
        <Sheet title={menu.name} onClose={() => setMenu(null)}>
          <div className="menu-list">
            <button className="menu-item" onClick={() => { setMenu(null); setEditing(menu.id); }}>Edit</button>
            <button className="menu-item" onClick={async () => { setMenu(null); await duplicateRoutine(menu.id); }}>Duplicate</button>
            <label className="field">
              <span>Folder</span>
              <select
                value={menu.folderId ?? ''}
                onChange={async (e) => {
                  const v = e.target.value || undefined;
                  await mutateRoutine(menu.id, (x) => { x.folderId = v; });
                  setMenu(null);
                }}
              >
                <option value="">No folder</option>
                {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </label>
            <div className="row gap">
              <button className="menu-item grow" onClick={() => moveRoutine(menu.id, -1)}>Move up</button>
              <button className="menu-item grow" onClick={() => moveRoutine(menu.id, 1)}>Move down</button>
            </div>
            {!confirmDelete
              ? <button className="menu-item danger" onClick={() => setConfirmDelete(true)}>Delete routine</button>
              : <button className="menu-item danger strong" onClick={async () => { setMenu(null); await deleteRoutine(menu.id); }}>Tap again to delete</button>}
          </div>
        </Sheet>
      )}

      {folderMenu && (
        <FolderSheet folder={folderMenu === 'new' ? undefined : folderMenu} onClose={() => setFolderMenu(null)} />
      )}
    </div>
  );
}

function FolderSheet({ folder, onClose }: { folder?: Folder; onClose: () => void }) {
  const [name, setName] = useState(folder?.name ?? '');
  return (
    <Sheet title={folder ? 'Folder' : 'New folder'} onClose={onClose}>
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Push Pull Legs" autoFocus />
      </label>
      <div className="menu-list">
        <button
          className="btn btn-primary"
          disabled={!name.trim()}
          onClick={async () => {
            if (folder) await renameFolder(folder.id, name.trim());
            else await newFolder(name.trim());
            onClose();
          }}
        >Save</button>
        {folder && (
          <button className="menu-item danger" onClick={async () => { await deleteFolder(folder.id); onClose(); }}>
            Delete folder (routines are kept)
          </button>
        )}
      </div>
    </Sheet>
  );
}
