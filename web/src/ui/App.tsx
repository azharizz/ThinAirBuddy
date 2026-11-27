import { useSyncExternalStore } from 'react';
import { Check } from './Check';
import { Eval } from './Eval';
import { isDemo, useApp } from './common';
import { Receiver } from './Receiver';
import { FullMap, Result } from './Result';
import { Setup } from './Setup';
import { Today } from './Today';

const subHash = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };

export function App() {
  const hash = useSyncExternalStore(subHash, () => location.hash);
  const [, s] = useApp();
  const [, page, arg] = hash.split('/');
  const route = page || (s.trip ? 'today' : 'setup');
  const view = route === 'setup' ? <Setup /> : route === 'check' ? <Check personId={arg} key={arg} /> : route === 'result' ? <Result checkId={arg} />
    : route === 'map' ? <FullMap /> : route === 'receiver' ? <Receiver tripId={arg} /> : route === 'eval' ? <Eval /> : <Today />;
  const receiver = route === 'receiver';
  return (
    <div className="app">
      <header className="top">
        <img src="/pika.svg" alt="" />
        <h1>Altitude Trek Guard</h1>
        {isDemo() && <span className="pill" title="No Firebase config: canned AI, no cloud">Demo</span>}
        {!receiver && <span className={`pill ${s.online ? 'on' : 'off'}`}>{s.online ? '● Signal' : s.online === false ? '○ No signal' : '…'}</span>}
      </header>
      {view}
      {!receiver && s.trip && <nav className="tabs">
        <a href="#/today" className={route === 'today' ? 'on' : ''}>Today</a>
        <a href="#/map" className={route === 'map' ? 'on' : ''}>Map</a>
        <a href={`#/receiver/${s.trip.id}`} title="The link your update contact opens">Updates link</a>
      </nav>}
    </div>
  );
}
