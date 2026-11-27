// Startup: adapters -> Remote Config -> app -> warm Nano -> GPS trail -> outbox loop -> re-check alarms -> render.
import { createRoot } from 'react-dom/client';
import { createAdapters } from './adapters/adapterFactory';
import { createApp } from './features/app';
import type { Env } from './ports';
import { App } from './ui/App';
import { AppCtx } from './ui/common';
import './ui/styles.css';

const env: Env = import.meta.env.VITE_FIREBASE_API_KEY ? 'prod' : 'demo';
const adapters = await createAdapters(env);
let remote: { rules?: any; prompts?: Record<string, string> } = {};
if (env === 'prod') {
  const { loadRemote } = await import('./adapters/firebaseApp');
  remote = await loadRemote((adapters as any).app);
}
const app = createApp(adapters, remote.rules, remote.prompts);
if (import.meta.env.DEV) (window as any).atg = app;

void app.checkDevice().then(() => app.router.warm()); // first check fast: Nano loaded before anyone speaks (7.8 s cold, measured)

// GPS trail (battery-light: the domain keeps a point only every 25 m or 2 min). Works with no signal.
navigator.geolocation?.watchPosition(
  g => app.recordPosition({ lat: g.coords.latitude, lng: g.coords.longitude, alt: g.coords.altitude, acc: g.coords.accuracy, at: Date.now() }),
  () => { /* GPS off: the map uses the pack */ }, { enableHighAccuracy: true, maximumAge: 60_000 });

// Outbox: try to send every 30 s and whenever the browser thinks it is back online (the real check decides).
const tick = () => { void app.syncNow(); };
tick(); setInterval(tick, 30_000); addEventListener('online', tick);

// Re-check alarms (F5): notification + vibration when someone's next check is due, also at night.
const told = new Set<string>();
setInterval(() => {
  const now = Date.now();
  for (const p of app.get().people) {
    const key = `${p.id}:${p.nextCheckAt}`;
    if (p.nextCheckAt && p.nextCheckAt <= now && !told.has(key)) {
      told.add(key);
      navigator.vibrate?.([400, 200, 400]);
      try { if (Notification.permission === 'granted') new Notification('Altitude Trek Guard', { body: `Time to re-check ${p.name}`, tag: key }); } catch { /* no notifications */ }
    }
  }
}, 30_000);

createRoot(document.getElementById('root')!).render(<AppCtx.Provider value={app}><App /></AppCtx.Provider>);
