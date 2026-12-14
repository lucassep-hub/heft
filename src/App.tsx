import { useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { useSettings } from './hooks';
import { Train } from './screens/Train';
import { Library } from './screens/Library';
import { SettingsScreen } from './screens/Settings';
import { RoutinesScreen } from './screens/Routines';
import { HistoryScreen } from './screens/History';

export type Tab = 'train' | 'routines' | 'history' | 'exercises' | 'settings';

const ICONS: Record<Tab, ReactNode> = {
  train: <path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12" />,
  routines: <path d="M5 5h14M5 10h14M5 15h9M5 20h6" />,
  history: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  exercises: <><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>,
};
const LABELS: Record<Tab, string> = { train: 'Train', routines: 'Routines', history: 'History', exercises: 'Exercises', settings: 'Settings' };

export default function App() {
  const [tab, setTab] = useState<Tab>('train');
  const settings = useSettings();
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', settings.theme === 'light' ? '#F4F3F0' : '#0E0F11');
  }, [settings.theme]);
  const active = useLiveQuery(() => db.workouts.where('status').equals('active').first(), []);

  return (
    <div className="app">
      <main className="screen">
        {tab === 'train' && <Train settings={settings} active={active} />}
        {tab === 'routines' && <RoutinesScreen settings={settings} hasActive={!!active} onStarted={() => setTab('train')} />}
        {tab === 'history' && <HistoryScreen settings={settings} />}
        {tab === 'exercises' && <Library />}
        {tab === 'settings' && <SettingsScreen settings={settings} />}
      </main>
      {active && tab !== 'train' && (
        <button className="resume-pill" onClick={() => setTab('train')}>
          Workout in progress · Resume
        </button>
      )}
      <nav className="tabbar" aria-label="Main">
        {(Object.keys(LABELS) as Tab[]).map((t) => (
          <button key={t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[t]}</svg>
            <span>{LABELS[t]}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
